import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import { MotionLayout } from './MotionLayout'
import { leaving } from './route'

// The page behind is inert, so move focus in on open and back out on close.
export function useDialogFocus(ref: RefObject<HTMLElement | null>) {
  const [opener] = useState(() => document.activeElement)
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
    return () => {
      if (document.activeElement === document.body && opener instanceof HTMLElement) opener.focus()
    }
  }, [opener])
}

// A form ignores clicks outside it, and asks before Escape or Back drops
// entries. `edited` covers changes that do not come from typing.
export function Modal({
  title,
  close,
  form = false,
  edited = false,
  children,
}: {
  title: string
  close: () => void
  form?: boolean
  edited?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const [typed, setTyped] = useState(false)
  const [asking, ask] = useState(false)
  const keep = useRef<HTMLButtonElement>(null)
  const guarded = form && (typed || edited)
  useDialogFocus(ref)
  useEffect(() => keep.current?.focus(), [asking])
  useEffect(() => {
    // Focus can fall to the page when a focused row is removed, so listen above the dialog.
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      if (asking) {
        ask(false)
        ref.current?.focus({ preventScroll: true })
      } else if (guarded) ask(true)
      else close()
    }
    function leave(e: Event) {
      if (guarded) {
        e.preventDefault()
        ask(true)
      } else close()
    }
    function warn(e: BeforeUnloadEvent) {
      if (guarded) e.preventDefault()
    }
    window.addEventListener('keydown', key)
    window.addEventListener(leaving, leave)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener(leaving, leave)
      window.removeEventListener('beforeunload', warn)
    }
  })
  return (
    <MotionLayout
      layoutKey={children}
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !form) close()
      }}
    >
      <section
        ref={ref}
        tabIndex={-1}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onInput={() => setTyped(true)}
      >
        <div className="row">
          <h2>{title}</h2>
          <div className="spacer" />
          <button title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
        {asking && (
          <div className="keep-editing" role="alertdialog" aria-label="Discard these entries?">
            <span>Discard these entries?</span>
            <div className="spacer" />
            <button type="button" className="danger" onClick={close}>
              Discard
            </button>
            <button type="button" ref={keep} onClick={() => ask(false)}>
              Keep editing
            </button>
          </div>
        )}
      </section>
    </MotionLayout>
  )
}
