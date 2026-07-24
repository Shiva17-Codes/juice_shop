import { AsyncLocalStorage } from 'async_hooks'
import jwt from 'jsonwebtoken'
import { type Request } from 'express'
import * as security from './insecurity'
import * as utils from './utils'

export interface RequestContext {
  userId?: number
  solvedChallengeIds?: Set<number>
  codingChallengeStatusMap?: Map<number, number>
}

export const requestContextStore = new AsyncLocalStorage<RequestContext>()

const getCookie = (cookieHeader: string | undefined, name: string): string | undefined => {
  if (!cookieHeader) return undefined
  const matches = cookieHeader.match(new RegExp('(?:^|; )' + name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, '\\$1') + '=([^;]*)'))
  return matches ? decodeURIComponent(matches[1]) : undefined
}

export const getCurrentUser = (req: Request): { id: number, role: string } | undefined => {
  try {
    const user = security.authenticatedUsers.from(req)
    if (user?.data?.id) {
      return { id: user.data.id, role: user.data.role }
    }
    const token = req.cookies?.token || getCookie(req.headers.cookie, 'token') || utils.jwtFrom(req)
    if (token) {
      const decoded = jwt.verify(token, security.publicKey) as any
      if (decoded && typeof decoded === 'object' && decoded.data?.id) {
        return { id: decoded.data.id, role: decoded.data.role }
      }
    }
  } catch (err) {
    // ignore verification errors
  }
  return undefined
}

export const getCurrentUserId = (req: Request): number | undefined => {
  return getCurrentUser(req)?.id
}
