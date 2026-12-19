import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

/**
 * Google Search Console verification (URL-prefix property).
 * Set VITE_GOOGLE_SITE_VERIFICATION in Vercel → Settings → Environment
 * Variables (the token only, not the whole <meta> tag) and redeploy.
 * When it is not set, no tag is written.
 */
function googleSiteVerification(token: string | undefined): Plugin {
  const clean = (token ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '')
  return {
    name: 'google-site-verification',
    transformIndexHtml(html) {
      return html.replace(
        '<!--%GOOGLE_SITE_VERIFICATION%-->',
        clean ? `<meta name="google-site-verification" content="${clean}" />` : '',
      )
    },
  }
}

/**
 * Pages a crawler should be able to read without running JavaScript.
 * The SPA serves one index.html on every URL, so /join used to show the home
 * page title, description and share card, with no H1 and no canonical.
 * At build time this writes dist/join/index.html: the same app shell with the
 * page's own title, description, share card, a static canonical and an H1
 * inside #root (React replaces it on first render). vercel.json sends /join
 * there. Text is the same as the live page; nothing is promised that it lacks.
 */
const STATIC_PAGES: Array<{
  path: string
  title: string
  description: string
  h1: string
  lead: string
}> = [
  {
    path: 'join',
    title: 'Βάλε το κατάστημά σου στο Delivr · delivery & take away',
    description:
      'Βάλε το κατάστημά σου στο Delivr: delivery και take away από το δικό σου μενού, δικός σου σύνδεσμος και QR για Instagram και βιτρίνα, οθόνη παραγγελιών με ήχο. Ο πελάτης πληρώνει εσένα απευθείας.',
    h1: 'Βάλε το κατάστημά σου στο Delivr',
    lead: 'Delivery και take away από το δικό σου μενού. Ο πελάτης πληρώνει εσένα απευθείας: μετρητά ή κάρτα, στην παράδοση ή στο ταμείο.',
  },
]

const SITE = 'https://delivr-ten.vercel.app'

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Visible until React mounts; also what crawlers that skip JS read. */
export function fallbackContent(h1: string, lead: string): string {
  return (
    `<div style="font-family:Verdana,Arial,Helvetica,sans-serif;padding:24px 20px;max-width:560px">` +
    `<h1 style="font-size:24px;line-height:1.25;margin:0 0 8px">${esc(h1)}</h1>` +
    `<p style="font-size:14px;margin:0">${esc(lead)}</p></div>`
  )
}

export function pageHtml(html: string, page: (typeof STATIC_PAGES)[number]): string {
  const t = esc(page.title)
  const d = esc(page.description)
  const url = `${SITE}/${page.path}`
  return html
    .replace(
      /<title>[^<]*<\/title>/,
      // Before the canonical script in <head>, so the script sees it and adds none.
      `<title>${t}</title>\n    <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />`,
    )
    .replace(/(<meta name="description" content=")[^"]*"/, `$1${d}"`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${t}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${d}"`)
    .replace(/(<meta name="twitter:title" content=")[^"]*"/, `$1${t}"`)
    .replace(/(<meta name="twitter:description" content=")[^"]*"/, `$1${d}"`)
    // In the built file the module script sits in <head>, so #root is the last
    // thing in <body>: replace everything from it to </body>.
    .replace(
      /<div id="root">[\s\S]*?<\/body>/,
      () => `<div id="root">${fallbackContent(page.h1, page.lead)}</div>\n  </body>`,
    )
}

/**
 * The home page with a static canonical and og:url, for crawlers that skip JS.
 * The untouched shell (canonical set by the inline script per path) is kept as
 * dist/app.html, and vercel.json sends every other SPA route there, so /qr,
 * /terms, /stores/... never inherit the home canonical.
 */
export function homeHtml(html: string): string {
  const url = `${SITE}/`
  return html.replace(
    /<title>[^<]*<\/title>/,
    (m) => `${m}\n    <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />`,
  )
}

function staticPages(): Plugin {
  let outDir = 'dist'
  return {
    name: 'static-seo-pages',
    apply: 'build',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
      for (const page of STATIC_PAGES) {
        const dir = path.join(outDir, page.path)
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, 'index.html'), pageHtml(html, page))
      }
      fs.writeFileSync(path.join(outDir, 'app.html'), html)
      fs.writeFileSync(path.join(outDir, 'index.html'), homeHtml(html))
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react(), googleSiteVerification(env.VITE_GOOGLE_SITE_VERIFICATION), staticPages()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5174,
    },
  }
})
