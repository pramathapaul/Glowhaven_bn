import { getEnv } from '../config/env.js'
import {
  ACCESS_TTL_MS,
  CSRF_TTL_MS,
  OAUTH_STATE_TTL_MS,
  REFRESH_TTL_MS,
  generateCsrfToken
} from './tokens.js'

export const ACCESS_COOKIE = 'gh_access'
export const REFRESH_COOKIE = 'gh_refresh'
export const CSRF_COOKIE = 'gh_csrf'
export const OAUTH_STATE_COOKIE = 'gh_oauth_state'

export const ACCESS_COOKIE_PATH = '/api'
export const REFRESH_COOKIE_PATH = '/api/auth'
export const CSRF_COOKIE_PATH = '/'
export const OAUTH_STATE_COOKIE_PATH = '/api/auth/google'

const COOKIE_NAME_PATTERN = /^[\w-]+$/
const COOKIE_VALUE_PATTERN = /^[A-Za-z0-9._~-]+$/

export function parseCookies(req) {
  const header = req?.headers?.cookie
  if (typeof header !== 'string' || !header) {
    return {}
  }

  const cookies = {}
  for (const part of header.split(';')) {
    const separatorIndex = part.indexOf('=')
    if (separatorIndex < 0) {
      continue
    }
    const name = part.slice(0, separatorIndex).trim()
    if (!COOKIE_NAME_PATTERN.test(name) || Object.prototype.hasOwnProperty.call(cookies, name)) {
      continue
    }
    const rawValue = part.slice(separatorIndex + 1).trim()
    try {
      cookies[name] = decodeURIComponent(rawValue)
    } catch {
      cookies[name] = rawValue
    }
  }
  return cookies
}

export function getCookie(req, name) {
  const value = parseCookies(req)[name]
  return typeof value === 'string' ? value : null
}

export function serializeCookie(name, value, options = {}) {
  if (!COOKIE_NAME_PATTERN.test(name)) {
    throw new Error('Invalid cookie name')
  }
  if (typeof value !== 'string' || (value !== '' && !COOKIE_VALUE_PATTERN.test(value))) {
    throw new Error('Invalid cookie value')
  }

  const {
    maxAgeMs,
    path = '/',
    httpOnly = true,
    secure = false,
    sameSite = 'Lax'
  } = options

  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`]
  if (httpOnly) {
    parts.push('HttpOnly')
  }
  if (secure) {
    parts.push('Secure')
  }
  parts.push(`SameSite=${sameSite}`)

  if (typeof maxAgeMs === 'number') {
    if (maxAgeMs <= 0) {
      parts.push('Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT')
    } else {
      const seconds = Math.floor(maxAgeMs / 1000)
      parts.push(`Max-Age=${seconds}`, `Expires=${new Date(Date.now() + maxAgeMs).toUTCString()}`)
    }
  }

  return parts.join('; ')
}

export function setCookie(res, name, value, options = {}) {
  res.append('Set-Cookie', serializeCookie(name, value, options))
}

export function clearCookie(res, name, options = {}) {
  setCookie(res, name, '', { ...options, maxAgeMs: 0 })
}

function baseCookieOptions(env) {
  return {
    httpOnly: true,
    secure: env.IS_PRODUCTION,
    sameSite: 'Lax'
  }
}

export function setAccessCookie(res, token, env = getEnv()) {
  setCookie(res, ACCESS_COOKIE, token, {
    ...baseCookieOptions(env),
    path: ACCESS_COOKIE_PATH,
    maxAgeMs: ACCESS_TTL_MS
  })
}

export function setRefreshCookie(res, token, env = getEnv()) {
  setCookie(res, REFRESH_COOKIE, token, {
    ...baseCookieOptions(env),
    path: REFRESH_COOKIE_PATH,
    maxAgeMs: REFRESH_TTL_MS
  })
}

export function clearAuthCookies(res, env = getEnv()) {
  clearCookie(res, ACCESS_COOKIE, { ...baseCookieOptions(env), path: ACCESS_COOKIE_PATH })
  clearCookie(res, REFRESH_COOKIE, { ...baseCookieOptions(env), path: REFRESH_COOKIE_PATH })
}

export function ensureCsrfCookie(req, res, env = getEnv()) {
  if (req.csrfToken) {
    return req.csrfToken
  }

  const existing = getCookie(req, CSRF_COOKIE)
  if (existing && COOKIE_VALUE_PATTERN.test(existing) && existing.length >= 32) {
    req.csrfToken = existing
    return existing
  }

  const token = generateCsrfToken()
  setCookie(res, CSRF_COOKIE, token, {
    httpOnly: false,
    secure: env.IS_PRODUCTION,
    sameSite: 'Lax',
    path: CSRF_COOKIE_PATH,
    maxAgeMs: CSRF_TTL_MS
  })
  req.csrfToken = token
  return token
}

export function setOAuthStateCookie(res, value, env = getEnv()) {
  setCookie(res, OAUTH_STATE_COOKIE, value, {
    ...baseCookieOptions(env),
    path: OAUTH_STATE_COOKIE_PATH,
    maxAgeMs: OAUTH_STATE_TTL_MS
  })
}

export function clearOAuthStateCookie(res, env = getEnv()) {
  clearCookie(res, OAUTH_STATE_COOKIE, {
    ...baseCookieOptions(env),
    path: OAUTH_STATE_COOKIE_PATH
  })
}
