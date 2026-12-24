import { body, param, query } from 'express-validator'
import { PRODUCT_CATEGORIES, DEPARTMENTS } from '../models/Product.js'
import { validateOrderItemsInput } from '../utils/orderPricing.js'
import { MAX_SEARCH_LENGTH } from '../utils/search.js'
import { MAX_PAGE_NUMBER, MAX_PAGE_SIZE } from '../utils/pagination.js'
import { handleValidation, rejectUnknownFields } from '../middleware/validate.js'

const EMAIL_MAX_LENGTH = 254
const PASSWORD_MAX_LENGTH = 128
const PRODUCT_TAGS = ['NEW IN', 'BEST SELLER', 'VEGAN', 'LIMITED EDITION', 'SALE']
const PAYMENT_METHODS = ['Credit Card', 'Apple Pay', 'PayPal', 'WhatsApp Order', 'Cash on Delivery', 'UPI', 'Bank Transfer']
const ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled']
const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed']
const PROMO_TYPES = ['percent', 'fixed']
const ADMIN_ROLES = ['user', 'admin', 'manager']
const MAX_MONEY = 1000000000
const MAX_QUANTITY = 1000000

const text = (chain, { min, max, optional = false, nullish = false } = {}) => {
  const minLength = min === undefined ? (optional ? 0 : 1) : min
  let current = chain
  if (optional) current = nullish ? current.optional({ values: 'null' }) : current.optional()
  current = current.isString().withMessage('Must be a string').bail().trim()
  if (minLength >= 1 && max !== undefined) {
    current = current.isLength({ min: minLength, max }).withMessage(`Must be between ${minLength} and ${max} characters`)
  } else if (minLength >= 1) {
    current = current.notEmpty().withMessage('This field is required').bail()
      .isLength({ min: minLength }).withMessage(`Must be at least ${minLength} characters`)
  } else if (max !== undefined) {
    current = current.isLength({ max }).withMessage(`Must be at most ${max} characters`)
  }
  return current
}

const email = (chain) => chain
  .isString().withMessage('Email must be a string').bail()
  .trim()
  .isLength({ min: 3, max: EMAIL_MAX_LENGTH }).withMessage('Email is invalid').bail()
  .isEmail().withMessage('Please provide a valid email').bail()
  .toLowerCase()

const boolean = (chain) => chain.custom((value) => {
  if (typeof value !== 'boolean') throw new Error('Must be true or false')
  return true
})

const number = (chain, { min = 0, max = MAX_MONEY, gt, optional = false, nullish = false } = {}) => {
  let current = optional
    ? (nullish ? chain.optional({ values: 'null' }) : chain.optional())
    : chain
  const constraints = { min, max }
  if (gt !== undefined) constraints.gt = gt
  current = current
    .isFloat(constraints).withMessage(`Must be a number between ${gt ?? min} and ${max}`).bail()
    .toFloat()
  return current
}

const integer = (chain, { min = 0, max = MAX_QUANTITY, optional = false, nullish = false } = {}) => {
  const current = optional
    ? (nullish ? chain.optional({ values: 'null' }) : chain.optional())
    : chain
  return current
    .isInt({ min, max }).withMessage(`Must be a whole number between ${min} and ${max}`).bail()
    .toInt()
}

const paginationRules = () => [
  query('page')
    .optional()
    .isInt({ min: 1, max: MAX_PAGE_NUMBER })
    .withMessage(`Page must be an integer between 1 and ${MAX_PAGE_NUMBER}`)
    .bail()
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: MAX_PAGE_SIZE })
    .withMessage(`Limit must be an integer between 1 and ${MAX_PAGE_SIZE}`)
    .bail()
    .toInt()
]

const searchRule = () => query('search')
  .optional()
  .isString().withMessage('Search must be a string').bail()
  .trim()
  .isLength({ max: MAX_SEARCH_LENGTH })
  .withMessage(`Search cannot exceed ${MAX_SEARCH_LENGTH} characters`)

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const shippingAddressRules = () => [
  body('shippingAddress')
    .custom((value) => {
      if (!isPlainObject(value)) throw new Error('Shipping address is required')
      return true
    })
    .bail(),
  text(body('shippingAddress.fullName'), { max: 100 }),
  text(body('shippingAddress.address'), { max: 250 }),
  text(body('shippingAddress.city'), { max: 100 }),
  text(body('shippingAddress.state'), { max: 100 }),
  text(body('shippingAddress.zipCode'), { max: 20 }),
  text(body('shippingAddress.country'), { max: 100 }),
  text(body('shippingAddress.phone'), { max: 30 })
]

const cartItemRules = () => [
  body('items').custom((items) => {
    const result = validateOrderItemsInput(items)
    if (!result.ok) throw new Error(result.message)
    return true
  }),
  body('items.*.color')
    .optional({ values: 'null' })
    .custom((value) => {
      if (!isPlainObject(value)) throw new Error('Invalid product color')
      return true
    }),
  text(body('items.*.color.colorId'), { max: 50, optional: true, nullish: true }),
  text(body('items.*.color.name'), { max: 100, optional: true, nullish: true }),
  text(body('items.*.color.hex'), { max: 20, optional: true, nullish: true }),
  text(body('items.*.color.img'), { max: 2048, optional: true, nullish: true })
]

const USER_REGISTER_FIELDS = ['firstName', 'lastName', 'email', 'password']
const USER_LOGIN_FIELDS = ['email', 'password']
const PROFILE_FIELDS = ['firstName', 'lastName', 'phone', 'address']
const ADDRESS_FIELDS = ['street', 'city', 'state', 'zipCode', 'country']
const CHANGE_PASSWORD_FIELDS = ['currentPassword', 'newPassword']
const ADMIN_FIELDS = ['firstName', 'lastName', 'email', 'password', 'role']

export const registerRequest = [
  rejectUnknownFields(USER_REGISTER_FIELDS),
  text(body('firstName'), { max: 50 }),
  text(body('lastName'), { max: 50 }),
  email(body('email')),
  text(body('password'), { min: 8, max: PASSWORD_MAX_LENGTH }).withMessage('Password must be between 8 and 128 characters'),
  handleValidation
]

const loginRules = [
  email(body('email')),
  body('password')
    .isString().withMessage('Password must be a string').bail()
    .isLength({ min: 1, max: PASSWORD_MAX_LENGTH })
    .withMessage(`Password must be between 1 and ${PASSWORD_MAX_LENGTH} characters`),
  handleValidation
]

export const loginRequest = [rejectUnknownFields(USER_LOGIN_FIELDS), ...loginRules]
export const adminLoginRequest = [rejectUnknownFields(USER_LOGIN_FIELDS), ...loginRules.map((rule) => rule)]

export const updateProfileRequest = [
  rejectUnknownFields(PROFILE_FIELDS, { address: ADDRESS_FIELDS }),
  text(body('firstName'), { max: 50, optional: true, nullish: true }),
  text(body('lastName'), { max: 50, optional: true, nullish: true }),
  text(body('phone'), { max: 30, optional: true, nullish: true }),
  body('address')
    .optional({ values: 'null' })
    .custom((value) => {
      if (!isPlainObject(value)) throw new Error('Address must be an object')
      return true
    }),
  text(body('address.street'), { max: 200, optional: true, nullish: true }),
  text(body('address.city'), { max: 100, optional: true, nullish: true }),
  text(body('address.state'), { max: 100, optional: true, nullish: true }),
  text(body('address.zipCode'), { max: 20, optional: true, nullish: true }),
  text(body('address.country'), { max: 100, optional: true, nullish: true }),
  handleValidation
]

export const changePasswordRequest = [
  rejectUnknownFields(CHANGE_PASSWORD_FIELDS),
  text(body('currentPassword'), { max: PASSWORD_MAX_LENGTH }),
  text(body('newPassword'), { min: 8, max: PASSWORD_MAX_LENGTH })
    .withMessage('New password must be between 8 and 128 characters'),
  handleValidation
]

export const createAdminRequest = [
  rejectUnknownFields(ADMIN_FIELDS),
  text(body('firstName'), { max: 50 }),
  text(body('lastName'), { max: 50 }),
  email(body('email')),
  text(body('password'), { min: 8, max: PASSWORD_MAX_LENGTH }),
  body('role').optional().isString().bail().trim().isIn(ADMIN_ROLES).withMessage('Invalid role'),
  handleValidation
]

export const usersListRequest = [...paginationRules(), handleValidation]

export const googleExchangeRequest = [
  rejectUnknownFields(['code']),
  text(body('code'), { min: 32, max: 256 }),
  handleValidation
]

export const createOrderRequest = [
  rejectUnknownFields(
    ['items', 'shippingAddress', 'paymentMethod', 'promoCode', 'notes'],
    { items: ['product', 'quantity', 'color'], shippingAddress: ['fullName', 'address', 'city', 'state', 'zipCode', 'country', 'phone'] }
  ),
  ...cartItemRules(),
  ...shippingAddressRules(),
  body('paymentMethod')
    .optional({ values: 'falsy' })
    .isString().withMessage('Payment method must be a string').bail()
    .trim()
    .isIn(PAYMENT_METHODS).withMessage('Invalid payment method'),
  text(body('promoCode'), { max: 30, optional: true, nullish: true }),
  text(body('notes'), { min: 0, max: 500, optional: true, nullish: true }),
  handleValidation
]

export const orderIdRequest = [
  param('id')
    .isString().withMessage('Invalid order ID').bail()
    .trim()
    .isLength({ min: 3, max: 40 }).withMessage('Invalid order ID').bail()
    .matches(/^[A-Za-z0-9-]+$/).withMessage('Invalid order ID'),
  handleValidation
]

export const orderMongoIdRequest = [
  param('id').isMongoId().withMessage('Invalid order ID'),
  handleValidation
]

export const invoiceOrderIdRequest = [
  param('orderId').isMongoId().withMessage('Invalid order ID'),
  handleValidation
]

export const adminOrdersQueryRequest = [
  query('status').optional().isIn([...ORDER_STATUSES, 'all']).withMessage('Invalid order status'),
  ...paginationRules(),
  handleValidation
]

export const paginationRequest = [...paginationRules(), handleValidation]

export const updateOrderStatusRequest = [
  rejectUnknownFields(['status']),
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('status').isString().bail().isIn(ORDER_STATUSES).withMessage('Invalid order status'),
  handleValidation
]

export const updatePaymentStatusRequest = [
  rejectUnknownFields(['paymentStatus']),
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('paymentStatus').isString().bail().isIn(PAYMENT_STATUSES).withMessage('Invalid payment status'),
  handleValidation
]

export const invoiceUploadFieldsRequest = [
  rejectUnknownFields(['notes']),
  param('orderId').isMongoId().withMessage('Invalid order ID'),
  text(body('notes'), { min: 0, max: 500, optional: true, nullish: true }),
  handleValidation
]

const PRODUCT_FIELDS = [
  'name', 'department', 'category', 'subcategory', 'sku', 'mrp', 'price',
  'desc', 'details', 'img', 'images', 'hasColors', 'colors', 'stock', 'tag', 'isActive'
]
const PRODUCT_COLOR_FIELDS = ['colorId', 'name', 'hex', 'img', 'mrp', 'price', 'stock', 'sku']

const productListQueryRules = () => [
  query('category').optional().isIn([...PRODUCT_CATEGORIES, 'All']).withMessage('Invalid category'),
  text(query('subcategory'), { min: 0, max: 100, optional: true }),
  searchRule(),
  query('sort').optional().isIn(['price_asc', 'price_desc', 'rating', 'newest', 'discount']).withMessage('Invalid sort option'),
  number(query('minPrice'), { min: 0, optional: true }),
  number(query('maxPrice'), { min: 0, optional: true }),
  number(query('minDiscount'), { min: 0, max: 100, optional: true }),
  query('department').optional().isIn([...DEPARTMENTS, 'all']).withMessage('Invalid department'),
  ...paginationRules()
]

export const productListRequest = [...productListQueryRules(), handleValidation]

export const productCategoryRequest = [
  param('category').isString().bail().isIn(PRODUCT_CATEGORIES).withMessage('Invalid category'),
  query('department').optional().isIn([...DEPARTMENTS, 'all']).withMessage('Invalid department'),
  ...paginationRules(),
  handleValidation
]

export const featuredProductsRequest = [
  query('department').optional().isIn([...DEPARTMENTS, 'all']).withMessage('Invalid department'),
  handleValidation
]

export const productCategoriesRequest = [
  query('department').optional().isIn([...DEPARTMENTS, 'all']).withMessage('Invalid department'),
  handleValidation
]

export const productAdminListRequest = [
  searchRule(),
  ...paginationRules(),
  handleValidation
]

export const productIdRequest = [
  param('id').isMongoId().withMessage('Invalid product ID'),
  handleValidation
]

const productBodyRules = () => [
  text(body('name'), { max: 100 }),
  body('department')
    .optional()
    .isString().withMessage('Invalid department').bail()
    .trim().toLowerCase()
    .isIn(DEPARTMENTS).withMessage('Invalid department'),
  body('category').isString().bail().isIn(PRODUCT_CATEGORIES).withMessage('Invalid category'),
  text(body('subcategory'), { min: 0, max: 100, optional: true, nullish: true }),
  text(body('sku'), { max: 100 }),
  number(body('mrp'), { min: 0 }),
  number(body('price'), { min: 0 }),
  text(body('desc'), { max: 200 }),
  text(body('details'), { max: 5000 }),
  text(body('img'), { max: 2048 }),
  body('images').optional().isArray({ max: 50 }).withMessage('Too many product images').bail(),
  text(body('images.*'), { max: 2048 }),
  boolean(body('hasColors').optional()),
  body('colors').optional({ values: 'null' }).isArray({ max: 50 }).withMessage('Too many product colors'),
  text(body('colors.*.colorId'), { max: 50, optional: true, nullish: true }),
  text(body('colors.*.name'), { max: 100, optional: true, nullish: true }),
  text(body('colors.*.hex'), { max: 20, optional: true, nullish: true })
    .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/).withMessage('Invalid hex color code'),
  text(body('colors.*.img'), { max: 2048, optional: true, nullish: true }),
  number(body('colors.*.mrp'), { min: 0, optional: true, nullish: true }),
  number(body('colors.*.price'), { min: 0, optional: true, nullish: true }),
  integer(body('colors.*.stock'), { min: 0, max: MAX_QUANTITY, optional: true, nullish: true }),
  text(body('colors.*.sku'), { min: 0, max: 100, optional: true, nullish: true }),
  integer(body('stock'), { min: 0, max: MAX_QUANTITY, optional: true }),
  body('tag')
    .optional({ values: 'null' })
    .isString().withMessage('Invalid product tag').bail()
    .trim()
    .isIn([...PRODUCT_TAGS, '']).withMessage('Invalid product tag')
    .customSanitizer((value) => (value === '' ? null : value)),
  boolean(body('isActive').optional()),
  body('hasColors').custom((value, { req }) => {
    if (req.body.hasColors === true && (!Array.isArray(req.body.colors) || req.body.colors.length === 0)) {
      throw new Error('Please add at least one color variant')
    }
    return true
  })
]

const productBodyMiddleware = () => [
  rejectUnknownFields(PRODUCT_FIELDS, { colors: PRODUCT_COLOR_FIELDS }),
  ...productBodyRules(),
  handleValidation
]

export const createProductRequest = productBodyMiddleware()
export const updateProductRequest = [
  param('id').isMongoId().withMessage('Invalid product ID'),
  ...productBodyMiddleware()
]

const PROMO_FIELDS = [
  'code', 'description', 'type', 'value', 'minOrderValue', 'maxDiscount',
  'startsAt', 'expiresAt', 'maxRedemptions', 'perUserLimit', 'isActive', 'categories'
]

export const promoValidateRequest = [
  rejectUnknownFields(['code', 'items'], { items: ['product', 'quantity', 'color'] }),
  text(body('code'), { max: 30 }),
  ...cartItemRules(),
  handleValidation
]

export const promoListRequest = [
  searchRule(),
  ...paginationRules(),
  handleValidation
]

const promoCodeRule = (optional) => {
  const chain = optional ? body('code').optional() : body('code')
  return chain
    .isString().withMessage('Promo code must be a string').bail()
    .trim()
    .toUpperCase()
    .isLength({ min: 3, max: 30 }).withMessage('Promo code must be between 3 and 30 characters').bail()
    .matches(/^[A-Z0-9_-]+$/).withMessage('Promo code can contain letters, numbers, hyphens, and underscores')
}

const promoDateRule = (field, optional) => {
  const chain = optional ? body(field).optional({ values: 'null' }) : body(field).optional({ values: 'null' })
  return chain
    .isString().withMessage('Date must be an ISO 8601 string').bail()
    .isISO8601().withMessage('Date must be an ISO 8601 string')
}

const promoCategoryRules = () => [
  body('categories').optional({ values: 'null' }).isArray({ max: 50 }).withMessage('Too many promo categories'),
  body('categories.*').isString().bail().trim().isIn(PRODUCT_CATEGORIES).withMessage('Invalid promo category')
]

export const createPromoCodeRequest = [
  rejectUnknownFields(PROMO_FIELDS),
  promoCodeRule(false),
  text(body('description'), { min: 0, max: 200, optional: true, nullish: true }),
  body('type').optional().isString().bail().isIn(PROMO_TYPES).withMessage('Invalid promo type'),
  number(body('value'), { gt: 0 }),
  number(body('minOrderValue'), { min: 0, optional: true, nullish: true }),
  number(body('maxDiscount'), { min: 0, optional: true, nullish: true }),
  promoDateRule('startsAt', true),
  promoDateRule('expiresAt', true),
  integer(body('maxRedemptions'), { min: 1, max: MAX_MONEY, optional: true, nullish: true }),
  integer(body('perUserLimit'), { min: 1, max: 1000, optional: true, nullish: true }),
  boolean(body('isActive').optional()),
  ...promoCategoryRules(),
  handleValidation
]

export const updatePromoCodeRequest = [
  rejectUnknownFields(PROMO_FIELDS),
  param('id').isMongoId().withMessage('Invalid promo code ID'),
  promoCodeRule(true),
  text(body('description'), { min: 0, max: 200, optional: true, nullish: true }),
  body('type').optional().isString().bail().isIn(PROMO_TYPES).withMessage('Invalid promo type'),
  number(body('value'), { gt: 0, optional: true }),
  number(body('minOrderValue'), { min: 0, optional: true, nullish: true }),
  number(body('maxDiscount'), { min: 0, optional: true, nullish: true }),
  promoDateRule('startsAt', true),
  promoDateRule('expiresAt', true),
  integer(body('maxRedemptions'), { min: 1, max: MAX_MONEY, optional: true, nullish: true }),
  integer(body('perUserLimit'), { min: 1, max: 1000, optional: true, nullish: true }),
  body('isActive').optional().custom((value) => {
    if (typeof value !== 'boolean') throw new Error('Must be true or false')
    return true
  }),
  ...promoCategoryRules(),
  handleValidation
]

export const promoIdRequest = [
  param('id').isMongoId().withMessage('Invalid promo code ID'),
  handleValidation
]
