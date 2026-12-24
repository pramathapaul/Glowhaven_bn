import dotenv from 'dotenv'

dotenv.config()

import mongoose from 'mongoose'
import connectDB from './database.js'
import Product from '../models/Product.js'
import { garmentProducts } from './garmentsData.js'

const MANAGED_PREFIXES = ['GH-SAREE-', 'GH-KURTI-', 'GH-MENS-']

const prepareProduct = (product) => {
  if (!product.hasColors) {
    return { ...product, colors: [], hasColors: false }
  }

  const colors = (product.colors || []).map((color) => ({
    ...color,
    colorId: String(color.colorId || '').trim(),
    mrp: product.mrp,
    price: product.price,
    stock: parseInt(color.stock, 10) || 0
  }))

  return {
    ...product,
    colors,
    stock: colors.reduce((sum, color) => sum + color.stock, 0)
  }
}

const seedGarments = async () => {
  try {
    await connectDB()

    const currentSkus = garmentProducts.map((product) => product.sku)
    const managed = await Product.find({
      department: 'atelier',
      $or: MANAGED_PREFIXES.map((prefix) => ({ sku: new RegExp(`^${prefix}`) }))
    }).select('sku')

    const staleSkus = managed
      .map((product) => product.sku)
      .filter((sku) => !currentSkus.includes(sku))

    if (staleSkus.length > 0) {
      await Product.deleteMany({ sku: { $in: staleSkus } })
    }

    let created = 0
    let updated = 0

    for (const product of garmentProducts) {
      const data = prepareProduct(product)
      const existing = await Product.findOne({ sku: data.sku })
      if (existing) {
        existing.set(data)
        await existing.save()
        updated += 1
      } else {
        await Product.create(data)
        created += 1
      }
    }

    const total = await Product.countDocuments({ department: 'atelier' })
    const breakdown = await Product.aggregate([
      { $match: { department: 'atelier' } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ])

    console.log(`Garments seeded: ${created} created, ${updated} updated, ${staleSkus.length} removed`)
    console.log(`Atelier total active products in DB: ${total}`)
    console.table(breakdown.map(({ _id, count }) => ({ category: _id, count })))
  } catch (error) {
    console.error('Garment seed failed:', error.message)
    process.exitCode = 1
  }
  try {
    await mongoose.disconnect()
  } catch {
    process.exitCode = 1
  }
}

seedGarments()
