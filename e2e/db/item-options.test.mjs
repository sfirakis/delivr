/**
 * Migration 022 (required options, «up to X») against a throwaway Postgres.
 *
 *   1. before it, the server takes an order without the required choice,
 *   2. after it, delivr_place_order refuses the same order and writes nothing,
 *   3. valid orders keep the same price and the same stored options,
 *   4. the SQL rule and the item sheet's rule (src/lib/modifiers.ts) agree,
 *   5. a badly set group never blocks the sale; the check is not a public RPC.
 *
 *   node e2e/db/item-options.test.mjs
 */
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { makeDb, applyFile, as } from './pglite-db.mjs'

const { minPicks, maxPicks } = await import('data:text/javascript;base64,' + Buffer.from(
  ts.transpileModule(readFileSync(new URL('../../src/lib/modifiers.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText).toString('base64'))

const FILE = '022_enforce_item_options.sql'
const STORE = '10000000-0000-4000-8000-000000000001'
const id = (kind, i) => `${kind}0000000-0000-4000-8000-${String(i).padStart(12, '0')}`
const COFFEE = id(2, 1), PITA = id(2, 2), WATER = id(2, 3), PROBE = id(2, 4)
const SIZE = id(3, 1), EXTRAS = id(3, 2)
const SMALL = id(4, 1), LARGE = id(4, 2)
const X = [1, 2, 3].map(i => id(4, 10 + i))          // extras of the pita

let failed = 0, passed = 0
const step = async (name, fn) => {
  try { await fn(); passed++; console.log(`✅ ${name}`) }
  catch (e) { failed++; console.log(`❌ ${name} — ${e.message.split('\n')[0]}`) }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg) }
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const errorOf = async p => { try { await p; return null } catch (e) { return String(e.message) } }

const db = await makeDb({ upTo: 21 })
await db.exec(`
  INSERT INTO stores (id, name, slug, category, address, city, lat, lng, delivery_fee, min_order_amount, standalone_enabled)
  VALUES ('${STORE}', 'Demo', 'demo', 'cafe', 'Οδός 1', 'Άγιος Νικόλαος', 35.19, 25.72, 2, 0, true);
  INSERT INTO store_hours (store_id, day_of_week, open_time, close_time, is_closed)
  SELECT '${STORE}', d, '00:00', '23:59', false FROM generate_series(0, 6) d ON CONFLICT DO NOTHING;
  INSERT INTO menu_items (id, store_id, name, price) VALUES
    ('${COFFEE}', '${STORE}', 'Freddo', 3), ('${PITA}', '${STORE}', 'Πίτα γύρος', 4),
    ('${WATER}', '${STORE}', 'Νερό', 0.5), ('${PROBE}', '${STORE}', 'Probe', 1);
  INSERT INTO item_modifier_groups (id, item_id, name, is_required, min_select, max_select) VALUES
    ('${SIZE}', '${COFFEE}', 'Μέγεθος', true, 1, 1), ('${EXTRAS}', '${PITA}', 'Extras', false, 0, 2);
  INSERT INTO item_modifiers (id, group_id, name, price) VALUES
    ('${SMALL}', '${SIZE}', 'Μικρό', 0), ('${LARGE}', '${SIZE}', 'Μεγάλο', 0.8),
    ('${X[0]}', '${EXTRAS}', 'Τζατζίκι', 0.5), ('${X[1]}', '${EXTRAS}', 'Πατάτες', 0.7), ('${X[2]}', '${EXTRAS}', 'Φέτα', 0.8);
`)

let phone = 6900000000
const place = items => as(db, 'anon', null, () => one(
  `SELECT delivr_place_order(NULL, '${STORE}', 'pickup', $1::jsonb, $2::jsonb) AS j`,
  [JSON.stringify(items), JSON.stringify({ name: 'Guest', phone: String(phone++) })])).then(r => r.j)
const line = (item, mods, quantity = 1) => ({ menu_item_id: item, quantity, ...(mods === undefined ? {} : { modifier_ids: mods }) })
const orders = async () => (await one('SELECT count(*)::int AS n FROM orders')).n
const refused = async (items, code) => {
  const before = await orders()
  const msg = await errorOf(place(items))
  assert(msg?.includes(code), `expected ${code}, got ${msg ?? 'an order'}`)
  assert(await orders() === before, 'an order row was written')
}

await step('Before 022: an order without the required size is accepted (the gap)', async () => {
  assert((await place([line(COFFEE, [])])).ok, 'refused')
})
await step('022 applies, and is safe to run twice', async () => {
  await applyFile(db, FILE); await applyFile(db, FILE)
})

await step('Required choice missing → OPTION_REQUIRED with the item name', () => refused([line(COFFEE, [])], 'OPTION_REQUIRED:Freddo'))
await step('… also with no modifier_ids key, null, or not a list', async () => {
  for (const m of [undefined, null, 'x', {}]) await refused([line(COFFEE, m)], 'OPTION_REQUIRED:Freddo')
})
await step('… also with an option of another product, or one that was deleted', async () => {
  await refused([line(COFFEE, [X[0]])], 'OPTION_REQUIRED')
  await refused([line(COFFEE, [id(4, 99)])], 'OPTION_REQUIRED')
})
await step('… also when only the second line is wrong', () => refused([line(WATER), line(COFFEE, [])], 'OPTION_REQUIRED'))
await step('Two sizes where one is allowed → TOO_MANY_OPTIONS', () => refused([line(COFFEE, [SMALL, LARGE])], 'TOO_MANY_OPTIONS:Freddo'))
await step('Three extras where two are allowed → TOO_MANY_OPTIONS', () => refused([line(PITA, X)], 'TOO_MANY_OPTIONS:Πίτα γύρος'))

await step('Valid orders: same prices, options stored on the line', async () => {
  const o = await place([line(COFFEE, [LARGE], 2), line(PITA, [X[0], X[1]]), line(PITA, []), line(WATER)])
  assert(Number(o.subtotal) === 17.3, `subtotal ${o.subtotal}`)   // 7.60 + 5.20 + 4 + 0.50
  const r = await one(`SELECT modifiers FROM order_items WHERE order_id = $1 AND menu_item_id = $2`, [o.order_id, COFFEE])
  assert(r.modifiers.length === 1 && r.modifiers[0].name === 'Μεγάλο', JSON.stringify(r.modifiers))
})
await step('The same option sent twice counts, and is charged, once', async () => {
  assert(Number((await place([line(COFFEE, [LARGE, LARGE])])).subtotal) === 3.8, 'subtotal')
})

await step('SQL and item sheet agree on every setting (incl. 0, negative, too few options)', async () => {
  let n = 0
  for (const required of [true, false]) for (const min of [-1, 0, 1, 2, 5]) for (const max of [-1, 0, 1, 2, 5])
    for (const options of [0, 1, 3]) {
      await db.exec(`DELETE FROM item_modifier_groups WHERE item_id = '${PROBE}';
        INSERT INTO item_modifier_groups (id, item_id, name, is_required, min_select, max_select)
        VALUES ('${id(3, 9)}', '${PROBE}', 'g', ${required}, ${min}, ${max});`)
      const ids = Array.from({ length: options }, (_, i) => id(5, i))
      for (const m of ids) await db.exec(`INSERT INTO item_modifiers (id, group_id, name) VALUES ('${m}', '${id(3, 9)}', 'm')`)
      const g = { id: 'g', is_required: required, min_select: min, max_select: max, modifiers: ids.map(i => ({ id: i, is_default: false })) }
      assert(minPicks(g) <= Math.min(maxPicks(g), options), 'the rule itself blocks the sale')
      for (let k = 0; k <= options; k++) {
        const msg = await errorOf(db.query(`SELECT delivr_check_item_options('${PROBE}', $1::jsonb)`, [JSON.stringify(ids.slice(0, k))]))
        const want = k < minPicks(g) ? 'OPTION_REQUIRED' : k > maxPicks(g) ? 'TOO_MANY_OPTIONS' : null
        assert(want ? msg?.includes(want) : msg === null, `${JSON.stringify({ required, min, max, options, k })}: want ${want}, got ${msg}`)
        n++
      }
    }
  assert(n === 350, `${n} combinations`)
})

await step('The check is not callable by anon or authenticated; placing an order still is', async () => {
  for (const role of ['anon', 'authenticated'])
    assert((await errorOf(as(db, role, null, () => db.query(`SELECT delivr_check_item_options('${WATER}', '[]')`))))?.includes('permission denied'), role)
  assert((await place([line(WATER)])).ok, 'anon cannot order')
})

console.log(failed ? `\n${failed} failed` : `\nAll ${passed} item option checks passed`)
process.exitCode = failed ? 1 : 0
