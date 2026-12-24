import dotenv from 'dotenv'

dotenv.config()

import mongoose from 'mongoose'
import connectDB from './database.js'
import Product from '../models/Product.js'
import { cosmeticProducts } from './productsData.js'

const MANAGED_PREFIXES = [
  'GH-SERUM-', 'GH-MOIST-', 'GH-CLEAN-', 'GH-MASK-', 'GH-TONER-', 'GH-EYE-',
  'GH-SUN-', 'GH-LIP-', 'GH-NAIL-', 'GH-MAKEUP-', 'GH-ACC-', 'GH-FRAG-', 'GH-BODY-'
]

const prepareProduct = (product) => ({
  ...product,
  department: 'cosmetics',
  hasColors: false,
  colors: []
})

const seedCosmetics = async () => {
  try {
    await connectDB()

    const currentSkus = cosmeticProducts.map((product) => product.sku)
    const managed = await Product.find({
      department: { $ne: 'atelier' },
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

    for (const product of cosmeticProducts) {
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

    const total = await Product.countDocuments({ department: { $ne: 'atelier' } })
    const breakdown = await Product.aggregate([
      { $match: { department: { $ne: 'atelier' } } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ])

    console.log(`Cosmetics seeded: ${created} created, ${updated} updated, ${staleSkus.length} removed`)
    console.log(`Cosmetics total active products in DB: ${total}`)
    console.table(breakdown.map(({ _id, count }) => ({ category: _id, count })))
  } catch (error) {
    console.error('Cosmetics seed failed:', error.message)
    process.exitCode = 1
  }
  try {
    await mongoose.disconnect()
  } catch {
    process.exitCode = 1
  }
}

seedCosmetics()
