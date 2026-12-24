import express from 'express'
import {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductsByCategory,
  getFeaturedProducts,
  getAllProductsAdmin,
  getCategories
} from '../controllers/productController.js'
import { protect, admin, manager } from '../middleware/auth.js'
import {
  productAdminListRequest,
  productCategoriesRequest,
  productListRequest,
  featuredProductsRequest,
  productCategoryRequest,
  productIdRequest,
  createProductRequest,
  updateProductRequest
} from '../validation/schemas.js'

const router = express.Router()

// Admin routes (must be before /:id)
router.get('/all', protect, manager, productAdminListRequest, getAllProductsAdmin)

// Public routes
router.get('/categories', productCategoriesRequest, getCategories)
router.get('/', productListRequest, getProducts)
router.get('/featured', featuredProductsRequest, getFeaturedProducts)
router.get('/category/:category', productCategoryRequest, getProductsByCategory)
router.get('/:id', productIdRequest, getProduct)

// Admin routes
router.post('/', protect, admin, createProductRequest, createProduct)
router.put('/:id', protect, admin, updateProductRequest, updateProduct)
router.delete('/:id', protect, admin, productIdRequest, deleteProduct)

export default router