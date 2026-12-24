import { useState } from 'react'
import { Copy, Eye, EyeOff, Trash2 } from 'lucide-react'
import { setParts } from './bulk'
import type { Design } from './model'
import { measure, approximate, readField, rounding, type MeasurementError } from './units'

export function BulkActions({
  design,
  ids,
  hidden,
  apply,
  duplicate,
  remove,
  show,
  notify,
}: {
  design: Design
  ids: string[]
  hidden: Set<string>
  apply: (d: Design) => void
  duplicate: () => void
  remove: () => void
  show: (visible: boolean) => void
  notify: (text: string) => void
}) {
  const { unit } = design
  const [material, setMaterial] = useState('')
  const [thickness, setThickness] = useState('')
  const [problem, setProblem] = useState<{ field?: string; message: string } | null>(null)
  const parts = design.parts.filter((p) => ids.includes(p.id))
  const sized = parts.filter((p) => p.kind !== 'hardware')
  const common = (values: string[]) => (new Set(values).size === 1 ? values[0] : 'Mixed')
  const thick = common(sized.map((p) => (approximate(p.thickness, unit) ? '≈ ' : '') + measure(p.thickness, unit)))
  const allHidden = parts.every((p) => hidden.has(p.id))
  function submit() {
    try {
      const patch: Parameters<typeof setParts>[2] = {}
      if (material.trim()) patch.material = material.trim()
      if (thickness.trim())
        patch.thickness = readField(thickness, unit, { key: 'thickness', label: 'Thickness', positive: true })
      apply(setParts(design, ids, patch))
      const note = thickness.trim() && rounding(thickness, unit)
      if (note) notify(note)
      setMaterial('')
      setThickness('')
      setProblem(null)
    } catch (e) {
      setProblem({ field: (e as MeasurementError).field, message: (e as Error).message })
    }
  }
  return (
    <div className="inspector">
      <div className="row">
        <h2>{ids.length} parts selected</h2>
        <div className="spacer" />
        <button title="Duplicate selection" onClick={duplicate}>
          <Copy />
        </button>
        <button title={allHidden ? 'Show selection' : 'Hide selection'} onClick={() => show(allHidden)}>
          {allHidden ? <Eye /> : <EyeOff />}
        </button>
        <button title="Remove selection" onClick={remove}>
          <Trash2 />
        </button>
      </div>
      <form
        className="bulk"
        onInput={() => setProblem(null)}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="field">
          Material
          <input
            aria-label="Material for selection"
            maxLength={160}
            value={material}
            placeholder={common(parts.map((p) => p.material)) || 'None'}
            onChange={(e) => setMaterial(e.target.value)}
          />
        </label>
        <label className="field">
          Thickness <small>{unit}</small>
          <input
            aria-label="Thickness for selection"
            aria-invalid={problem?.field === 'thickness'}
            aria-describedby={problem ? 'bulk-problem' : undefined}
            disabled={!sized.length}
            value={thickness}
            placeholder={sized.length ? thick : 'Hardware only'}
            onChange={(e) => setThickness(e.target.value)}
          />
        </label>
        <button className="double-outline" disabled={!material.trim() && !thickness.trim()}>
          Set
        </button>
      </form>
      {problem && (
        <p id="bulk-problem" className="problem" role="alert">
          {problem.message}
        </p>
      )}
      <p className="meta">
        {sized.length && sized.length < parts.length ? 'Thickness skips hardware. ' : ''}Align in the toolbar or move
        together with the arrow keys.
      </p>
    </div>
  )
}
