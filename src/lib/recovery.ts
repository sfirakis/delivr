import { parseRecoveryMark, recoveryMatches } from '@/lib/passwordReset'

/**
 * Remembers that this tab arrived from a password-reset e-mail link, and for
 * which account.
 *
 * auth-js reads the link while it starts up and fires PASSWORD_RECOVERY on a
 * timer, often before React has mounted anything. `lib/supabase.ts` subscribes
 * at module load and calls `markRecovery(userId)`, so the event is never missed.
 * The mark lives in sessionStorage (this tab only) for the link's 60 minutes,
 * so a reload of /auth/reset still shows the form. It is bound to the user id
 * and dropped on sign-out, so another account signed in later never inherits it.
 */
const KEY = 'delivr_pw_recovery'
const listeners = new Set<() => void>()
let redirectPending = false

export function markRecovery(userId: string | null | undefined): void {
  if (!userId) return
  try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), uid: userId })) } catch { /* private mode */ }
  redirectPending = true
  listeners.forEach(fn => fn())
}

export function clearRecovery(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* private mode */ }
  redirectPending = false
}

export function isRecoveryActive(userId: string | null | undefined, now = Date.now()): boolean {
  let raw: string | null = null
  try { raw = sessionStorage.getItem(KEY) } catch { /* private mode */ }
  return recoveryMatches(parseRecoveryMark(raw), userId, now)
}

/** True once after a link arrived: the app then opens /auth/reset wherever it landed. */
export function takeRecoveryRedirect(): boolean {
  const pending = redirectPending
  redirectPending = false
  return pending
}

export function onRecovery(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
