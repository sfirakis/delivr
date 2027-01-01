/**
 * Migration 023 (driver order actions RPC) against a throwaway Postgres.
 *   1. why it exists: what /driver did before is refused by the database,
 *   2. only a driver can call it, and only on a free order or their own,
 *   3. one driver per order; only forward steps; same side effects as 016,
 *   4. direct writes stay blocked (011a) and visibility is unchanged (004).
 *
 * PGlite has one connection, so the two drivers here press one after the other;
 * the row lock that covers a true tie is only checked to be in the function.
 *
 *   node e2e/db/driver-actions.test.mjs
 */
import { makeDb, applyFile, as } from './pglite-db.mjs'

const FILE = '023_driver_order_actions.sql'
const u = c => `00000000-0000-4000-8000-00000000000${c}`
const ADMIN = u('a'), STAFF = u('b'), CUSTOMER = u('c'), D1 = u('d'), D2 = u('e')
const STORE = '10000000-0000-4000-8000-000000000001'

let failed = 0, passed = 0
const step = async (name, fn) => {
  try { await fn(); passed++; console.log(`✅ ${name}`) }
  catch (e) { failed++; console.log(`❌ ${name} — ${e.message.split('\n')[0]}`) }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg) }
const rejects = async (p, code) => {
  try { await p } catch (e) {
    if (!String(e.message).includes(code)) throw new Error(`expected ${code}, got: ${e.message}`)
    return
  }
  throw new Error(`expected an error (${code})`)
}
const one = async (sql, params) => (await db.query(sql, params)).rows[0]

const db = await makeDb({ upTo: 22 })
await db.exec(`
  DROP TRIGGER IF EXISTS on_order_status_change ON orders;   -- not on live (see merchant-status test)

  INSERT INTO auth.users (id, email) VALUES ('${ADMIN}', 'admin@test.local'), ('${STAFF}', 'staff@test.local'),
    ('${CUSTOMER}', 'customer@test.local'), ('${D1}', 'd1@test.local'), ('${D2}', 'd2@test.local');
  UPDATE profiles SET role = 'admin' WHERE id = '${ADMIN}';
  UPDATE profiles SET role = 'driver' WHERE id IN ('${D1}', '${D2}');

  INSERT INTO stores (id, name, slug, category, address, city, lat, lng, delivery_fee, min_order_amount)
  VALUES ('${STORE}', 'Souvlaki Corner', 'souvlaki-corner', 'restaurant', 'Πλατεία 1', 'Άγιος Νικόλαος', 35.19, 25.72, 2, 0);
  INSERT INTO store_users (store_id, user_id, role) VALUES ('${STORE}', '${STAFF}', 'owner');
`)

const USER = CUSTOMER
const make = async ({ status = 'ready', type = 'delivery', driver = null, pay = 'cash' } = {}) => (await one(
  `INSERT INTO orders (user_id, store_id, delivery_type, status, driver_id, payment_method, subtotal, delivery_fee, total)
   VALUES ($1, $2, $3, $4, $5, $6, 12, 2, 14) RETURNING id`, [USER, STORE, type, status, driver, pay])).id
const act = (uid, id, action) => as(db, 'authenticated', uid, async () =>
  (await one(`SELECT delivr_driver_order_action($1, $2) AS j`, [id, action])).j)
const row = id => one(`SELECT * FROM orders WHERE id = $1`, [id])
const events = async id => (await db.query(
  `SELECT status, actor FROM order_events WHERE order_id = $1 ORDER BY created_at, id`, [id])).rows

await step('Before: taking an order with a direct UPDATE is an error, not a silent 0 rows', async () => {
  const id = await make()
  await rejects(as(db, 'authenticated', D1, () =>
    db.query(`UPDATE orders SET driver_id = $2 WHERE id = $1`, [id, D1])), 'permission denied for table orders')
})
await step('Before: even the driver\'s own order cannot be moved directly', async () => {
  const id = await make({ driver: D1 })
  await rejects(as(db, 'authenticated', D1, () =>
    db.query(`UPDATE orders SET status = 'on_the_way' WHERE id = $1`, [id])), 'permission denied for table orders')
  await rejects(as(db, 'authenticated', D1, () =>
    db.query(`INSERT INTO order_events (order_id, status, actor) VALUES ($1, 'on_the_way', 'driver')`, [id])),
  'row-level security')
})

await step('023 applies, and is safe to run twice', async () => { await applyFile(db, FILE); await applyFile(db, FILE) })

await step('EXECUTE: authenticated only; definer with a fixed search_path and a row lock', async () => {
  const f = await one(`SELECT prosecdef, proconfig::text AS cfg, prosrc,
      has_function_privilege('anon', oid, 'execute') AS anon,
      has_function_privilege('authenticated', oid, 'execute') AS auth
    FROM pg_proc WHERE proname = 'delivr_driver_order_action'`)
  assert(f.prosecdef && f.cfg.includes('search_path=public') && !f.anon && f.auth, JSON.stringify({ ...f, prosrc: '' }))
  assert(/FOR UPDATE/.test(f.prosrc), 'no row lock')
})
await step('anon is refused; no signed-in user is refused', async () => {
  const id = await make()
  await rejects(as(db, 'anon', null, () => db.query(`SELECT delivr_driver_order_action($1, 'take')`, [id])), 'permission denied')
  await rejects(act(null, id, 'take'), 'AUTH_REQUIRED')
})
await step('Customer, store staff and admin are not drivers', async () => {
  const id = await make()
  for (const who of [CUSTOMER, STAFF, ADMIN]) await rejects(act(who, id, 'take'), 'FORBIDDEN')
  assert((await row(id)).driver_id === null, 'assigned')
})
await step('Nobody can make themselves a driver', async () => {
  await rejects(as(db, 'authenticated', CUSTOMER, () =>
    db.query(`UPDATE profiles SET role = 'driver' WHERE id = $1`, [CUSTOMER])), 'permission denied')
})

await step('Take: allowed from confirmed, preparing, ready; only driver_id changes', async () => {
  for (const status of ['confirmed', 'preparing', 'ready']) {
    const id = await make({ status })
    const before = await row(id)
    const r = await act(D1, id, 'take')
    assert(r.ok && r.status === status, JSON.stringify(r))
    const after = await row(id)
    const changed = Object.keys(after).filter(k => String(after[k]) !== String(before[k]) && k !== 'updated_at')
    assert(after.driver_id === D1 && changed.join() === 'driver_id', changed.join())
    assert((await events(id)).length === 0, 'the customer timeline got a row')
  }
})
await step('Take: refused when pending, already out, closed, or take away', async () => {
  for (const status of ['pending', 'picked_up', 'on_the_way']) await rejects(act(D1, await make({ status }), 'take'), 'BAD_TRANSITION')
  for (const status of ['delivered', 'cancelled']) await rejects(act(D1, await make({ status }), 'take'), 'ORDER_CLOSED')
  await rejects(act(D1, await make({ type: 'pickup' }), 'take'), 'BAD_TRANSITION')
})
await step('Two drivers: the first wins, the second gets ALREADY_TAKEN', async () => {
  const id = await make()
  await act(D1, id, 'take')
  await rejects(act(D2, id, 'take'), 'ALREADY_TAKEN')
  assert((await row(id)).driver_id === D1, 'stolen')
  assert((await act(D1, id, 'take')).ok, 'double tap by the winner')
})
await step('Another driver\'s order, or a free one, cannot be moved', async () => {
  const taken = await make({ driver: D1 }), free = await make()
  for (const id of [taken, free]) for (const a of ['on_the_way', 'delivered']) await rejects(act(D2, id, a), 'FORBIDDEN')
  assert((await row(taken)).status === 'ready' && (await row(free)).status === 'ready', 'moved')
})
await step('Own order: no skipping, no going back, no unknown action', async () => {
  for (const status of ['confirmed', 'preparing']) await rejects(act(D1, await make({ status, driver: D1 }), 'on_the_way'), 'BAD_TRANSITION')
  await rejects(act(D1, await make({ driver: D1 }), 'delivered'), 'BAD_TRANSITION')
  await rejects(act(D1, await make({ status: 'on_the_way', driver: D1 }), 'on_the_way'), 'BAD_TRANSITION')
  for (const a of ['cancelled', 'ready', 'reject', '', null]) await rejects(act(D1, await make({ driver: D1 }), a), 'BAD_ACTION')
  await rejects(act(D1, u('f'), 'take'), 'ORDER_NOT_FOUND')
})
await step('Cash order: take → on the way → delivered, with timestamps, paid, and events by the driver', async () => {
  const id = await make()
  await act(D1, id, 'take')
  await act(D1, id, 'on_the_way')
  const mid = await row(id)
  assert(mid.status === 'on_the_way' && mid.picked_up_at && !mid.delivered_at && mid.payment_status === 'pending', JSON.stringify(mid))
  await act(D1, id, 'delivered')
  const o = await row(id)
  assert(o.status === 'delivered' && o.delivered_at && o.payment_status === 'paid' && Number(o.total) === 14, JSON.stringify(o))
  assert(JSON.stringify(await events(id)) === JSON.stringify(
    [{ status: 'on_the_way', actor: 'driver' }, { status: 'delivered', actor: 'driver' }]), JSON.stringify(await events(id)))
  await rejects(act(D1, id, 'delivered'), 'ORDER_CLOSED')
})
await step('picked_up → delivered works (the app has that button)', async () => {
  const id = await make({ status: 'picked_up', driver: D1 })
  assert((await act(D1, id, 'delivered')).status === 'delivered', 'not delivered')
})
await step('Delivery by driver and by the store leave the same payment status, per method', async () => {
  for (const pay of ['cash', 'card', 'apple_pay']) {
    const a = await make({ status: 'on_the_way', driver: D1, pay }), b = await make({ status: 'on_the_way', pay })
    await act(D1, a, 'delivered')
    await as(db, 'authenticated', STAFF, () => db.query(`SELECT delivr_merchant_set_order_status($1, 'delivered')`, [b]))
    const [x, y] = [await row(a), await row(b)]
    assert(x.payment_status === y.payment_status, `${pay}: driver ${x.payment_status}, store ${y.payment_status}`)
  }
})
await step('After: direct writes are still refused, and a free order is still invisible to drivers', async () => {
  const id = await make()
  await rejects(as(db, 'authenticated', D1, () =>
    db.query(`UPDATE orders SET driver_id = $2 WHERE id = $1`, [id, D1])), 'permission denied')
  const seen = () => as(db, 'authenticated', D1, async () =>
    (await db.query(`SELECT id FROM orders WHERE id = $1`, [id])).rows.length)
  assert(await seen() === 0, 'visible before')
  await act(D1, id, 'take')
  assert(await seen() === 1, 'not visible after')
})

console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nAll ${passed} driver-action DB checks passed`)
process.exitCode = failed ? 1 : 0
