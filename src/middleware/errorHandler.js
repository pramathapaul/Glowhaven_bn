import logger from '../utils/logger.js'

const duplicateField = (err) => {
  const keys = err?.keyPattern && typeof err.keyPattern === 'object'
    ? Object.keys(err.keyPattern)
    : []
  const candidate = keys[0] || 'field'
  return /^[A-Za-z0-9_.-]{1,60}$/.test(candidate) ? candidate : 'field'
}

const validationErrors = (err) => Object.entries(err.errors || {}).map(([path, detail]) => ({
  field: path,
  message: typeof detail?.message === 'string' ? detail.message : 'Invalid value'
}))

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err)

  let status = 500
  let message = 'Server Error'
  let errors

  if (err?.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    message = err.code === 'LIMIT_FILE_SIZE'
      ? 'File too large. Maximum size is 5MB.'
      : 'Invalid file upload'
  } else if (err?.type === 'entity.too.large') {
    status = 413
    message = 'Request payload is too large'
  } else if (err?.type === 'entity.parse.failed') {
    status = 400
    message = 'Invalid JSON payload'
  } else if (err?.code === 11000) {
    status = 400
    message = `Duplicate value for ${duplicateField(err)}`
  } else if (err?.name === 'ValidationError') {
    status = 400
    message = 'Invalid request data'
    errors = validationErrors(err)
  } else if (err?.name === 'CastError') {
    status = 400
    const field = typeof err.path === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(err.path)
      ? err.path
      : 'value'
    message = `Invalid ${field}`
  } else if (err?.name === 'JsonWebTokenError') {
    status = 401
    message = 'Invalid token'
  } else if (err?.name === 'TokenExpiredError') {
    status = 401
    message = 'Token expired'
  } else if (Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 500) {
    status = err.statusCode
    message = err.expose === true && typeof err.message === 'string'
      ? err.message
      : 'Invalid request'
  }

  logger.error('request_failed', {
    requestId: req.id,
    method: req.method,
    route: req.route?.path || 'unmatched',
    status,
    error: err
  })

  const payload = { success: false, message }
  if (errors?.length) payload.errors = errors
  return res.status(status).json(payload)
}
