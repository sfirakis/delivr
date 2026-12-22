// Run: npm test
// «Ξέχασα κωδικό» (22/12/2026): the pure rules behind /auth (forgot) and /auth/reset.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MIN_PASSWORD_LENGTH,
  RESET_PATH,
  RECOVERY_TTL_MS,
  checkNewPassword,
  dashboardFor,
  forgotOutcome,
  isValidEmail,
  parseRecoveryMark,
  recoveryLinkError,
  recoveryMatches,
  recoveryStillValid,
  resetRedirectUrl,
} from "../src/lib/passwordReset.ts";

test("minimum password length is 10", () => {
  assert.equal(MIN_PASSWORD_LENGTH, 10);
  assert.equal(checkNewPassword("123456789", "123456789"), "short");
  assert.equal(checkNewPassword("1234567890", "1234567890"), null);
  assert.equal(checkNewPassword("1234567890", "1234567891"), "mismatch");
  assert.equal(checkNewPassword("", ""), "short");
});

test("the e-mail link goes to the fixed site URL, else the current origin", () => {
  assert.equal(RESET_PATH, "/auth/reset");
  // VITE_SITE_URL wins, also when the request comes from a preview deployment.
  assert.equal(resetRedirectUrl("https://delivr-ten.vercel.app", "https://delivr-git-x.vercel.app"), "https://delivr-ten.vercel.app/auth/reset");
  assert.equal(resetRedirectUrl(" https://delivr-ten.vercel.app/ ", "http://x"), "https://delivr-ten.vercel.app/auth/reset");
  // Not set (local dev): the origin of the page.
  assert.equal(resetRedirectUrl(undefined, "http://localhost:5174/"), "http://localhost:5174/auth/reset");
  assert.equal(resetRedirectUrl("", "http://localhost:5174"), "http://localhost:5174/auth/reset");
});

test("the recovery mark only counts for the same account", () => {
  const now = 1_800_000_000_000;
  const mark = parseRecoveryMark(JSON.stringify({ at: now - 1000, uid: "user-a" }));
  assert.deepEqual(mark, { at: now - 1000, uid: "user-a" });
  assert.ok(recoveryMatches(mark, "user-a", now));
  assert.ok(!recoveryMatches(mark, "user-b", now), "another account must not inherit the mark");
  assert.ok(!recoveryMatches(mark, null, now));
  assert.ok(!recoveryMatches(mark, "user-a", now + RECOVERY_TTL_MS), "expired");
  // Old format (bare timestamp) or garbage is ignored.
  assert.equal(parseRecoveryMark(String(now)), null);
  assert.equal(parseRecoveryMark("{oops"), null);
  assert.equal(parseRecoveryMark(JSON.stringify({ at: now })), null);
  assert.equal(parseRecoveryMark(null), null);
});

test("same answer whether or not the address has an account", () => {
  // Success, rate limit, «could not send» and server errors all look the same.
  for (const error of [null, undefined, { status: 200 }, { status: 400 }, { status: 422 }, { status: 429 }, { status: 500 }, { status: 504 }]) {
    assert.equal(forgotOutcome(error), "sent", JSON.stringify(error));
  }
  // Only a request that never reached the server is reported.
  assert.equal(forgotOutcome({ status: 0 }), "offline");
  assert.equal(forgotOutcome({}), "offline");
});

test("e-mail check", () => {
  assert.ok(isValidEmail("admin@example.test"));
  assert.ok(isValidEmail("  admin@example.test "));
  assert.ok(!isValidEmail("admin@"));
  assert.ok(!isValidEmail("admin example.test"));
  assert.ok(!isValidEmail(""));
});

test("expired or used links are recognised", () => {
  assert.equal(
    recoveryLinkError("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", ""),
    "expired",
  );
  assert.equal(recoveryLinkError("", "?error=access_denied&error_code=otp_expired"), "expired");
  assert.equal(recoveryLinkError("#error=server_error", ""), "invalid");
  assert.equal(recoveryLinkError("#access_token=x&type=recovery", ""), null);
  assert.equal(recoveryLinkError("", ""), null);
});

test("a recovery session can set a password for 60 minutes only", () => {
  const now = 1_800_000_000_000;
  assert.equal(RECOVERY_TTL_MS, 60 * 60 * 1000);
  assert.ok(recoveryStillValid(now - 1000, now));
  assert.ok(recoveryStillValid(now - RECOVERY_TTL_MS + 1, now));
  assert.ok(!recoveryStillValid(now - RECOVERY_TTL_MS, now));
  assert.ok(!recoveryStillValid(null, now));
  assert.ok(!recoveryStillValid(Number.NaN, now));
  assert.ok(!recoveryStillValid(now + 5000, now), "a mark from the future is not trusted");
});

test("after the new password each role lands on its dashboard", () => {
  assert.equal(dashboardFor("admin"), "/admin");
  assert.equal(dashboardFor("driver"), "/driver");
  assert.equal(dashboardFor("store"), "/merchant");
  assert.equal(dashboardFor(undefined), "/merchant");
});

test("vercel.json serves the app on /auth/reset (direct load from the e-mail)", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const rule = config.rewrites.find((r) => r.destination === "/app.html" && r.source.includes(":rest*"));
  assert.ok(rule, "SPA rewrite with sub-paths is missing");
  const section = rule.source.match(/\(([^)]+)\)/)[1].split("|");
  assert.ok(section.includes("auth"), "/auth/* must be rewritten to the SPA");
});
