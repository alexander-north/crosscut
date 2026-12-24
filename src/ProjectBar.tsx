import { useState, useEffect, type ReactNode } from 'react'
import { CopyLink, HeartButton, VisibilityDialog } from './GalleryActions'
import {
  Save,
  Files,
  Globe2,
  Undo2,
  Redo2,
  Printer,
  Download,
  History as HistoryIcon,

  LogOut,
  ArrowUpRight,
  Pencil,
  RefreshCw,
} from 'lucide-react'
import type { Projects } from './projects'
import { accountSite } from './accountSite'
import { Revisions } from './Revisions'
import { Modal } from './Modal'
import { SignOutDialog } from './SignOutDialog'
import { PrintPreview } from './PrintPreview'

export function Account({ project: p }: { project: Projects }) {
  const site = accountSite(location.hostname)
  return p.account ? (
    <button title={p.account.name + ' · Sign out'} onClick={p.logout}>
      <span className="user">{p.account.name}</span>
      <LogOut />
    </button>
  ) : p.signIn ? (
    <button onClick={p.login}>Sign in</button>
  ) : site ? (
    <a
      className="site"
      title="Open the sign-in site. Local projects stay on this hostname."
      href={site}
      target="_blank"
      rel="noreferrer"
    >
      Account site <ArrowUpRight size={13} />
    </a>
  ) : null
}

export function useProjectBar(p: Projects, blocked: boolean, alignment?: ReactNode) {
  const [withdraw, setWithdraw] = useState(false)
  const readOnly = !!p.doc.public
  const [history, setHistory] = useState(false)
  const modal = !!p.leaving || !!p.losing || withdraw || history
  const [printing, print] = useState(false)
  const [name, rename] = useState<string | null>(null)
  const { unit, title } = p.design
  const close = () => print(false)
  const rev = p.dirty ? 0 : p.doc.revision
  function finishRename() {
    if (name?.trim() && name.trim() !== title) p.commit({ ...p.design, title: name.trim() })
    rename(null)
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        close()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault()
      if (blocked || modal || !p.ready || p.busy || printing || (!e.ctrlKey && !e.metaKey)) return
      const key = e.key.toLowerCase()
      if ((key === 'p' || key === 's') && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        e.target.blur()
        requestAnimationFrame(() =>
          window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true })),
        )
        return
      }
      if (key === 'p') {
        e.preventDefault()
        print(true)
        return
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (readOnly) return
      if (key === 's') {
        e.preventDefault()
        void p.flush()
      }
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) p.redo()
        else p.undo()
      }
      if (key === 'y') {
        e.preventDefault()
        p.redo()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const controls = (
    <div className="project-controls" inert={blocked || modal || printing}>
      <div className="project-info">
        <div className="project">
          {name === null ? (
            <>
              <span title={title}>{title}</span>
              {!readOnly && (
                <button title="Rename project" aria-label="Rename project" onClick={() => rename(title)}>
                  <Pencil size={14} />
                </button>
              )}
            </>
          ) : (
            <input
              aria-label="Project name"
              maxLength={160}
              autoFocus
              value={name}
              onFocus={(e) => e.target.select()}
              onChange={(e) => rename(e.target.value)}
              onBlur={finishRename}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') rename(null)
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
          )}
        </div>
        {readOnly ? (
          <span className="public-label">
            <Globe2 size={13} />
            Public · View only
          </span>
        ) : (
          <small className={'saved' + (p.dirty ? ' dirty' : '')} role="status">
            {p.saving
              ? 'Saving…'
              : p.dirty
                ? 'Unsaved · Press Ctrl+S'
                : 'Rev ' + rev + ' · ' + (p.account ? 'Saved' : 'On this device')}
          </small>
        )}
        {!readOnly && p.account && (
          <button
            className="history-action"
            title="Revisions"
            aria-label="Revisions"
            onClick={() => setHistory(true)}
          >
            <HistoryIcon size={14} />
          </button>
        )}
      </div>
      <div className="edit-controls">
        {readOnly ? (
          <>
            <HeartButton item={p.doc} p={p} />
            <CopyLink id={p.doc.id} report={p.report} />
            {p.doc.mine ? (
              <button onClick={() => setWithdraw(true)}>Make private</button>
            ) : (
              <button
                title="Make a private copy"
                onClick={() =>
                  void p.create({ ...p.design, title: p.design.title.slice(0, 153) + ' (copy)' })
                }
              >
                <Files />
                Copy
              </button>
            )}
          </>
        ) : (
          <>
            <button title="Undo" disabled={!p.canUndo} onClick={p.undo}>
              <Undo2 />
            </button>
            <button title="Redo" disabled={!p.canRedo} onClick={p.redo}>
              <Redo2 />
            </button>
            {alignment}
          </>
        )}
        <i />
        <div className="switch" role="group" aria-label={readOnly ? 'Units shown to you' : 'Units'}>
          {(['in', 'mm'] as const).map((u) => (
            <button
              key={u}
              aria-pressed={unit === u}
              className={unit === u ? 'on' : ''}
              onClick={() => p.setUnit(u)}
            >
              {u}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
  const header = (
    <>
      <header inert={blocked || modal || printing}>
        <div className="brand">
          <img src="/mark.svg" alt="" width={32} />
          Crosscut
        </div>
        <span className="home-rule" />
        <a
          className="home-link"
          href={readOnly ? '/#public' : '/'}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            p.toHome()
          }}
        >
          Home
        </a>
        <div className="spacer" />
        <Account project={p} />
        {!readOnly && (
          <button
            className="double-outline save-action"
            title="Save project (Ctrl+S)"
            aria-keyshortcuts="Control+S Meta+S"
            disabled={p.saving}
            onClick={() => void p.flush()}
          >
            <Save />
            Save
          </button>
        )}
        <button
          disabled={!p.design.parts.length}
          title="Print drawings"
          className="double-outline"
          onClick={() => print(true)}
        >
          <Printer />
          Print
        </button>
      </header>
      {withdraw && <VisibilityDialog p={p} item={p.doc} close={() => setWithdraw(false)} />}
      {history && <Revisions p={p} item={p.doc} close={() => setHistory(false)} />}
      <SignOutDialog project={p} />
      {p.leaving && (
        <Modal title="Save changes?" close={() => p.leave('')}>
          <p>
            Save changes to <b>{p.design.title}</b> before leaving?
          </p>
          <div className="row dialog-actions">
            <button autoFocus onClick={() => p.leave('')}>
              Cancel
            </button>
            <button className="danger" disabled={p.saving} onClick={() => p.navigate(p.leaving, 'discard')}>
              Discard changes
            </button>
            <button className="primary" disabled={p.saving} onClick={() => p.navigate(p.leaving, 'save')}>
              Save
            </button>
          </div>
        </Modal>
      )}
      {p.saveError && (
        <div className="save-failure" role="alert">
          <span>{p.saveError}</span>
          {p.needsLogin && <button onClick={p.reauthenticate}>Sign in again</button>}
          <button onClick={() => void p.flush()}>
            <RefreshCw />
            Retry
          </button>
          <button onClick={p.exportJSON}>
            <Download />
            Export as JSON
          </button>
        </div>
      )}
      {printing && <PrintPreview design={p.design} revision={rev} close={close} />}
    </>
  )
  return { controls, header, modal: modal || printing, menuOpen: modal || printing || name !== null }
}
