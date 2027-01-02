import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { driverOrderAction, getDriverOrders, type DriverAction, type DriverOrder } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { money, dateTime, relativeMinutes, phoneE164, num, fullAddress } from '@/lib/format'
import { driverPayment } from '@/lib/payment'
import { Spinner, EmptyState } from '@/components/ui'
import { Card, StatCard, StatusChip, Tabs } from '@/admin/ui'

const DRIVER_ERRORS: Record<string, string> = {
  ALREADY_TAKEN: 'Την πήρε άλλος διανομέας.',
  BAD_TRANSITION: 'Η παραγγελία έχει ήδη αλλάξει κατάσταση.',
  ORDER_CLOSED: 'Η παραγγελία έχει κλείσει.',
  ORDER_NOT_FOUND: 'Η παραγγελία δεν βρέθηκε.',
  FORBIDDEN: 'Δεν έχεις δικαίωμα για αυτή την παραγγελία.',
  AUTH_REQUIRED: 'Συνδέσου ξανά.',
}

function mapsHref(lat: number | null | undefined, lng: number | null | undefined, fallback: string) {
  return lat && lng
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fallback)}`
}

function OrderCard({ order, onAction, busy }: {
  order: DriverOrder; busy: boolean; onAction: (action: DriverAction) => void
}) {
  const addr = order.delivery_address
  const dest = fullAddress(addr?.street, addr?.area, addr?.city)
  const mine = !!order.driver_id
  const pay = driverPayment(order, money(order.total))

  return (
    <div className="dash-card p-4">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-black">{order.order_number ?? order.id.slice(0, 8)}</span>
            <StatusChip status={order.status} />
          </div>
          <p className="text-xs text-ink-2 mt-0.5">
            {order.stores?.name} · {relativeMinutes(order.created_at)}′ πριν
          </p>
        </div>
        <div className="text-right">
          <p className="font-display font-black text-lg">{money(order.total)}</p>
          <p className="text-[11px] text-ink-3">{pay.note}</p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-2 text-sm">
        <div className="bg-surface-2 rounded-xl p-2.5">
          <p className="text-[11px] uppercase text-ink-3 font-bold">Παραλαβή</p>
          <p className="font-semibold">{order.stores?.name}</p>
          <p className="text-ink-2 text-xs">{order.stores?.address}</p>
          <div className="flex gap-2 mt-2">
            <a className="btn btn-secondary btn-sm flex-1"
               href={mapsHref(order.stores?.lat, order.stores?.lng, order.stores?.address ?? '')}
               target="_blank" rel="noopener noreferrer">🗺️ Πλοήγηση</a>
            {order.stores?.phone && (
              <a className="btn btn-secondary btn-sm" href={`tel:${phoneE164(order.stores.phone)}`}>📞</a>
            )}
          </div>
        </div>

        <div className="bg-surface-2 rounded-xl p-2.5">
          <p className="text-[11px] uppercase text-ink-3 font-bold">Παράδοση</p>
          <p className="font-semibold">{addr?.label ?? order.guest_name}</p>
          <p className="text-ink-2 text-xs">{dest}</p>
          {(addr?.floor || addr?.doorbell) && (
            <p className="text-ink-3 text-[11px]">{[addr?.floor, addr?.doorbell].filter(Boolean).join(' · ')}</p>
          )}
          {addr?.notes && (
            <p className="text-ink-3 text-[11px] italic">{addr.notes}</p>
          )}
          <div className="flex gap-2 mt-2">
            <a className="btn btn-secondary btn-sm flex-1"
               href={mapsHref(addr?.lat, addr?.lng, dest)}
               target="_blank" rel="noopener noreferrer">🗺️ Πλοήγηση</a>
            {order.guest_phone && (
              <a className="btn btn-secondary btn-sm" href={`tel:${phoneE164(order.guest_phone)}`}>📞</a>
            )}
          </div>
        </div>
      </div>

      {order.customer_notes && (
        <p className="text-xs bg-amber-50 border border-amber-100 rounded-lg px-2 py-1.5 mt-2">
          📝 {order.customer_notes}
        </p>
      )}

      <div className="mt-3">
        {!mine && (
          <button className="btn btn-primary btn-md w-full" disabled={busy}
                  onClick={() => onAction('take')}>
            🙋 Ανάληψη παραγγελίας
          </button>
        )}
        {mine && order.status === 'ready' && (
          <button className="btn btn-primary btn-md w-full" disabled={busy}
                  onClick={() => onAction('on_the_way')}>
            🛵 Παρέλαβα — ξεκινάω
          </button>
        )}
        {mine && (order.status === 'on_the_way' || order.status === 'picked_up') && (
          <button className="btn btn-primary btn-md w-full" disabled={busy}
                  onClick={() => onAction('delivered')}>
            ✓ Παραδόθηκε{pay.collected}
          </button>
        )}
      </div>
    </div>
  )
}

export default function DriverApp() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user, profile, signOut } = useAuthStore()
  const [tab, setTab] = useState<'available' | 'mine' | 'done'>('mine')
  const [online, setOnline] = useState(true)

  const ordersQ = useQuery({
    queryKey: ['driver-orders', user?.id],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: getDriverOrders,
  })

  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: DriverAction }) => driverOrderAction(id, action),
    onSuccess: () => {
      toast.success('Ενημερώθηκε')
      void qc.invalidateQueries({ queryKey: ['driver-orders', user?.id] })
    },
    onError: (e) => {
      toast.error(DRIVER_ERRORS[(e as Error).message] ?? 'Δεν έγινε η αλλαγή. Δοκίμασε ξανά.')
      void qc.invalidateQueries({ queryKey: ['driver-orders', user?.id] })
    },
  })

  if (!user) return null
  if (ordersQ.isLoading) {
    return <div className="dash-container py-20 flex justify-center"><Spinner size={30} /></div>
  }

  const all = ordersQ.data ?? []
  const available = all.filter(o => !o.driver_id && ['confirmed', 'preparing', 'ready'].includes(o.status))
  const mine = all.filter(o => o.driver_id === user.id && o.status !== 'delivered' && o.status !== 'cancelled')
  const done = all.filter(o => o.driver_id === user.id && o.status === 'delivered')

  const earnings = done.reduce((s, o) => s + num(o.delivery_fee), 0)
  const cashHeld = done.filter(o => o.payment_method === 'cash').reduce((s, o) => s + num(o.total), 0)

  const list = tab === 'available' ? available : tab === 'mine' ? mine : done

  return (
    <div className="dash-container px-4 md:px-6 py-4">
      <header className="flex items-center justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h1 className="font-display font-black text-2xl">Διανομή</h1>
          <p className="text-xs text-ink-3">{profile?.full_name ?? user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-brand w-4 h-4" checked={online}
                   onChange={e => setOnline(e.target.checked)} />
            {online ? '🟢 Διαθέσιμος' : '⚪ Εκτός βάρδιας'}
          </label>
          <button className="btn btn-ghost btn-md" onClick={() => { void signOut(); navigate('/auth') }}>Έξοδος</button>
        </div>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard icon="📦" label="Διαθέσιμες" value={available.length} tone="brand" />
        <StatCard icon="🛵" label="Σε εξέλιξη" value={mine.length} />
        <StatCard icon="✅" label="Παραδόθηκαν (24ω)" value={done.length} />
        <StatCard icon="💶" label="Μετρητά στα χέρια" value={money(cashHeld)}
                  sub={`Μεταφορικά: ${money(earnings)}`} tone="success" />
      </div>

      <Tabs
        tabs={[
          { id: 'available', label: 'Διαθέσιμες', badge: available.length },
          { id: 'mine', label: 'Οι δικές μου', badge: mine.length },
          { id: 'done', label: 'Ολοκληρωμένες' },
        ]}
        active={tab}
        onChange={setTab}
      />

      <div className="py-4 space-y-3">
        {!online && tab === 'available' && (
          <Card><p className="text-sm text-ink-2">Είσαι εκτός βάρδιας. Ενεργοποίησε τη διαθεσιμότητα για να αναλάβεις παραγγελίες.</p></Card>
        )}

        {ordersQ.isError && (
          <Card><p role="alert" className="text-sm text-ink-2">
            {(ordersQ.error as Error).message === 'FORBIDDEN'
              ? 'Ο λογαριασμός σου δεν είναι λογαριασμός διανομέα.'
              : 'Δεν φορτώθηκαν οι παραγγελίες. Γίνεται νέα προσπάθεια κάθε 20″.'}
          </p></Card>
        )}

        {list.length === 0 && !ordersQ.isError && (
          <EmptyState emoji="🛵" title="Καμία παραγγελία εδώ"
                      subtitle={tab === 'available' ? 'Προς το παρόν δεν εμφανίζονται εδώ ελεύθερες παραγγελίες. Όσες σου ανατεθούν είναι στο «Οι δικές μου».' : undefined} />
        )}

        {tab === 'done'
          ? (
            <Card>
              <table className="dash-table">
                <thead><tr><th>Αριθμός</th><th>Κατάστημα</th><th>Παράδοση</th><th>Σύνολο</th><th>Ώρα</th></tr></thead>
                <tbody>
                  {done.map(o => (
                    <tr key={o.id}>
                      <td className="font-mono text-xs">{o.order_number}</td>
                      <td>{o.stores?.name}</td>
                      <td className="text-ink-2">{o.delivery_address?.label ?? o.guest_name}</td>
                      <td className="font-semibold">{money(o.total)}</td>
                      <td className="text-xs text-ink-3">{dateTime(o.delivered_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )
          : list.map(o => (
            <OrderCard key={o.id} order={o} busy={act.isPending}
                       onAction={action => act.mutate({ id: o.id, action })} />
          ))}
      </div>
    </div>
  )
}
