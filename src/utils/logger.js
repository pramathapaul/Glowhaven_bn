const MAX_EVENT_LENGTH = 80
const MAX_META_LENGTH = 80

const cleanText = (value, maxLength = MAX_META_LENGTH) => {
  if (typeof value !== 'string') return undefined
  const cleaned = value.trim()
  if (!cleaned) return undefined
  return cleaned.slice(0, maxLength)
}

const cleanErrorName = (error) => cleanText(error?.name, 60)
const cleanErrorCode = (error) => {
  const code = error?.code
  if (typeof code !== 'string' && typeof code !== 'number') return undefined
  const cleaned = String(code).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30)
  return cleaned || undefined
}

export const createLogger = (sink = console) => {
  const write = (level, event, meta = {}) => {
    const record = {
      level,
      event: cleanText(event, MAX_EVENT_LENGTH) || 'event',
      timestamp: new Date().toISOString()
    }

    const method = cleanText(meta.method, 10)
    if (method) record.method = method.toUpperCase()

    const route = cleanText(meta.route, 120)
    if (route) record.route = route

    const requestId = cleanText(meta.requestId, 64)
    if (requestId) record.requestId = requestId

    if (Number.isInteger(meta.status) && meta.status >= 100 && meta.status <= 599) {
      record.status = meta.status
    }

    const errorName = cleanErrorName(meta.error)
    if (errorName) record.errorName = errorName

    const errorCode = cleanErrorCode(meta.error)
    if (errorCode) record.errorCode = errorCode

    const writer = typeof sink[level] === 'function' ? sink[level].bind(sink) : sink.log?.bind(sink)
    if (writer) writer(JSON.stringify(record))
  }

  return {
    info: (event, meta) => write('info', event, meta),
    warn: (event, meta) => write('warn', event, meta),
    error: (event, meta) => write('error', event, meta)
  }
}

const logger = createLogger()
export default logger
