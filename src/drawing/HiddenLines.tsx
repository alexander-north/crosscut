import type { View } from '../model'
import { hardwareGeometry } from '../hardware/geometry'
import { extent, type Projected } from './geometry'

// Keep nearby hidden boards in frame without letting a distant part or
// a desk-sized reference shrink the object under inspection.
export function drawingBounds(visible: Projected[], hidden: Projected[]) {
  const solids = hidden.filter(b=>b.part.kind!=='reference')
  if (!visible.length) return extent(solids.length ? solids : hidden)
  const front = extent(visible)
  if (!solids.length) return front
  const all = extent([...visible,...solids])
  return all.right-all.left <= (front.right-front.left)*1.25 &&
    all.bottom-all.top <= (front.bottom-front.top)*1.25 ? all : front
}

interface Outlines {
  objects: Projected[]
  view: View
  x: (n:number)=>number
  y: (n:number)=>number
  scale: number
}

export function HiddenLines({objects,view,x,y,scale}: Outlines) {
  return <g aria-hidden="true" pointerEvents="none" fill="none" opacity=".42" stroke="#596464"
    strokeWidth=".9" strokeDasharray=".75 3" strokeLinecap="round" strokeLinejoin="round">
    {objects.map(({part,faces})=>{
      const outlines = part.kind === 'hardware' ?
        hardwareGeometry(part,view,scale).filter(surface=>!surface.detail) : faces
      const d = outlines.map(({points})=>'M'+points.map(p=>x(p.x)+','+y(p.y)).join('L')+'Z').join('')
      return <path key={part.id} data-hidden-part={part.id} d={d}/>
    })}
  </g>
}
