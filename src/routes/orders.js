import express from 'express'
import {
  createOrder,
  getUserOrders,
  getOrder,
  getOrderById,
  getAllOrders,
  updateOrderStatus,
  updatePaymentStatus,
  uploadInvoice,
  getInvoice,
  deleteInvoice,
  getAllInvoices
} from '../controllers/orderController.js'
import { protect, admin } from '../middleware/auth.js'
import upload from '../middleware/upload.js'
import {
  createOrderRequest,
  orderIdRequest,
  orderMongoIdRequest,
  invoiceOrderIdRequest,
  paginationRequest,
  adminOrdersQueryRequest,
  updateOrderStatusRequest,
  updatePaymentStatusRequest,
  invoiceUploadFieldsRequest
} from '../validation/schemas.js'

const router = express.Router()

// User routes
router.post('/', protect, createOrderRequest, createOrder)
router.get('/my-orders', protect, paginationRequest, getUserOrders)
router.get('/:id', protect, orderIdRequest, getOrder)

// Invoice routes (user and admin)
router.get('/:orderId/invoice', protect, invoiceOrderIdRequest, getInvoice)

// Admin routes
router.get('/admin/all', protect, admin, adminOrdersQueryRequest, getAllOrders)
router.get('/admin/:id', protect, admin, orderMongoIdRequest, getOrderById)
router.put('/:id/status', protect, admin, updateOrderStatusRequest, updateOrderStatus)
router.put('/:id/payment', protect, admin, updatePaymentStatusRequest, updatePaymentStatus)
router.post('/:orderId/invoice', protect, admin, upload.single('invoiceFile'), invoiceUploadFieldsRequest, uploadInvoice)
router.delete('/:orderId/invoice', protect, admin, invoiceOrderIdRequest, deleteInvoice)
router.get('/admin/invoices/all', protect, admin, paginationRequest, getAllInvoices)

export default router