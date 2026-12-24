import { rateLimit } from 'express-rate-limit'

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  limit = 20
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message: 'Too many login attempts. Please try again later.'
      })
    }
  })
}

export const loginRateLimiter = createRateLimiter()
