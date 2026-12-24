import express from 'express'
import {
  adminLogin,
  changePassword,
  createAdmin,
  getAllUsers,
  getCurrentUser,
  login,
  register,
  updateProfile
} from '../controllers/userController.js'
import { protect, admin } from '../middleware/auth.js'
import { loginRateLimiter } from '../middleware/rateLimit.js'
import {
  registerRequest,
  loginRequest,
  adminLoginRequest,
  updateProfileRequest,
  changePasswordRequest,
  usersListRequest,
  createAdminRequest
} from '../validation/schemas.js'

const router = express.Router()

router.post('/register', registerRequest, register)
router.post('/login', loginRateLimiter, loginRequest, login)
router.post('/admin-login', loginRateLimiter, adminLoginRequest, adminLogin)

router.get('/me', protect, getCurrentUser)
router.put('/me', protect, updateProfileRequest, updateProfile)
router.put('/change-password', protect, changePasswordRequest, changePassword)

router.get('/', protect, admin, usersListRequest, getAllUsers)
router.post('/create-admin', protect, admin, createAdminRequest, createAdmin)

export default router
