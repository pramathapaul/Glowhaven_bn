export const MAX_SEARCH_LENGTH = 80

export const normalizeSearchTerm = (value, { maxLength = MAX_SEARCH_LENGTH } = {}) => {
  if (value === undefined || value === null) return { ok: true, value: '' }
  if (typeof value !== 'string') {
    return { ok: false, message: 'Search must be a string' }
  }

  const trimmed = value.trim()
  if (trimmed.length > maxLength) {
    return { ok: false, message: `Search cannot exceed ${maxLength} characters` }
  }

  return { ok: true, value: trimmed }
}

export const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const buildLiteralRegex = (value, { caseInsensitive = true } = {}) => (
  new RegExp(escapeRegex(value), caseInsensitive ? 'i' : undefined)
)
