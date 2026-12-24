export const MAX_FAILED_LOGIN_ATTEMPTS = 5
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000

export function isAccountLocked(user, now = Date.now()) {
  if (!user?.lockUntil) {
    return false
  }
  return new Date(user.lockUntil).getTime() > now
}

export function getLockoutRetryAfterSeconds(user, now = Date.now()) {
  if (!isAccountLocked(user, now)) {
    return 0
  }
  return Math.max(1, Math.ceil((new Date(user.lockUntil).getTime() - now) / 1000))
}

export function nextFailedLoginState(user, now = Date.now()) {
  const attempts = (Number(user?.failedLoginAttempts) || 0) + 1
  if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    return {
      failedLoginAttempts: 0,
      lockUntil: new Date(now + LOCKOUT_DURATION_MS),
      locked: true
    }
  }

  return {
    failedLoginAttempts: attempts,
    lockUntil: null,
    locked: false
  }
}

export function clearFailedLoginState() {
  return {
    failedLoginAttempts: 0,
    lockUntil: null
  }
}
