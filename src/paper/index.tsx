import { PlanPages } from './PlanPages'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Projection } from '../drawing'
import type { Design, PaperProps, Unit, View } from '../model'
import { groupParts, paginate, printDimension, type Row } from './rows'
import { hardwareFields, hardwareName } from '../hardware/presets'
import './paper.css'

type DocumentInfo = Pick<PaperProps, 'design' | 'revision'>

const concept: [View, string][] = [
  ['Three-quarter', 'Front right'],
  ['Top', 'Front at bottom'],
  ['Underside', 'Front at top'],
  ['Side', 'Right side · Front at left'],
]

function Drawing({ design, letter, view, direction }: {
  design: Design
  letter: string
  view: View
  direction: string
}) {
  return <figure className="cc-drawing">
    <figcaption><b>{letter}</b>{view}<span>{direction}</span></figcaption>
    <div>{design.parts.length
      ? <Projection view={view} parts={design.parts} unit={design.unit} print />
      : 'No parts'}</div>
  </figure>
}

export function Sheet({ design, revision, number, index = 1, count = 1, children }: DocumentInfo & {
  number: '01' | '02' | '03' | '04'
  index?: number
  count?: number
  children: ReactNode
}) {
  const label = {'01':'Concept','02':'Parts','03':'Stock and cuts','04':'Assembly'}[number]
  return <div className="cc-page">
    <section className="cc-sheet" aria-label={label + ' sheet ' + index}>
      <div className="cc-face">{children}</div>
      <div className="cc-key">
        <span>Schematic · Written dimensions govern</span>
        <span>≈ Rounded to {design.unit === 'in' ? '1/16″' : '1 mm'}</span>
        {design.parts.some(part => part.kind === 'reference') && <span className="cc-ref">Reference only</span>}
        <strong>Crosscut</strong>
      </div>
      <div className="cc-block">
        <div><small>Project</small><strong className={design.title.length > 42 ? 'cc-long' : ''}>
          {design.title || 'Untitled'}
        </strong></div>
        <div><small>Revision</small>{revision === 0 ? 'Draft' : revision}</div>
        <div><small>Units</small>{design.unit === 'in' ? 'Inches' : 'Millimeters'}</div>
        <div><small>Sheet{count > 1 && ' · Page ' + index + ' of ' + count}</small>{number} / {label}</div>
      </div>
    </section>
  </div>
}

function Measurement({ value, unit }: { value: number; unit: Unit }) {
  const { size, rounded } = printDimension(value, unit)
  return <>{size}{rounded && <small className="cc-rounded">{rounded}</small>}</>
}

function Schedule({ rows, unit, hardware }: { rows: Row[]; unit: Unit; hardware: boolean }) {
  if (!rows.length) return null
  return <div className="cc-schedule">
    <h3>{hardware ? 'Hardware' : 'Boards'}
      <span>{hardware ? 'Existing · Overall dimensions' : 'Actual dimensions'}</span>
    </h3>
    <table className={hardware ? 'cc-hardware' : undefined}>
      <thead><tr>
        <th>Part IDs</th><th>Name</th><th>Material</th>
        {hardware ? <th>Measurements</th> : <><th>Thickness</th><th>Width</th><th>Length</th></>}
        <th>Qty</th>
      </tr></thead>
      <tbody>{rows.map(({ ids, names, part }) => <tr key={part.id}>
        <td>{ids.join(', ')}</td>
        <td>{names.join(', ')}{hardware && !names.includes(hardwareName(part)) && ' · '+hardwareName(part)}</td>
        <td>{part.material}</td>
        {hardware
          ? <td>{hardwareFields(part).map(({key,label,value}) => <span key={key}>
              {label}{key === 'gauge' && part.gauge == null ? ' (est.)' : ''} <b><Measurement value={value} unit={unit} /></b>
            </span>)}</td>
          : <>
            <td><Measurement value={part.thickness} unit={unit} /></td>
            <td><Measurement value={part.width} unit={unit} /></td>
            <td><Measurement value={part.length} unit={unit} /></td>
          </>}
        <td>{ids.length}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

function Parts({ design, revision }: DocumentInfo) {
  const list = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => groupParts(design.parts), [design.parts])
  const [layout, setLayout] = useState({ rows, pages: [rows] })
  const pages = layout.rows === rows ? layout.pages : [rows]
  useLayoutEffect(() => {
    const el = list.current!
    // Each row occurs once and every sheet uses identical column widths.
    // Measure the actual wrapping, including a possible font swap.
    function measure() {
      const face = el.querySelector<HTMLElement>('.cc-face')!
      const figure = el.querySelector<HTMLElement>('figure')!
      const heights = Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr'), tr => tr.offsetHeight)
      const heading = el.querySelector('h3')!.offsetHeight + el.querySelector('thead')!.offsetHeight
      const space = face.clientHeight - 3
      setLayout({ rows, pages: paginate(rows, heights, space - figure.offsetHeight, space, heading) })
    }
    if (!rows.length) return
    measure()
    document.fonts.addEventListener('loadingdone', measure)
    return () => {
      document.fonts.removeEventListener('loadingdone', measure)
    }
  }, [rows, design.unit])
  return <div ref={list} className="cc-parts">
    {pages.map((page, i) => <Sheet key={i} design={design} revision={revision}
      number="02" index={i + 1} count={pages.length}>
      {i === 0 && <Drawing design={design} letter="E" view="Front" direction="Elevation" />}
      {!rows.length && <div className="cc-none">No boards or hardware</div>}
      <Schedule rows={page.filter(r => r.part.kind === 'board')} unit={design.unit} hardware={false} />
      <Schedule rows={page.filter(r => r.part.kind === 'hardware')} unit={design.unit} hardware />
    </Sheet>)}
  </div>
}

export function Paper({ design, revision, sheets }: PaperProps) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(([entry]) => {
      el.style.setProperty('--paper-scale', String(entry.contentRect.width / 960))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return <div className="cc-paper" ref={ref}>
    {['concept','both','all'].includes(sheets) && <Sheet design={design} revision={revision} number="01">
      <div className="cc-views">{concept.map(([view, direction], index) =>
        <Drawing key={view} design={design} letter={'ABCD'[index]} view={view} direction={direction} />)}
      </div>
    </Sheet>}
    {['parts','both','all'].includes(sheets) && <Parts design={design} revision={revision} />}
    {(sheets==='stock'||sheets==='all') && <PlanPages design={design} revision={revision} number="03" />}
    {(sheets==='assembly'||sheets==='all') && <PlanPages design={design} revision={revision} number="04" />}
  </div>
}
