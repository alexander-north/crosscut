import { useRef, useState } from 'react'
import { Printer, Table2, X } from 'lucide-react'
import { cutListCsv } from './csv'
import { download } from './exportDesign'
import { useDialogFocus } from './Modal'
import type { Design, PaperProps } from './model'
import { Paper } from './paper'

export function PrintPreview({ design, revision, close }: { design: Design; revision: number; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [sheets, choose] = useState<PaperProps['sheets']>('both')
  useDialogFocus(ref)
  return (
    <div ref={ref} tabIndex={-1} className="preview" role="dialog" aria-modal="true" aria-label="Print drawings">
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
          <option value="both">01 + 02 · Drawings</option>
          <option value="all">All four sheets</option>
          <option value="concept">01 · Concept</option>
          <option value="parts">02 · Parts</option>
          <option value="stock">03 · Stock and cuts</option>
          <option value="assembly">04 · Assembly</option>
        </select>
        <div className="spacer" />
        <button
          title="Download the cut list as CSV"
          aria-label="Cut list CSV"
          onClick={() => download(cutListCsv(design), 'text/csv', design.title + ' cut list', '.csv')}
        >
          <Table2 />
          <span className="wide">Cut list</span>
        </button>
        <button className="double-outline" onClick={() => window.print()}>
          <Printer />
          Print<span className="wide"> / PDF</span>
        </button>
      </div>
      <div className="pages">
        <Paper design={design} revision={revision} sheets={sheets} />
      </div>
    </div>
  )
}
