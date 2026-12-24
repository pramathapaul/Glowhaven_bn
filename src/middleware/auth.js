import { getEnv } from '../config/env.js'
import {
  ACCESS_COOKIE,
  getCookie
} from '../utils/cookies.js'
import {
  verifyAccessToken
} from '../utils/tokens.js'
import User from '../models/User.js'

export const protect = async (req, res, next) => {
  try {
    const token = getCookie(req, ACCESS_COOKIE)
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      })
    }

    const decoded = verifyAccessToken(token, getEnv())
    const user = await User.findById(decoded.sub).select('-password')
    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      })
    }

    const currentTokenVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0
    if (decoded.tokenVersion !== currentTokenVersion) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      })
    }

    req.user = user
    req.auth = decoded
    return next()
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Authentication required'
    })
  }
}

export const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next()
  } else {
    res.status(403).json({
      success: false,
      message: 'Admin access required'
    })
  }
}

export const manager = (req, res, next) => {
  if (req.user && (req.user.role === 'admin' || req.user.role === 'manager')) {
    next()
  } else {
    res.status(403).json({
      success: false,
      message: 'Manager access required'
    })
  }
}
