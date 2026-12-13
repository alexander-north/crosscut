import { Home } from './Home'
import { usePartEditor, ReviewChange } from './PartEditor'
import { axes, resolve, move } from './design'
import { ClipboardPaste, SquareTerminal } from 'lucide-react'
import { flushSync } from 'react-dom'
import { useProjectBar } from './ProjectBar'
import { useProjects } from './projects'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ChevronDown,
  Maximize2,
  Minimize2,
  LayoutGrid,
  Columns2,
  Rows2,
  Box,
  Plus,
  Eye,
  EyeOff,
  Layers,
  PanelTop,
  Cuboid,
  Component,
  RectangleHorizontal,
} from 'lucide-react'
import { Projection } from './drawing'
import { views, type Design, type Part, type View } from './model'
import { pastePart, without } from './parts'
import { useWorkspace } from './workspace'

function Pane({
  view,
  change,
  expand,
  full,
  children,
}: {
  view: View
  change: (v: View) => void
  expand: () => void
  full: boolean
  children: ReactNode
}) {
  const direction = {
    'Three-quarter': 'Front right',
    Top: 'Front ↓',
    Underside: 'Front ↑',
    Side: 'Front ←',
    Front: 'Right →',
    Back: 'Right ←',
  }[view]
  const Icon =
    view === 'Three-quarter' ? Box : view === 'Top' || view === 'Underside' ? PanelTop : RectangleHorizontal
  return (
    <section className="pane">
      <div className="pane-head">
        <label className="view">
          <Icon />
          {view}
          <ChevronDown size={14} />
          <select aria-label="View angle" value={view} onChange={(e) => change(e.target.value as View)}>
            {views.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <small className="direction">{direction}</small>
        <div className="spacer" />
        <button title={full ? 'Restore layout' : 'Expand view'} onClick={expand}>
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div
        className="drawing"
        onPointerDownCapture={() => {
          const field = document.activeElement
          if (field instanceof HTMLInputElement) flushSync(() => field.blur())
        }}
      >
        {children}
      </div>
    </section>
  )
}
export function Studio() {
  const project = useProjects()
  if (project.home) return <Home project={project} />
  return <Editor key={project.doc.id} project={project} />
}
function Editor({ project }: { project: ReturnType<typeof useProjects> }) {
  const { design, commit, error, report } = project
  const [selected, select] = useState(
    () => design.parts.find((p) => p.kind === 'board')?.id ?? design.parts[0]?.id ?? '',
  )
  const [preview, showPreview] = useState<Part[] | null>(null)
  const [angles, setAngles] = useState(views.slice(0, 4))
  const [layout, layoutSet] = useState('grid')
  const [full, expand] = useState<number | null>(null)
  const tools = useWorkspace(design.parts, project.doc.id)
  const prior = useRef<{ angles: View[]; selected: string } | null>(null)
  function focus(i: number) {
    if (full === null) {
      prior.current = { angles, selected }
      expand(i)
    } else {
      if (prior.current) {
        setAngles(prior.current.angles)
        select(prior.current.selected)
      }
      expand(null)
      prior.current = null
    }
  }
  const { parts, unit } = design
  const part = parts.find((p) => p.id === selected) ?? parts[0]
  const [proposal, propose] = useState<{ next: Design; id?: string } | null>(null)
  function apply(next: Design, id?: string, preview = false) {
    const dependent =
      id &&
      next.parts.some((p) => {
        const old = parts.find((o) => o.id === p.id)
        return old && p.id !== id && axes.some((a) => Math.abs(p[a] - old[a]) > 1e-9)
      })
    const target = next.parts.find((p) => p.id === id)
    if (target && !parts.some((p) => p.id === id)) tools.visibility([target.id], true)
    if (preview || dependent) {
      propose({ next, id })
      return
    }
    commit(next)
    if (target) select(target.id)
  }
  const editor = usePartEditor({ design, part, apply, report })
  const bar = useProjectBar(project, !!proposal || !!editor.dialog)
  const clipboard = useRef<{ source: Part; count: number } | null>(null)
  const [notice, notify] = useState<{ text: string; deleted?: boolean } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(null), notice.deleted ? 4000 : 1800)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        bar.menuOpen ||
        editor.dialog ||
        proposal ||
        preview ||
        project.busy ||
        !project.ready
      )
        return
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')
      )
        return
      if (window.getSelection()?.toString()) return
      const modified = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (modified && (key === 'z' || key === 'y')) notify(null)
      if (event.repeat) return
      if (!modified && key === 'delete' && part) {
        event.preventDefault()
        commit(without(design, part.id))
        notify({ text: part.id + ' removed · Ctrl+Z to undo', deleted: true })
      } else if (modified && key === 'c' && part) {
        event.preventDefault()
        clipboard.current = { source: part, count: 0 }
        notify({ text: part.id + ' copied · Ctrl+V to paste' })
      } else if (modified && key === 'v' && clipboard.current) {
        event.preventDefault()
        const saved = clipboard.current
        try {
          const next = pastePart(design, saved.source, saved.count + 1)
          const copy = next.parts[next.parts.length - 1]
          saved.count++
          apply(next, copy.id)
          notify({ text: copy.id + ' pasted' })
        } catch (error) {
          report((error as Error).message)
        }
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  const show = (proposal?.next.parts ?? preview ?? parts).filter((p) => !tools.hidden.has(p.id))
  useEffect(() => {
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') propose(null)
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [])
  useEffect(() => {
    const active = document.querySelector<HTMLElement>('.list .chosen')
    if (active?.parentElement) {
      const list = active.parentElement
      if (active.offsetTop < list.scrollTop) list.scrollTop = active.offsetTop
      else if (active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = active.offsetTop + active.offsetHeight - list.clientHeight
    }
  }, [part?.id])
  function choose(p: Part) {
    select(p.id)
  }
  return (
    <div className="app" data-review={proposal ? 'true' : undefined}>
      {bar.header}
      {(!project.ready || project.busy) && <div className="loading" aria-busy="true" />}
      <main style={tools.style} className={proposal ? 'reviewing' : ''}>
        <div ref={tools.paneArea} className="workspace" inert={!!proposal}>
          <div className="bar editor-bar">
            {bar.controls}
            <div className="view-controls">
              {tools.controls}
              <i />
              {[LayoutGrid, Columns2, Rows2].map((Icon, j) => (
                <button
                  key={j}
                  title={['Four views', 'Side by side', 'Stacked'][j]}
                  className={layout === ['grid', 'columns', 'rows'][j] && full == null ? 'active' : ''}
                  onClick={() => {
                    layoutSet(['grid', 'columns', 'rows'][j])
                    expand(null)
                  }}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </div>
          {show.length ? (
            <div className={'panes ' + (full == null ? layout : 'single')}>
              {angles.map(
                (view, i) =>
                  (full !== null ? i === full : layout === 'grid' || i < 2) && (
                    <Pane
                      key={i}
                      view={view}
                      change={(v) => setAngles(angles.map((a, j) => (i === j ? v : a)))}
                      expand={() => focus(i)}
                      full={full !== null}
                    >
                      <Projection
                        key={tools.reset}
                        zoom={tools.zoom}
                        magnetic={tools.magnetic}
                        parts={show}
                        unit={unit}
                        view={view}
                        selected={proposal?.id ?? part?.id}
                        onSelect={select}
                        onPreview={(id, pos) => {
                          if (!pos) return showPreview(null)
                          try {
                            showPreview(
                              resolve({
                                ...design,
                                parts: parts.map((p) => (p.id === id ? move(p, pos) : p)),
                              }).parts,
                            )
                          } catch {
                            showPreview(null)
                          }
                        }}
                        onMove={(id, pos) =>
                          editor.edit(
                            move(
                              parts.find((p) => p.id === id)!,
                              pos,
                            ),
                          )
                        }
                      />
                    </Pane>
                  ),
              )}
            </div>
          ) : (
            <div className="empty">
              <Box size={36} />
              {parts.length ? (
                <>
                  <h2>All parts hidden</h2>
                  <button
                    className="primary"
                    onClick={() =>
                      tools.visibility(
                        parts.map((p) => p.id),
                        true,
                      )
                    }
                  >
                    <Eye />
                    Show all
                  </button>
                </>
              ) : (
                <>
                  <h2>Start your drawing</h2>
                  <button className="double-outline" onClick={() => editor.set('create')}>
                    <Plus />
                    Add board
                  </button>
                </>
              )}
            </div>
          )}
          <footer>
            <span aria-live="polite">
              {notice?.text ?? (part ? part.id + ' · ' + part.name : 'No selection')}
            </span>
            <div className="spacer" />
            {tools.zoom > 1 && <small className="pan-tip">Shift + drag to pan</small>}Grid ·{' '}
            {unit === 'in' ? '1/16″' : '1 mm'}
          </footer>
        </div>
        {tools.divider}
        <aside>
          {proposal ? (
            <ReviewChange
              before={design}
              next={proposal.next}
              apply={() => {
                commit(proposal.next)
                if (proposal.id) select(proposal.id)
                propose(null)
              }}
              close={() => propose(null)}
            />
          ) : (
            <>
              <div className="bar">
                <Layers />
                <span>Parts</span>
                <small>{parts.length}</small>
                <div className="spacer" />
                <button title="Move by instruction" onClick={() => editor.set('move')}>
                  <SquareTerminal />
                </button>
                <button title="Paste parts" onClick={() => editor.set('paste')}>
                  <ClipboardPaste />
                </button>
                <button className="double-outline" onClick={() => editor.set('create')}>
                  <Plus />
                  Add part
                </button>
              </div>
              <div className="list">
                {parts.map((p) => {
                  const hidden = tools.hidden.has(p.id)
                  const label = (hidden ? 'Show ' : 'Hide ') + p.name + ' · ' + p.id
                  return (
                    <div
                      key={p.id}
                      className={
                        'part-line' + (p.id === part?.id ? ' chosen' : '') + (hidden ? ' muted' : '')
                      }
                    >
                      <button
                        aria-pressed={p.id === part?.id}
                        aria-keyshortcuts="Delete Control+C Control+V"
                        title={p.name}
                        onClick={() => choose(p)}
                      >
                        {p.kind === 'board' ? (
                          <Cuboid />
                        ) : p.kind === 'hardware' ? (
                          <Component />
                        ) : (
                          <RectangleHorizontal />
                        )}
                        <code>{p.id}</code>
                        <span>{p.name}</span>
                      </button>
                      <button
                        className="visibility"
                        title={label}
                        aria-label={label}
                        aria-pressed={!hidden}
                        onClick={() => tools.visibility([p.id], hidden)}
                      >
                        {hidden ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  )
                })}
              </div>
              {editor.inspector}
            </>
          )}
        </aside>
      </main>
      {editor.dialog}
      {error && (
        <button className="error" role="alert" onClick={() => report('')}>
          {error} ×
        </button>
      )}
    </div>
  )
}
