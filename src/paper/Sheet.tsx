import type { ReactNode } from 'react'
import type { PaperProps } from '../model'
import { precision } from '../units'

type DocumentInfo = Pick<PaperProps, 'design' | 'revision'>

export function Sheet({
  design,
  revision,
  number,
  index = 1,
  count = 1,
  children,
}: DocumentInfo & {
  number: '01' | '02' | '03' | '04'
  index?: number
  count?: number
  children: ReactNode
}) {
  const label = { '01': 'Concept', '02': 'Parts', '03': 'Stock and cuts', '04': 'Assembly' }[number]
  return (
    <div className="cc-page">
      <section className="cc-sheet" aria-label={label + ' sheet ' + index}>
        <div className="cc-face">{children}</div>
        <div className="cc-key">
          <span>Schematic · Written dimensions govern</span>
          <span>≈ Rounded to {precision[design.unit]}</span>
          {design.parts.some((part) => part.kind === 'reference') && (
            <span className="cc-ref">Reference only</span>
          )}
          <strong>Crosscut</strong>
        </div>
        <div className="cc-block">
          <div>
            <small>Project</small>
            <strong className={design.title.length > 42 ? 'cc-long' : ''}>
              {design.title || 'Untitled'}
            </strong>
          </div>
          <div>
            <small>Revision</small>
            {revision === 0 ? 'Draft' : revision}
          </div>
          <div>
            <small>Units</small>
            {design.unit === 'in' ? 'Inches' : 'Millimeters'}
          </div>
          <div>
            <small>Sheet{count > 1 && ' · Page ' + index + ' of ' + count}</small>
            {number} / {label}
          </div>
        </div>
      </section>
    </div>
  )
}
