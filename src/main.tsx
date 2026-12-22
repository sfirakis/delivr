import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { Analytics } from '@vercel/analytics/react'
import { I18nProvider } from '@/lib/i18n'
import { findMissingConfig, renderConfigError } from '@/lib/configCheck'
import '@/styles/globals.css'

const rootEl = document.getElementById('root')!

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

async function start() {
  const missing = findMissingConfig()
  if (missing) {
    renderConfigError(rootEl, missing)
    return
  }

  // Imported only once the credentials are known to exist — the Supabase client
  // is created at module scope and would otherwise throw before anything renders.
  const { default: App } = await import('./App')

  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <I18nProvider>
            <App />
            {/* Tracking/confirm links carry a secret token: never send it to analytics.
                Same for the #fragment, where the password-reset link carries its session. */}
            <Analytics beforeSend={e => ({ ...e, url: e.url.replace(/#.*$/, '').replace(/\/(t|s)\/[^/?#]+/, '/$1/[token]') })} />
            <Toaster
              position="top-center"
              toastOptions={{
                duration: 2500,
                style: {
                  background: '#1A1814',
                  color: '#F8F7F5',
                  fontFamily: 'Verdana, Arial, sans-serif',
                  fontSize: '14px',
                  fontWeight: 500,
                  borderRadius: '50px',
                  padding: '12px 20px',
                  maxWidth: '360px',
                },
                success: { iconTheme: { primary: '#2D9E6B', secondary: '#fff' } },
                error: { iconTheme: { primary: '#FF4500', secondary: '#fff' } },
              }}
            />
          </I18nProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </React.StrictMode>
  )
}

void start()
