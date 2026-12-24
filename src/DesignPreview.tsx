import { Box } from 'lucide-react'
import { axes } from './design'
import { Projection } from './drawing'
import { size, type Design } from './model'
import { format } from './units'

export function Drawing({ design }: { design: Design }) {
  const solids = design.parts.filter((p) => p.kind !== 'reference')
  return (
    <span className="project-thumb" aria-hidden="true">
      {design.parts.length ? (
        <Projection
          parts={solids.length ? solids : design.parts}
          unit={design.unit}
          view="Three-quarter"
          thumbnail
        />
      ) : (
        <Box size={36} />
      )}
    </span>
  )
}

export function DesignPreview({ design }: { design: Design }) {
  const solids = design.parts.filter((p) => p.kind !== 'reference')
  const parts = solids.length ? solids : design.parts
  const dimensions = axes.map((a) =>
    format(
      Math.max(...parts.map((p) => p[a] + size(p)[a])) - Math.min(...parts.map((p) => p[a])),
      design.unit,
    ),
  )
  return (
    <div className="import-preview">
      <Drawing design={design} />
      <div>
        <b>{design.title}</b>
        <small>
          {design.parts.length} {design.parts.length === 1 ? 'part' : 'parts'}
        </small>
        {!!parts.length && <small>{dimensions.join(' × ')} · W × H × D</small>}
      </div>
    </div>
  )
}
