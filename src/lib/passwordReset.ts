/**
 * «Ξέχασα κωδικό» (22/12/2026). Pure helpers, no imports, so `npm test` can load
 * this file directly with Node's type stripping.
 *
 * The token itself is Supabase Auth's: random, stored hashed, single use, valid
 * for the project's e-mail OTP expiry (60 minutes) and rate limited per address.
 * The app only asks for the e-mail and, after the link, sets the new password.
 */

export const MIN_PASSWORD_LENGTH = 10

/** Where the e-mail link lands. Must be in Supabase Auth → URL Configuration → Redirect URLs. */
export const RESET_PATH = '/auth/reset'

/** How long a recovery session may set a password (the link's own lifetime). */
export const RECOVERY_TTL_MS = 60 * 60 * 1000

/** Seconds the «Στείλε μου σύνδεσμο» button stays disabled after a request. */
export const RESEND_COOLDOWN_S = 60

/**
 * The link in the e-mail always points at the one production address
 * (VITE_SITE_URL, e.g. https://delivr-ten.vercel.app) when it is set, so the
 * Supabase allow-list holds exactly that URL + /auth/reset and never a
 * *.vercel.app wildcard. Without it (local dev) the current origin is used.
 */
export function resetRedirectUrl(siteUrl: string | undefined | null, origin: string): string {
  const base = (siteUrl ?? '').trim() || origin
  return `${base.replace(/\/+$/, '')}${RESET_PATH}`
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export type PasswordProblem = 'short' | 'mismatch' | null

export function checkNewPassword(password: string, confirm: string): PasswordProblem {
  if (password.length < MIN_PASSWORD_LENGTH) return 'short'
  if (password !== confirm) return 'mismatch'
  return null
}

/**
 * What the «Ξέχασα κωδικό» form shows after asking Supabase for a link.
 * Only a request that never reached the server (status 0, offline) is reported
 * as a failure. Every answer from the server, including «rate limited» and
 * «could not send», gets the same neutral message: those only happen for
 * addresses that have an account, so a different text would reveal who does.
 */
export function forgotOutcome(error: { status?: number } | null | undefined): 'sent' | 'offline' {
  if (error && (error.status === 0 || error.status === undefined)) return 'offline'
  return 'sent'
}

/**
 * Supabase sends an expired or already used link back with the reason in the
 * fragment (implicit flow) or the query string: #error=access_denied&error_code=otp_expired…
 */
export function recoveryLinkError(hash: string, search: string): 'expired' | 'invalid' | null {
  const read = (s: string) => new URLSearchParams(s.replace(/^[#?]/, ''))
  for (const params of [read(hash), read(search)]) {
    const code = params.get('error_code')
    const err = params.get('error')
    if (!code && !err) continue
    return code === 'otp_expired' ? 'expired' : 'invalid'
  }
  return null
}

/** Is a recovery marked at `markedAt` (ms) still usable at `now`? */
export function recoveryStillValid(markedAt: number | null, now: number): boolean {
  return markedAt !== null && Number.isFinite(markedAt) && now - markedAt >= 0 && now - markedAt < RECOVERY_TTL_MS
}

export type RecoveryMark = { at: number; uid: string }

export function parseRecoveryMark(raw: string | null): RecoveryMark | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw)
    if (v && typeof v.at === 'number' && typeof v.uid === 'string' && v.uid) return { at: v.at, uid: v.uid }
  } catch { /* not ours */ }
  return null
}

/** The mark counts only for the same account, within the link's 60 minutes. */
export function recoveryMatches(mark: RecoveryMark | null, userId: string | null | undefined, now: number): boolean {
  return !!mark && !!userId && mark.uid === userId && recoveryStillValid(mark.at, now)
}

/** After a new password: each role goes to its own dashboard. */
export function dashboardFor(role: string | null | undefined): string {
  switch (role) {
    case 'admin': return '/admin'
    case 'driver': return '/driver'
    case 'customer': return '/'
    default: return '/merchant'
  }
}
