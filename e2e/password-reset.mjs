/**
 * «Ξέχασα κωδικό» → e-mail link → «Νέος κωδικός» (22/12/2026).
 * Supabase Auth is stubbed: this checks the screens and what they send to
 * /auth/v1 (recover, user, logout?scope=others), not Supabase's own e-mail.
 *
 *   BASE_URL=http://localhost:5174 E2E_SUPABASE_REF=<ref of VITE_SUPABASE_URL> node e2e/password-reset.mjs
 */
import { launchChromium } from './browser.mjs'

const BASE = process.env.BASE_URL || 'http://localhost:5174'
const REF = process.env.E2E_SUPABASE_REF || 'ifgzciraogohycuvujip'
const SHOTS = process.env.SHOTS_DIR || null
const USER_ID = '11111111-2222-3333-4444-555555555555'
const EMAIL = 'admin@example.test'

const errors = []
const browser = await launchChromium()
// Mobile first: the partners open the e-mail on their phone.
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'el-GR' })
ctx.setDefaultTimeout(9000)

const captured = { recover: [], updates: [], logouts: [] }
let recoverStatus = 200
let updateError = null
let logoutStatus = 204

const json = (route, body, status = 200) => route.fulfill({
  status, contentType: 'application/json',
  headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body),
})

const user = () => ({
  id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL,
  app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date().toISOString(),
})

await ctx.route('**://fonts.googleapis.com/**', r => r.abort())
await ctx.route('**://fonts.gstatic.com/**', r => r.abort())
await ctx.route('**/*.supabase.co/**', async route => {
  const req = route.request()
  const url = req.url()
  const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } })

  if (url.includes('/auth/v1/recover')) {
    captured.recover.push({ url, body: JSON.parse(req.postData() || '{}') })
    if (recoverStatus === 429) return json(route, { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }, 429)
    return json(route, {})
  }
  if (url.includes('/auth/v1/logout')) {
    captured.logouts.push(url)
    if (logoutStatus !== 204) return json(route, { code: logoutStatus, msg: 'unexpected failure' }, logoutStatus)
    return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
  }
  if (url.includes('/auth/v1/user')) {
    if (method === 'PUT') {
      captured.updates.push(JSON.parse(req.postData() || '{}'))
      if (updateError) return json(route, updateError, 422)
    }
    return json(route, user())
  }
  if (url.includes('/profiles')) {
    const row = { id: USER_ID, full_name: 'Admin', email: EMAIL, phone: null, role: 'admin', is_active: true,
      loyalty_points: 0, avatar_url: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
    return json(route, (req.headers()['accept'] || '').includes('pgrst.object') ? row : [row])
  }
  if (url.includes('/rpc/')) return json(route, {})
  return json(route, [])
})

const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message))

const shot = async name => {
  if (!SHOTS) return
  try { await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, timeout: 7000 }) } catch { /* diagnostics */ }
}
const step = async (name, fn) => {
  try { await fn(); console.log(`✅ ${name}`) }
  catch (e) {
    console.log(`❌ ${name} — ${e.message.split('\n').slice(0, 3).join(' | ')}`)
    try { console.log('   page:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 260)) } catch { /* gone */ }
    process.exitCode = 1
  }
}
const noSideScroll = async () => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth)
  if (w > 375) throw new Error(`page is ${w}px wide at 375px`)
}
const recoveryHash = () => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return `#access_token=stub-recovery-token&expires_at=${exp}&expires_in=3600&refresh_token=stub-refresh&token_type=bearer&type=recovery`
}
const clearSession = () => page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
// A link opened from the e-mail is a fresh page load; a goto that only changes
// the #fragment would not be, so leave the app first.
const fresh = async (path) => {
  await page.goto('about:blank')
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
}

// The dev server compiles on the first request.
await page.goto(`${BASE}/auth`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.getByRole('button', { name: 'Ξέχασα κωδικό;' }).waitFor({ timeout: 60000 })

await step('Login screen has «Ξέχασα κωδικό;» and it opens the e-mail form', async () => {
  await page.goto(`${BASE}/auth`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Ξέχασα κωδικό;' }).click()
  await page.getByRole('heading', { name: 'Ξέχασα κωδικό' }).waitFor()
  await page.getByLabel('Email').waitFor()
  await noSideScroll()
})
await shot('pw-01-forgot')

await step('A wrong address is stopped before any request', async () => {
  await page.getByLabel('Email').fill('not-an-email')
  await page.getByRole('button', { name: 'Στείλε μου σύνδεσμο' }).click()
  await page.waitForTimeout(400)
  if (captured.recover.length) throw new Error('recover was called for an invalid address')
})

await step('Request asks Supabase for a link to /auth/reset and shows the neutral message', async () => {
  await page.getByLabel('Email').fill(EMAIL)
  await page.getByRole('button', { name: 'Στείλε μου σύνδεσμο' }).click()
  await page.getByText('Αν υπάρχει λογαριασμός με αυτό το email').waitFor()
  const req = captured.recover.at(-1)
  if (!req) throw new Error('recover was never called')
  if (req.body.email !== EMAIL) throw new Error('wrong e-mail sent')
  const redirect = new URL(req.url).searchParams.get('redirect_to')
  if (redirect !== `${BASE}/auth/reset`) throw new Error(`redirect_to was ${redirect}`)
  // The button waits before a second e-mail can be asked for.
  if (!(await page.getByRole('button', { name: /Ξανά σε/ }).isDisabled())) throw new Error('no cooldown')
  await noSideScroll()
})
await shot('pw-02-sent')

await step('Same message when Supabase refuses (rate limit), so nothing about the account leaks', async () => {
  recoverStatus = 429
  await page.goto(`${BASE}/auth`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Ξέχασα κωδικό;' }).click()
  await page.getByLabel('Email').fill('nobody@example.test')
  await page.getByRole('button', { name: 'Στείλε μου σύνδεσμο' }).click()
  await page.getByText('Αν υπάρχει λογαριασμός με αυτό το email').waitFor()
  recoverStatus = 200
})

await step('/auth/reset without a link says the link is not valid', async () => {
  await clearSession()
  await page.goto(`${BASE}/auth/reset`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Ο σύνδεσμος δεν ισχύει' }).waitFor({ timeout: 8000 })
  if (await page.locator('#new-password').count()) throw new Error('form shown without a recovery link')
})

await step('An expired link says so and leads back to a new request', async () => {
  await fresh('/auth/reset#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await page.getByRole('heading', { name: 'Ο σύνδεσμος έληξε' }).waitFor()
  if (page.url().includes('#error')) throw new Error('error fragment left in the address bar')
  await noSideScroll()
  await shot('pw-03-expired')
  await page.getByRole('button', { name: 'Ζήτα νέο σύνδεσμο' }).click()
  await page.getByRole('heading', { name: 'Ξέχασα κωδικό' }).waitFor()
})

await step('A signed-in user without a reset link does not get the form', async () => {
  await clearSession()
  await page.evaluate(([ref, u]) => {
    localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({
      access_token: 'stub-access-token', token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'stub-refresh', user: u,
    }))
  }, [REF, user()])
  await page.goto(`${BASE}/auth/reset`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Ο σύνδεσμος δεν ισχύει' }).waitFor({ timeout: 8000 })
})

await step('The e-mail link opens the «Νέος κωδικός» form', async () => {
  await clearSession()
  await fresh(`/auth/reset${recoveryHash()}`)
  await page.getByRole('heading', { name: 'Όρισε νέο κωδικό' }).waitFor()
  if (page.url().includes('access_token')) throw new Error('token left in the address bar')
  await noSideScroll()
})
await shot('pw-04-new-password')

await step('Fewer than 10 characters and two different passwords are refused', async () => {
  await page.locator('#new-password').fill('short1234')
  await page.locator('#confirm-password').fill('short1234')
  await page.getByRole('button', { name: 'Αποθήκευση κωδικού' }).click()
  await page.getByRole('alert').getByText('τουλάχιστον 10 χαρακτήρες').waitFor()
  await page.locator('#new-password').fill('long-enough-1')
  await page.locator('#confirm-password').fill('long-enough-2')
  await page.getByRole('button', { name: 'Αποθήκευση κωδικού' }).click()
  await page.getByRole('alert').getByText('δεν είναι ίδιοι').waitFor()
  if (captured.updates.length) throw new Error('password sent although invalid')
})

await step('Supabase «same password» is explained', async () => {
  updateError = { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }
  await page.locator('#new-password').fill('the-old-password')
  await page.locator('#confirm-password').fill('the-old-password')
  await page.getByRole('button', { name: 'Αποθήκευση κωδικού' }).click()
  await page.getByRole('alert').getByText('διαφορετικός από τον παλιό').waitFor()
  updateError = null
})
await shot('pw-05-error')

await step('A valid password is saved, other sessions are signed out, admin lands on /admin', async () => {
  const before = captured.updates.length
  await page.locator('#new-password').fill('a-brand-new-pass')
  await page.locator('#confirm-password').fill('a-brand-new-pass')
  await page.getByRole('button', { name: 'Αποθήκευση κωδικού' }).click()
  await page.waitForURL(u => new URL(u).pathname === '/admin')
  await page.getByText('Οι άλλες συσκευές αποσυνδέθηκαν').waitFor()
  const sent = captured.updates.slice(before).at(-1)
  if (!sent || sent.password !== 'a-brand-new-pass') throw new Error('password not sent to /auth/v1/user')
  if (!captured.logouts.some(u => u.includes('scope=others'))) throw new Error('other sessions were not signed out')
  if (captured.logouts.some(u => !u.includes('scope=others'))) throw new Error('this session was signed out too')
  const flag = await page.evaluate(() => sessionStorage.getItem('delivr_pw_recovery'))
  if (flag) throw new Error('recovery mark not cleared')
})

await step('A link that lands on the home page (Site URL fallback) still opens the form', async () => {
  await clearSession()
  await fresh(`/${recoveryHash()}`)
  await page.waitForURL(u => new URL(u).pathname === '/auth/reset')
  await page.getByRole('heading', { name: 'Όρισε νέο κωδικό' }).waitFor()
})

await step('If signing out the other devices fails, the message does not claim it did', async () => {
  logoutStatus = 500
  await page.locator('#new-password').fill('another-new-pass')
  await page.locator('#confirm-password').fill('another-new-pass')
  await page.getByRole('button', { name: 'Αποθήκευση κωδικού' }).click()
  await page.waitForURL(u => new URL(u).pathname === '/admin')
  await page.getByText('αποσυνδέσου κι από εκεί').waitFor()
  if (await page.getByText('Οι άλλες συσκευές αποσυνδέθηκαν').count()) throw new Error('claimed a sign-out that failed')
  logoutStatus = 204
})

const realErrors = errors.filter(e =>
  !e.includes('WebSocket') && !e.includes('realtime') && !e.includes('Failed to load resource'))
console.log('\nConsole errors:', realErrors.length ? JSON.stringify(realErrors.slice(0, 5), null, 1) : 'none')
if (realErrors.length) process.exitCode = 1

await browser.close()
