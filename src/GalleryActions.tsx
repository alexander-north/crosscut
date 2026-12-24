import { useEffect, useState } from 'react'
import { Check, Globe2, Heart, Link2, LockKeyhole } from 'lucide-react'
import { planLink } from './route'
import type { Document, Projects } from './projects'
import { Modal } from './Modal'

export function HeartButton({ item, p }: { item: Document; p: Projects }) {
  const label = p.account ? (item.hearted ? 'Remove heart' : 'Heart project') : 'Sign in to heart projects'
  return (
    <button
      className="heart"
      title={label}
      aria-label={label + ' · ' + item.title}
      aria-pressed={!!item.hearted}
      disabled={p.busy}
      onClick={() => (p.account ? void p.heart(item) : p.report('Sign in to heart public projects.'))}
    >
      <Heart fill={item.hearted ? 'currentColor' : 'none'} />
      {item.hearts ?? 0}
    </button>
  )
}

export function CopyLink({ id, report }: { id: string; report: (message: string) => void }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(timer)
  }, [copied])
  async function copy() {
    const link = planLink(id)
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      report('Copy this link: ' + link)
    }
  }
  return (
    <button title="Copy a link to this plan" aria-label="Copy link" onClick={() => void copy()}>
      {copied ? <Check /> : <Link2 />}
      <span className="wide" role="status">
        {copied ? 'Link copied' : 'Copy link'}
      </span>
    </button>
  )
}

export function VisibilityDialog({ item, p, close }: { item: Document; p: Projects; close: () => void }) {
  const action = item.public ? 'Make private' : 'Make public'
  const Icon = item.public ? LockKeyhole : Globe2
  const guest = !p.account
  return (
    <Modal title={action + '?'} close={close}>
      <p>
        <b>{item.title}</b>
      </p>
      {guest ? (
        <p>
          Sign in to publish. Your original stays on this device. You can review the design again before
          sharing a copy from your account.
        </p>
      ) : item.public ? (
        <p>
          This removes the project from the public list and clears its hearts. You can edit it again. Anyone
          who already copied or downloaded it keeps their copy.
        </p>
      ) : (
        <p>
          Anyone can see the title, all parts including hidden items, and measurements. Anyone can copy or
          download the plan. {item.design.stock && 'This includes the stock list and cut plan. '}This saved
          revision becomes view-only until you make it private.
        </p>
      )}
      <div className="row dialog-actions">
        <button autoFocus onClick={close} disabled={p.busy}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={p.busy}
          onClick={async () => {
            if (guest) {
              try {
                sessionStorage.setItem(
                  'crosscut.publishGuest',
                  JSON.stringify({ id: item.id, revision: item.revision }),
                )
              } catch {
                p.report('This browser cannot remember your project. Export it as JSON before signing in.')
                return
              }
              p.login()
            } else if (await p.visibility(item, !item.public)) close()
          }}
        >
          <Icon />
          {guest ? 'Sign in' : action}
        </button>
      </div>
    </Modal>
  )
}
