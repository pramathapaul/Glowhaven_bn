import crypto from 'node:crypto'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { getEnv } from './config/env.js'
import connectDB from './config/database.js'
import { isAllowedOrigin } from './utils/origins.js'
import { csrfProtection } from './middleware/csrf.js'
import productRoutes from './routes/products.js'
import orderRoutes from './routes/orders.js'
import userRoutes from './routes/users.js'
import authRoutes from './routes/auth.js'
import promoRoutes from './routes/promoCodes.js'
import { errorHandler } from './middleware/errorHandler.js'

const env = getEnv()
const app = express()

connectDB()

app.disable('x-powered-by')

app.use((req, res, next) => {
  req.id = crypto.randomUUID()
  res.set('X-Request-Id', req.id)
  next()
})

app.use(helmet({
  hsts: env.IS_PRODUCTION
    ? { maxAge: 31536000, includeSubDomains: true }
    : false
}))

if (env.TRUST_PROXY_HOPS > 0) {
  app.set('trust proxy', env.TRUST_PROXY_HOPS)
}

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || isAllowedOrigin(origin, env)) {
      return callback(null, true)
    }
    return callback(null, false)
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  exposedHeaders: ['Retry-After']
}))

app.use(express.json({ limit: '1mb', strict: true }))
app.use(express.urlencoded({ extended: true, limit: '100kb', parameterLimit: 100 }))
app.use(csrfProtection)

app.use('/api/products', productRoutes)
app.use('/api/orders', orderRoutes)
app.use('/api/users', userRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/promo-codes', promoRoutes)

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Glow Haven API is running',
    timestamp: new Date().toISOString()
  })
})

app.use(errorHandler)

export default app
