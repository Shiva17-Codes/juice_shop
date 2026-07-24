/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import config from 'config'
import * as utils from '../utils'
import { Server } from 'socket.io'
import { notifications, challenges } from '../../data/datacache'
import * as challengeUtils from '../challengeUtils'
import * as security from '../insecurity'
import { UserChallengeModel } from '../../models/userChallenge'
import { requestContextStore } from '../context'

let firstConnectedSocket: any = null

const globalWithSocketIO = global as typeof globalThis & {
  io: Server
}

const registerWebsocketEvents = (server: any) => {
  const io = new Server(server, { cors: { origin: 'http://localhost:4200' } })
  globalWithSocketIO.io = io

  io.on('connection', (socket: any) => {
    let token = socket.handshake.auth?.token
    if (!token) {
      const cookieHeader = socket.handshake.headers.cookie
      if (cookieHeader) {
        const match = cookieHeader.match(/token=([^;]+)/)
        if (match) {
          token = match[1]
        }
      }
    }
    if (token) {
      try {
        const decoded = security.verify(token) && security.decode(token)
        if (decoded && typeof decoded === 'object' && decoded.data?.id) {
          socket.userId = decoded.data.id
          socket.userRole = decoded.data.role
        }
      } catch (err) {
        // ignore
      }
    }

    if (firstConnectedSocket === null) {
      socket.emit('server started')
      firstConnectedSocket = socket.id
    }

    notifications.forEach((notification: any) => {
      socket.emit('challenge solved', notification)
    })

    const runWithSocketContext = async (callback: () => Promise<void> | void) => {
      const userId = socket.userId
      const solvedChallengeIds = new Set<number>()
      const codingChallengeStatusMap = new Map<number, number>()
      if (userId) {
        try {
          const ucs = await UserChallengeModel.findAll({ where: { UserId: userId } })
          for (const uc of ucs) {
            if (uc.solved) {
              solvedChallengeIds.add(uc.ChallengeId)
            }
            codingChallengeStatusMap.set(uc.ChallengeId, uc.codingChallengeStatus)
          }
        } catch (err) {
          // ignore
        }
      }
      requestContextStore.run({ userId, solvedChallengeIds, codingChallengeStatusMap }, () => {
        void callback()
      })
    }

    socket.on('notification received', (data: any) => {
      const i = notifications.findIndex(({ flag }: any) => flag === data)
      if (i > -1) {
        notifications.splice(i, 1)
      }
    })

    socket.on('verifyLocalXssChallenge', (data: any) => {
      void runWithSocketContext(() => {
        challengeUtils.solveIf(challenges.localXssChallenge, () => { return utils.contains(data, '<iframe src="javascript:alert(`xss`)">') })
        challengeUtils.solveIf(challenges.xssBonusChallenge, () => { return utils.contains(data, config.get('challenges.xssBonusPayload')) })
      })
    })

    socket.on('verifySvgInjectionChallenge', (data: any) => {
      void runWithSocketContext(() => {
        challengeUtils.solveIf(challenges.svgInjectionChallenge, () => { return data?.match(/.*\.\.\/\.\.\/\.\.[\w/-]*?\/redirect\?to=https?:\/\/cataas.com\/cat.*/) && security.isRedirectAllowed(data) })
      })
    })

    socket.on('verifyCloseNotificationsChallenge', (data: any) => {
      void runWithSocketContext(() => {
        challengeUtils.solveIf(challenges.closeNotificationsChallenge, () => { return Array.isArray(data) && data.length > 1 })
      })
    })
  })
}

export default registerWebsocketEvents
