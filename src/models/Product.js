import mongoose from 'mongoose'

export const COSMETIC_CATEGORIES = [
  'Serums', 'Moisturizers', 'Cleansers', 'Masks', 'Toners', 'Eye Care',
  'Sun Care', 'Lipsticks', 'Nail Polish', 'Makeup', 'Accessories', 'Fragrance', 'Body Wash'
]

export const GARMENT_CATEGORIES = [
  'Sarees', 'Lehengas', 'Kurtis', 'Suits', 'Dresses', 'Gowns',
  'Co-ord Sets', 'Menswear', 'Dupattas'
]

export const PRODUCT_CATEGORIES = [...COSMETIC_CATEGORIES, ...GARMENT_CATEGORIES]

export const DEPARTMENTS = ['cosmetics', 'atelier']

export const CATEGORIES_BY_DEPARTMENT = {
  cosmetics: COSMETIC_CATEGORIES,
  atelier: GARMENT_CATEGORIES
}

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters']
  },
  department: {
    type: String,
    enum: {
      values: DEPARTMENTS,
      message: 'Department must be cosmetics or atelier'
    },
    default: 'cosmetics',
    lowercase: true,
    trim: true
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    enum: PRODUCT_CATEGORIES,
    trim: true
  },
  subcategory: {
    type: String,
    trim: true,
    default: ''
  },
  sku: {
    type: String,
    required: [true, 'SKU is required'],
    trim: true,
    unique: true,
    sparse: true
  },
  mrp: {
    type: Number,
    required: [true, 'MRP is required'],
    min: [0, 'MRP cannot be negative']
  },
  price: {
    type: Number,
    required: [true, 'Selling price is required'],
    min: [0, 'Price cannot be negative'],
    validate: {
      validator: function(value) {
        // In update validators (findByIdAndUpdate), `this` is the query and
        // mrp is unknown — skip and let the controller validate instead.
        if (this.mrp === undefined || this.mrp === null) return true
        return value <= this.mrp
      },
      message: 'Selling price cannot be greater than MRP'
    }
  },
  desc: {
    type: String,
    required: [true, 'Description is required'],
    maxlength: [200, 'Description cannot exceed 200 characters'],
    trim: true
  },
  details: {
    type: String,
    required: [true, 'Product details are required'],
    trim: true
  },
  // Main image (primary)
  img: {
    type: String,
    required: [true, 'Product image is required']
  },
  // Additional images (gallery)
  images: {
    type: [String],
    default: []
  },
  hasColors: {
    type: Boolean,
    default: false
  },
  colors: [{
    colorId: {
      type: String,
      trim: true,
      default: ''
    },
    name: {
      type: String,
      required: function() { return this.hasColors }
    },
    hex: {
      type: String,
      required: function() { return this.hasColors },
      match: [/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, 'Please enter a valid hex color code']
    },
    img: {
      type: String,
      required: function() { return this.hasColors }
    },
    mrp: {
      type: Number,
      required: function() { return this.hasColors },
      min: [0, 'MRP cannot be negative']
    },
    price: {
      type: Number,
      required: function() { return this.hasColors },
      min: [0, 'Price cannot be negative'],
      validate: {
        validator: function(value) {
          return value <= this.mrp
        },
        message: 'Selling price cannot be greater than MRP'
      }
    },
    stock: {
      type: Number,
      required: function() { return this.hasColors },
      default: 0,
      min: [0, 'Stock cannot be negative']
    },
    sku: {
      type: String,
      default: ''
    }
  }],
  stock: {
    type: Number,
    default: 0,
    min: [0, 'Stock cannot be negative']
  },
  tag: {
    type: String,
    enum: ['NEW IN', 'BEST SELLER', 'VEGAN', 'LIMITED EDITION', 'SALE', null],
    default: null
  },
  rating: {
    type: Number,
    default: 0,
    min: [0, 'Rating cannot be below 0'],
    max: [5, 'Rating cannot exceed 5']
  },
  reviews: {
    type: Number,
    default: 0,
    min: [0, 'Reviews cannot be negative']
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
})

// Ensure the category belongs to the selected department
productSchema.pre('validate', function() {
  const department = this.department === 'atelier' ? 'atelier' : 'cosmetics'
  const allowed = CATEGORIES_BY_DEPARTMENT[department] || []
  if (this.category && !allowed.includes(this.category)) {
    const label = department === 'atelier' ? 'Atelier' : 'Cosmetics'
    throw new Error(`Category "${this.category}" is not available in the ${label} department`)
  }

  if (this.hasColors && Array.isArray(this.colors) && this.colors.length > 0) {
    const seenColorIds = new Set()
    for (const color of this.colors) {
      const colorId = String(color.colorId || '').trim()
      if (!colorId) {
        throw new Error('Each color variant must have a unique Color ID')
      }
      color.colorId = colorId
      const key = colorId.toLowerCase()
      if (seenColorIds.has(key)) {
        throw new Error(`Duplicate color ID "${colorId}". Each color variant must have a different ID`)
      }
      seenColorIds.add(key)
    }
  }
})

// Virtual field for discount percentage
productSchema.virtual('discountPercent').get(function() {
  if (!this.mrp || !this.price || this.mrp === 0) return 0
  return Math.round(((this.mrp - this.price) / this.mrp) * 100)
})

// Index for search
productSchema.index({ name: 'text', desc: 'text', category: 'text' })
productSchema.index({ department: 1, category: 1, isActive: 1 })

const Product = mongoose.model('Product', productSchema)

export default Product