import { useState, useEffect, type ReactNode } from 'react'
import { Undo2, Redo2, Printer, Download, LogOut, X, ArrowUpRight, Pencil, RefreshCw } from 'lucide-react'
import type { Projects } from './projects'
import type { PaperProps } from './model'
import { Paper } from './paper'

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <section className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row">
          <h2>{title}</h2>
          <div className="spacer" />
          <button title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}

export function Account({ project: p }: { project: Projects }) {
  return p.account ? (
    <button title={p.account.name + ' · Sign out'} onClick={p.logout}>
      <span className="user">{p.account.name}</span>
      <LogOut />
    </button>
  ) : p.signIn ? (
    <button onClick={p.login}>Sign in</button>
  ) : location.hostname.endsWith('.workers.dev') ? (
    <a
      className="site"
      title="Open the sign-in site. Local projects stay on this hostname."
      href="https://crosscut.northstarsoftware.com"
      target="_blank"
      rel="noreferrer"
    >
      Account site <ArrowUpRight size={13} />
    </a>
  ) : null
}

export function useProjectBar(p: Projects, blocked: boolean) {
  const [printing, print] = useState(false)
  const [name, rename] = useState<string | null>(null)
  const [sheets, choose] = useState<PaperProps['sheets']>('both')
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
      if (blocked || !p.ready || p.busy || printing || (!e.ctrlKey && !e.metaKey)) return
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
    <div className="project-controls" inert={blocked}>
      <div className="project-info">
        <div className="project">
          {name === null ? (
            <>
              <span title={title}>{title}</span>
              <button title="Rename project" aria-label="Rename project" onClick={() => rename(title)}>
                <Pencil size={14} />
              </button>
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
        <small className="saved" role="status">
          {p.saveError
            ? 'Unsaved'
            : p.saving || p.dirty
              ? 'Saving…'
              : 'Rev ' + rev + ' · ' + (p.account ? 'Saved' : 'On this device')}
        </small>
      </div>
      <div className="edit-controls">
        <button title="Undo" disabled={!p.canUndo} onClick={p.undo}>
          <Undo2 />
        </button>
        <button title="Redo" disabled={!p.canRedo} onClick={p.redo}>
          <Redo2 />
        </button>
        <i />
        <div className="switch">
          {(['in', 'mm'] as const).map((u) => (
            <button
              key={u}
              className={unit === u ? 'on' : ''}
              onClick={() => p.commit({ ...p.design, unit: u })}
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
      <header inert={blocked}>
        <div className="brand">
          <img src="/mark.svg" alt="" width={32} />
          Crosscut
        </div>
        <span className="home-rule" />
        <a
          className="home-link"
          href="/"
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
      {printing && (
        <div className="preview" role="dialog" aria-label="Print drawings">
          <div className="bar">
            <button onClick={close}>
              <X />
              Close
            </button>
            <div className="spacer" />
            <select
              aria-label="Drawing sheets"
              value={sheets}
              onChange={(e) => choose(e.target.value as typeof sheets)}
            >
              <option value="both">Both sheets</option>
              <option value="concept">01 · Concept</option>
              <option value="parts">02 · Parts</option>
            </select>
            <div className="spacer" />
            <button className="double-outline" onClick={() => window.print()}>
              <Printer />
              Print / PDF
            </button>
          </div>
          <div className="pages">
            <Paper design={p.design} revision={rev} sheets={sheets} />
          </div>
        </div>
      )}
    </>
  )
  return { controls, header, menuOpen: printing || name !== null }
}
