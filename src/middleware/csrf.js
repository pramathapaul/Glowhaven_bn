import { getEnv } from '../config/env.js'
import { isAllowedOrigin } from '../utils/origins.js'
import { CSRF_COOKIE, ensureCsrfCookie, getCookie } from '../utils/cookies.js'
import { safeEqualStrings } from '../utils/tokens.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    ensureCsrfCookie(req, res, getEnv())
    return next()
  }

  const env = getEnv()
  const requestOrigin = req.get('origin') || req.get('referer')
  if (!isAllowedOrigin(requestOrigin, env)) {
    return res.status(403).json({
      success: false,
      message: 'Invalid request origin'
    })
  }

  const cookieToken = getCookie(req, CSRF_COOKIE)
  const headerToken = req.get('x-csrf-token')
  if (!cookieToken || !headerToken || !safeEqualStrings(cookieToken, headerToken)) {
    return res.status(403).json({
      success: false,
      message: 'Invalid CSRF token'
    })
  }

  return next()
}
