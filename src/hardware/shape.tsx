import type { Part, View } from '../model'
import { hardwareGeometry } from './geometry'

export interface HardwareShapeProps {
  part: Part
  view: View
  x: (n:number) => number
  y: (n:number) => number
  active?: boolean
  print?: boolean
}

export function HardwareShape({part, view, x, y, active, print}: HardwareShapeProps) {
  const scale = Math.abs(x(1)-x(0))
  const surfaces = hardwareGeometry(part, view, scale)
  const colors = print ? ['white','white','white'] : active
    ? ['#edfbf8','#c3ebe3','#9dd4c8'] : ['#fff','#f5f7f7','#dce2e3']
  return <g strokeLinejoin="round" strokeLinecap="round">
    {surfaces.map(({points,shade,detail}, i) => {
      const path = points.map(p => x(p.x)+','+y(p.y)).join(' ')
      return detail ? <polyline key={i} points={path} strokeWidth=".8" fill="none" />
        : <polygon key={i} fill={colors[shade]} points={path} />
    })}
  </g>
}
