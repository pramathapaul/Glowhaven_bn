export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100
export const MAX_PAGE_NUMBER = 100000

const readInteger = (value, fallback) => {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'number') return Number.isInteger(value) ? value : Number.NaN
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return Number.NaN
  return Number(value.trim())
}

export const parsePagination = (query = {}, options = {}) => {
  const defaultLimit = options.defaultLimit ?? DEFAULT_PAGE_SIZE
  const maxLimit = options.maxLimit ?? MAX_PAGE_SIZE
  const page = readInteger(query.page, 1)
  const limit = readInteger(query.limit, defaultLimit)

  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE_NUMBER) {
    return { ok: false, message: `Page must be an integer between 1 and ${MAX_PAGE_NUMBER}` }
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    return { ok: false, message: `Limit must be an integer between 1 and ${maxLimit}` }
  }

  return {
    ok: true,
    page,
    limit,
    skip: (page - 1) * limit
  }
}

export const buildPaginationMeta = ({ page, limit, total }) => {
  const safeTotal = Number.isInteger(total) && total > 0 ? total : 0
  const pages = Math.ceil(safeTotal / limit)
  return {
    page,
    limit,
    total: safeTotal,
    pages,
    hasNext: page < pages,
    hasPrevious: page > 1
  }
}
