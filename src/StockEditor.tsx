import { useState } from 'react'
import { Copy, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import type { Design, Part, Unit } from './model'
import { Modal } from './Modal'
import { boardsFor, usualLength } from './shopping'
import { allocate, type Blank, type Stock } from './stock'
import { readField } from './units'
import { printDimension } from './paper/rows'
import './stock.css'

const sizes = ['length', 'width', 'thickness'] as const
type Entry = Omit<Blank, (typeof sizes)[number]> & Record<(typeof sizes)[number], string>
const show = (n: number, u: Unit) => printDimension(n, u, true).size.replace('″', ' in')
function draft(b: Blank, u: Unit): Entry {
  return { ...b, length: show(b.length, u), width: show(b.width, u), thickness: show(b.thickness, u) }
}

// Opening a rounded measurement in another unit must not resnap the original.
function read(raw: string, unit: Unit, label: string, prior?: number, positive = false) {
  if (prior !== undefined && raw === show(prior, unit)) return prior
  const n = readField(raw, unit, { key: label, label, positive })
  if (n < 0) throw Error(label + ' cannot be negative.')
  return n
}
export function StockEditor({
  design,
  selected,
  close,
  commit,
}: {
  design: Design
  selected?: Part
  close: () => void
  commit: (d: Design) => void
}) {
  const { stock, unit } = design
  const base = selected?.kind === 'board' ? selected : design.parts.find((p) => p.kind === 'board')
  const [saved] = useState(() => stock?.boards.map((b) => draft(b, unit)) ?? [])
  const [rows, setRows] = useState(saved)
  const [buying, setBuying] = useState(() => show(usualLength(unit), unit))
  const [kerf, setKerf] = useState(() => (stock ? show(stock.kerf, unit) : unit === 'in' ? '1/8' : '3'))
  const [trim, setTrim] = useState(() => (stock ? show(stock.trim, unit) : '0'))
  const [next, setNext] = useState(
    () => 1 + Math.max(0, ...rows.map((b) => Number(/^S(\d{1,6})$/.exec(b.id)?.[1] ?? 0))),
  )
  function append(entries: Omit<Entry, 'id'>[]) {
    let n = next
    const added = entries.map((entry) => {
      while (rows.some((b) => b.id === 'S' + n)) n++
      return { ...entry, id: 'S' + n++, order: undefined }
    })
    setNext(n)
    setRows([...rows, ...added])
  }
  function add(copy?: Entry) {
    const blank: Blank = {
      id: '',
      material: base?.material || 'Pine',
      grain: 'length',
      source: 'board',
      length: usualLength(unit),
      width: base?.width ?? 4,
      thickness: base?.thickness ?? 1,
    }
    append([copy ?? draft(blank, unit)])
  }
  function update(row: Entry, patch: Partial<Entry>) {
    setRows(rows.map((r) => (r === row ? { ...r, ...patch } : r)))
  }
  let proposal: Stock | undefined,
    error = ''
  try {
    const end = read(trim, unit, 'Trim per end', stock?.trim)
    const boards = rows.map((r) => {
      const old = stock?.boards.find((b) => b.id === r.id)
      if (!r.material.trim()) throw Error(r.id + ' needs a material.')
      const value = (key: (typeof sizes)[number]) => read(r[key], unit, r.id + ' ' + key, old?.[key], true)
      const b = {
        ...r,
        material: r.material.trim(),
        length: value('length'),
        width: value('width'),
        thickness: value('thickness'),
      }
      if (b[b.grain] <= 2 * end)
        throw Error('Both trims consume ' + b.id + '. Reduce the trim or use longer stock.')
      return b
    })
    proposal = { boards, kerf: read(kerf, unit, 'Kerf per cut', stock?.kerf), trim: end }
  } catch (e) {
    error = (e as Error).message
  }
  const plan = proposal && allocate(design.parts, proposal)
  const dim = (n: number) => printDimension(n, unit).size
  let suggestion: ReturnType<typeof boardsFor> | undefined,
    unread = ''
  if (proposal && plan?.missing.length)
    try {
      const length = read(buying, unit, 'New board length', undefined, true)
      if (length <= 2 * proposal.trim) throw Error('New board length must exceed both trims.')
      suggestion = boardsFor(
        plan.missing.map((m) => m.part),
        proposal,
        length,
      )
    } catch (e) {
      unread = (e as Error).message
    }
  return (
    <Modal title="Stock and cuts" close={close} form edited={rows !== saved}>
      <div className="stock-form">
        <p>
          Enter actual sizes in {unit === 'in' ? 'inches' : 'millimeters'}, or include a unit. Part length
          follows the grain. Width and thickness must match exactly.
        </p>
        <div className="stock-settings">
          <label>
            Kerf per cut
            <input className="control" value={kerf} onChange={(e) => setKerf(e.target.value)} />
          </label>
          <label>
            Trim per end
            <input className="control" value={trim} onChange={(e) => setTrim(e.target.value)} />
          </label>
          <div className="spacer" />
          <button className="double-outline" disabled={rows.length >= 500} onClick={() => add()}>
            <Plus />
            Add stock
          </button>
        </div>
        {rows.map((r, i) => {
          const run = plan?.runs[i]
          return (
            <div className="stock-row" key={r.id}>
              <div className="stock-fields">
                <strong>{r.id}</strong>
                <label>
                  Type
                  <select
                    className="control"
                    value={r.source}
                    onChange={(e) => update(r, { source: e.target.value as Blank['source'] })}
                  >
                    <option value="board">Board</option>
                    <option value="offcut">Offcut</option>
                    <option value="buy">To buy</option>
                  </select>
                </label>
                <label>
                  Material
                  <input
                    className="control"
                    maxLength={160}
                    value={r.material}
                    onChange={(e) => update(r, { material: e.target.value })}
                  />
                </label>
                {sizes.map((k) => (
                  <label key={k}>
                    {k[0].toUpperCase() + k.slice(1)}
                    <input
                      className="control"
                      value={r[k]}
                      onChange={(e) => update(r, { [k]: e.target.value })}
                    />
                  </label>
                ))}
                <label>
                  Grain
                  <select
                    className="control"
                    value={r.grain}
                    onChange={(e) => update(r, { grain: e.target.value as Blank['grain'] })}
                  >
                    <option value="length">Length</option>
                    <option value="width">Width</option>
                  </select>
                </label>
                <div className="row">
                  <button title={'Duplicate ' + r.id} disabled={rows.length >= 500} onClick={() => add(r)}>
                    <Copy />
                  </button>
                  <button title={'Remove ' + r.id} onClick={() => setRows(rows.filter((b) => b !== r))}>
                    <Trash2 />
                  </button>
                </div>
              </div>
              {run && (
                <>
                  <div className="timber" aria-hidden="true">
                    {run.cuts.map((c) => (
                      <span
                        key={c.id}
                        style={{
                          left: (100 * c.start) / run.span + '%',
                          width: (100 * c.length) / run.span + '%',
                        }}
                      >
                        {c.id}
                      </span>
                    ))}
                  </div>
                  <div className="stock-note">
                    {run.cuts.map((c) => c.id + ' · ' + dim(c.length)).join('  /  ') || 'Unused'}
                    {' · ' + dim(run.left)} left after trim
                  </div>
                </>
              )}
            </div>
          )
        })}
        <div role="status">
          {error && <p className="shortage">{error}</p>}
          {plan && (
            <>
              <h3 className={plan.missing.length ? 'shortage' : ''}>
                {plan.missing.length ? 'Shortage · ' + plan.missing.length + ' unplaced' : 'All boards fit'}
              </h3>
              {!!plan.missing.length && (
                <div className="buy">
                  <label>
                    New board length
                    <input
                      className="control"
                      value={buying}
                      aria-invalid={!!unread}
                      onChange={(e) => setBuying(e.target.value)}
                    />
                  </label>
                  <button
                    className="double-outline"
                    disabled={!suggestion?.boards.length || rows.length + suggestion.boards.length > 500}
                    onClick={() => append(suggestion!.boards.map((b) => draft({ ...b, id: '' }, unit)))}
                  >
                    <ShoppingCart />
                    {suggestion?.boards.length
                      ? 'Add ' + suggestion.boards.length + (suggestion.boards.length > 1 ? ' boards' : ' board')
                      : 'Add boards'}{' '}
                    to buy
                  </button>
                  <p>
                    {unread ||
                      'This length is an assumption, not a store size. Check what your supplier sells in each width and thickness.' +
                        (suggestion?.tooLong.length
                          ? ' ' + suggestion.tooLong.map((p) => p.id).join(', ') + ' would need a longer board.'
                          : '')}
                  </p>
                </div>
              )}
              {plan.missing.map(({ part: p, reason }) => (
                <div className="stock-need" key={p.id}>
                  <strong>
                    {p.id} · {p.name}
                  </strong>{' '}
                  {p.material} · {[p.length, p.width, p.thickness].map(dim).join(' × ')} · {reason}
                </div>
              ))}
            </>
          )}
        </div>
        <p>
          Trim includes any squaring cuts. An exact final fit needs no extra cut. Print sheet 03 for positions
          and losses.
        </p>
        <div className="row dialog-actions">
          {stock && (
            <button
              className="danger"
              onClick={() => {
                const { stock: removed, ...geometry } = design
                commit(geometry)
                close()
              }}
            >
              Remove plan
            </button>
          )}
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={!!error}
            onClick={() => {
              if (proposal) {
                commit({ ...design, stock: proposal })
                close()
              }
            }}
          >
            Use plan
          </button>
        </div>
      </div>
    </Modal>
  )
}
