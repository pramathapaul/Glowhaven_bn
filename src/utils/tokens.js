import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { getEnv } from '../config/env.js'

export const JWT_ISSUER = 'glow-haven-api'
export const JWT_AUDIENCE = 'glow-haven-web'
export const ACCESS_TTL_MS = 15 * 60 * 1000
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const CSRF_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000
export const OAUTH_LOGIN_CODE_TTL_MS = 60 * 1000

export function generateOpaqueToken(bytes = 48) {
  return crypto.randomBytes(bytes).toString('base64url')
}

export function generateRefreshToken() {
  return generateOpaqueToken(48)
}

export function generateOneTimeCode() {
  return generateOpaqueToken(32)
}

export function generateCsrfToken() {
  return generateOpaqueToken(32)
}

export function hashToken(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex')
}

export function safeEqualStrings(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') {
    return false
  }
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  if (leftBuffer.length !== rightBuffer.length) {
    return false
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer)
}

export function signAccessToken(user, env = getEnv()) {
  return jwt.sign(
    {
      tokenType: 'access',
      tokenVersion: Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      subject: String(user._id),
      expiresIn: Math.floor(ACCESS_TTL_MS / 1000),
      jwtid: crypto.randomUUID()
    }
  )
}

export function verifyAccessToken(token, env = getEnv()) {
  if (typeof token !== 'string' || !token) {
    throw new jwt.JsonWebTokenError('Missing access token')
  }

  const decoded = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    clockTolerance: 5
  })

  if (
    !decoded ||
    typeof decoded !== 'object' ||
    decoded.tokenType !== 'access' ||
    typeof decoded.sub !== 'string' ||
    !Number.isInteger(decoded.tokenVersion) ||
    !Number.isInteger(decoded.exp)
  ) {
    throw new jwt.JsonWebTokenError('Invalid access token')
  }

  return decoded
}

export function signOAuthState(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url')
  return `${encoded}.${signature}`
}

export function verifyOAuthState(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || typeof secret !== 'string' || !secret) {
    return null
  }

  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null
  }

  const [encoded, providedSignature] = parts
  const expectedSignature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url')
  if (!safeEqualStrings(providedSignature, expectedSignature)) {
    return null
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof payload.state !== 'string' ||
      typeof payload.codeVerifier !== 'string' ||
      typeof payload.nonce !== 'string' ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= now
    ) {
      return null
    }
    return payload
  } catch {
    return null
  }
}
