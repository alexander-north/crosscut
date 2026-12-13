import { useLayoutEffect, useRef, useState } from 'react'
import { format } from '../units'
import { anchors, axes, boxes, extent } from './geometry'
import { useDrag, type Props } from './useDrag'

const accent = '#087b71'

function Dimension({from, to, at, start, vertical, text, color}: {
  from:number; to:number; at:number; start:number; vertical?:boolean; text:string; color:string
}) {
  const mid = (from + to) / 2
  const short = to-from < text.length * 7.5 + 15
  return <g transform={vertical ? 'rotate(-90)' : undefined} pointerEvents="none">
    <path d={`M${from},${start+4}V${at+5} M${to},${start+4}V${at+5} M${from},${at}H${to}`}
      stroke={color} strokeWidth=".75" fill="none" />
    <path d={`M${from-3},${at+3}l6,-6 M${to-3},${at+3}l6,-6`} stroke={color} strokeWidth="1.25"/>
    {!short && <rect x={mid-text.length*3.65-4} y={at-8} width={text.length*7.3+8} height={16} fill="white"/>}
    <text x={mid} y={at+(short ? 12 : 0)} fill={color} textAnchor="middle" dominantBaseline="central"
      fontSize="12" fontFamily="'IBM Plex Mono', monospace" stroke="white" strokeWidth="5"
      paintOrder="stroke">{text}</text>
  </g>
}

export function Projection(props: Props) {
  const {parts, view, selected, onSelect, unit, print} = props
  const {enabled, start, preview, events} = useDrag(props)
  const ref = useRef<SVGSVGElement>(null)
  const [[w,h], resize] = useState([480,300])
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{contentRect: { width, height }}]) => {
      if (width && height) resize([width, height])
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const showing = preview ? parts.map(p => p.id === preview.part.id ? {...p,...preview.position} : p) : parts
  const objects = boxes(showing, view)
  const box = preview?.frame ?? extent(objects)
  const width = box.right - box.left, height = box.bottom - box.top
  const dim = view !== 'Three-quarter'
  const labels = print && (!dim || view === 'Front' || view === 'Back') ? anchors(objects,Math.floor((w-30)/36)) : []
  const head = labels.length ? 20 : 0
  const margin = dim ? 28 : 0
  const scale = parts.length ? Math.min(Math.max(1,w - 44 - margin) / width,
    Math.max(1,h - 44 - margin - head) / height) : 1
  const x = (v:number) => (v - box.left) * scale + (w - width * scale - margin) / 2
  const y = (v:number) => (v - box.top) * scale + (h - height * scale - margin + head) / 2
  const current = !print && objects.find(b => b.part.id === selected)
  const solids = objects.filter(b => b.part.kind !== 'reference')
  const measure = current || (solids.length ? extent(solids) : box)
  const color = current ? accent : print ? '#111' : '#495254'

  return <svg ref={ref} width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} {...events}
    aria-label={view + ' view'} style={{display:'block', userSelect:'none', cursor: preview ? 'grabbing' : undefined}}>
    {objects.map(({part, faces}) => {
      const active = !print && part.id === selected
      const reference = part.kind === 'reference'
      return <g key={part.id} stroke={active ? accent : reference ? '#737a7a' : '#192023'}
        strokeWidth={active ? 1.7 : 1.1} strokeLinejoin="round" strokeDasharray={reference ? '5 4' : undefined}
        onPointerDown={e => start(e,part,scale,box)}
        style={{cursor:preview ? 'grabbing' : enabled ? 'grab' : onSelect ? 'pointer' : undefined,
          touchAction:enabled ? 'none' : undefined}}>
        <title>{part.id} · {part.name}</title>
        {faces.map(({axis, points}) => <polygon key={axis}
          points={points.map(p => x(p.x) + ',' + y(p.y)).join(' ')}
          fill={active ? (axis === 'y' ? '#e6f6f2' : '#cceae4') : reference ? 'transparent' :
            print || axis === 'y' ? '#fff' : axis === 'x' ? '#e9ebeb' : '#f9fafa'}/>)}
      </g>
    })}
    {current && current.part.kind !== 'reference' && current.faces.map(({axis,points}) =>
      <polygon key={axis} pointerEvents="none" fill="none" stroke={accent} strokeWidth="1.1"
        strokeLinejoin="round" strokeDasharray="4 4"
        points={points.map(p => x(p.x) + ',' + y(p.y)).join(' ')}/>
    )}
    {labels.map(({id,point,label},i) => {
      const tx = width*scale > labels.length*46 ? x(label) : (i+.5)*(w-margin)/labels.length
      const ty = y(box.top)-25
      return <g key={id} pointerEvents="none">
        <path d={`M${tx},${ty+8}V${ty+14}L${x(point.x)},${y(point.y)}`} stroke="#333" strokeWidth=".85" fill="none"/>
        <circle cx={x(point.x)} cy={y(point.y)} r="1.9" fill="#111" />
        <text x={tx} y={ty} fontFamily="'IBM Plex Mono', monospace" fontSize="12" fontWeight="600" textAnchor="middle"
          dominantBaseline="central">{id}</text>
      </g>
    })}
    {dim && parts.length > 0 && <>
      <Dimension from={x(measure.left)} to={x(measure.right)} start={y(measure.bottom)}
        at={y(box.bottom)+22} color={color} text={format(measure.right-measure.left,unit)}/>
      <Dimension vertical from={-y(measure.bottom)} to={-y(measure.top)} start={x(measure.right)}
        at={x(box.right)+22} color={color} text={format(measure.bottom-measure.top,unit)}/>
    </>}
    {preview?.position && <text x={w/2} y={14} textAnchor="middle" fontSize="12"
      fontFamily="'IBM Plex Mono', monospace" fill={accent} stroke="white"
      strokeWidth="5" paintOrder="stroke" pointerEvents="none">
      {axes.filter(a => preview.position![a] !== preview.part[a])
        .map(a => a.toUpperCase()+' '+format(preview.position![a]-preview.part[a],unit)).join('  ·  ')}
    </text>}
  </svg>
}
