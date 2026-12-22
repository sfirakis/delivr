import { recoveryStillValid } from '@/lib/passwordReset'

/**
 * Remembers that this tab arrived from a password-reset e-mail link.
 *
 * auth-js reads the link while it starts up and fires PASSWORD_RECOVERY on a
 * timer, often before React has mounted anything. `lib/supabase.ts` subscribes
 * at module load and calls `markRecovery()`, so the event is never missed.
 * The mark lives in sessionStorage (this tab only) for the link's 60 minutes,
 * so a reload of /auth/reset still shows the form.
 */
const KEY = 'delivr_pw_recovery'
const listeners = new Set<() => void>()
let redirectPending = false

export function markRecovery(): void {
  try { sessionStorage.setItem(KEY, String(Date.now())) } catch { /* private mode */ }
  redirectPending = true
  listeners.forEach(fn => fn())
}

export function clearRecovery(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* private mode */ }
  redirectPending = false
}

export function isRecoveryActive(now = Date.now()): boolean {
  let raw: string | null = null
  try { raw = sessionStorage.getItem(KEY) } catch { /* private mode */ }
  return recoveryStillValid(raw === null ? null : Number(raw), now)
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
