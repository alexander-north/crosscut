import { useState, useEffect, type ReactNode } from 'react'
import {
  Undo2,
  Redo2,
  ChevronDown,
  Printer,
  FolderOpen,
  Files,
  LogOut,
  X,
  ArrowUpRight,
  Pencil,
  RefreshCw,
} from 'lucide-react'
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
  const [menu, set] = useState<'' | 'menu' | 'rename' | 'copy' | 'print'>('')
  const [name, rename] = useState('')
  const [sheets, choose] = useState<PaperProps['sheets']>('both')
  const { unit, title } = p.design
  const close = () => set('')
  const rev = p.dirty ? 0 : p.doc.revision
  function nameDialog(copy: boolean) {
    rename(copy ? title.slice(0, 153) + ' (copy)' : title)
    set(copy ? 'copy' : 'rename')
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        close()
        return
      }
      if (blocked || !p.ready || p.busy || menu || (!e.ctrlKey && !e.metaKey)) return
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
        set('print')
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
          <button
            title={title}
            aria-expanded={menu === 'menu'}
            aria-label={'Project menu · ' + title}
            onClick={() => set(menu === 'menu' ? '' : 'menu')}
          >
            <span>{title}</span>
            <ChevronDown size={15} />
          </button>
          {menu === 'menu' && (
            <>
              <div className="scrim" onClick={close} />
              <div className="menu">
                <button onClick={p.toHome}>
                  <FolderOpen />
                  All projects
                </button>
                <button onClick={() => nameDialog(false)}>
                  <Pencil />
                  Rename…
                </button>
                <button onClick={() => nameDialog(true)}>
                  <Files />
                  Save a copy…
                </button>
              </div>
            </>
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
        <button
          className="brand"
          title="All projects"
          aria-label="Crosscut · All projects"
          onClick={p.toHome}
        >
          <img src="/mark.svg" alt="" width={32} />
          Crosscut
        </button>
        <div className="spacer" />
        <Account project={p} />
        <button
          disabled={!p.design.parts.length}
          title="Print drawings"
          className="double-outline"
          onClick={() => set('print')}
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
          <button onClick={() => nameDialog(true)}>
            <Files />
            Save a copy
          </button>
        </div>
      )}
      {(menu === 'rename' || menu === 'copy') && (
        <Modal title={menu === 'copy' ? 'Save a copy' : 'Rename project'} close={close}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (menu === 'copy') {
                if (await p.copy(name)) close()
              } else {
                p.commit({ ...p.design, title: name.trim() })
                close()
              }
            }}
          >
            <label>
              Project name
              <input
                className="control"
                value={name}
                autoFocus
                onFocus={(e) => e.target.select()}
                onChange={(e) => rename(e.target.value)}
                required
                maxLength={160}
              />
            </label>
            <p>{p.account ? 'Private to ' + p.account.name : 'Stored in this browser on this device.'}</p>
            <button className="primary" disabled={p.busy || !name.trim()}>
              {menu === 'copy' ? 'Save copy' : 'Rename'}
            </button>
          </form>
        </Modal>
      )}
      {menu === 'print' && (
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
  return { controls, header, menuOpen: !!menu }
}
