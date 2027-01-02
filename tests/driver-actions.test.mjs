// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8')

// api.ts with a fake Supabase client in place of its only import.
const src = read('../src/lib/api.ts').replace(/^import \{ supabase \} from '\.\/supabase'/m, 'const supabase = globalThis.__supabase')
const js = ts.transpileModule(src, { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText
let reply, calls = []
globalThis.__supabase = { rpc: async (fn, args) => { calls.push({ fn, args }); return reply } }
const { driverOrderAction, getDriverOrders } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

test('the client sends only the order id and the action', async () => {
  calls = []; reply = { data: { ok: true, status: 'delivered' }, error: null }
  await driverOrderAction('o1', 'delivered')
  assert.deepEqual(calls, [{ fn: 'delivr_driver_order_action', args: { p_order_id: 'o1', p_action: 'delivered' } }])
})

test('the driver list asks the RPC, sends nothing, and a refusal is an error', async () => {
  calls = []; reply = { data: [{ id: 'o1' }], error: null }
  assert.deepEqual(await getDriverOrders(), [{ id: 'o1' }])
  assert.deepEqual(calls, [{ fn: 'delivr_driver_orders', args: {} }])
  reply = { data: null, error: { message: 'FORBIDDEN' } }
  await assert.rejects(getDriverOrders(), { message: 'FORBIDDEN' })
})

test('a refusal reaches the app as its code', async () => {
  for (const code of ['ALREADY_TAKEN', 'BAD_TRANSITION', 'FORBIDDEN', 'ORDER_CLOSED']) {
    reply = { data: null, error: { message: code } }
    await assert.rejects(driverOrderAction('o1', 'take'), { message: code })
  }
})

test('no change is an error, never a success', async () => {
  for (const data of [null, {}, { ok: false }]) {
    reply = { data, error: null }
    await assert.rejects(driverOrderAction('o1', 'take'))
  }
})

test('the driver app never writes to a table itself', () => {
  assert.doesNotMatch(read('../src/driver/DriverApp.tsx'), /\.(insert|update|upsert|delete)\(/)
})

test('the driver app reads only through the RPC, never the orders table', () => {
  assert.doesNotMatch(read('../src/driver/DriverApp.tsx'), /supabase|store_token/)
})

// payment.ts has type-only imports, which the compiler drops.
const payJs = ts.transpileModule(read('../src/lib/payment.ts'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText
const { driverPayment } = await import(`data:text/javascript;base64,${Buffer.from(payJs).toString('base64')}`)
const pay = (payment_method, payment_status) => driverPayment({ payment_method, payment_status, delivery_type: 'delivery' }, '14,00 €')

test('unpaid cash and card at the door both tell the driver to collect', () => {
  assert.deepEqual(pay('cash', 'pending'),
    { note: 'Εισπράττεις · 💶 Μετρητά κατά την παράδοση', collected: ' · εισέπραξα 14,00 €' })
  assert.deepEqual(pay('card', 'pending'),
    { note: 'Εισπράττεις · 💳 Κάρτα κατά την παράδοση', collected: ' · εισέπραξα 14,00 € με κάρτα' })
})

test('«Πληρωμένο» comes only from the payment status', () => {
  for (const m of ['cash', 'card', 'apple_pay']) {
    assert.deepEqual(pay(m, 'paid'), { note: 'Πληρωμένο', collected: '' })
    for (const s of ['pending', 'failed', 'refunded']) assert.doesNotMatch(pay(m, s).note, /Πληρωμένο/)
  }
  assert.equal(pay('card', 'refunded').collected, '')
  assert.equal(pay('apple_pay', 'pending').collected, '')
})

test('the driver card uses that rule and never claims «online»', () => {
  const app = read('../src/driver/DriverApp.tsx')
  assert.match(app, /\{pay\.note\}/)
  assert.match(app, /Παραδόθηκε\{pay\.collected\}/)
  assert.doesNotMatch(app, /Πληρωμένο online/)
})
