import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { partFrame, type Design, type Part, type Point } from '../model'
import { camera } from '../drawing/camera'
import { toBuy } from '../shopping'
import { allocate, assembly } from '../stock'
import { printDimension } from './rows'
import { Sheet } from './Sheet'
import { hardwareName } from '../hardware/presets'
import './plans.css'

function measurement(value: number, unit: Design['unit']) {
  const { size, rounded } = printDimension(value, unit)
  return rounded ? size + ' (' + rounded.replace(' ', '\u00a0') + ')' : size
}

function cuts(design: Design) {
  const { parts, unit, stock = { boards: [], kerf: 0, trim: 0 } } = design
  const { runs, missing } = allocate(parts, stock)
  const dim = (n: number) => measurement(n, unit)
  const rows: ReactNode[] = []
  for (const { part: p, reason } of missing)
    rows.push(
      <div className="cc-need">
        <strong>Short · {p.id}</strong>
        <span>
          {p.name} · {p.material}
        </span>
        <span>{[p.length, p.width, p.thickness].map(dim).join(' × ')}</span>
        <span>{reason}</span>
      </div>,
    )
  for (const { blank: b, ids } of toBuy(design))
    rows.push(
      <div className="cc-need">
        <strong>To buy · {ids.length}</strong>
        <span>{b.material}</span>
        <span>{[b.length, b.width, b.thickness].map(dim).join(' × ')}</span>
        <span>{ids.join(', ')}</span>
      </div>,
    )
  for (const { blank: b, cuts, left } of runs) {
    const loss = cuts.reduce((n, c) => n + c.loss, 0)
    const info = (
      <div className="cc-stock-info">
        <b>
          {b.id} · {b.source === 'buy' ? 'to buy' : b.source}
        </b>
        <span>
          {b.material} · {[b.length, b.width, b.thickness].map(dim).join(' × ')} · grain along {b.grain}
        </span>
        <span>
          Kerf loss {dim(loss)}　·　Left {dim(left)}
        </span>
      </div>
    )
    if (!cuts.length) rows.push(info)
    for (const [i, c] of cuts.entries())
      rows.push(
        <>
          {i === 0 && info}
          <div className="cc-cut">
            <span>
              {b.id} / {i + 1}
            </span>
            <b>{c.id}</b>
            <span>Length {dim(c.length)}</span>
            <span>Start {dim(c.start)}</span>
            <span>End {dim(c.end)}</span>
            <span>
              {!c.loss && Math.abs(c.end + stock.trim - b[b.grain]) < 1e-8
                ? 'End of run'
                : 'Kerf ' + dim(c.loss)}
            </span>
          </div>
        </>,
      )
  }
  const note = design.stock
    ? 'Kerf ' + dim(stock.kerf) + ' per cut · Trim ' + dim(stock.trim) + ' each end, including squaring'
    : 'No inventory entered · Add stock in the editor'
  return {
    rows,
    heading: (
      <>
        <b>Stock and cuts　/　{missing.length ? missing.length + ' short' : 'All placed'}</b>
        <span>{note}</span>
      </>
    ),
    key: 'Measure along the grain from the original end. Cut on the waste side of each end mark. Sizes are length × width × thickness.',
  }
}

// A light wireframe keeps hundreds of sequential miniatures independent of
// the full editor's hidden-line calculations. The current piece prints in black.
const { project } = camera('Three-quarter')
function outline(p: Part) {
  const { base, transform } = partFrame(p)
  const corners = Array.from({ length: 8 }, (_, i) =>
    project(transform({ x: i & 1 ? base.x : 0, y: i & 2 ? base.y : 0, z: i & 4 ? base.z : 0 })),
  )
  const pt = (i: number) => corners[i].x.toPrecision(11) + ',' + corners[i].y.toPrecision(11)
  const path = corners
    .map((_, i) =>
      [1, 2, 4]
        .filter((bit) => !(i & bit))
        .map((bit) => 'M' + pt(i) + 'L' + pt(i | bit))
        .join(''),
    )
    .join('')
  return { path, corners }
}
function sequence(design: Design, prefix: string) {
  const steps = assembly(design.parts)
  const frames = steps.map(outline)
  // Reuse each set of 16 outlines across subsequent views instead of
  // duplicating all previous path data in every step of a large project.
  const block = 16
  const groups = Array.from({ length: Math.floor(frames.length / block) }, (_, i) =>
    frames
      .slice(i * block, (i + 1) * block)
      .map((f) => f.path)
      .join(''),
  )
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity
  const dim = (n: number) => measurement(n, design.unit)
  const rows = steps.map((p, i) => {
    for (const pt of frames[i].corners) {
      x = Math.min(x, pt.x)
      y = Math.min(y, pt.y)
      right = Math.max(right, pt.x)
      bottom = Math.max(bottom, pt.y)
    }
    const pad = Math.max(right - x, bottom - y) * 0.06
    const viewBox = [x - pad, y - pad, right - x + pad * 2, bottom - y + pad * 2].join(' ')
    const rotations: string[] = []
    for (const r of p.rotation ?? []) {
      const axis = r.slice(-1).toUpperCase()
      rotations.push(axis + (r.startsWith('-') ? '−' : '+'))
    }
    const targets = [...new Set(Object.values(p.anchors ?? {}).map((a) => a?.target))]
    const coord = (a: keyof Point) => a.toUpperCase() + ' ' + dim(p[a])
    return (
      <div className="cc-step">
        <strong>{String(i + 1).padStart(2, '0')}</strong>
        <svg viewBox={viewBox} role="img" aria-label={'After placing ' + p.id} fill="none">
          {i === 0 && (
            <defs>
              {groups.map((d, j) => (
                <path key={j} id={prefix + '-' + j} vectorEffect="non-scaling-stroke" d={d} />
              ))}
            </defs>
          )}
          {groups.slice(0, Math.floor(i / block)).map((_, j) => (
            <use key={j} href={'#' + prefix + '-' + j} stroke="#8a9293" strokeWidth=".75" />
          ))}
          <path
            vectorEffect="non-scaling-stroke"
            stroke="#8a9293"
            strokeWidth=".75"
            d={frames
              .slice(i - (i % block), i)
              .map((f) => f.path)
              .join('')}
          />
          <path vectorEffect="non-scaling-stroke" stroke="#111" strokeWidth="1.5" d={frames[i].path} />
        </svg>
        <div>
          <b>
            {p.id} · {p.name}
          </b>
          <div>
            {p.kind === 'hardware' ? hardwareName(p) : 'Board'} · {p.material}
            {targets.length ? ' · Linked to ' + targets.join(', ') : ''}
          </div>
          <div>Length / width / thickness → {p.orientation.toUpperCase().split('').join(' / ')}</div>
          {rotations.length > 0 && <div className="cc-turns">45° turns in order · {rotations.join(' ')}</div>}
        </div>
        <div className="cc-xyz">
          {(['x', 'y', 'z'] as const).map((a) => (
            <div key={a}>{coord(a)}</div>
          ))}
        </div>
      </div>
    )
  })
  return {
    rows,
    heading: (
      <>
        <b>Assembly　/　{steps.length} steps</b>
        <span>Three-quarter · Current part in black · Hardware shown by its bounds</span>
      </>
    ),
    key: 'Place each part at its minimum bounding corner after turning. X right, Y up, Z toward front. Check access and joinery before fastening.',
  }
}

export function PlanPages({
  design,
  revision,
  number,
}: {
  design: Design
  revision: number
  number: '03' | '04'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const prefix = useId()
  const plan = useMemo(
    () => (number === '03' ? cuts(design) : sequence(design, prefix)),
    [design, number, prefix],
  )
  const [layout, set] = useState({ plan, starts: [0] })
  const starts = layout.plan === plan ? layout.starts : [0]
  useLayoutEffect(() => {
    const root = ref.current!
    function measure() {
      const space =
        root.querySelector('.cc-face')!.clientHeight -
        root.querySelector<HTMLElement>('.cc-intro')!.offsetHeight -
        5
      const starts = [0]
      let used = 0
      root.querySelectorAll<HTMLElement>('.cc-plan-row').forEach((row, i) => {
        const h = Math.ceil(row.offsetHeight)
        if (used && used + h > space) {
          starts.push(i)
          used = 0
        }
        used += h
      })
      set({ plan, starts })
    }
    measure()
    document.fonts.addEventListener('loadingdone', measure)
    return () => document.fonts.removeEventListener('loadingdone', measure)
  }, [plan])
  return (
    <div className="cc-plan" ref={ref}>
      {starts.map((start, i) => (
        <Sheet
          key={i}
          design={design}
          revision={revision}
          number={number}
          index={i + 1}
          count={starts.length}
        >
          <div className="cc-intro">
            <div>{plan.heading}</div>
            {plan.key}
          </div>
          {plan.rows.length === 0 && <div className="cc-none">No applicable parts</div>}
          {plan.rows.slice(start, starts[i + 1]).map((row, j) => (
            <div className="cc-plan-row" key={start + j}>
              {row}
            </div>
          ))}
        </Sheet>
      ))}
    </div>
  )
}
