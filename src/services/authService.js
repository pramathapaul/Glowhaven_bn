import crypto from 'node:crypto'
import AuthSession from '../models/AuthSession.js'
import OAuthLoginCode from '../models/OAuthLoginCode.js'
import User from '../models/User.js'
import {
  REFRESH_TTL_MS,
  generateRefreshToken,
  hashToken,
  signAccessToken
} from '../utils/tokens.js'
import {
  REFRESH_COOKIE,
  clearAuthCookies,
  ensureCsrfCookie,
  getCookie,
  setAccessCookie,
  setRefreshCookie
} from '../utils/cookies.js'

export function toPublicUser(user) {
  const source = typeof user?.toObject === 'function' ? user.toObject() : { ...user }
  delete source.password
  delete source.googleId
  delete source.tokenVersion
  delete source.failedLoginAttempts
  delete source.lockUntil
  delete source.__v
  if (source._id) {
    source.id = String(source._id)
  }
  return source
}

export async function issueSession(user, req, res) {
  const refreshToken = generateRefreshToken()
  const refreshHash = hashToken(refreshToken)
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS)

  await AuthSession.create({
    user: user._id,
    tokenHash: refreshHash,
    familyId: crypto.randomUUID(),
    expiresAt
  })

  setAccessCookie(res, signAccessToken(user))
  setRefreshCookie(res, refreshToken)
  ensureCsrfCookie(req, res)

  return toPublicUser(user)
}

export async function revokeSessionFamily(familyId, revokedAt = new Date()) {
  if (!familyId) {
    return
  }
  await AuthSession.updateMany(
    { familyId, revokedAt: null },
    { $set: { revokedAt } }
  )
}

export async function revokeAllUserSessions(userId, revokedAt = new Date()) {
  await AuthSession.updateMany(
    { user: userId, revokedAt: null },
    { $set: { revokedAt } }
  )
}

export async function rotateSession(req, res) {
  const refreshToken = getCookie(req, REFRESH_COOKIE)
  if (!refreshToken || refreshToken.length > 256) {
    clearAuthCookies(res)
    return null
  }

  const now = new Date()
  const tokenHash = hashToken(refreshToken)
  const existing = await AuthSession.findOne({ tokenHash })

  if (!existing) {
    clearAuthCookies(res)
    return null
  }

  if (existing.usedAt || existing.revokedAt) {
    await revokeSessionFamily(existing.familyId, now)
    clearAuthCookies(res)
    return null
  }

  if (existing.expiresAt <= now) {
    clearAuthCookies(res)
    return null
  }

  const newRefreshToken = generateRefreshToken()
  const newRefreshHash = hashToken(newRefreshToken)
  const consumed = await AuthSession.findOneAndUpdate(
    {
      _id: existing._id,
      usedAt: null,
      revokedAt: null,
      expiresAt: { $gt: now }
    },
    {
      $set: {
        usedAt: now,
        replacedByHash: newRefreshHash
      }
    },
    { new: false }
  )

  if (!consumed) {
    await revokeSessionFamily(existing.familyId, now)
    clearAuthCookies(res)
    return null
  }

  const user = await User.findById(existing.user).select('-password')
  if (!user || !user.isActive) {
    await revokeSessionFamily(existing.familyId, now)
    clearAuthCookies(res)
    return null
  }

  await AuthSession.create({
    user: user._id,
    tokenHash: newRefreshHash,
    familyId: existing.familyId,
    expiresAt: new Date(now.getTime() + REFRESH_TTL_MS)
  })

  setAccessCookie(res, signAccessToken(user))
  setRefreshCookie(res, newRefreshToken)
  ensureCsrfCookie(req, res)

  return toPublicUser(user)
}

export async function revokeCurrentSession(req, res) {
  const refreshToken = getCookie(req, REFRESH_COOKIE)
  if (refreshToken && refreshToken.length <= 256) {
    const session = await AuthSession.findOne({ tokenHash: hashToken(refreshToken) })
    if (session) {
      await revokeSessionFamily(session.familyId)
    }
  }
  clearAuthCookies(res)
}

export async function consumeOAuthLoginCode(code) {
  if (typeof code !== 'string' || code.length < 32 || code.length > 256) {
    return null
  }

  const now = new Date()
  const record = await OAuthLoginCode.findOneAndUpdate(
    {
      codeHash: hashToken(code),
      usedAt: null,
      expiresAt: { $gt: now }
    },
    { $set: { usedAt: now } },
    { new: true }
  )

  if (!record) {
    return null
  }

  const user = await User.findById(record.user).select('-password')
  if (!user || !user.isActive) {
    return null
  }

  return user
}
