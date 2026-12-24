import { Projection } from './drawing'
import { HardwarePicker, hardwareFields, hardwareName, hardwarePreset, normalizeHardware } from './hardware'
import { useState } from 'react'
import { Copy, Link2, Trash2, PencilLine } from 'lucide-react'
import type { Part, Unit, Design, Axis, Anchor, RotationStep } from './model'
import { axes, move, resolve, rotatePart } from './design'
import { Field } from './Field'
import { format, measure, approximate, readField, rounding, snap, MeasurementError } from './units'
import { orientations, edges, kinds, nextId, newBoard, change, readRows, instruction } from './parts'
import { Modal } from './Modal'

type Editor = {
  design: Design
  part?: Part
  apply: (next: Design, id?: string) => void
  report: (message: string) => void
  notify: (message: string) => void
}
type Problem = { field?: string; message: string } | null
const problemFrom = (e: unknown): Problem => ({
  field: e instanceof MeasurementError ? e.field : undefined,
  message: (e as Error).message,
})
type Input = 'create' | 'duplicate' | 'edit' | 'paste' | 'move' | 'remove' | 'links' | ''
const dims = ['length', 'width', 'thickness'] as const
function caption(p: Part, key: (typeof dims)[number]) {
  if (key === 'width' && p.orientation[1] === 'z') return 'Depth'
  return key[0].toUpperCase() + key.slice(1)
}
function measurements(part: Part) {
  return part.kind === 'hardware'
    ? hardwareFields(part)
    : dims.map((key) => ({ key, label: caption(part, key), value: part[key] }))
}
function snappedPreset(p: Part, unit: Unit) {
  const result = { ...p }
  for (const field of hardwareFields(p)) result[field.key] = snap(field.value, unit)
  return normalizeHardware(result)
}
function selectOptions(values: Record<string, string>) {
  return Object.entries(values).map(([v, name]) => (
    <option key={v} value={v}>
      {name}
    </option>
  ))
}
function Details({
  design,
  initial,
  edit,
  close,
  apply,
  notify,
}: Editor & { initial: Part; edit: boolean; close: () => void }) {
  const [part, set] = useState(initial)
  const unit = design.unit
  const fields = measurements(part)
  const [draft, write] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<Problem>(null)
  // Typed positions still apply after the size fields change meaning.
  const keepPosition = () => write(({ x, y, z }) => JSON.parse(JSON.stringify({ x, y, z })))
  const positions = axes.map((key) => ({ key, label: key.toUpperCase(), value: part[key] }))
  function selectKind(kind: Part['kind']) {
    if (kind === 'hardware' || part.kind === 'hardware') keepPosition()
    const id = edit ? part.id : nextId(design.parts, kind)
    if (kind === 'hardware') {
      set(snappedPreset(hardwarePreset({ ...part, id }, 'screw'), unit))
    } else if (part.kind === 'hardware') {
      const defaults = initial.kind === 'hardware' ? newBoard(design.parts, undefined, unit) : initial
      set({ ...defaults, id, kind, x: part.x, y: part.y, z: part.z, anchors: part.anchors })
    } else set({ ...part, kind, id })
  }
  function proposal() {
    const updated = { ...part, name: part.name.trim(), material: part.material.trim() }
    if (!updated.name) throw Error('Enter a part name.')
    const pos: Partial<Record<Axis, number>> = {}
    const notes: string[] = []
    for (const { key: k, label, value } of [...fields, ...positions]) {
      const val = draft[k]
      if (val === undefined || val === measure(value, unit)) continue
      const place = k === 'x' || k === 'y' || k === 'z'
      const n = readField(val, unit, { key: k, label, positive: !place })
      const note = rounding(val, unit)
      if (note) notes.push(note)
      if (place) pos[k] = n
      else updated[k] = n
    }
    const p = move(normalizeHardware(updated), pos)
    const next = edit ? change(design, p) : resolve({ ...design, parts: [...design.parts, p] })
    return { next, notes }
  }
  return (
    <Modal title={(edit ? 'Edit ' : 'Add ') + part.id} close={close} form edited={part !== initial}>
      <form
        className="entry"
        onInput={() => setProblem(null)}
        onSubmit={(e) => {
          e.preventDefault()
          const { elements } = e.currentTarget
          try {
            const { next, notes } = proposal()
            apply(next, part.id)
            if (notes.length) notify(notes.join(' · '))
            close()
          } catch (error) {
            const found = problemFrom(error)
            setProblem(found)
            const field = found?.field && elements.namedItem(found.field)
            if (field instanceof HTMLInputElement) field.focus()
          }
        }}
      >
        <label>
          Name
          <input
            className="control"
            autoFocus
            required
            maxLength={160}
            onFocus={(e) => e.target.select()}
            value={part.name}
            onChange={(e) => set({ ...part, name: e.target.value })}
          />
        </label>
        <div className="pair">
          <label>
            Type
            <select
              className="control"
              value={part.kind}
              onChange={(e) => selectKind(e.target.value as Part['kind'])}
            >
              {selectOptions(kinds)}
            </select>
          </label>
          <label>
            Material
            <input
              className="control"
              maxLength={160}
              value={part.material}
              onChange={(e) => set({ ...part, material: e.target.value })}
            />
          </label>
        </div>
        {part.kind === 'hardware' && (
          <HardwarePicker
            part={part}
            onChange={(p) => {
              keepPosition()
              set(snappedPreset(p, unit))
            }}
          />
        )}
        <label>
          Orientation
          <select
            className="control"
            value={part.orientation}
            onChange={(e) => set({ ...part, orientation: e.target.value as Part['orientation'] })}
          >
            {selectOptions(orientations)}
          </select>
        </label>
        {[fields, positions].map((group, i) => (
          <div
            key={i === 0 ? (part.hardware ?? part.kind) : 'pos'}
            className={'fields' + (group.length === 4 ? ' four' : '')}
          >
            {group.map(({ key, label, value }) => (
              <label className="field" key={key}>
                {label}
                <span>
                  <input
                    required
                    name={key}
                    aria-label={label}
                    aria-invalid={problem?.field === key}
                    aria-describedby={problem?.field === key ? 'part-problem' : undefined}
                    value={draft[key] ?? measure(value, unit)}
                    onChange={(e) => write({ ...draft, [key]: e.target.value })}
                  />
                  <small>
                    {approximate(value, unit) ? '≈ ' : ''}
                    {unit}
                  </small>
                </span>
              </label>
            ))}
          </div>
        ))}
        <small>
          Position uses the left, bottom and rear corner. Positive X goes right, Y up and Z toward the front.
        </small>
        {edit && !problem && <Impact design={design} proposal={() => proposal().next} />}
        <ProblemText id="part-problem" problem={problem} />
        <button className="primary">{edit ? 'Update part' : 'Add to design'}</button>
      </form>
    </Modal>
  )
}
function ProblemText({ id, problem }: { id: string; problem: Problem }) {
  return problem ? (
    <p id={id} className="problem" role="alert">
      {problem.message}
    </p>
  ) : null
}
function Attachments({ design, part, close, apply }: Editor & { part: Part; close: () => void }) {
  const [links, set] = useState({ ...part.anchors })
  const [offsets, write] = useState<Partial<Record<Axis, string>>>({})
  const [problem, setProblem] = useState<Problem>(null)
  const unit = design.unit
  function edit(axis: Axis, a?: Anchor) {
    if (links[axis]?.target !== a?.target) write({ ...offsets, [axis]: undefined })
    set({ ...links, [axis]: a })
  }
  function proposal() {
    const anchors = { ...links }
    for (const a of axes) {
      const link = anchors[a],
        raw = offsets[a]
      if (link && raw !== undefined && raw !== measure(link.offset, unit))
        anchors[a] = { ...link, offset: readField(raw, unit, { key: a, label: a.toUpperCase() + ' offset' }) }
    }
    return change(design, { ...part, anchors })
  }
  return (
    <Modal title={'Attach ' + part.id} close={close} form>
      <p>
        Align one edge or centre with another part. Offsets follow the positive axis direction. Choose Free to
        keep the current position.
      </p>
      <form
        className="entry"
        onInput={() => setProblem(null)}
        onSubmit={(e) => {
          e.preventDefault()
          try {
            apply(proposal(), part.id)
            close()
          } catch (err) {
            setProblem(problemFrom(err))
          }
        }}
      >
        {axes.map((axis) => {
          const link = links[axis]
          return (
            <div className="relation" key={axis}>
              <label className="row">
                <b>{axis.toUpperCase()}</b>
                <select
                  aria-label={axis + ' target'}
                  className="control"
                  value={link?.target ?? ''}
                  onChange={(e) =>
                    edit(
                      axis,
                      e.target.value ? { target: e.target.value, from: 0, to: 0, offset: 0 } : undefined,
                    )
                  }
                >
                  <option value="">Free · {format(part[axis], unit)}</option>
                  {design.parts
                    .filter((p) => p.id !== part.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id} · {p.name}
                      </option>
                    ))}
                </select>
              </label>
              {link && (
                <div className="fields" key={link.target}>
                  {(['from', 'to'] as const).map((k) => (
                    <label className="field" key={k}>
                      {k === 'from' ? part.id : link.target}
                      <select
                        className="control"
                        aria-label={axis + ' ' + k}
                        value={link[k]}
                        onChange={(e) => edit(axis, { ...link, [k]: Number(e.target.value) })}
                      >
                        {edges[axis].map((edge, j) => (
                          <option key={edge} value={j / 2}>
                            {edge}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label className="field">
                    Offset
                    <span>
                      <input
                        name={axis}
                        aria-label={axis + ' offset'}
                        aria-invalid={problem?.field === axis}
                        aria-describedby={problem?.field === axis ? 'link-problem' : undefined}
                        value={offsets[axis] ?? measure(link.offset, unit)}
                        onChange={(e) => write({ ...offsets, [axis]: e.target.value })}
                      />
                      <small>{unit}</small>
                    </span>
                  </label>
                </div>
              )}
            </div>
          )
        })}
        {!problem && <Impact design={design} proposal={proposal} />}
        <ProblemText id="link-problem" problem={problem} />
        <button className="primary">Apply attachments</button>
      </form>
    </Modal>
  )
}
function Impact({ design, proposal }: { design: Design; proposal: () => Design }) {
  let next: Design
  try {
    next = proposal()
  } catch (error) {
    return <p role="status">{(error as Error).message}</p>
  }
  const deltas = changes(design, next)
  if (!deltas.length) return null
  return (
    <div className="impact" role="status">
      <b>Position changes</b>
      {deltas.map(({ part, delta }) => (
        <div key={part.id}>
          {part.id} · {delta}
        </div>
      ))}
    </div>
  )
}
function changes(before: Design, after: Design) {
  return after.parts.flatMap((p, i) => {
    const old = before.parts[i]
    if (!old || p.id !== old.id) return []
    const diff = axes.filter((a) => Math.abs(p[a] - old[a]) > 1e-8)
    return diff.length
      ? [
          {
            part: p,
            delta: diff
              .map(
                (a) =>
                  a.toUpperCase() + ' ' + format(old[a], before.unit) + ' → ' + format(p[a], before.unit),
              )
              .join(' · '),
          },
        ]
      : []
  })
}
function ImportParts({
  design,
  apply,
  close,
  command,
}: Editor & { close: () => void; command: boolean }) {
  const [text, set] = useState('')
  const [chosen, pick] = useState('')
  const [problem, setProblem] = useState<Problem>(null)
  let candidates: Part[] = [],
    target: Part | undefined,
    proposed: Design | undefined,
    error = ''
  if (command && text.trim())
    try {
      const cmd = instruction(text, design)
      candidates = cmd.matches
      target = candidates.length === 1 ? candidates[0] : candidates.find((p) => p.id === chosen)
      if (target) proposed = cmd.apply(target)
    } catch (e) {
      error = (e as Error).message
    }
  function submit() {
    try {
      if (command) {
        if (!proposed || !target) return
        apply(proposed, target.id)
      } else {
        const next = readRows(text, design)
        apply(next, next.parts[design.parts.length].id)
      }
      close()
    } catch (e) {
      setProblem(problemFrom(e))
    }
  }
  return (
    <Modal title={command ? 'Move a part' : 'Paste parts'} close={close} form>
      <p>
        {command
          ? 'Move by ID or name. Use up, down, left, right, forward or back.'
          : 'Paste comma- or tab-separated rows in this order. Material and quantity are optional.'}
      </p>
      {!command && (
        <p>
          <b>Name, Length, Width, Thickness, Material, Quantity</b>
        </p>
      )}
      <textarea
        aria-label={command ? 'Instruction' : 'Parts list'}
        aria-invalid={!!problem}
        aria-describedby={problem ? 'import-problem' : undefined}
        autoFocus
        rows={command ? 2 : 6}
        value={text}
        placeholder={command ? 'Move the shelf up two inches' : 'Rail, 36 in, 3 1/2 in, 3/4 in, Oak, 2'}
        onChange={(e) => {
          set(e.target.value)
          pick('')
          setProblem(null)
        }}
      />
      {error && <p role="status">{error}</p>}
      <ProblemText id="import-problem" problem={problem} />
      {candidates.length > 1 && (
        <>
          <p>Which part should move?</p>
          {candidates.map((p) => (
            <button className="file" key={p.id} aria-pressed={chosen === p.id} onClick={() => pick(p.id)}>
              {p.id} · {p.name}
            </button>
          ))}
        </>
      )}
      {proposed && target && (
        <div className="move-preview">
          <div>
            <Projection view="Three-quarter" parts={proposed.parts} selected={target.id} unit={design.unit} />
          </div>
          <section role="status">
            {changes(design, proposed).map(({ part, delta }) => (
              <p key={part.id}>
                <b>
                  {part.id} · {part.name}
                </b>
                {' · '}{delta}
              </p>
            ))}
          </section>
        </div>
      )}
      <button className="primary" disabled={command && !proposed} onClick={submit}>
        {command ? 'Move part' : 'Add parts'}
      </button>
    </Modal>
  )
}
// Turns about different world axes cannot be summed independently.
function rotationLabel(steps: RotationStep[]) {
  const groups: { axis: string; degrees: number }[] = []
  for (const step of steps) {
    const axis = step.slice(-1).toUpperCase()
    if (groups.at(-1)?.axis !== axis) groups.push({ axis, degrees: 0 })
    groups.at(-1)!.degrees += step.startsWith('-') ? -45 : 45
  }
  return groups.map(({ axis, degrees }) => axis + ' ' + (degrees > 0 ? '+' : '') + degrees + '°').join(' → ')
}

export function usePartEditor(opts: Editor & { remove: (id: string) => void }) {
  const { design, part, apply, report, notify, remove } = opts
  const [problem, setProblem] = useState<(NonNullable<Problem> & { id: string }) | null>(null)
  const [mode, set] = useState<Input>('')
  const [draft, setDraft] = useState<{ base: Design; id: string; next: Design } | null>(null)
  const proposal = draft && draft.base === design && draft.id === part?.id ? draft.next : null
  const linked = proposal ? changes(design, proposal).filter((c) => c.part.id !== part?.id) : []
  function preview(candidate: Part | null) {
    try {
      setDraft(
        candidate
          ? { base: design, id: candidate.id, next: change(design, normalizeHardware(candidate)) }
          : null,
      )
    } catch {
      setDraft(null)
    }
  }
  const close = () => {
    set('')
    report('')
  }
  const edit = (p: Part, raw = '') => {
    try {
      apply(change(design, normalizeHardware(p)), p.id)
      const note = raw && rounding(raw, design.unit)
      if (note) notify(note)
    } catch (err) {
      setProblem({ id: p.id, message: (err as Error).message })
    }
  }
  const trouble = (field: string) => (message: string) =>
    setProblem(message ? { id: part!.id, field, message } : null)
  const current = problem?.id === part?.id ? problem : null
  function turn(p: Part, step: RotationStep | 'reset') {
    try {
      edit(rotatePart(p, step))
    } catch (error) {
      report((error as Error).message)
    }
  }
  const unit = design.unit
  const inspector = part && (
    <div className="inspector" key={part.id + unit}>
      <div className="row">
        <h2>{part.name}</h2>
        <div className="spacer" />
        <button title="Edit part" onClick={() => set('edit')}>
          <PencilLine />
        </button>
        <button title="Duplicate part" onClick={() => set('duplicate')}>
          <Copy />
        </button>
        <button title="Remove part" onClick={() => set('remove')}>
          <Trash2 />
        </button>
      </div>
      <div className="meta">
        {part.kind === 'hardware' ? hardwareName(part) : kinds[part.kind]} · {part.material || 'No material'}
      </div>
      <h3>Dimensions</h3>
      <div className={'fields' + (measurements(part).length === 4 ? ' four' : '')}>
        {measurements(part).map(({ key, label, value }) => (
          <Field
            key={key}
            name={key}
            label={label}
            value={value}
            unit={unit}
            positive
            invalid={current?.field === key}
            onProblem={trouble(key)}
            onPreview={(n) => preview(n === null ? null : { ...part, [key]: n })}
            onChange={(n, raw) => edit({ ...part, [key]: n }, raw)}
          />
        ))}
      </div>
      <h3>Position</h3>
      <div className="fields">
        {axes.map((a) => (
          <Field
            key={a}
            name={a}
            label={a.toUpperCase()}
            value={part[a]}
            unit={unit}
            invalid={current?.field === a}
            onProblem={trouble(a)}
            onPreview={(n) => preview(n === null ? null : move(part, { [a]: n }))}
            onChange={(n, raw) => edit(move(part, { [a]: n }), raw)}
          />
        ))}
      </div>
      <ProblemText id="field-problem" problem={current} />
      <div className="tools">
        <button onClick={() => set('links')}>
          <Link2 />
          {Object.values(part.anchors ?? {}).some(Boolean) ? 'Edit attachments' : 'Attach to part'}
        </button>
        <div className="meta">
          {part.rotation?.length ? 'Base · ' : ''}
          {orientations[part.orientation]}
        </div>
      </div>
    </div>
  )
  const turns = part && (
    <div className="turn-controls">
      {' '}
      <div className="rotation-title">
        <h3>Rotation</h3>
        {part.rotation?.length ? (
          <span title={rotationLabel(part.rotation)}>{rotationLabel(part.rotation)}</span>
        ) : null}
        <button disabled={!part.rotation?.length} title="Reset rotation" onClick={() => turn(part, 'reset')}>
          Reset
        </button>
      </div>
      <div className="turns">
        {axes.map((a, i) => {
          const axis = a.toUpperCase()
          const direction = ['Left–right', 'Vertical', 'Front–back'][i]
          return (
            <div key={a}>
              <div className="axis-label">
                <b>{axis}</b> {direction}
              </div>
              <div className="turn-pair">
                {[true, false].map((reverse) => {
                  const angle = reverse ? '−45°' : '+45°'
                  const label = 'Rotate ' + angle + ' around ' + axis
                  return (
                    <button
                      key={angle}
                      title={label}
                      aria-label={label}
                      onClick={() => turn(part, reverse ? (('-' + a) as RotationStep) : a)}
                    >
                      {angle}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
  const dialog =
    mode === 'create' || (part && (mode === 'edit' || mode === 'duplicate')) ? (
      <Details
        {...opts}
        initial={
          mode === 'edit' ? part! : newBoard(design.parts, mode === 'duplicate' ? part : undefined, unit)
        }
        edit={mode === 'edit'}
        close={close}
      />
    ) : mode === 'links' && part ? (
      <Attachments {...opts} part={part} close={close} />
    ) : mode === 'paste' || mode === 'move' ? (
      <ImportParts {...opts} command={mode === 'move'} close={close} />
    ) : mode === 'remove' && part ? (
      <Modal title={'Remove ' + part.id + '?'} close={close}>
        <p>
          {part.name} will be removed. Attached parts stay in place and any links to {part.id} are released.
        </p>
        <button
          className="primary"
          onClick={() => {
            remove(part.id)
            close()
          }}
        >
          Remove part
        </button>
      </Modal>
    ) : null
  return { inspector, turns, dialog, set, proposal, linked }
}
