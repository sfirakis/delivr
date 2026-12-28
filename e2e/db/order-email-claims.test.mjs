/**
 * Migration 021 (per-channel email claims on orders) against a throwaway Postgres.
 *   1. one file per migration number, so nothing is skipped or applied out of order,
 *   2. applies on top of 001-020 and is safe to re-run,
 *   3. only the first claim wins, each channel on its own, a release allows a retry,
 *   4. a logged-in user cannot write the claim columns.
 *
 *   node e2e/db/order-email-claims.test.mjs
 */
import { makeDb, applyFile, migrationFiles, as } from './pglite-db.mjs'

const USER = '00000000-0000-4000-8000-00000000000b'
const STORE = '10000000-0000-4000-8000-000000000001'

let failed = 0
const step = async (name, fn) => {
  try { await fn(); console.log(`✅ ${name}`) }
  catch (e) { failed++; console.log(`❌ ${name} — ${e.message.split('\n')[0]}`) }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg) }

await step('Every migration number is used once', () => {
  const ids = migrationFiles().map(f => f.split('_')[0])
  const twice = ids.filter((n, i) => ids.indexOf(n) !== i)
  assert(twice.length === 0, `used twice: ${twice.join(', ')}`)
})

const db = await makeDb({ upTo: 20 })
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${USER}', 'user@test.local');
  INSERT INTO stores (id, name, slug, category, address, city, lat, lng, delivery_fee, min_order_amount)
  VALUES ('${STORE}', 'Souvlaki Corner', 'souvlaki-corner', 'restaurant', 'Πλατεία 1', 'Άγιος Νικόλαος', 35.19, 25.72, 2, 8);
  INSERT INTO store_zones (store_id, name, area, city, delivery_fee, min_order)
  VALUES ('${STORE}', 'Κέντρο', 'Άγιος Νικόλαος', 'Άγιος Νικόλαος', 2, 8);
  INSERT INTO menu_items (id, store_id, name, price)
  VALUES ('20000000-0000-4000-8000-000000000001', '${STORE}', 'Πίτα γύρος', 4);
  INSERT INTO properties (id, code, name, address, city, area, lat, lng)
  VALUES ('30000000-0000-4000-8000-000000000001', 'VILLA1', 'Villa Elena', 'Οδός 5',
          'Άγιος Νικόλαος', 'Άγιος Νικόλαος', 35.191, 25.721);
`)
const placed = await as(db, 'anon', null, () => db.query(
  `SELECT delivr_place_order('VILLA1', '${STORE}', 'delivery',
     '[{"menu_item_id":"20000000-0000-4000-8000-000000000001","quantity":3}]'::jsonb,
     '{"name":"Guest","phone":"6900000001"}'::jsonb) AS j`))
const { id } = (await db.query('SELECT id FROM orders WHERE order_number = $1', [placed.rows[0].j.order_number])).rows[0]

// The same UPDATE that _shared/order-mail.ts sends through supabase-js.
const claim = async col => (await db.query(
  `UPDATE orders SET ${col} = now() WHERE id = $1 AND ${col} IS NULL RETURNING id`, [id])).rows.length === 1

await step('021 applies on top of 001-020', () => applyFile(db, '021_order_email_claims.sql'))
await step('An order placed before 021 is still unclaimed; only the first claim wins', async () => {
  assert(await claim('store_email_claimed_at') === true, 'first claim')
  assert(await claim('store_email_claimed_at') === false, 'second claim')
})
await step('021 is safe to run twice and keeps the claim', async () => {
  await applyFile(db, '021_order_email_claims.sql')
  assert(await claim('store_email_claimed_at') === false, 'claim was lost')
})
await step('The guest copy has its own claim', async () => {
  assert(await claim('guest_email_claimed_at') === true, 'guest claim')
})
await step('A released claim (failed send) can be taken again', async () => {
  await db.query('UPDATE orders SET store_email_claimed_at = NULL WHERE id = $1', [id])
  assert(await claim('store_email_claimed_at') === true, 'claim after release')
})
await step('A logged-in user cannot write the claims', async () => {
  let refused = false
  try {
    await as(db, 'authenticated', USER, () =>
      db.query('UPDATE orders SET store_email_claimed_at = NULL WHERE id = $1', [id]))
  } catch (e) { refused = /permission denied/.test(e.message) }
  assert(refused, 'the update was not refused')
})

console.log(failed === 0 ? '\n✅ order-email-claims' : `\n❌ order-email-claims: ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
