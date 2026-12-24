import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import validator from 'validator'
import { getEnv } from '../config/env.js'
import User from '../models/User.js'
import {
  issueSession,
  revokeAllUserSessions,
  toPublicUser
} from '../services/authService.js'
import { clearAuthCookies } from '../utils/cookies.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'
import {
  LOCKOUT_DURATION_MS,
  clearFailedLoginState,
  getLockoutRetryAfterSeconds,
  isAccountLocked,
  nextFailedLoginState
} from '../utils/loginThrottle.js'

let dummyHashPromise = null

async function compareWithDummy(password) {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10)
  }
  const dummyHash = await dummyHashPromise
  await bcrypt.compare(String(password), dummyHash)
  return false
}

async function verifyCredentials(user, password) {
  if (!user || typeof user.password !== 'string' || !user.password) {
    return compareWithDummy(password)
  }
  return user.comparePassword(password)
}

function invalidCredentials(res) {
  return res.status(401).json({
    success: false,
    message: 'Invalid email or password'
  })
}

function lockedResponse(res, retryAfterSeconds) {
  res.set('Retry-After', String(Math.max(1, retryAfterSeconds)))
  return res.status(429).json({
    success: false,
    message: 'Too many login attempts. Please try again later.'
  })
}

async function finishSuccessfulLogin(user, req, res, status = 200) {
  user.set(clearFailedLoginState())
  user.lastLogin = new Date()
  await user.save()
  const publicUser = await issueSession(user, req, res)
  res.set('Cache-Control', 'no-store')
  return res.status(status).json({
    success: true,
    data: publicUser
  })
}

async function handleFailedCredential(user, res) {
  const now = Date.now()
  const nextState = nextFailedLoginState(user, now)
  user.failedLoginAttempts = nextState.failedLoginAttempts
  user.lockUntil = nextState.lockUntil
  await user.save()

  if (nextState.locked) {
    return lockedResponse(res, Math.ceil(LOCKOUT_DURATION_MS / 1000))
  }
  return invalidCredentials(res)
}

export const register = async (req, res, next) => {
  try {
    const firstName = typeof req.body.firstName === 'string' ? req.body.firstName.trim() : ''
    const lastName = typeof req.body.lastName === 'string' ? req.body.lastName.trim() : ''
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''

    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields'
      })
    }

    if (!validator.isEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email'
      })
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters'
      })
    }

    const existingUser = await User.findOne({ email })
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      })
    }

    const user = await User.create({
      firstName,
      lastName,
      email,
      password
    })

    const publicUser = await issueSession(user, req, res)
    res.set('Cache-Control', 'no-store')
    return res.status(201).json({
      success: true,
      data: publicUser
    })
  } catch (error) {
    return next(error)
  }
}

export const login = async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      })
    }

    const user = await User.findOne({ email }).select('+password')
    const now = Date.now()

    if (!user) {
      await compareWithDummy(password)
      return invalidCredentials(res)
    }

    if (isAccountLocked(user, now)) {
      return lockedResponse(res, getLockoutRetryAfterSeconds(user, now))
    }

    const isMatch = await verifyCredentials(user, password)
    if (!isMatch) {
      return handleFailedCredential(user, res)
    }

    if (!user.isActive) {
      return invalidCredentials(res)
    }

    return finishSuccessfulLogin(user, req, res)
  } catch (error) {
    return next(error)
  }
}

export const adminLogin = async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      })
    }

    const user = await User.findOne({ email }).select('+password')
    const now = Date.now()

    if (!user) {
      await compareWithDummy(password)
      return invalidCredentials(res)
    }

    if (isAccountLocked(user, now)) {
      return lockedResponse(res, getLockoutRetryAfterSeconds(user, now))
    }

    const isMatch = await verifyCredentials(user, password)
    if (!isMatch) {
      return handleFailedCredential(user, res)
    }

    if (!user.isActive) {
      return invalidCredentials(res)
    }

    if (user.role !== 'admin' && user.role !== 'manager') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Admin privileges required.'
      })
    }

    return finishSuccessfulLogin(user, req, res)
  } catch (error) {
    return next(error)
  }
}

export const getCurrentUser = async (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ success: true, data: toPublicUser(req.user) })
}

export const updateProfile = async (req, res, next) => {
  try {
    const { firstName, lastName, phone, address } = req.body

    const user = await User.findById(req.user._id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' })
    }

    if (firstName) user.firstName = firstName
    if (lastName) user.lastName = lastName
    if (phone) user.phone = phone
    if (address) user.address = address

    await user.save()

    res.json({ success: true, data: toPublicUser(user) })
  } catch (error) {
    return next(error)
  }
}

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide current and new password'
      })
    }

    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters'
      })
    }

    const user = await User.findById(req.user._id).select('+password')
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' })
    }

    const isMatch = await user.comparePassword(currentPassword)
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect'
      })
    }

    user.password = newPassword
    user.tokenVersion = (Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0) + 1
    user.set(clearFailedLoginState())
    await user.save()
    await revokeAllUserSessions(user._id)
    clearAuthCookies(res, getEnv())

    res.json({ success: true, message: 'Password updated successfully. Please sign in again.' })
  } catch (error) {
    return next(error)
  }
}

export const getAllUsers = async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const [users, total] = await Promise.all([
      User.find()
        .select('-password')
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      User.countDocuments()
    ])

    return res.json({
      success: true,
      data: users.map(toPublicUser),
      pagination: buildPaginationMeta({
        page: pagination.page,
        limit: pagination.limit,
        total
      })
    })
  } catch (error) {
    return next(error)
  }
}

export const createAdmin = async (req, res, next) => {
  try {
    const { firstName, lastName, email, password, role } = req.body
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''

    const existingUser = await User.findOne({ email: normalizedEmail })
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      })
    }

    const user = await User.create({
      firstName,
      lastName,
      email: normalizedEmail,
      password,
      role: role || 'admin'
    })

    return res.status(201).json({
      success: true,
      data: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role
      }
    })
  } catch (error) {
    return next(error)
  }
}
