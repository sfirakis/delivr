import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuthStore } from '@/store/authStore'
import { supabase } from '@/lib/supabase'
import { Spinner } from '@/components/ui'
import DelivrLogo from '@/components/brand/DelivrLogo'
import { clearRecovery, isRecoveryActive, onRecovery } from '@/lib/recovery'
import { checkNewPassword, dashboardFor, MIN_PASSWORD_LENGTH, recoveryLinkError } from '@/lib/passwordReset'

/** How long to wait for PASSWORD_RECOVERY after the session check, before calling the link invalid. */
const GRACE_MS = 2500

type View = 'checking' | 'form' | 'invalid' | 'expired'

/**
 * «Νέος κωδικός» (22/12/2026): the landing page of the reset e-mail link.
 * Shows the form only for a session that came from that link (PASSWORD_RECOVERY,
 * see lib/recovery.ts). Then updateUser({ password }) and every other session of
 * the account is signed out.
 */
export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const { session, loading: authLoading } = useAuthStore()
  const [linkError] = useState(() => recoveryLinkError(window.location.hash, window.location.search))
  const [, setRecoveryTick] = useState(0)
  const [graceOver, setGraceOver] = useState(false)
  const [form, setForm] = useState({ password: '', confirm: '' })
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [sessionLost, setSessionLost] = useState(false)

  useEffect(() => onRecovery(() => setRecoveryTick(t => t + 1)), [])
  // The mark must belong to the account that is signed in now.
  const userId = session?.user?.id
  // Read on every render: a new PASSWORD_RECOVERY bumps the tick and re-renders.
  const recovery = isRecoveryActive(userId)
  useEffect(() => {
    if (authLoading) return
    const t = setTimeout(() => setGraceOver(true), GRACE_MS)
    return () => clearTimeout(t)
  }, [authLoading])

  // The error fragment (#error=…) has no use once read: keep it out of the address bar.
  useEffect(() => {
    if (linkError) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [linkError])

  let view: View
  if (linkError === 'expired' || sessionLost) view = 'expired'
  else if (linkError) view = 'invalid'
  else if (recovery && session) view = 'form'
  else if (authLoading || !graceOver) view = 'checking'
  else view = 'invalid'

  const update = (k: 'password' | 'confirm') => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm(f => ({ ...f, [k]: e.target.value }))
    setProblem(null)
  }

  const handleSave = async () => {
    const bad = checkNewPassword(form.password, form.confirm)
    if (bad === 'short') { setProblem(`Ο κωδικός θέλει τουλάχιστον ${MIN_PASSWORD_LENGTH} χαρακτήρες.`); return }
    if (bad === 'mismatch') { setProblem('Οι δύο κωδικοί δεν είναι ίδιοι.'); return }
    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: form.password })
      if (error) {
        const code = (error as { code?: string }).code
        if (code === 'same_password') setProblem('Ο νέος κωδικός πρέπει να είναι διαφορετικός από τον παλιό.')
        else if (code === 'weak_password') setProblem('Ο κωδικός είναι πολύ αδύναμος. Διάλεξε πιο μεγάλο ή πιο σύνθετο.')
        else if (error.status === 401 || error.status === 403 || code === 'session_not_found' || code === 'session_expired') {
          clearRecovery()
          setSessionLost(true)
        } else setProblem('Δεν αποθηκεύτηκε. Δοκίμασε ξανά σε λίγο.')
        return
      }
      // Every other device and browser of this account must log in again.
      const others = await supabase.auth.signOut({ scope: 'others' })
        .catch(() => ({ error: new Error('offline') }))
      clearRecovery()
      const role = useAuthStore.getState().profile?.role
      if (others.error) {
        toast.success('Ο κωδικός άλλαξε. Αν έχεις συνδεθεί και σε άλλη συσκευή, αποσυνδέσου κι από εκεί.', { duration: 6000 })
      } else {
        toast.success('Ο κωδικός άλλαξε. Οι άλλες συσκευές αποσυνδέθηκαν.', { duration: 4000 })
      }
      navigate(dashboardFor(role), { replace: true })
    } catch {
      setProblem('Δεν υπάρχει σύνδεση. Δοκίμασε ξανά.')
    } finally {
      setSaving(false)
    }
  }

  const requestNewLink = () => navigate('/auth', { replace: true, state: { mode: 'forgot' } })

  return (
    <div className="screen flex flex-col">
      <div className="bg-ink-1 px-8 pt-16 pb-10 flex-shrink-0">
        <h1 className="mb-3"><DelivrLogo variant="full" tone="dark" size="lg" /></h1>
        <p className="text-ink-3 text-sm">Νέος κωδικός</p>
      </div>

      <div className="flex-1 px-6 pt-8 pb-6 overflow-y-auto space-y-4">
        {view === 'checking' && (
          <div className="flex flex-col items-center gap-3 pt-8 text-sm text-ink-2" role="status">
            <Spinner />
            Έλεγχος συνδέσμου…
          </div>
        )}

        {(view === 'invalid' || view === 'expired') && (
          <div className="space-y-4">
            <h2 className="font-display font-bold text-lg text-ink-1">
              {view === 'expired' ? 'Ο σύνδεσμος έληξε' : 'Ο σύνδεσμος δεν ισχύει'}
            </h2>
            <p className="text-sm text-ink-2">
              Ο σύνδεσμος για νέο κωδικό ισχύει 60 λεπτά και μόνο μία φορά. Ζήτα νέο σύνδεσμο και
              άνοιξέ τον από το πιο πρόσφατο email.
            </p>
            <p className="text-xs text-ink-3">This reset link has expired or was already used. Ask for a new one.</p>
            <button type="button" className="btn btn-primary btn-lg" onClick={requestNewLink}>
              Ζήτα νέο σύνδεσμο
            </button>
          </div>
        )}

        {view === 'form' && (
          <form className="space-y-4" noValidate onSubmit={e => { e.preventDefault(); void handleSave() }}>
            <div>
              <h2 className="font-display font-bold text-lg text-ink-1">Όρισε νέο κωδικό</h2>
              {session?.user?.email && (
                <p className="text-sm text-ink-2 mt-1">Για τον λογαριασμό {session.user.email}</p>
              )}
              <p className="text-xs text-ink-3 mt-1">Choose a new password (at least {MIN_PASSWORD_LENGTH} characters).</p>
            </div>

            <div>
              <label className="input-label" htmlFor="new-password">Νέος κωδικός</label>
              <div className="input-wrapper">
                <span className="text-ink-3">🔒</span>
                <input id="new-password" className="input-field" type={show ? 'text' : 'password'}
                  placeholder={`Τουλάχιστον ${MIN_PASSWORD_LENGTH} χαρακτήρες`} autoComplete="new-password"
                  value={form.password} onChange={update('password')} minLength={MIN_PASSWORD_LENGTH} />
                <button type="button" className="text-xs text-brand font-semibold"
                  onClick={() => setShow(s => !s)} aria-pressed={show}>
                  {show ? 'Απόκρυψη' : 'Εμφάνιση'}
                </button>
              </div>
            </div>

            <div>
              <label className="input-label" htmlFor="confirm-password">Ξανά ο νέος κωδικός</label>
              <div className="input-wrapper">
                <span className="text-ink-3">🔒</span>
                <input id="confirm-password" className="input-field" type={show ? 'text' : 'password'}
                  placeholder="Γράψ' τον ξανά" autoComplete="new-password"
                  value={form.confirm} onChange={update('confirm')} />
              </div>
            </div>

            {problem && (
              <p role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {problem}
              </p>
            )}

            <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
              {saving ? <Spinner size={20} color="white" /> : 'Αποθήκευση κωδικού'}
            </button>
            <p className="text-xs text-ink-3 text-center">
              Μετά την αλλαγή, όλες οι άλλες συσκευές σου αποσυνδέονται.
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
