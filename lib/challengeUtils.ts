import config from 'config'
import { Op } from 'sequelize'
import colors from 'colors/safe'
import { type Server } from 'socket.io'
import sanitizeHtml from 'sanitize-html'
import { AllHtmlEntities as Entities } from 'html-entities'

import { type ChallengeKey, ChallengeModel } from '../models/challenge'
import { challenges, notifications } from '../data/datacache'
import { HintModel } from '../models/hint'
import { UserChallengeModel } from '../models/userChallenge'
import { requestContextStore } from './context'
import * as accuracy from './accuracy'
import * as webhook from './webhook'
import * as antiCheat from './antiCheat'
import * as utils from './utils'
import logger from './logger'

const entities = new Entities()

const globalWithSocketIO = global as typeof globalThis & {
  io: Server
}

export const solveIf = function (challenge: any, criteria: () => any, isRestore: boolean = false, isCheating = false) {
  if (notSolved(challenge) && criteria()) {
    void solve(challenge, isRestore, isCheating)
  }
}

export const solve = async function (challenge: ChallengeModel, isRestore = false, isCheating = false) {
  const store = requestContextStore.getStore()
  const userId = store?.userId

  // Always save to global Challenges table
  challenge.solved = true
  await challenge.save()

  if (userId) {
    const [userChallenge, created] = await UserChallengeModel.findOrCreate({
      where: { UserId: userId, ChallengeId: challenge.id },
      defaults: { UserId: userId, ChallengeId: challenge.id, solved: true, codingChallengeStatus: 0 }
    })
    if (!created && !userChallenge.solved) {
      userChallenge.solved = true
      await userChallenge.save()
    }
    store.solvedChallengeIds?.add(challenge.id)
    logger.info(`User ${userId} ${isRestore ? colors.grey('Restored') : colors.green('Solved')} ${challenge.difficulty}-star ${colors.cyan(challenge.key)} (${challenge.name})`)
    await sendNotification(challenge, isRestore)
  } else {
    logger.info(`${isRestore ? colors.grey('Restored') : colors.green('Solved')} ${challenge.difficulty}-star ${colors.cyan(challenge.key)} (${challenge.name})`)
    await sendNotification(challenge, isRestore)
  }

  if (!isRestore) {
    const cheatScore = antiCheat.calculateCheatScore(challenge, isCheating)
    const hintsAvailable = await HintModel.count({ where: { ChallengeId: challenge.id } })
    const hintsUnlocked = await HintModel.count({ where: { ChallengeId: challenge.id, unlocked: true } })
    if (process.env.SOLUTIONS_WEBHOOK) {
      webhook.notify(challenge, cheatScore, hintsAvailable, hintsUnlocked).catch((error: unknown) => {
        logger.error('Webhook notification failed: ' + colors.red(utils.getErrorMessage(error)))
      })
    }
  }
}

export const sendNotification = async function (challenge: ChallengeModel, isRestore: boolean) {
  const store = requestContextStore.getStore()
  const userId = store?.userId

  if (notSolved(challenge)) {
    return
  }

  const flag = utils.ctfFlag(challenge.name)

  const challengeKey = challenge.key as ChallengeKey
  const fullChallenge = challenges[challengeKey]

  let hasCodingChallenge = false
  if (fullChallenge) {
    hasCodingChallenge = Boolean(fullChallenge.hasCodingChallenge) ?? false
  }

  const notification = {
    key: challenge.key,
    name: challenge.name,
    challenge: challenge.name + ' (' + entities.decode(sanitizeHtml(challenge.description, { allowedTags: [], allowedAttributes: {} })) + ')',
    flag,
    hidden: !config.get('challenges.showSolvedNotifications'),
    isRestore,
    codingChallenge: config.get('challenges.codingChallengesEnabled') !== 'never' && hasCodingChallenge
  }
  const wasPreviouslyShown = notifications.some(({ key }) => key === challenge.key)
  notifications.push(notification)

  if (globalWithSocketIO.io && (isRestore || !wasPreviouslyShown)) {
    if (userId) {
      const sockets = (globalWithSocketIO.io as any).sockets?.sockets
      if (sockets instanceof Map) {
        for (const socket of sockets.values()) {
          if (socket && ((socket as any).userId === userId || (socket as any).userRole === 'admin')) {
            socket.emit('challenge solved', notification)
          }
        }
      } else if (sockets) {
        for (const socketId in sockets) {
          const socket = sockets[socketId]
          if (socket && ((socket as any).userId === userId || (socket as any).userRole === 'admin')) {
            socket.emit('challenge solved', notification)
          }
        }
      }
    } else {
      globalWithSocketIO.io.emit('challenge solved', notification)
    }
  }
}

export const sendCodingChallengeNotification = async function (challenge: { key: string, codingChallengeStatus: 0 | 1 | 2 }) {
  if (challenge.codingChallengeStatus > 0) {
    const notification = {
      key: challenge.key,
      codingChallengeStatus: challenge.codingChallengeStatus
    }
    const store = requestContextStore.getStore()
    const userId = store?.userId
    if (globalWithSocketIO.io) {
      if (userId) {
        const sockets = (globalWithSocketIO.io as any).sockets?.sockets
        if (sockets instanceof Map) {
          for (const socket of sockets.values()) {
            if (socket && ((socket as any).userId === userId || (socket as any).userRole === 'admin')) {
              socket.emit('code challenge solved', notification)
            }
          }
        } else if (sockets) {
          for (const socketId in sockets) {
            const socket = sockets[socketId]
            if (socket && ((socket as any).userId === userId || (socket as any).userRole === 'admin')) {
              socket.emit('code challenge solved', notification)
            }
          }
        }
      } else {
        globalWithSocketIO.io.emit('code challenge solved', notification)
      }
    }
  }
}

export const notSolved = (challenge: ChallengeModel) => {
  const store = requestContextStore.getStore()
  if (store?.userId && store?.solvedChallengeIds) {
    return challenge && !store.solvedChallengeIds.has(challenge.id)
  }
  return challenge && !challenge.solved
}

export const findChallengeByName = (challengeName: string) => {
  for (const challenge of Object.values(challenges)) {
    if (challenge.name === challengeName) {
      return challenge
    }
  }
  logger.warn('Missing challenge with name: ' + challengeName)
}

export const findChallengeById = (challengeId: number) => {
  for (const challenge of Object.values(challenges)) {
    if (challenge.id === challengeId) {
      return challenge
    }
  }
  logger.warn('Missing challenge with id: ' + challengeId)
}

export const solveFindIt = async function (key: ChallengeKey, isRestore: boolean = false) {
  const solvedChallenge = challenges[key]
  const store = requestContextStore.getStore()
  const userId = store?.userId

  // Always update global ChallengeModel codingChallengeStatus
  await ChallengeModel.update({ codingChallengeStatus: 1 }, { where: { key, codingChallengeStatus: { [Op.lt]: 2 } } })

  if (userId) {
    const [userChallenge, created] = await UserChallengeModel.findOrCreate({
      where: { UserId: userId, ChallengeId: solvedChallenge.id },
      defaults: { UserId: userId, ChallengeId: solvedChallenge.id, solved: false, codingChallengeStatus: 1 }
    })
    if (!created && userChallenge.codingChallengeStatus < 1) {
      userChallenge.codingChallengeStatus = 1
      await userChallenge.save()
    }
    store.codingChallengeStatusMap?.set(solvedChallenge.id, 1)
  }

  logger.info(`${isRestore ? colors.grey('Restored') : colors.green('Solved')} 'Find It' phase of coding challenge ${colors.cyan(solvedChallenge.key)} (${solvedChallenge.name})`)
  if (!isRestore) {
    accuracy.storeFindItVerdict(solvedChallenge.key, true)
    accuracy.calculateFindItAccuracy(solvedChallenge.key)
    await antiCheat.calculateFindItCheatScore(solvedChallenge)
    await sendCodingChallengeNotification({ key, codingChallengeStatus: 1 })
  }
}

export const solveFixIt = async function (key: ChallengeKey, isRestore: boolean = false) {
  const solvedChallenge = challenges[key]
  const store = requestContextStore.getStore()
  const userId = store?.userId

  // Always update global ChallengeModel codingChallengeStatus
  await ChallengeModel.update({ codingChallengeStatus: 2 }, { where: { key } })

  if (userId) {
    const [userChallenge, created] = await UserChallengeModel.findOrCreate({
      where: { UserId: userId, ChallengeId: solvedChallenge.id },
      defaults: { UserId: userId, ChallengeId: solvedChallenge.id, solved: false, codingChallengeStatus: 2 }
    })
    if (!created && userChallenge.codingChallengeStatus < 2) {
      userChallenge.codingChallengeStatus = 2
      await userChallenge.save()
    }
    store.codingChallengeStatusMap?.set(solvedChallenge.id, 2)
  }

  logger.info(`${isRestore ? colors.grey('Restored') : colors.green('Solved')} 'Fix It' phase of coding challenge ${colors.cyan(solvedChallenge.key)} (${solvedChallenge.name})`)
  if (!isRestore) {
    accuracy.storeFixItVerdict(solvedChallenge.key, true)
    accuracy.calculateFixItAccuracy(solvedChallenge.key)
    await antiCheat.calculateFixItCheatScore(solvedChallenge)
    await sendCodingChallengeNotification({ key, codingChallengeStatus: 2 })
  }
}
