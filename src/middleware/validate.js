import fs from 'node:fs'
import { validationResult } from 'express-validator'

const cleanupUploadedFile = (req) => {
  if (!req.file?.path) return
  try {
    fs.unlinkSync(req.file.path)
  } catch {
    req.file = undefined
  }
}

const sendValidationError = (res, errors) => res.status(400).json({
  success: false,
  message: 'Invalid request data',
  errors
})

export const handleValidation = (req, res, next) => {
  const result = validationResult(req)
  if (result.isEmpty()) return next()

  cleanupUploadedFile(req)
  const errors = result.array({ onlyFirstError: true }).map((error) => ({
    field: typeof error.path === 'string' && error.path ? error.path : 'request',
    message: typeof error.msg === 'string' ? error.msg : 'Invalid value'
  }))
  return sendValidationError(res, errors)
}

const findNestedUnknownFields = (value, allowed, prefix, errors) => {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        findNestedUnknownFields(entry, allowed, `${prefix}[${index}]`, errors)
      }
    })
    return
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      errors.push({ field: `${prefix}.${key}`, message: 'Unknown field' })
    }
  }
}

export const rejectUnknownFields = (allowedFields, nestedFields = {}) => (req, res, next) => {
  const body = req.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) return next()

  const errors = []
  for (const key of Object.keys(body)) {
    if (!allowedFields.includes(key)) {
      errors.push({ field: key, message: 'Unknown field' })
      continue
    }
    if (nestedFields[key] && body[key]) {
      findNestedUnknownFields(body[key], nestedFields[key], key, errors)
    }
  }

  if (errors.length > 0) {
    cleanupUploadedFile(req)
    return sendValidationError(res, errors)
  }
  return next()
}
