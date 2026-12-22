import { create } from 'zustand'
import { supabase } from '@/lib/supabase'
import { clearRecovery } from '@/lib/recovery'
import type { User, Session } from '@supabase/supabase-js'
import type { Profile } from '@/types'

interface AuthState {
  user: User | null
  session: Session | null
  profile: Profile | null
  loading: boolean
  // Actions
  signUp: (email: string, password: string, fullName: string) => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  fetchProfile: () => Promise<void>
  updateProfile: (data: Partial<Profile>) => Promise<void>
  initialize: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  profile: null,
  loading: true,

  initialize: async () => {
    // Get current session
    const { data: { session } } = await supabase.auth.getSession()
    if (session) {
      set({ session, user: session.user })
      await get().fetchProfile()
    }
    set({ loading: false })

    // Listen for auth changes. Never await a Supabase call inside this callback:
    // auth-js runs it while holding its lock (e.g. during updateUser on the
    // «Νέος κωδικός» page) and the query would wait for that lock forever.
    supabase.auth.onAuthStateChange((_event, session) => {
      // Another account in this tab: never show the previous one's profile/role.
      if (get().user?.id !== session?.user?.id) set({ profile: null })
      set({ session, user: session?.user ?? null })
      if (session?.user) {
        setTimeout(() => { void get().fetchProfile() }, 0)
      } else {
        set({ profile: null })
      }
    })
  },

  fetchProfile: async () => {
    const { user } = get()
    if (!user) return
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()
    // The answer may arrive after a sign-out or a switch to another account.
    if (data && data.id === get().user?.id) set({ profile: data })
  },

  signUp: async (email, password, fullName) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    if (error) throw error
  },

  signIn: async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    // As before: the dashboard opens with the role already known.
    await get().fetchProfile()
  },

  signInWithGoogle: async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) throw error
  },

  signOut: async () => {
    clearRecovery()
    await supabase.auth.signOut()
    set({ user: null, session: null, profile: null })
  },

  updateProfile: async (data) => {
    const { user } = get()
    if (!user) return
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq('id', user.id)
      .select()
      .single()
    if (error) throw error
    if (updated) set({ profile: updated })
  },
}))
