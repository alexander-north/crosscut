import { StockEditor } from './StockEditor'
import { allocate } from './stock'
import { Ruler } from 'lucide-react'
import { MotionLayout } from './MotionLayout'
import { Home } from './Home'
import { usePartEditor } from './PartEditor'
import { translate, pasteGroup } from './selection'
import { Alignment } from './Alignment'
import { MovePad } from './drawing/MovePad'
import { useSketch } from './drawing/SketchOverlay'
import { ticks, format } from './units'
import { ClipboardPaste, Keyboard, ListChecks, SquareTerminal } from 'lucide-react'
import { flushSync } from 'react-dom'
import { useProjectBar } from './ProjectBar'
import { useProjects } from './projects'
import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react'
import {
  ChevronDown,
  Maximize2,
  Minimize2,
  LayoutGrid,
  Square,
  Pencil,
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
import { isAngled, views, type Design, type Part, type Point, type View } from './model'
import { duplicateParts, removeParts } from './bulk'
import { BulkActions } from './BulkActions'
import { Shortcuts } from './Shortcuts'
import { useWorkspace } from './workspace'

function Pane({
  slot,
  view,
  change,
  expand,
  full,
  children,
}: {
  slot: number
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
    <section className="pane" data-slot={slot}>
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
        {slot !== 4 && (
          <button title={full ? 'Restore layout' : 'Expand view'} onClick={expand}>
            {full ? <Minimize2 /> : <Maximize2 />}
          </button>
        )}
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
  const readOnly = !!project.doc.public
  // Taps add to the selection, for touch and for anyone who prefers it to Shift.
  const [choosing, setChoosing] = useState(false)
  const [picked, pick] = useState<string[]>(() => [
    design.parts.find((p) => p.kind === 'board')?.id ?? design.parts[0]?.id ?? '',
  ])
  const selected = picked.at(-1)
  const [preview, showPreview] = useState<Part[] | null>(null)
  const [angles, setAngles] = useState<View[]>([...views.slice(0, 4), 'Front'])
  const [layout, layoutSet] = useState('grid')
  const [full, expand] = useState<number | null>(null)
  const tools = useWorkspace(design.parts, project.doc.id, readOnly)
  const prior = useRef<{ angles: View[]; selected: string[] } | null>(null)
  function focus(i: number) {
    if (full === null) {
      prior.current = { angles, selected: picked }
      expand(i)
    } else {
      if (prior.current) {
        setAngles(prior.current.angles)
        pick(prior.current.selected)
      }
      expand(null)
      prior.current = null
    }
  }
  const { parts, unit } = design
  const part = parts.find((p) => p.id === selected) ?? parts.find((p) => picked.includes(p.id)) ?? parts[0]
  const ids = picked.filter((id) => parts.some((p) => p.id === id))
  if (!ids.length && part) ids.push(part.id)
  const many = ids.length > 1
  function select(id: string, additive = false) {
    if (!additive && !choosing) {
      pick([id])
      return
    }
    pick(ids.includes(id) ? (ids.length > 1 ? ids.filter((v) => v !== id) : ids) : [...ids, id])
  }
  function apply(next: Design, id?: string) {
    const target = next.parts.find((p) => p.id === id)
    if (target && !parts.some((p) => p.id === id)) tools.visibility([target.id], true)
    commit(next)
    if (target) pick([target.id])
  }
  const refocus = useRef(false)
  function remove(gone: string[]) {
    const at = parts.findIndex((p) => gone.includes(p.id))
    const left = parts.filter((p) => !gone.includes(p.id))
    commit(removeParts(design, gone))
    pick(left.length ? [left[Math.min(at, left.length - 1)].id] : [])
    refocus.current = true
    notify({
      text: (gone.length > 1 ? gone.length + ' parts' : gone[0]) + ' removed · Ctrl+Z to undo',
      long: true,
    })
  }
  // The focused row is gone. Continue from the next one instead of the page.
  useEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    if (document.activeElement === document.body)
      (
        document.querySelector<HTMLElement>('.list .primary-part > button') ??
        document.querySelector<HTMLElement>('aside .add-part')
      )?.focus()
  })
  function duplicate() {
    try {
      const { design: next, added } = duplicateParts(design, ids)
      commit(next)
      tools.visibility(added, true)
      pick(added)
      notify({ text: added.length + ' parts duplicated' })
    } catch (e) {
      report((e as Error).message)
    }
  }
  const [notice, notify] = useState<{ text: string; long?: boolean } | null>(null)
  const note = (text: string) => notify({ text, long: true })
  const [planning, setPlanning] = useState(false)
  const [helping, setHelping] = useState(false)
  const editor = usePartEditor({ design, part, apply, report, notify: note, remove: (id) => remove([id]) })
  const pencil = useSketch(design, apply, report)
  const drawing = pencil.enabled && !readOnly
  const measured = editor.proposal?.parts ?? parts
  const unplaced = useMemo(() => {
    const missing = design.stock ? allocate(measured, design.stock).missing : []
    return new Map(missing.map(({ part, reason }) => [part.id, reason]))
  }, [measured, design.stock])
  const shortage = unplaced.size
  const bar = useProjectBar(
    project,
    !!editor.dialog || planning || helping,
    <Alignment design={design} ids={ids} apply={commit} report={report} />,
  )
  const clipboard = useRef<{ source: Part[]; count: number } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(null), notice.long ? 5000 : 1800)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        bar.menuOpen ||
        planning ||
        helping ||
        editor.dialog ||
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
      if (event.key === '?' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        setHelping(true)
        return
      }
      const arrow = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(event.key)
      if (readOnly || (event.shiftKey && !arrow)) return
      if (window.getSelection()?.toString()) return
      if (event.key === 'Escape' && many && !drawing) {
        pick([part.id])
        setChoosing(false)
        return
      }
      const modified = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (!modified && key === 'p' && !event.repeat) {
        event.preventDefault()
        pencil.toggle()
        return
      }
      if (drawing || pencil.preview?.board) {
        if (key === 'escape' || key === 'backspace') {
          event.preventDefault()
          pencil.cancel()
        }
        return
      }
      if (modified && (key === 'z' || key === 'y')) notify(null)
      if (!modified && part && arrow) {
        event.preventDefault()
        const axis =
          key === 'pageup' || key === 'pagedown'
            ? 'z'
            : key === 'arrowleft' || key === 'arrowright'
              ? 'x'
              : 'y'
        const distance = event.shiftKey ? (unit === 'in' ? 1 : 10 / 25.4) : 1 / ticks(unit)
        const delta = ['arrowleft', 'arrowdown', 'pagedown'].includes(key) ? -distance : distance
        try {
          commit(translate(design, ids, { [axis]: delta }), axis + ' ' + ids.join(' '))
        } catch (e) {
          report((e as Error).message)
        }
        return
      }
      if (event.repeat) return
      if (!modified && (key === 'delete' || key === 'backspace') && part) {
        event.preventDefault()
        remove(ids)
      } else if (modified && key === 'c' && part) {
        event.preventDefault()
        clipboard.current = { source: parts.filter((p) => ids.includes(p.id)), count: 0 }
        notify({ text: (many ? ids.length + ' parts' : part.id) + ' copied · Ctrl+V to paste' })
      } else if (modified && key === 'v' && clipboard.current) {
        event.preventDefault()
        const saved = clipboard.current
        try {
          const next = pasteGroup(design, saved.source, saved.count + 1)
          const copy = next.parts[next.parts.length - 1]
          saved.count++
          commit(next)
          const added = next.parts.slice(parts.length).map((p) => p.id)
          tools.visibility(added, true)
          pick(added)
          notify({ text: (added.length > 1 ? added.length + ' parts' : copy.id) + ' pasted' })
        } catch (error) {
          report((error as Error).message)
        }
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  const scene = preview ?? measured
  const hiddenParts = scene.filter((p) => tools.hidden.has(p.id))
  const show = scene.filter((p) => !tools.hidden.has(p.id))
  useEffect(() => {
    const active = document.querySelector<HTMLElement>('.list .primary-part')
    if (active?.parentElement) {
      const list = active.parentElement
      if (active.offsetTop < list.scrollTop) list.scrollTop = active.offsetTop
      else if (active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = active.offsetTop + active.offsetHeight - list.clientHeight
    }
  }, [part?.id])
  function movement(id: string, pos: Point) {
    const origin = parts.find((p) => p.id === id)!
    return translate(design, ids.includes(id) ? ids : [id], {
      x: pos.x - origin.x,
      y: pos.y - origin.y,
      z: pos.z - origin.z,
    })
  }
  const drag = {
    selection: ids,
    additive: choosing,
    magnetic: tools.magnetic,
    parts: show,
    hiddenParts,
    unit,
    onPreview: (id: string, pos: Point | null) => {
      try {
        showPreview(pos ? movement(id, pos).parts : null)
      } catch {
        showPreview(null)
      }
    },
    onMove: readOnly
      ? undefined
      : (id: string, pos: Point) => {
          try {
            commit(movement(id, pos))
          } catch (e) {
            report((e as Error).message)
          }
        },
  }
  return (
    <MotionLayout
      className="app"
      layoutKey={parts}
      visibilityKey={tools.hidden}
      direct={!!preview || drawing}
    >
      {bar.header}
      {(!project.ready || project.busy) && <div className="loading" aria-busy="true" />}
      <main style={tools.style} inert={bar.modal || planning || helping}>
        <div ref={tools.paneArea} className="workspace">
          <div className="bar editor-bar">
            {bar.controls}
            <div className="view-controls">
              {!readOnly && (
                <button
                  title="Pencil (P)"
                  aria-label="Pencil"
                  aria-pressed={drawing}
                  className={drawing ? 'active' : ''}
                  onClick={pencil.toggle}
                >
                  <Pencil />
                </button>
              )}
              {tools.controls}
              <i />
              {[LayoutGrid, Columns2, Rows2, Square].map((Icon, j) => (
                <button
                  key={j}
                  title={['Four views', 'Side by side', 'Stacked', 'Single view'][j]}
                  className={
                    layout === ['grid', 'columns', 'rows', 'single'][j] && full == null ? 'active' : ''
                  }
                  onClick={() => {
                    layoutSet(['grid', 'columns', 'rows', 'single'][j])
                    expand(null)
                  }}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </div>
          {scene.length || drawing ? (
            <div className={'panes ' + (full == null ? layout : 'single')}>
              {angles.map(
                (view, i) =>
                  (full !== null
                    ? i === full
                    : layout === 'single'
                      ? i === 4
                      : i < (layout === 'grid' ? 4 : 2)) && (
                    <Pane
                      slot={i}
                      key={i}
                      view={view}
                      change={(v) => setAngles(angles.map((a, j) => (i === j ? v : a)))}
                      expand={() => focus(i)}
                      full={full !== null}
                    >
                      <Projection
                        key={tools.reset + view}
                        zoom={tools.zoom}
                        {...drag}
                        // A sketch works from the committed design, so finish a pending edit first.
                        sketch={
                          !readOnly && (drawing || !many) && !preview && !editor.proposal ? pencil : undefined
                        }
                        onMove={drawing ? undefined : drag.onMove}
                        view={view}
                        selected={part?.id}
                        onSelect={select}
                      />
                    </Pane>
                  ),
              )}
            </div>
          ) : (
            <div className="empty">
              <Box size={36} />
              {readOnly ? (
                <h2>Empty project</h2>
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
            {!readOnly && (
              <button
                title="Stock and cuts"
                className={'stock-toggle' + (shortage ? ' shortage' : '')}
                onClick={() => setPlanning(true)}
              >
                <Ruler />
                Stock{shortage ? ' · ' + shortage + ' short' : design.stock ? ' · Fits' : ''}
              </button>
            )}
            {!readOnly && !drawing && tools.magnetic && show.some(isAngled) && (
              <small className="magnet-tip" role="status">
                Magnet snaps to bounding boxes. Angled faces may leave gaps.
              </small>
            )}
            <span aria-live="polite" title={editor.linked.map((c) => c.part.id + ' · ' + c.delta).join('\n')}>
              {editor.proposal
                ? editor.linked.length
                  ? 'Also moving · ' + editor.linked.map((c) => c.part.id).join(', ')
                  : 'Preview · Enter to keep, Esc to cancel'
                : drawing
                  ? pencil.draft
                    ? 'Place opposite corner · Esc to cancel'
                    : 'Pencil · Draw a rectangle or drag a green handle to resize · P to exit'
                  : (notice?.text ??
                    (many ? ids.length + ' selected' : part ? part.id + ' · ' + part.name : 'No selection'))}
            </span>
            <div className="spacer" />
            {tools.zoom > 1 && <small className="pan-tip">Shift + drag to pan</small>}Grid ·{' '}
            {unit === 'in' ? '1/16″' : '1 mm'}
            <button
              className="help"
              title="Shortcuts and measurements (?)"
              aria-label="Shortcuts and measurements"
              onClick={() => setHelping(true)}
            >
              <Keyboard />
            </button>
          </footer>
        </div>
        {tools.divider}
        <aside>
          <div className="bar">
            <Layers />
            <span>Parts</span>
            <small>{parts.length}</small>
            <div className="spacer" />
            {!readOnly && (
              <>
                <button
                  title="Select multiple"
                  aria-label="Select multiple"
                  aria-pressed={choosing}
                  className={choosing ? 'active' : ''}
                  onClick={() => setChoosing(!choosing)}
                >
                  <ListChecks />
                </button>
                <button title="Move by instruction" onClick={() => editor.set('move')}>
                  <SquareTerminal />
                </button>
                <button title="Paste parts" onClick={() => editor.set('paste')}>
                  <ClipboardPaste />
                </button>
                <button className="double-outline add-part" onClick={() => editor.set('create')}>
                  <Plus />
                  Add part
                </button>
              </>
            )}
          </div>
          <div className="list">
            {parts.map((p) => {
              const hidden = tools.hidden.has(p.id)
              const label = (hidden ? 'Show ' : 'Hide ') + p.name + ' · ' + p.id
              return (
                <div
                  key={p.id}
                  className={
                    'part-line' +
                    (ids.includes(p.id) ? ' chosen' : '') +
                    (p.id === part?.id ? ' primary-part' : '') +
                    (hidden ? ' muted' : '')
                  }
                >
                  <button
                    aria-pressed={ids.includes(p.id)}
                    aria-keyshortcuts="Delete Backspace Control+C Control+V"
                    title={p.name}
                    onClick={(event) => select(p.id, event.shiftKey)}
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
                    {unplaced.has(p.id) && (
                      <small className="stock-short" title={unplaced.get(p.id)}>
                        Short
                      </small>
                    )}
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
          {part &&
            (readOnly ? (
              <div className="inspector readonly">
                <h2>{part.name}</h2>
                <div className="meta">{part.material}</div>
                <h3>Length × width × thickness</h3>
                <p>{[part.length, part.width, part.thickness].map((n) => format(n, unit)).join(' × ')}</p>
                <h3>Position · X Y Z</h3>
                <p>{[part.x, part.y, part.z].map((n) => format(n, unit)).join(' · ')}</p>
                {project.doc.id === 'cubby-bench' && (
                  <a
                    className="site"
                    target="_blank"
                    rel="noreferrer"
                    href="https://www.ana-white.com/woodworking-projects/1x12-cubby-bench"
                  >
                    Based on Ana White’s 1×12 Cubby Bench ↗
                  </a>
                )}
              </div>
            ) : (
              <>
                {many ? (
                  <BulkActions
                    key={ids.join(' ') + unit}
                    design={design}
                    ids={ids}
                    hidden={tools.hidden}
                    apply={commit}
                    duplicate={duplicate}
                    remove={() => remove(ids)}
                    show={(visible) => tools.visibility(ids, visible)}
                    notify={note}
                  />
                ) : (
                  editor.inspector
                )}
                <div className="transform-dock">
                  {many ? (
                    <div className="meta">
                      Move selection
                      <br />X / Y · Arrow keys
                      <br />Z · Page Up / Down
                    </div>
                  ) : (
                    editor.turns
                  )}
                  <MovePad {...drag} part={part} />
                </div>
              </>
            ))}
        </aside>
      </main>
      {planning && (
        <StockEditor design={design} selected={part} commit={commit} close={() => setPlanning(false)} />
      )}
      {editor.dialog}
      {helping && <Shortcuts unit={unit} close={() => setHelping(false)} />}
      {error && (
        <button className="error" role="alert" onClick={() => report('')}>
          {error} ×
        </button>
      )}
    </MotionLayout>
  )
}
