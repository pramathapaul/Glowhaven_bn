import Product, { CATEGORIES_BY_DEPARTMENT } from '../models/Product.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'
import { normalizeSearchTerm, buildLiteralRegex } from '../utils/search.js'

const DEPARTMENTS = ['cosmetics', 'atelier']

const DISCOUNT_EXPRESSION = {
  $cond: [
    {
      $and: [
        { $gt: ['$mrp', 0] },
        { $gt: ['$price', 0] }
      ]
    },
    {
      $multiply: [
        { $divide: [{ $subtract: ['$mrp', '$price'] }, '$mrp'] },
        100
      ]
    },
    0
  ]
}

const resolveDepartment = (value) => {
  if (value === undefined || value === null || value === '') {
    return { ok: true, department: 'cosmetics' }
  }
  const department = String(value).trim().toLowerCase()
  if (!DEPARTMENTS.includes(department)) {
    return { ok: false, message: 'Department must be cosmetics or atelier' }
  }
  return { ok: true, department }
}

const applyDepartmentFilter = (filter, value) => {
  const department = String(value || 'cosmetics').trim().toLowerCase()
  if (department === 'all') return
  if (department === 'atelier') {
    filter.department = 'atelier'
  } else {
    filter.department = { $nin: ['atelier'] }
  }
}

const validateCategoryForDepartment = (department, category) => {
  const allowed = CATEGORIES_BY_DEPARTMENT[department] || []
  if (!category || !allowed.includes(category)) {
    const label = department === 'atelier' ? 'Atelier' : 'Cosmetics'
    return `Category "${category || ''}" is not available in the ${label} department`
  }
  return null
}

const withColorIds = (colors) => {
  if (!Array.isArray(colors)) return colors
  return colors.map((color) => ({
    ...color,
    colorId: color.colorId || (color._id ? String(color._id) : '')
  }))
}

const validateColorVariants = (colors) => {
  if (!Array.isArray(colors) || colors.length === 0) {
    return { ok: false, message: 'Please add at least one color variant' }
  }

  const seenIds = new Set()
  const normalized = []

  for (const color of colors) {
    if (!color.name || !color.hex || !color.img) {
      return { ok: false, message: 'Each color must have name, hex code, and image' }
    }

    const colorId = String(color.colorId || '').trim()
    if (!colorId) {
      return { ok: false, message: 'Each color variant must have a unique Color ID' }
    }

    const key = colorId.toLowerCase()
    if (seenIds.has(key)) {
      return { ok: false, message: `Duplicate color ID "${colorId}". Each color variant must have a different ID` }
    }
    seenIds.add(key)
    normalized.push({ ...color, colorId })
  }

  return { ok: true, colors: normalized }
}

const applySearch = (filter, rawSearch) => {
  const normalized = normalizeSearchTerm(rawSearch ?? '')
  if (!normalized.ok) return normalized
  if (!normalized.value) return { ok: true }

  const regex = buildLiteralRegex(normalized.value)
  filter.$or = [
    { name: regex },
    { sku: regex },
    { desc: regex },
    { category: regex },
    { subcategory: regex },
    { details: regex },
    { 'colors.colorId': regex },
    { 'colors.name': regex }
  ]
  return { ok: true }
}

const toProductResponse = (product) => {
  const discountPercent = product.mrp && product.price && product.mrp > 0
    ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
    : 0

  const colors = product.hasColors && Array.isArray(product.colors)
    ? product.colors.map((color) => ({
        ...color,
        discountPercent: color.mrp && color.price && color.mrp > 0
          ? Math.round(((color.mrp - color.price) / color.mrp) * 100)
          : 0
      }))
    : product.colors

  return {
    ...product,
    id: product._id,
    discountPercent,
    colors: withColorIds(colors)
  }
}

const parseRequestPagination = (req) => parsePagination(req.query)

export const getProducts = async (req, res, next) => {
  try {
    const {
      category, subcategory, search, sort,
      minPrice, maxPrice, minDiscount, department
    } = req.query

    const pagination = parseRequestPagination(req)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const filter = { isActive: true }
    applyDepartmentFilter(filter, department)

    if (category && category !== 'All') {
      filter.category = category
    }
    if (subcategory) {
      filter.subcategory = subcategory
    }

    const searchResult = applySearch(filter, search)
    if (!searchResult.ok) {
      return res.status(400).json({ success: false, message: searchResult.message })
    }

    if (minPrice !== undefined && minPrice !== '' || maxPrice !== undefined && maxPrice !== '') {
      filter.price = {}
      if (minPrice !== undefined && minPrice !== '') filter.price.$gte = Number(minPrice)
      if (maxPrice !== undefined && maxPrice !== '') filter.price.$lte = Number(maxPrice)
    }

    const minimumDiscount = Number(minDiscount)
    if (Number.isFinite(minimumDiscount) && minimumDiscount > 0 && minimumDiscount <= 100) {
      filter.$expr = { $gte: [DISCOUNT_EXPRESSION, minimumDiscount] }
    }

    const sortOptions = {
      price_asc: { price: 1, _id: 1 },
      price_desc: { price: -1, _id: -1 },
      rating: { rating: -1, _id: -1 },
      newest: { createdAt: -1, _id: -1 }
    }
    const sortOption = sortOptions[sort] || sortOptions.newest
    const shouldAggregate = sort === 'discount'

    const productsPromise = shouldAggregate
      ? Product.aggregate([
          { $match: filter },
          { $addFields: { _discountSort: DISCOUNT_EXPRESSION } },
          { $sort: { _discountSort: -1, _id: -1 } },
          { $skip: pagination.skip },
          { $limit: pagination.limit },
          { $project: { _discountSort: 0 } }
        ])
      : Product.find(filter)
          .sort(sortOption)
          .skip(pagination.skip)
          .limit(pagination.limit)
          .lean()

    const [products, total] = await Promise.all([
      productsPromise,
      Product.countDocuments(filter)
    ])

    return res.json({
      success: true,
      data: products.map(toProductResponse),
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

export const getAllProductsAdmin = async (req, res, next) => {
  try {
    const pagination = parseRequestPagination(req)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const filter = {}
    const searchResult = applySearch(filter, req.query.search)
    if (!searchResult.ok) {
      return res.status(400).json({ success: false, message: searchResult.message })
    }

    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      Product.countDocuments(filter)
    ])

    return res.json({
      success: true,
      data: products.map(toProductResponse),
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

export const getProduct = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id).lean()
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' })
    }
    return res.json({ success: true, data: toProductResponse(product) })
  } catch (error) {
    return next(error)
  }
}

export const getProductsByCategory = async (req, res, next) => {
  try {
    const pagination = parseRequestPagination(req)
    if (!pagination.ok) {
      return res.status(400).json({ success: false, message: pagination.message })
    }

    const filter = { category: req.params.category, isActive: true }
    applyDepartmentFilter(filter, req.query.department)

    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      Product.countDocuments(filter)
    ])

    return res.json({
      success: true,
      data: products.map(toProductResponse),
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

export const getFeaturedProducts = async (req, res, next) => {
  try {
    const filter = { tag: { $ne: null }, isActive: true }
    applyDepartmentFilter(filter, req.query.department)
    const products = await Product.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(4)
      .lean()

    return res.json({
      success: true,
      data: products.map(toProductResponse)
    })
  } catch (error) {
    return next(error)
  }
}

const normalizeProductPayload = async (productData, existingProduct = null) => {
  const resolvedDepartment = resolveDepartment(
    productData.department !== undefined ? productData.department : existingProduct?.department
  )
  if (!resolvedDepartment.ok) {
    return { ok: false, status: 400, message: resolvedDepartment.message }
  }

  const department = resolvedDepartment.department
  const category = productData.category !== undefined ? productData.category : existingProduct?.category
  const categoryError = validateCategoryForDepartment(department, category)
  if (categoryError) {
    return { ok: false, status: 400, message: categoryError }
  }

  if (productData.price > productData.mrp) {
    return { ok: false, status: 400, message: 'Selling price cannot be greater than MRP' }
  }

  const sku = typeof productData.sku === 'string' ? productData.sku.trim() : ''
  if (!sku) {
    return { ok: false, status: 400, message: 'SKU is required' }
  }

  const duplicateFilter = { sku }
  if (existingProduct) {
    duplicateFilter._id = { $ne: existingProduct._id }
  }
  const duplicateSku = await Product.findOne(duplicateFilter).select('_id').lean()
  if (duplicateSku) {
    return { ok: false, status: 400, message: 'A product with this SKU already exists' }
  }

  const normalized = { ...productData, department, sku }

  if (normalized.hasColors) {
    const colorValidation = validateColorVariants(normalized.colors)
    if (!colorValidation.ok) {
      return { ok: false, status: 400, message: colorValidation.message }
    }

    normalized.colors = colorValidation.colors.map((color) => ({
      colorId: color.colorId,
      name: color.name,
      hex: color.hex,
      img: color.img,
      mrp: normalized.mrp,
      price: normalized.price,
      stock: color.stock ?? 0,
      sku: color.sku ?? ''
    }))
    normalized.stock = normalized.colors.reduce(
      (sum, color) => sum + (Number.parseInt(color.stock, 10) || 0),
      0
    )
  } else if (normalized.hasColors === false || normalized.colors !== undefined) {
    normalized.colors = []
  }

  return { ok: true, productData: normalized }
}

export const createProduct = async (req, res, next) => {
  try {
    const normalized = await normalizeProductPayload(req.body)
    if (!normalized.ok) {
      return res.status(normalized.status).json({ success: false, message: normalized.message })
    }

    const product = await Product.create(normalized.productData)
    return res.status(201).json({
      success: true,
      data: toProductResponse(product.toObject())
    })
  } catch (error) {
    return next(error)
  }
}

export const updateProduct = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id)
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' })
    }

    const normalized = await normalizeProductPayload(req.body, product)
    if (!normalized.ok) {
      return res.status(normalized.status).json({ success: false, message: normalized.message })
    }

    const productData = normalized.productData
    const schemaPaths = Product.schema.paths
    Object.keys(productData).forEach((key) => {
      if (key === 'id' || !(key in schemaPaths)) return
      product.set(key, productData[key])
    })

    await product.save()
    return res.json({
      success: true,
      data: toProductResponse(product.toObject())
    })
  } catch (error) {
    return next(error)
  }
}

export const deleteProduct = async (req, res, next) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id)
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' })
    }
    return res.json({ success: true, message: 'Product deleted successfully' })
  } catch (error) {
    return next(error)
  }
}

export const getCategories = async (req, res, next) => {
  try {
    const filter = { isActive: true }
    applyDepartmentFilter(filter, req.query.department)

    const [categories, subcategories] = await Promise.all([
      Product.distinct('category', filter),
      Product.distinct('subcategory', { ...filter, subcategory: { $ne: '' } })
    ])

    return res.json({
      success: true,
      data: {
        categories: categories.filter(c => c).sort(),
        subcategories: subcategories.filter(s => s).sort()
      }
    })
  } catch (error) {
    return next(error)
  }
}
