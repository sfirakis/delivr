// The terms page says who runs Delivr: the ActionWeb company line, Greek and English.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('terms page shows the ActionWeb company line (el + en)', () => {
  const i18n = readFileSync('src/lib/i18n.tsx', 'utf8')
  assert.ok(i18n.includes("'terms.company': 'Υπηρεσία της ActionWeb · Ανδρέα Παπανδρέου 50, 72053 Ελούντα Κρήτης · ΑΦΜ 032210821 · ΓΕΜΗ 24696541000'"))
  assert.ok(i18n.includes("'terms.company': 'A service of ActionWeb · Andrea Papandreou 50, 72053 Elounda, Crete, Greece · VAT no. EL032210821 · GEMI no. 24696541000'"))
  assert.match(readFileSync('src/pages/TermsPage.tsx', 'utf8'), /t\('terms\.company'\)/)
})
