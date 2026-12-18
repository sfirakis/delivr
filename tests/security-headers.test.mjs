// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// vercel.json keeps the 4 SPA rewrites and sends the basic security headers on
// every path (live 18/12/2026: only HSTS was sent). Delivr is never framed by
// another site, uses no camera/microphone/geolocation, and card payments run
// in Stripe's own iframes (not affected). No CSP here: Supabase + Stripe +
// Vercel Analytics need their own allow-list, separate topic.
const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

test("vercel.json keeps the 4 rewrites", () => {
  assert.equal(config.rewrites.length, 4);
  const sources = config.rewrites.map((r) => r.source);
  assert.ok(sources.includes("/join"));
  assert.ok(sources.includes("/"));
});

test("vercel.json sends the basic security headers on all paths", () => {
  const all = config.headers.find((h) => h.source === "/(.*)");
  assert.ok(all, "rule for /(.*) is missing");
  const byKey = Object.fromEntries(all.headers.map((h) => [h.key, h.value]));
  assert.equal(byKey["X-Content-Type-Options"], "nosniff");
  assert.equal(byKey["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(byKey["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(byKey["Permissions-Policy"], "camera=(), microphone=(), geolocation=()");
  assert.equal(byKey["Content-Security-Policy"], undefined);
});
