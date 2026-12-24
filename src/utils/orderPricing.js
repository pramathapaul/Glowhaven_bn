import mongoose from 'mongoose'

export const MAX_ORDER_LINES = 100
export const FREE_SHIPPING_THRESHOLD = 1000
export const STANDARD_SHIPPING_COST = 50

export const roundMoney = (value) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 0
  return Math.round((numeric + Number.EPSILON) * 100) / 100
}

export const validateOrderItemsInput = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, message: 'No items in order' }
  }

  if (items.length > MAX_ORDER_LINES) {
    return { ok: false, message: `Order cannot contain more than ${MAX_ORDER_LINES} items` }
  }

  const parsed = []
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, message: 'Invalid item in order' }
    }

    if (typeof item.product !== 'string' || !mongoose.isValidObjectId(item.product)) {
      return { ok: false, message: 'Invalid product in order' }
    }

    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      return { ok: false, message: 'Quantity must be a positive whole number' }
    }

    parsed.push({
      productId: item.product,
      quantity: item.quantity,
      color: item.color
    })
  }

  return { ok: true, items: parsed }
}

const normalizeColorText = (value) => String(value || '').trim().toLowerCase()

const readRequestedColor = (color) => {
  if (!color || typeof color !== 'object' || Array.isArray(color)) {
    return { colorId: '', name: '', hex: '' }
  }

  return {
    colorId: normalizeColorText(color.colorId || color.id),
    name: normalizeColorText(color.name),
    hex: normalizeColorText(color.hex)
  }
}

const findSelectedColor = (product, requested) => {
  if (requested.colorId) {
    const byId = product.colors.find((color) => (
      normalizeColorText(color.colorId) === requested.colorId ||
      normalizeColorText(color._id) === requested.colorId
    ))
    if (byId) return byId
  }

  return product.colors.find((color) => (
    normalizeColorText(color.name) === requested.name &&
    normalizeColorText(color.hex) === requested.hex
  ))
}

export const resolveOrderItems = (parsedItems, products) => {
  const productsById = new Map((products || []).map((product) => [String(product._id), product]))
  const resolved = []
  const seenKeys = new Set()

  for (const item of parsedItems) {
    const product = productsById.get(String(item.productId))
    if (!product) {
      return { ok: false, status: 404, message: 'Product not found' }
    }

    if (product.isActive !== true) {
      return { ok: false, status: 400, message: `${product.name} is no longer available` }
    }

    const hasVariantColors = product.hasColors && Array.isArray(product.colors) && product.colors.length > 0
    let selectedColor = null

    if (hasVariantColors) {
      const requested = readRequestedColor(item.color)
      if (!requested.colorId && !requested.name && !requested.hex) {
        return { ok: false, status: 400, message: `Please select a color for ${product.name}` }
      }

      selectedColor = findSelectedColor(product, requested)
      if (!selectedColor) {
        return { ok: false, status: 400, message: `Selected color is not available for ${product.name}` }
      }
    }

    const rawPrice = Number(selectedColor ? (selectedColor.price ?? product.price) : product.price)
    if (!Number.isFinite(rawPrice) || rawPrice < 0) {
      return { ok: false, status: 400, message: `Price is unavailable for ${product.name}` }
    }
    const unitPrice = roundMoney(rawPrice)

    const rawStock = Number(selectedColor ? selectedColor.stock : product.stock)
    const availableStock = Number.isFinite(rawStock) && rawStock > 0 ? rawStock : 0

    const colorKey = selectedColor
      ? normalizeColorText(selectedColor.colorId || selectedColor._id)
      : 'base'
    const lineKey = `${String(product._id)}:${colorKey}`

    if (seenKeys.has(lineKey)) {
      return {
        ok: false,
        status: 400,
        message: selectedColor
          ? `Duplicate order line for ${product.name} (${selectedColor.name} ${selectedColor.hex})`
          : `Duplicate order line for ${product.name}`
      }
    }
    seenKeys.add(lineKey)

    resolved.push({
      product,
      selectedColor,
      unitPrice,
      availableStock,
      quantity: item.quantity
    })
  }

  for (const entry of resolved) {
    if (entry.quantity > entry.availableStock) {
      const { product, selectedColor, availableStock } = entry
      return {
        ok: false,
        status: 400,
        message: selectedColor
          ? `Insufficient stock for ${product.name} (${selectedColor.name} ${selectedColor.hex}). Available: ${availableStock}`
          : `Insufficient stock for ${product.name}. Available: ${availableStock}`
      }
    }
  }

  const orderItems = []
  const promoCart = []
  let subtotal = 0

  for (const entry of resolved) {
    const { product, selectedColor, unitPrice, quantity } = entry
    const orderItem = {
      product: String(product._id),
      name: product.name,
      price: unitPrice,
      quantity,
      img: selectedColor ? (selectedColor.img || product.img) : product.img
    }

    if (selectedColor) {
      orderItem.color = {
        colorId: selectedColor.colorId || (selectedColor._id ? String(selectedColor._id) : ''),
        name: selectedColor.name,
        hex: selectedColor.hex,
        img: selectedColor.img || product.img
      }
    }

    orderItems.push(orderItem)
    promoCart.push({
      price: unitPrice,
      quantity,
      category: product.category
    })
    subtotal = roundMoney(subtotal + roundMoney(unitPrice * quantity))
  }

  return { ok: true, orderItems, promoCart, subtotal }
}

export const calculateOrderTotals = ({ subtotal = 0, discount = 0 } = {}) => {
  const normalizedSubtotal = Number(subtotal)
  const safeSubtotal = roundMoney(Number.isFinite(normalizedSubtotal) ? Math.max(0, normalizedSubtotal) : 0)

  const normalizedDiscount = Number(discount)
  const safeDiscount = Number.isFinite(normalizedDiscount) ? Math.max(0, normalizedDiscount) : 0
  const promoDiscount = roundMoney(Math.min(safeDiscount, safeSubtotal))
  const discountedSubtotal = roundMoney(Math.max(0, safeSubtotal - promoDiscount))

  const shippingCost = discountedSubtotal > FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_COST
  const tax = 0
  const total = roundMoney(discountedSubtotal + shippingCost + tax)

  return {
    subtotal: safeSubtotal,
    promoDiscount,
    discountedSubtotal,
    shippingCost,
    tax,
    total
  }
}
