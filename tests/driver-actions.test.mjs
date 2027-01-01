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
const { driverOrderAction } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

test('the client sends only the order id and the action', async () => {
  calls = []; reply = { data: { ok: true, status: 'delivered' }, error: null }
  await driverOrderAction('o1', 'delivered')
  assert.deepEqual(calls, [{ fn: 'delivr_driver_order_action', args: { p_order_id: 'o1', p_action: 'delivered' } }])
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
