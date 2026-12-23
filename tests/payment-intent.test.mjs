// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Πληρωμή παραγγελίας με κάρτα (23/12/2026): το ποσό και το metadata ΔΕΝ έρχονται ποτέ από τον browser.
// Πριν: { amount, currency, metadata } από το request → πληρωμή 0,50 € για παραγγελία 50 € ή metadata `app`
// σε πληρωμή του λογαριασμού ActionWeb (θα γινόταν «πώληση ActionWeb» στο CentralBilling).
const pi = readFileSync(new URL("../supabase/functions/create-payment-intent/index.ts", import.meta.url), "utf8");
const confirm = readFileSync(new URL("../supabase/functions/confirm-order/index.ts", import.meta.url), "utf8");

test("create-payment-intent reads only orderId from the request", () => {
  const body = pi.match(/const \{([^}]*)\} = await req\.json\(\)/);
  assert.ok(body, "request parsing not found");
  assert.deepEqual(body[1].split(",").map((s) => s.trim()).filter(Boolean), ["orderId"]);
});

test("amount comes from orders.total, currency fixed to eur", () => {
  assert.match(pi, /\.from\('orders'\)[\s\S]*?\.select\('[^']*total[^']*'\)/);
  assert.match(pi, /const amount = Math\.round\(Number\(order\.total\) \* 100\)/);
  assert.match(pi, /currency: 'eur'/);
});

test("only the owner's unpaid card order can be paid", () => {
  assert.match(pi, /order\.user_id !== user\.id/);
  assert.match(pi, /order\.payment_method !== 'card' \|\| order\.payment_status !== 'pending'/);
});

test("metadata is built on the server, never spread from the request, and never says app", () => {
  assert.doesNotMatch(pi, /\.\.\.metadata/);
  const meta = pi.match(/metadata: \{\s*source:[\s\S]*?\}/)[0];
  assert.doesNotMatch(meta, /\bapp\b/);
  assert.match(meta, /order_id:\s+order\.id/);
});

test("one PaymentIntent per order (idempotency key)", () => {
  assert.match(pi, /idempotencyKey: `delivr-order-\$\{order\.id\}-\$\{amount\}`/);
});

test("confirm-order checks the payment is for this order and for its full amount", () => {
  assert.match(confirm, /paymentIntent\.metadata\.order_id !== orderId/);
  assert.match(confirm, /paymentIntent\.amount_received !== Math\.round\(Number\(due\.total\) \* 100\)/);
  // ο έλεγχος γίνεται ΠΡΙΝ η παραγγελία γίνει «paid»
  assert.ok(confirm.indexOf("amount_received") < confirm.indexOf("payment_status:   'paid'"));
});
