import type { PointerEvent } from 'react'
import type { Axis } from '../model'
import { axes } from './geometry'
import { axisVector } from './axis'

interface Handles {
  x: number
  y: number
  width: number
  height: number
  active?: Axis
  start: (e: PointerEvent<SVGGElement>, axis: Axis) => void
}

const colors = { x: '#a04739', y: '#08766b', z: '#355f9b' }

export function AxisHandles({ x, y, width, height, active, start }: Handles) {
  const radius = Math.min(32, width / 4, height / 4)
  // Keep all three grab targets in reach for parts at the edge of a pane.
  const cx = Math.max(radius+14,Math.min(width-radius-14,x))
  const cy = Math.max(radius+14,Math.min(height-radius*.6-14,y))
  return <g transform={`translate(${cx} ${cy})`} data-axis-handles="">
    {(cx !== x || cy !== y) &&
      <line x2={x-cx} y2={y-cy} stroke="#555" strokeDasharray="3 3" pointerEvents="none" />}
    {axes.map(axis => {
      const v = axisVector(axis)
      const d = radius / Math.hypot(v.x,v.y)
      const tx = v.x * d, ty = v.y * d
      const color = colors[axis]
      const label = axis.toUpperCase()
      return <g key={axis} style={{cursor:active ? 'grabbing' : 'grab',touchAction:'none'}}
        onPointerDown={e => start(e,axis)} opacity={active && active !== axis ? .4 : 1}>
        <title>Drag along {label}</title>
        <line x2={tx} y2={ty} stroke="white" strokeWidth="4" pointerEvents="none"/>
        <line x2={tx} y2={ty} stroke={color} strokeWidth="1.75" pointerEvents="none"/>
        <line x1={tx*.35} y1={ty*.35} x2={tx} y2={ty} stroke="transparent" strokeWidth="14"/>
        <circle cx={tx} cy={ty} r="9.75" fill="white"/>
        <circle cx={tx} cy={ty} r="8.5" fill={color}/>
        <text x={tx} y={ty+.4} fontFamily="Inter, sans-serif" fontWeight="700" fontSize="10.5"
          textAnchor="middle" dominantBaseline="central" fill="white">{label}</text>
        <circle cx={tx} cy={ty} r="14" data-axis={axis} aria-label={'Drag along '+label}
          fill="transparent"/>
      </g>
    })}
    <circle r="3.5" fill="#26302f" stroke="white" strokeWidth="1.5" pointerEvents="none"/>
  </g>
}
