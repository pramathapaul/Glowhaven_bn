import express from 'express'
import {
  getCsrfToken,
  googleCallback,
  googleExchange,
  googleStart,
  logoutSession,
  refreshSession
} from '../controllers/authController.js'
import { googleExchangeRequest } from '../validation/schemas.js'

const router = express.Router()

router.get('/csrf', getCsrfToken)
router.post('/refresh', refreshSession)
router.post('/logout', logoutSession)
router.get('/google', googleStart)
router.get('/google/callback', googleCallback)
router.post('/google/exchange', googleExchangeRequest, googleExchange)

export default router
