import { getEnv } from '../config/env.js'

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://localhost:4173'
]

export function getAllowedOrigins(env = getEnv()) {
  const allowed = new Set([new URL(env.FRONTEND_URL).origin])
  if (!env.IS_PRODUCTION) {
    for (const origin of DEV_ORIGINS) {
      allowed.add(origin)
    }
  }
  return [...allowed]
}

export function isAllowedOrigin(value, env = getEnv()) {
  if (!value || typeof value !== 'string') {
    return false
  }

  let origin
  try {
    origin = new URL(value).origin
  } catch {
    return false
  }

  return getAllowedOrigins(env).includes(origin)
}
