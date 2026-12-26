import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Open dialogs, last one on top. Only the top one answers the keyboard, so
// Escape in «Νέα ζώνη» does not also close the store form behind it.
const open: HTMLElement[] = []

/**
 * Keyboard behaviour of a modal dialog: focus moves in, Tab stays in, Escape
 * closes, and focus returns to where it was. Put the ref on an element with
 * tabIndex={-1}.
 */
export function useDialog<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const before = document.activeElement as HTMLElement | null
    open.push(el)
    if (!el.contains(before)) el.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== el) return
      if (e.key === 'Escape') { close.current(); return }
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.getClientRects().length > 0)
      if (!items.length) { e.preventDefault(); return }
      const first = items[0], last = items[items.length - 1]
      const at = document.activeElement
      const outside = !el.contains(at)
      if (e.shiftKey ? at === first || at === el || outside : at === last || outside) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const i = open.indexOf(el)
      if (i >= 0) open.splice(i, 1)
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  return ref
}
