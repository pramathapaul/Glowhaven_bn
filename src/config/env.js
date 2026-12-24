import dotenv from 'dotenv'

dotenv.config()

const ALLOWED_NODE_ENVS = ['development', 'test', 'production']
const PLACEHOLDER_SECRET_PATTERN = /change[-_ ]?me|secret[-_ ]?key|your[-_ ]|placeholder|example|replace|test[-_ ]?secret/i

function requireValue(raw, key) {
  const value = typeof raw[key] === 'string' ? raw[key].trim() : ''
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`)
  }
  return value
}

function validateStrongSecret(value, key) {
  const uniqueCharacters = new Set(value).size
  if (value.length < 32 || uniqueCharacters < 10 || PLACEHOLDER_SECRET_PATTERN.test(value)) {
    throw new Error(`${key} must be a strong random value of at least 32 characters`)
  }
}

function validateHttpUrl(value, key, { production, requireHttps, allowedPath } = {}) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${key} must be a valid absolute URL`)
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`${key} must use http or https`)
  }
  if (requireHttps && production && url.protocol !== 'https:') {
    throw new Error(`${key} must use https in production`)
  }
  if (url.username || url.password) {
    throw new Error(`${key} must not contain embedded credentials`)
  }
  if (allowedPath && url.pathname !== allowedPath) {
    throw new Error(`${key} must use the path ${allowedPath}`)
  }
  return url
}

export function validateEnv(raw = process.env) {
  const nodeEnv = (raw.NODE_ENV || 'development').trim()
  if (!ALLOWED_NODE_ENVS.includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production')
  }

  const production = nodeEnv === 'production'
  const port = Number.parseInt(raw.PORT || '5000', 10)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535')
  }

  const mongodbUri = requireValue(raw, 'MONGODB_URI')
  if (!/^mongodb(\+srv)?:\/\//.test(mongodbUri)) {
    throw new Error('MONGODB_URI must be a MongoDB connection string')
  }

  const jwtSecret = requireValue(raw, 'JWT_SECRET')
  validateStrongSecret(jwtSecret, 'JWT_SECRET')

  const oauthStateSecret = requireValue(raw, 'OAUTH_STATE_SECRET')
  validateStrongSecret(oauthStateSecret, 'OAUTH_STATE_SECRET')
  if (jwtSecret === oauthStateSecret) {
    throw new Error('JWT_SECRET and OAUTH_STATE_SECRET must be different values')
  }

  const googleClientId = requireValue(raw, 'GOOGLE_CLIENT_ID')
  const googleClientSecret = requireValue(raw, 'GOOGLE_CLIENT_SECRET')

  const frontendUrl = validateHttpUrl(requireValue(raw, 'FRONTEND_URL'), 'FRONTEND_URL', {
    production,
    requireHttps: true
  })
  if (frontendUrl.pathname !== '/' || frontendUrl.search || frontendUrl.hash) {
    throw new Error('FRONTEND_URL must be an origin without a path, query, or hash')
  }

  const googleCallbackUrl = validateHttpUrl(requireValue(raw, 'GOOGLE_CALLBACK_URL'), 'GOOGLE_CALLBACK_URL', {
    production,
    requireHttps: true,
    allowedPath: '/api/auth/google/callback'
  })
  if (googleCallbackUrl.search || googleCallbackUrl.hash) {
    throw new Error('GOOGLE_CALLBACK_URL must not include a query or hash')
  }

  const defaultProxyHops = production ? '1' : '0'
  const trustProxyHops = Number.parseInt(raw.TRUST_PROXY_HOPS ?? defaultProxyHops, 10)
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 10) {
    throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 10')
  }

  return Object.freeze({
    NODE_ENV: nodeEnv,
    IS_PRODUCTION: production,
    PORT: port,
    MONGODB_URI: mongodbUri,
    JWT_SECRET: jwtSecret,
    OAUTH_STATE_SECRET: oauthStateSecret,
    GOOGLE_CLIENT_ID: googleClientId,
    GOOGLE_CLIENT_SECRET: googleClientSecret,
    GOOGLE_CALLBACK_URL: googleCallbackUrl.toString(),
    FRONTEND_URL: frontendUrl.origin,
    TRUST_PROXY_HOPS: trustProxyHops
  })
}

let cachedEnv = null

export function getEnv() {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env)
  }
  return cachedEnv
}

export function resetEnvCache() {
  cachedEnv = null
}

export default getEnv
