import { useState } from 'react'
import { Copy, Plus, Trash2 } from 'lucide-react'
import type { Design, Part, Unit } from './model'
import { Modal } from './ProjectBar'
import { allocate, type Blank, type Stock } from './stock'
import { parseEdit } from './units'
import { printDimension } from './paper/rows'
import './stock.css'

const sizes = ['length', 'width', 'thickness'] as const
type Entry = Omit<Blank, (typeof sizes)[number]> & Record<(typeof sizes)[number], string>
const show = (n: number, u: Unit) => printDimension(n, u, true).size.replace('″', ' in')
function draft(b: Blank, u: Unit): Entry {
  return { ...b, length: show(b.length, u), width: show(b.width, u), thickness: show(b.thickness, u) }
}

// Opening a rounded measurement in another unit must not resnap the original.
function read(raw: string, unit: Unit, prior?: number, positive = false) {
  if (prior !== undefined && raw === show(prior, unit)) return prior
  const n = parseEdit(raw, unit)
  if (!Number.isFinite(n) || n > 1e6 || n < 0 || (positive && n < 1e-6))
    throw Error('Check dimensions and allowances. Use positive stock sizes and nonnegative allowances.')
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
  const [rows, setRows] = useState(() => stock?.boards.map((b) => draft(b, unit)) ?? [])
  const [kerf, setKerf] = useState(() => (stock ? show(stock.kerf, unit) : unit === 'in' ? '1/8' : '3'))
  const [trim, setTrim] = useState(() => (stock ? show(stock.trim, unit) : '0'))
  const [next, setNext] = useState(
    () => 1 + Math.max(0, ...rows.map((b) => Number(/^S(\d{1,6})$/.exec(b.id)?.[1] ?? 0))),
  )
  function add(copy?: Entry) {
    let n = next
    while (rows.some((b) => b.id === 'S' + n)) n++
    const id = 'S' + n
    setNext(n + 1)
    const blank: Blank = {
      id,
      material: base?.material || 'Pine',
      grain: 'length',
      source: 'board',
      length: unit === 'in' ? 96 : 2400 / 25.4,
      width: base?.width ?? 4,
      thickness: base?.thickness ?? 1,
    }
    setRows([...rows, copy ? { ...copy, id, order: undefined } : draft(blank, unit)])
  }
  function update(row: Entry, patch: Partial<Entry>) {
    setRows(rows.map((r) => (r === row ? { ...r, ...patch } : r)))
  }
  let proposal: Stock | undefined,
    error = ''
  try {
    const end = read(trim, unit, stock?.trim)
    const boards = rows.map((r) => {
      const old = stock?.boards.find((b) => b.id === r.id)
      if (!r.material.trim()) throw Error(r.id + ' needs a material.')
      const value = (key: (typeof sizes)[number]) => read(r[key], unit, old?.[key], true)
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
    proposal = { boards, kerf: read(kerf, unit, stock?.kerf), trim: end }
  } catch (e) {
    error = (e as Error).message
  }
  const plan = proposal && allocate(design.parts, proposal)
  const dim = (n: number) => printDimension(n, unit).size
  return (
    <Modal title="Stock and cuts" close={close}>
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
