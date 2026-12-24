import { OAuth2Client } from 'google-auth-library'
import validator from 'validator'
import { getEnv } from '../config/env.js'
import logger from '../utils/logger.js'
import OAuthLoginCode from '../models/OAuthLoginCode.js'
import User from '../models/User.js'
import {
  consumeOAuthLoginCode,
  issueSession,
  revokeCurrentSession,
  rotateSession
} from '../services/authService.js'
import {
  OAUTH_STATE_COOKIE,
  clearAuthCookies,
  clearOAuthStateCookie,
  ensureCsrfCookie,
  getCookie,
  setOAuthStateCookie
} from '../utils/cookies.js'
import {
  OAUTH_LOGIN_CODE_TTL_MS,
  OAUTH_STATE_TTL_MS,
  generateOneTimeCode,
  generateOpaqueToken,
  hashToken,
  safeEqualStrings,
  signOAuthState,
  verifyOAuthState
} from '../utils/tokens.js'

function authFailureRedirect(env) {
  return `${env.FRONTEND_URL}/login?error=google_auth_failed`
}

function createOAuthClient(env) {
  return new OAuth2Client(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_CALLBACK_URL
  )
}

export const getCsrfToken = (req, res) => {
  res.set('Cache-Control', 'no-store')
  const csrfToken = ensureCsrfCookie(req, res, getEnv())
  res.json({ success: true, csrfToken })
}

export const refreshSession = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store')
    const user = await rotateSession(req, res)
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Session expired'
      })
    }
    return res.json({ success: true, data: user })
  } catch (error) {
    return next(error)
  }
}

export const logoutSession = async (req, res, next) => {
  try {
    await revokeCurrentSession(req, res)
    res.set('Cache-Control', 'no-store')
    return res.json({ success: true, message: 'Logged out successfully' })
  } catch (error) {
    clearAuthCookies(res, getEnv())
    return next(error)
  }
}

export const googleStart = async (req, res, next) => {
  try {
    const env = getEnv()
    const client = createOAuthClient(env)
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync()
    const state = generateOpaqueToken(32)
    const nonce = generateOpaqueToken(32)
    const expiresAt = Date.now() + OAUTH_STATE_TTL_MS

    const stateCookie = signOAuthState(
      { state, codeVerifier, nonce, expiresAt },
      env.OAUTH_STATE_SECRET
    )
    setOAuthStateCookie(res, stateCookie, env)

    const authorizationUrl = new URL(client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      redirect_uri: env.GOOGLE_CALLBACK_URL,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    }))
    authorizationUrl.searchParams.set('nonce', nonce)

    res.set('Cache-Control', 'no-store')
    return res.redirect(authorizationUrl.toString())
  } catch (error) {
    return next(error)
  }
}

export const googleCallback = async (req, res) => {
  const env = getEnv()
  const failureRedirect = authFailureRedirect(env)

  try {
    const { code, state, error } = req.query
    if (error || typeof code !== 'string' || !code || typeof state !== 'string' || !state) {
      return res.redirect(failureRedirect)
    }

    const rawStateCookie = getCookie(req, OAUTH_STATE_COOKIE)
    clearOAuthStateCookie(res, env)
    const statePayload = verifyOAuthState(rawStateCookie, env.OAUTH_STATE_SECRET)
    if (!statePayload || !safeEqualStrings(statePayload.state, state)) {
      return res.redirect(failureRedirect)
    }

    const client = createOAuthClient(env)
    const { tokens } = await client.getToken({
      code,
      codeVerifier: statePayload.codeVerifier,
      redirect_uri: env.GOOGLE_CALLBACK_URL
    })
    if (!tokens.id_token) {
      return res.redirect(failureRedirect)
    }

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: env.GOOGLE_CLIENT_ID
    })
    const payload = ticket.getPayload()
    const email = typeof payload?.email === 'string'
      ? payload.email.trim().toLowerCase()
      : ''
    if (
      !payload ||
      payload.email_verified !== true ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      typeof payload.nonce !== 'string' ||
      !safeEqualStrings(payload.nonce, statePayload.nonce) ||
      !validator.isEmail(email)
    ) {
      return res.redirect(failureRedirect)
    }

    let user = await User.findOne({ googleId: payload.sub })
    if (!user) {
      const existingByEmail = await User.findOne({ email })
      if (existingByEmail) {
        return res.redirect(failureRedirect)
      }

      const displayName = typeof payload.name === 'string' ? payload.name.trim() : ''
      const nameParts = displayName.split(/\s+/).filter(Boolean)
      const firstName = (payload.given_name || nameParts[0] || 'Google').trim().slice(0, 50) || 'Google'
      const lastName = (payload.family_name || nameParts.slice(1).join(' ') || 'User').trim().slice(0, 50) || 'User'

      user = await User.create({
        firstName,
        lastName,
        email,
        googleId: payload.sub,
        avatar: typeof payload.picture === 'string' ? payload.picture : null,
        isGoogleAuth: true,
        isActive: true
      })
    } else {
      if (!user.isGoogleAuth) {
        user.isGoogleAuth = true
      }
      if (!user.avatar && typeof payload.picture === 'string') {
        user.avatar = payload.picture
      }
    }

    if (!user.isActive) {
      return res.redirect(failureRedirect)
    }

    user.lastLogin = new Date()
    await user.save()

    const loginCode = generateOneTimeCode()
    await OAuthLoginCode.create({
      user: user._id,
      codeHash: hashToken(loginCode),
      expiresAt: new Date(Date.now() + OAUTH_LOGIN_CODE_TTL_MS)
    })

    res.set('Referrer-Policy', 'no-referrer')
    res.set('Cache-Control', 'no-store')
    return res.redirect(`${env.FRONTEND_URL}/auth/callback#code=${encodeURIComponent(loginCode)}`)
  } catch (error) {
    logger.warn('oauth_callback_failed', { error })
    return res.redirect(failureRedirect)
  }
}

export const googleExchange = async (req, res, next) => {
  try {
    const { code } = req.body || {}
    const user = await consumeOAuthLoginCode(code)
    if (!user) {
      clearAuthCookies(res, getEnv())
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired sign-in code'
      })
    }

    const publicUser = await issueSession(user, req, res)
    res.set('Cache-Control', 'no-store')
    return res.json({ success: true, data: publicUser })
  } catch (error) {
    return next(error)
  }
}
