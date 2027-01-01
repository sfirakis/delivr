import type { Lang } from './i18n'
import type { ServiceType } from './api'

/**
 * How the customer pays — always in person, straight to the store (018).
 * No money passes through the platform:
 *   cash — on delivery / at the counter;
 *   card — the store's own terminal: at the counter (take away, always) or
 *          the courier's terminal (delivery, only if the store enabled it).
 */
export type PayMethod = 'cash' | 'card'

const LABELS = {
  el: {
    cash: { delivery: 'Μετρητά κατά την παράδοση', pickup: 'Μετρητά κατά την παραλαβή', short: 'Μετρητά' },
    card: { delivery: 'Κάρτα κατά την παράδοση', pickup: 'Κάρτα στο ταμείο', short: 'Κάρτα' },
  },
  en: {
    cash: { delivery: 'Cash on delivery', pickup: 'Cash on pickup', short: 'Cash' },
    card: { delivery: 'Card on delivery', pickup: 'Card at the counter', short: 'Card' },
  },
} as const

export const paymentIcon = (method: string | null | undefined) => (method === 'card' ? '💳' : '💶')

/** «Κάρτα στο ταμείο», «Cash on delivery»… — or the short form («Κάρτα»). */
export function paymentLabel(
  method: string | null | undefined,
  service: ServiceType | string | null | undefined,
  lang: Lang = 'el',
  short = false,
): string {
  const m = method === 'card' || method === 'cash' ? method : null
  if (!m) return method ?? ''
  const l = LABELS[lang][m]
  if (short) return l.short
  return service === 'pickup' ? l.pickup : l.delivery
}

/**
 * What the driver does about money at the door. Cash and card are both collected
 * in person (018), so only payment_status can say an order is already paid.
 *   note      — under the total on the driver's card,
 *   collected — what pressing «Παραδόθηκε» confirms; '' when nothing is due.
 */
export function driverPayment(
  o: { payment_method: string; payment_status: string; delivery_type: string },
  amount: string,
): { note: string; collected: string } {
  if (o.payment_status === 'paid') return { note: 'Πληρωμένο', collected: '' }
  const label = `${paymentIcon(o.payment_method)} ${paymentLabel(o.payment_method, o.delivery_type)}`
  const atDoor = o.payment_method === 'cash' || o.payment_method === 'card'
  if (!atDoor || o.payment_status === 'refunded') return { note: label, collected: '' }
  return {
    note: `Εισπράττεις · ${label}`,
    collected: ` · εισέπραξα ${amount}${o.payment_method === 'card' ? ' με κάρτα' : ''}`,
  }
}
