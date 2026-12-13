import { AxisHandles } from './AxisHandles'
import { useDrag, type Props } from './useDrag'
import { format, ticks } from '../units'
import type { Part } from '../model'

export function MovePad({ part, ...props }: Omit<Props, 'view'> & { part: Part }) {
  const { start, events, preview } = useDrag({ ...props, view: 'Three-quarter' })
  const axis = preview?.axis
  const delta = axis && preview?.position ? preview.position[axis] - part[axis] : 0
  return (
    <div className="move-pad">
      <svg viewBox="0 0 100 94" aria-label="Drag an axis to move the selection" {...events}>
        <circle cx="50" cy="47" r="41" fill="#f6f9f9" stroke="#dde6e5" />
        <AxisHandles
          x={50}
          y={50}
          width={100}
          height={94}
          active={axis}
          start={(e, a) =>
            start(e, part, 2 * ticks(props.unit), { left: 0, right: 100, top: 0, bottom: 94 }, a)
          }
        />
      </svg>
      <small>
        {preview?.blocked
          ? 'Magnet locked'
          : axis
            ? axis.toUpperCase() + ' ' + format(delta, props.unit)
            : 'Drag to move'}
      </small>
    </div>
  )
}
