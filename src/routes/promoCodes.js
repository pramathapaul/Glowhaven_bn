import express from 'express'
import {
  getPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  validatePromoCode
} from '../controllers/promoController.js'
import { protect, admin, manager } from '../middleware/auth.js'
import {
  promoValidateRequest,
  promoListRequest,
  createPromoCodeRequest,
  updatePromoCodeRequest,
  promoIdRequest
} from '../validation/schemas.js'

const router = express.Router()

// User routes
router.post('/validate', protect, promoValidateRequest, validatePromoCode)

// Admin routes
router.get('/', protect, manager, promoListRequest, getPromoCodes)
router.post('/', protect, admin, createPromoCodeRequest, createPromoCode)
router.put('/:id', protect, admin, updatePromoCodeRequest, updatePromoCode)
router.delete('/:id', protect, admin, promoIdRequest, deletePromoCode)

export default router
