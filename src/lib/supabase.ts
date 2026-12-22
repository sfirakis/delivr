import { createClient } from '@supabase/supabase-js'
import { clearRecovery, markRecovery } from '@/lib/recovery'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    '❌ Missing Supabase env vars. Copy .env.example to .env.local and fill in your keys.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: { eventsPerSecond: 10 },
  },
})

// «Ξέχασα κωδικό»: the e-mail link fires PASSWORD_RECOVERY during start-up,
// before any component listens. Subscribe here, at module load, so it is kept.
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') markRecovery(session?.user?.id)
  if (event === 'SIGNED_OUT') clearRecovery()
})

// Helpers
export const getPublicUrl = (bucket: string, path: string) =>
  supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
