import { menuExit, MotionLayout } from './MotionLayout'
import { useState, useEffect, useRef } from 'react'
import { designPrompt, exampleJSON } from './designPrompt'
import {
  ArrowUpRight,
  Globe2,
  LockKeyhole,
  FileUp,
  Clock3,
  Download,
  Ellipsis,
  Files,
  History as HistoryIcon,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { Drawing, DesignPreview } from './DesignPreview'
import { Revisions } from './Revisions'
import { Modal } from './Modal'
import { SignOutDialog } from './SignOutDialog'
import { downloadDesign } from './exportDesign'
import { example } from './design'
import { Account } from './ProjectBar'
import type { Document, Projects, Recovery } from './projects'
import type { Design } from './model'
import { CopyLink, HeartButton, VisibilityDialog } from './GalleryActions'
import './home.css'

type Action =
  | { type: 'New project' }
  | { type: 'Rename' | 'Delete' | 'Duplicate' | 'Copy' | 'Visibility' | 'Revisions'; item: Document }
  | { type: 'Discard draft'; draft: Recovery }
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export function Home({ project: p, opened }: { project: Projects; opened?: () => void }) {
  const [candidate, setCandidate] = useState<Design | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [menu, setMenu] = useState('')
  const [dialog, setDialog] = useState<Action | null>(null)
  const [name, setName] = useState('')
  const [json, setJson] = useState('')
  const [invalid, setInvalid] = useState('')
  const [prompt, setPrompt] = useState<'' | 'copied' | 'manual'>('')
  const [checking, setChecking] = useState(false)
  const close = () => {
    if (!checking && !p.busy) {
      setDialog(null)
      setMenu('')
    }
  }
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(designPrompt)
      setPrompt('copied')
    } catch {
      setPrompt('manual')
    }
  }
  function editJSON(text: string) {
    setJson(text)
    setInvalid('')
    setCandidate(null)
  }
  useEffect(() => {
    if (!json.trim() || dialog?.type !== 'New project') return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const { parseDesignJson } = await import('./designJson')
        if (cancelled) return
        setCandidate(parseDesignJson(json, name))
        setInvalid('')
      } catch (e) {
        if (!cancelled) {
          setCandidate(null)
          setInvalid((e as Error).message)
        }
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [name, json, dialog])
  async function readFile(input?: File) {
    if (!input) return
    if (input.size > 4194304) {
      setInvalid('Choose a JSON file up to 4 MB.')
      return
    }
    setChecking(true)
    try {
      const text = await input.text()
      if (!text.trim()) throw Error('That file is empty. Choose a JSON design.')
      editJSON(text)
    } catch (e) {
      setInvalid((e as Error).message)
    } finally {
      setChecking(false)
    }
  }
  function show(action: Action) {
    setMenu('')
    editJSON('')
    setPrompt('')
    setName(
      !('item' in action)
        ? ''
        : action.type === 'Duplicate' || action.type === 'Copy'
          ? action.item.title.slice(0, 153) + ' (copy)'
          : action.item.title,
    )
    setDialog(action)
  }
  const danger = dialog?.type === 'Delete' || dialog?.type === 'Discard draft'
  async function enter(action: Promise<boolean>) {
    if (await action) {
      opened?.()
      close()
    }
  }
  async function submit() {
    if (!dialog) return
    const title = name.trim()
    switch (dialog.type) {
      case 'New project': {
        if (!json.trim())
          return enter(p.create({ title: title || 'Untitled project', unit: 'in', parts: [] }))
        setChecking(true)
        try {
          const { parseDesignJson } = await import('./designJson')
          const candidate = parseDesignJson(json, title)
          await enter(p.create(candidate))
        } catch (e) {
          setInvalid((e as Error).message)
        } finally {
          setChecking(false)
        }
        return
      }
      case 'Copy':
      case 'Duplicate':
        return enter(p.create({ ...dialog.item.design, title }))
      case 'Discard draft':
        if (await p.discard(dialog.draft)) close()
        return
      case 'Delete':
        if (await p.remove(dialog.item)) close()
        return
      case 'Rename':
        if (await p.rename(dialog.item, title)) close()
        return
    }
  }
  return (
    <MotionLayout
      layoutKey={p.projects}
      className="project-home"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !dialog) close()
      }}
    >
      <header inert={!!dialog || !!p.losing}>
        <div className="brand">
          <img src="/mark.svg" alt="" width={32} />
          Crosscut
        </div>
        <div className="spacer" />
        {p.ready && <Account project={p} />}
      </header>
      <SignOutDialog project={p} />
      <main inert={!!dialog || !!p.losing || !p.ready || p.busy}>
        <div className="gallery-heading">
          <div>
            <h1>Projects</h1>
            <small>
              {!p.ready
                ? 'Loading…'
                : p.gallery
                  ? 'View and copy shared plans'
                  : p.account
                    ? 'Private to your account'
                    : 'Saved in this browser on this device'}
            </small>
          </div>
          <div className="spacer" />
          <button title="Refresh projects" onClick={() => void p.browse()}>
            <RefreshCw />
          </button>
          <button className="primary" onClick={() => show({ type: 'New project' })}>
            <Plus />
            New project
          </button>
        </div>
        <div className="library-tabs">
          <button aria-pressed={!p.gallery} onClick={() => void p.browse(0, false)}>
            <LockKeyhole />
            Private
          </button>
          {(p.signIn || p.gallery) && (
            <button aria-pressed={p.gallery} onClick={() => void p.browse(0, true)}>
              <Globe2 />
              Public
            </button>
          )}
        </div>
        {p.guestPlan && (
          <div className="recovery">
            <span>
              Publish a copy of <b>{p.guestPlan.title}</b> from this account?
            </span>
            <div className="spacer" />
            <button onClick={p.clearGuest}>Cancel</button>
            <button onClick={() => show({ type: 'Visibility', item: p.guestPlan! })}>Review</button>
          </div>
        )}
        {!p.gallery &&
          p.drafts.map((draft) => (
            <div className="recovery" key={draft.key}>
              <Clock3 />
              <span>
                Unsaved changes to <b>{draft.design.title}</b>
              </span>
              <div className="spacer" />
              <button onClick={() => show({ type: 'Discard draft', draft })}>Discard…</button>
              <button onClick={() => void enter(p.recover(draft))}>Recover project</button>
            </div>
          ))}
        {p.ready && (
          <div className="gallery">
            {p.projects.map((item) => (
              <article key={item.id}>
                <button className="project-card" onClick={() => void enter(p.open(item.id))}>
                  <Drawing design={item.design} />
                  <span className="card-caption">
                    <b>{item.title}</b>
                    <small>
                      {date.format(new Date(item.updatedAt))} · Rev {item.revision}
                    </small>
                  </span>
                </button>
                {item.public && (
                  <>
                    <span className="public-label">
                      <Globe2 size={13} />
                      {item.mine ? 'Public · Yours' : 'Public'}
                    </span>
                    <HeartButton p={p} item={item} />
                  </>
                )}
                <button
                  className="card-menu"
                  aria-label={'Options for ' + item.title}
                  aria-expanded={menu === item.id}
                  onClick={() => setMenu(item.id)}
                >
                  <Ellipsis />
                </button>
                {menu === item.id && (
                  <>
                    <div className="scrim" onClick={close} />
                    <div className="menu" ref={menuExit}>
                      {!item.public && (
                        <button onClick={() => show({ type: 'Rename', item })}>
                          <Pencil />
                          Rename
                        </button>
                      )}
                      {p.signIn && (!item.public || item.mine) && (
                        <button onClick={() => show({ type: 'Visibility', item })}>
                          {item.public ? (
                            <>
                              <LockKeyhole />
                              Make private
                            </>
                          ) : (
                            <>
                              <Globe2 />
                              Make public
                            </>
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => show({ type: item.public && !item.mine ? 'Copy' : 'Duplicate', item })}
                      >
                        <Files />
                        {item.public && !item.mine ? 'Copy' : 'Duplicate'}
                      </button>
                      {item.public ? (
                        <CopyLink id={item.id} report={p.report} />
                      ) : (
                        p.account && (
                          <button onClick={() => show({ type: 'Revisions', item })}>
                            <HistoryIcon />
                            Revisions
                          </button>
                        )
                      )}
                      <button
                        onClick={() => {
                          close()
                          downloadDesign(item.design)
                        }}
                      >
                        <Download />
                        Export as JSON
                      </button>
                      {!item.public && (
                        <button className="danger" onClick={() => show({ type: 'Delete', item })}>
                          <Trash2 />
                          Delete
                        </button>
                      )}
                    </div>
                  </>
                )}
              </article>
            ))}
            {!p.gallery && !p.more && (
              <article>
                <button className="project-card example" onClick={() => void enter(p.create(example()))}>
                  <Drawing design={example()} />
                  <span className="card-caption">
                    <b>Desk backboard</b>
                    <small>Start from example</small>
                  </span>
                  <ArrowUpRight />
                </button>
              </article>
            )}
          </div>
        )}
        {p.more && (
          <button className="more-projects" onClick={() => void p.browse(p.projects.length)}>
            Load more projects
          </button>
        )}
      </main>
      {dialog?.type === 'Visibility' ? (
        <VisibilityDialog p={p} item={dialog.item} close={close} />
      ) : dialog?.type === 'Revisions' ? (
        <Revisions p={p} item={dialog.item} close={close} />
      ) : (
        dialog && (
          <Modal
            title={
              { Delete: 'Delete project?', 'Discard draft': 'Discard unsaved changes?' }[dialog.type as string] ??
              dialog.type
            }
            form={dialog.type === 'New project'}
            edited={!!json}
            close={close}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
            >
              {dialog.type === 'Discard draft' ? (
                <p>
                  This removes the unsaved changes to <b>{dialog.draft.design.title}</b> from this browser. Saved
                  projects are not affected. This cannot be undone.
                </p>
              ) : dialog.type === 'Delete' ? (
                <p>
                  This permanently deletes <b>{dialog.item.title}</b>
                  {p.account ? ' and all its revisions' : ''}. This cannot be undone.
                </p>
              ) : (
                <label>
                  Project name
                  <input
                    className="control"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required={dialog.type !== 'New project'}
                    placeholder={json.trim() ? 'Use the JSON title' : 'Untitled project'}
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    maxLength={160}
                  />
                </label>
              )}
              {dialog.type === 'New project' && (
                <div className="design-import">
                  <div className="row">
                    <label htmlFor="design-json">
                      Design JSON <small>(optional)</small>
                    </label>
                    <div className="spacer" />
                    <a href="/design-v1.schema.json" target="_blank" rel="noreferrer">
                      v1 schema <ArrowUpRight size={13} />
                    </a>
                  </div>
                  <input
                    type="file"
                    hidden
                    accept=".json,application/json"
                    ref={file}
                    onChange={(e) => {
                      void readFile(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  <textarea
                    id="design-json"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      if (e.dataTransfer.files.length) {
                        e.preventDefault()
                        void readFile(e.dataTransfer.files[0])
                      }
                    }}
                    rows={6}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    aria-invalid={!!invalid}
                    aria-describedby={invalid ? 'json-error' : undefined}
                    value={json}
                    onChange={(e) => editJSON(e.target.value)}
                    placeholder="Paste JSON, drop a .json file here or leave blank."
                  />
                  {invalid && (
                    <p id="json-error" role="alert">
                      {invalid}
                    </p>
                  )}
                  <div className="row">
                    <button type="button" onClick={() => file.current?.click()}>
                      <FileUp />
                      Open JSON
                    </button>
                    <div className="spacer" />
                    <button
                      type="button"
                      onClick={copyPrompt}
                      title="Copy instructions and an example for your AI assistant"
                    >
                      <Files />
                      {prompt === 'copied' ? 'Prompt copied' : 'Copy AI prompt'}
                    </button>
                    <div className="spacer" />
                    {json.trim() ? (
                      <a href="/design-v1.example.json" target="_blank" rel="noreferrer">
                        View example <ArrowUpRight size={13} />
                      </a>
                    ) : (
                      <button type="button" onClick={() => editJSON(exampleJSON)}>
                        Use example
                      </button>
                    )}
                  </div>
                  {candidate && !invalid && <DesignPreview design={candidate} />}
                  {prompt === 'manual' && (
                    <label>
                      Copy this prompt manually
                      <textarea
                        readOnly
                        rows={4}
                        value={designPrompt}
                        autoFocus
                        onFocus={(e) => e.target.select()}
                      />
                    </label>
                  )}
                </div>
              )}
              <div className="row dialog-actions">
                <button type="button" autoFocus={danger} onClick={close}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={danger ? 'primary danger' : 'primary'}
                  disabled={
                    (!name.trim() && !danger && dialog.type !== 'New project') || p.busy || checking || !!invalid
                  }
                >
                  {dialog.type === 'New project' ? 'Create project' : dialog.type === 'Discard draft' ? 'Discard' : dialog.type}
                </button>
              </div>
            </form>
          </Modal>
        )
      )}
      {p.busy && <div className="loading" aria-busy="true" />}
      {p.error && (
        <button className="error" role="alert" onClick={() => p.report('')}>
          {p.error} ×
        </button>
      )}
    </MotionLayout>
  )
}
