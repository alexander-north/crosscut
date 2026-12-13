import { useLayoutEffect, useRef, useState } from 'react'
import type { ProjectionProps } from '../model'
import { format } from '../units'
import { bounds, boxes } from './geometry'

const accent = '#087b71'

function Dimension({from, to, at, start, vertical, text, color}: {
  from:number; to:number; at:number; start:number; vertical?:boolean; text:string; color:string
}) {
  const mid = (from + to) / 2
  return <g transform={vertical ? 'rotate(-90)' : undefined} pointerEvents="none">
    <path d={`M${from},${start+4}V${at+5} M${to},${start+4}V${at+5} M${from},${at}H${to}`}
      stroke={color} strokeWidth=".75" fill="none" />
    <path d={`M${from-3},${at+3}l6,-6 M${to-3},${at+3}l6,-6`} stroke={color} strokeWidth="1.25"/>
    <text x={mid} y={at} fill={color} textAnchor="middle" dominantBaseline="central"
      fontSize="12" fontFamily="'IBM Plex Mono', monospace" stroke="white" strokeWidth="5"
      paintOrder="stroke">{text}</text>
  </g>
}

export function Projection({parts, view, selected, onSelect, unit, print}: ProjectionProps) {
  const ref = useRef<SVGSVGElement>(null)
  const [[w,h], resize] = useState([480,300])
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{contentRect: { width, height }}]) => {
      if (width && height) resize([width, height])
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const objects = boxes(parts, view)
  const box = bounds(objects.flatMap(b => b.faces.flatMap(f => f.points)))
  const width = box.right - box.left, height = box.bottom - box.top
  const dim = view !== 'Three-quarter'
  const margin = dim ? 28 : 0
  const scale = Math.max(.01, Math.min((w - 44 - margin) / width, (h - 44 - margin) / height))
  const x = (v:number) => (v - box.left) * scale + (w - width * scale - margin) / 2
  const y = (v:number) => (v - box.top) * scale + (h - height * scale - margin) / 2
  const current = !print && objects.find(b => b.part.id === selected)
  const solids = objects.filter(b => b.part.kind !== 'reference')
  const measure = current || (solids.length ? bounds(solids.flatMap(b => b.faces.flatMap(f => f.points))) : box)
  const color = current ? accent : '#495254'

  return <svg ref={ref} width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}
    aria-label={view + ' view'} style={{display:'block', userSelect:'none'}}>
    {objects.map(({part, faces}) => {
      const active = !print && part.id === selected
      const reference = part.kind === 'reference'
      return <g key={part.id} stroke={active ? accent : reference ? '#737a7a' : '#192023'}
        strokeWidth={active ? 1.7 : 1.1} strokeLinejoin="round" strokeDasharray={reference ? '5 4' : undefined}
        onClick={() => onSelect?.(part.id)} style={{cursor:onSelect ? 'pointer' : undefined}}>
        <title>{part.id} · {part.name}</title>
        {faces.map(({axis, points}) => <polygon key={axis}
          points={points.map(p => x(p.x) + ',' + y(p.y)).join(' ')}
          fill={active ? (axis === 'y' ? '#e6f6f2' : '#cceae4') : reference ? 'transparent' :
            print || axis === 'y' ? '#fff' : axis === 'x' ? '#e9ebeb' : '#f9fafa'}/>)}
      </g>
    })}
    {dim && parts.length > 0 && <>
      <Dimension from={x(measure.left)} to={x(measure.right)} start={y(measure.bottom)}
        at={y(box.bottom)+22} color={color} text={format(measure.right-measure.left,unit)}/>
      <Dimension vertical from={-y(measure.bottom)} to={-y(measure.top)} start={x(measure.right)}
        at={x(box.right)+22} color={color} text={format(measure.bottom-measure.top,unit)}/>
    </>}
  </svg>
}
