/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import Hashids from 'hashids/cjs'
import { type Request, type Response } from 'express'
import { ChallengeModel } from '../models/challenge'
import { challenges } from '../data/datacache'
import { Op } from 'sequelize'
import { UserChallengeModel } from '../models/userChallenge'
import { requestContextStore } from '../lib/context'

export function continueCode () {
  const hashids = new Hashids('this is my salt', 60, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890')
  return async (req: Request, res: Response) => {
    const store = requestContextStore.getStore()
    const userId = store?.userId
    const ids = []
    if (userId) {
      const userChallenges = await UserChallengeModel.findAll({ where: { UserId: userId, solved: true } })
      for (const uc of userChallenges) {
        ids.push(uc.ChallengeId)
      }
    } else {
      for (const challenge of Object.values(challenges)) {
        if (challenge.solved) ids.push(challenge.id)
      }
    }
    const continueCode = ids.length > 0 ? hashids.encode(ids) : undefined
    res.json({ continueCode })
  }
}

export function continueCodeFindIt () {
  const hashids = new Hashids('this is the salt for findIt challenges', 60, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890')
  return async (req: Request, res: Response) => {
    const store = requestContextStore.getStore()
    const userId = store?.userId
    const ids = []
    if (userId) {
      const userChallenges = await UserChallengeModel.findAll({ where: { UserId: userId, codingChallengeStatus: { [Op.gte]: 1 } } })
      for (const uc of userChallenges) {
        ids.push(uc.ChallengeId)
      }
    } else {
      const challenges = await ChallengeModel.findAll({ where: { codingChallengeStatus: { [Op.gte]: 1 } } })
      for (const challenge of challenges) {
        ids.push(challenge.id)
      }
    }
    const continueCode = ids.length > 0 ? hashids.encode(ids) : undefined
    res.json({ continueCode })
  }
}

export function continueCodeFixIt () {
  const hashids = new Hashids('yet another salt for the fixIt challenges', 60, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890')
  return async (req: Request, res: Response) => {
    const store = requestContextStore.getStore()
    const userId = store?.userId
    const ids = []
    if (userId) {
      const userChallenges = await UserChallengeModel.findAll({ where: { UserId: userId, codingChallengeStatus: { [Op.gte]: 2 } } })
      for (const uc of userChallenges) {
        ids.push(uc.ChallengeId)
      }
    } else {
      const challenges = await ChallengeModel.findAll({ where: { codingChallengeStatus: { [Op.gte]: 2 } } })
      for (const challenge of challenges) {
        ids.push(challenge.id)
      }
    }
    const continueCode = ids.length > 0 ? hashids.encode(ids) : undefined
    res.json({ continueCode })
  }
}
