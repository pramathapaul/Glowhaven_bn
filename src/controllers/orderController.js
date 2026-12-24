import fs from 'node:fs/promises'
import path from 'node:path'
import Order from '../models/Order.js'
import Product from '../models/Product.js'
import Invoice from '../models/Invoice.js'
import PromoCode from '../models/PromoCode.js'
import PromoRedemption from '../models/PromoRedemption.js'
import { evaluatePromo } from './promoController.js'
import {
  validateOrderItemsInput,
  resolveOrderItems,
  calculateOrderTotals
} from '../utils/orderPricing.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'

const cleanupUploadedFile = async (req) => {
  const filePath = req.file?.path
  if (!filePath) return
  try {
    await fs.unlink(filePath)
  } catch {
    req.file = undefined
  }
}

export const createOrder = async (req, res, next) => {
  let redemption = null
  let promoCounter = null
  try {
    const { items, shippingAddress, paymentMethod, notes, promoCode } = req.body

    const parsedItems = validateOrderItemsInput(items)
    if (!parsedItems.ok) {
      return res.status(400).json({
        success: false,
        message: parsedItems.message
      })
    }

    if (!shippingAddress || !shippingAddress.fullName || !shippingAddress.address) {
      return res.status(400).json({
        success: false,
        message: 'Shipping address is required'
      })
    }

    const productIds = [...new Set(parsedItems.items.map(item => item.productId))]
    const products = await Product.find({ _id: { $in: productIds } })
    const resolved = resolveOrderItems(parsedItems.items, products)
    if (!resolved.ok) {
      return res.status(resolved.status || 400).json({
        success: false,
        message: resolved.message
      })
    }

    const { orderItems, promoCart, subtotal: calculatedSubtotal } = resolved
    let promoDiscount = 0
    let promoDoc = null

    if (promoCode) {
      const result = await evaluatePromo(promoCode, req.user._id, calculatedSubtotal, promoCart)
      if (!result.ok) {
        return res.status(400).json({ success: false, message: result.message })
      }
      promoDoc = result.promo
      promoDiscount = result.discount
    }

    const totals = calculateOrderTotals({ subtotal: calculatedSubtotal, discount: promoDiscount })

    const orderData = {
      user: req.user._id,
      items: orderItems,
      shippingAddress,
      paymentMethod: paymentMethod || 'WhatsApp Order',
      subtotal: totals.subtotal,
      shippingCost: totals.shippingCost,
      tax: totals.tax,
      total: totals.total,
      notes: notes || '',
      promoCode: promoDoc ? {
        code: promoDoc.code,
        type: promoDoc.type,
        value: promoDoc.value,
        discount: totals.promoDiscount
      } : undefined,
      orderStatus: 'Pending',
      timeline: [
        { status: 'Pending', description: 'Order placed and waiting for confirmation' }
      ]
    }

    if (promoDoc) {
      try {
        redemption = await PromoRedemption.create({
          promo: promoDoc._id,
          user: req.user._id,
          discountAmount: totals.promoDiscount
        })
      } catch (error) {
        if (error.code === 11000) {
          return res.status(409).json({
            success: false,
            message: 'You have already used this promo code'
          })
        }
        throw error
      }

      promoCounter = await PromoCode.findOneAndUpdate(
        {
          _id: promoDoc._id,
          $or: [
            { maxRedemptions: null },
            { $expr: { $lt: ['$redemptionCount', '$maxRedemptions'] } }
          ]
        },
        { $inc: { redemptionCount: 1 } },
        { new: true }
      )

      if (!promoCounter) {
        await PromoRedemption.deleteOne({ _id: redemption._id })
        redemption = null
        return res.status(400).json({
          success: false,
          message: 'This promo code has reached its usage limit'
        })
      }
    }

    const order = new Order(orderData)
    await order.save()

    promoCounter = null

    if (redemption) {
      redemption.order = order._id
      await redemption.save().catch(() => {})
    }

    return res.status(201).json({ success: true, data: order })
  } catch (error) {
    if (redemption && !redemption.order) {
      await PromoRedemption.deleteOne({ _id: redemption._id }).catch(() => {})
    }
    if (promoCounter) {
      await PromoCode.updateOne({ _id: promoCounter._id }, { $inc: { redemptionCount: -1 } }).catch(() => {})
    }
    return next(error)
  }
}

export const getUserOrders = async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const filter = { user: req.user._id }
    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .populate('items.product', 'name img')
        .lean(),
      Order.countDocuments(filter)
    ])

    return res.json({
      success: true,
      data: orders,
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

export const getOrder = async (req, res, next) => {
  try {
    const order = await Order.findOne({
      orderId: req.params.id,
      user: req.user._id
    }).populate('items.product', 'name img')

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' })
    }

    return res.json({ success: true, data: order })
  } catch (error) {
    return next(error)
  }
}

export const getOrderById = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name img')

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' })
    }

    return res.json({ success: true, data: order })
  } catch (error) {
    return next(error)
  }
}

export const getAllOrders = async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const { status } = req.query
    const filter = {}
    if (status && status !== 'all') {
      filter.orderStatus = status
    }

    const [orders, total, statusCounts] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .populate('user', 'firstName lastName email')
        .lean(),
      Order.countDocuments(filter),
      Order.aggregate([
        { $group: { _id: '$orderStatus', count: { $sum: 1 } } }
      ])
    ])

    const counts = {
      pending: 0,
      confirmed: 0,
      processing: 0,
      shipped: 0,
      'out for delivery': 0,
      delivered: 0,
      cancelled: 0
    }

    statusCounts.forEach((item) => {
      if (typeof item._id === 'string') {
        counts[item._id.toLowerCase()] = item.count
      }
    })

    return res.json({
      success: true,
      data: orders,
      pagination: buildPaginationMeta({
        page: pagination.page,
        limit: pagination.limit,
        total
      }),
      counts
    })
  } catch (error) {
    return next(error)
  }
}

export const updateOrderStatus = async (req, res, next) => {
  try {
    const { status } = req.body
    const statusDescriptions = {
      Pending: 'Order is pending confirmation',
      Confirmed: 'Order has been confirmed',
      Processing: 'Order is being processed',
      Shipped: 'Order has been shipped',
      'Out for Delivery': 'Order is out for delivery',
      Delivered: 'Order has been delivered successfully',
      Cancelled: 'Order has been cancelled'
    }

    if (!Object.hasOwn(statusDescriptions, status)) {
      return res.status(400).json({ success: false, message: 'Invalid order status' })
    }

    const order = await Order.findById(req.params.id)
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' })
    }

    order.orderStatus = status
    order.timeline.push({
      status,
      description: statusDescriptions[status],
      date: new Date()
    })

    if (status === 'Delivered') {
      order.estimatedDelivery = new Date()
    }

    await order.save()

    const updatedOrder = await Order.findById(req.params.id)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name img')

    return res.json({
      success: true,
      data: updatedOrder,
      message: `Order status updated to ${status}`
    })
  } catch (error) {
    return next(error)
  }
}

export const updatePaymentStatus = async (req, res, next) => {
  try {
    const { paymentStatus } = req.body
    const validStatuses = ['Pending', 'Paid', 'Failed']
    if (!validStatuses.includes(paymentStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment status. Must be one of: Pending, Paid, Failed'
      })
    }

    const order = await Order.findById(req.params.id)
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' })
    }

    order.paymentStatus = paymentStatus

    if (paymentStatus === 'Paid') {
      order.timeline.push({
        status: order.orderStatus,
        description: 'Payment has been confirmed',
        date: new Date()
      })
    }

    await order.save()

    return res.json({
      success: true,
      data: order,
      message: `Payment status updated to ${paymentStatus}`
    })
  } catch (error) {
    return next(error)
  }
}

export const uploadInvoice = async (req, res, next) => {
  try {
    const { orderId } = req.params
    const { notes } = req.body

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded'
      })
    }

    const order = await Order.findById(orderId)
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      })
    }

    const existingInvoice = await Invoice.findOne({ order: orderId }).select('_id').lean()
    if (existingInvoice) {
      return res.status(400).json({
        success: false,
        message: 'Invoice already exists for this order. Please delete the existing invoice first.'
      })
    }

    const fileData = await fs.readFile(req.file.path, { encoding: 'base64' })
    const invoice = new Invoice({
      order: orderId,
      orderId: order.orderId,
      invoiceFile: fileData,
      fileName: path.basename(req.file.originalname || 'invoice').slice(0, 200) || 'invoice',
      fileType: req.file.mimetype,
      fileSize: req.file.size,
      uploadedBy: req.user._id,
      notes: notes || ''
    })

    await invoice.save()

    return res.status(201).json({
      success: true,
      data: invoice,
      message: 'Invoice uploaded successfully'
    })
  } catch (error) {
    return next(error)
  } finally {
    await cleanupUploadedFile(req)
  }
}

export const getInvoice = async (req, res, next) => {
  try {
    const { orderId } = req.params

    const order = await Order.findById(orderId)
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      })
    }

    if (req.user._id.toString() !== order.user.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to view this invoice'
      })
    }

    const invoice = await Invoice.findOne({ order: orderId })
      .populate('uploadedBy', 'firstName lastName email')

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found for this order'
      })
    }

    return res.json({ success: true, data: invoice })
  } catch (error) {
    return next(error)
  }
}

export const deleteInvoice = async (req, res, next) => {
  try {
    const { orderId } = req.params

    const invoice = await Invoice.findOne({ order: orderId })
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      })
    }

    await invoice.deleteOne()
    return res.json({
      success: true,
      message: 'Invoice deleted successfully'
    })
  } catch (error) {
    return next(error)
  }
}

export const getAllInvoices = async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const [invoices, total] = await Promise.all([
      Invoice.find()
        .populate('order', 'orderId')
        .populate('uploadedBy', 'firstName lastName email')
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      Invoice.countDocuments()
    ])

    return res.json({
      success: true,
      data: invoices,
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
