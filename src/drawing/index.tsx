import { useId, useLayoutEffect, useRef, useState } from 'react'
import { format } from '../units'
import { anchors, axes, boxes, extent } from './geometry'
import { useDrag, type Props } from './useDrag'
import { usePan } from './usePan'
import { Graphite, Hatch } from './Graphite'
import { HardwareShape } from '../hardware/shape'
import { drawingBounds, HiddenLines } from './HiddenLines'
import { Sketch, type SketchState } from './SketchOverlay'

const accent = '#087b71'

function Dimension({from, to, at, start, vertical, text, color, limit}: {
  from:number; to:number; at:number; start:number; vertical?:boolean; text:string; color:string; limit?:number
}) {
  const space = text.length*3.65+6
  const mid = limit ? Math.min((vertical ? 0 : limit)-space,
    Math.max((vertical ? -limit : 0)+space,(from+to)/2)) : (from+to)/2
  if (limit && (from > (vertical ? 0 : limit) || to < (vertical ? -limit : 0))) return null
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

export function Projection(props: Props & { sketch?: SketchState }) {
  const {parts, view, selected, onSelect, unit, print, thumbnail} = props
  const hatch = useId()
  const zoom = print || thumbnail ? 1 : props.zoom ?? 1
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
  const hidden = !print && !thumbnail && props.hiddenParts?.length ? boxes(props.hiddenParts,view) : []
  const box = preview?.frame ?? (objects.length || hidden.length ? drawingBounds(objects,hidden)
    : {left:-18,right:18,top:-12,bottom:12})
  const width = box.right - box.left, height = box.bottom - box.top
  const dim = !thumbnail && view !== 'Three-quarter'
  // Imported designs can have descriptive IDs. Reserve actual text width for each leader.
  const labels = print && (!dim || view === 'Front' || view === 'Back') ? anchors(objects,Math.floor((w-30)/36)) : []
  const slot = (id:string)=>Math.max(36,id.length*7.3+12)
  const labelWidth = ()=>labels.reduce((sum,item)=>sum+slot(item.id),0)
  while(labels.length>1 && labelWidth()>w-30) labels.pop()
  const span=labelWidth()
  const head = labels.length ? 20 : 0
  const margin = dim ? 28 : 0
  const pad = thumbnail ? 40 : 44
  const scale = parts.length || hidden.length || props.sketch ? zoom * Math.min(Math.max(1,w - pad - margin) / width,
    Math.max(1,h - pad - margin - head) / height) : 1
  const pan = usePan(view, zoom, width*scale, height*scale, w,h)
  const x = (v:number) => (v - box.left) * scale + (w - width * scale - margin) / 2 + pan.x
  const y = (v:number) => (v - box.top) * scale + (h - height * scale - margin + head) / 2 + pan.y
  const current = !print && !thumbnail && objects.find(b => b.part.id === selected)
  const solids = objects.filter(b => b.part.kind !== 'reference')
  const measure = current || (solids.length ? extent(solids) : box)
  const color = current ? accent : print ? '#111' : '#495254'

  return <svg ref={ref} width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}
    onPointerDown={pan.start}
    onPointerMove={e=>{pan.move(e); events.onPointerMove(e)}}
    onPointerUp={e=>{pan.end(e); events.onPointerUp(e)}}
    onPointerCancel={e=>{pan.end(e); events.onPointerCancel(e)}}
    onLostPointerCapture={e=>{pan.end(e); events.onLostPointerCapture(e)}}
    aria-label={view + ' view'} style={{display:'block', userSelect:'none',
      pointerEvents:thumbnail?'none':undefined, touchAction:pan.enabled?'none':undefined,
      cursor: preview || pan.active ? 'grabbing' : pan.enabled ? 'grab' : undefined}}>
    {!print && <defs><Hatch id={hatch}/></defs>}
    {objects.map(({part, faces}) => {
      const active = !print && !thumbnail && (part.id === selected || !!props.selection?.includes(part.id))
      const reference = part.kind === 'reference'
      return <g key={part.id} data-solid={print||thumbnail?undefined:part.id} stroke={active ? accent : reference ? '#737a7a' : '#192023'}
        strokeWidth={active ? 1.7 : 1.1} strokeLinejoin="round" strokeDasharray={reference ? '5 4' : undefined}
        onPointerDown={e => start(e,part,scale,box)}
        style={{cursor:preview ? 'grabbing' : enabled ? 'grab' : onSelect ? 'pointer' : undefined,
          touchAction:enabled ? 'none' : undefined}}>
        <title>{part.id} · {part.name}</title>
        {part.kind === 'hardware' ?
          <HardwareShape part={part} view={view} x={x} y={y} active={active} print={print}/> :
          faces.map(({axis, points}) => part.kind === 'board' && !print ?
          <Graphite key={axis} id={part.id} axis={axis} active={active} hatch={hatch}
            points={points.map(p=>({x:x(p.x),y:y(p.y)}))}/> :
          <polygon key={axis}
          points={points.map(p => x(p.x) + ',' + y(p.y)).join(' ')}
          fill={active ? (axis === 'y' ? '#e6f6f2' : '#cceae4') : reference ? 'transparent' :
            print || axis === 'y' ? '#fff' : axis === 'x' ? '#e9ebeb' : '#f9fafa'}/>)}
      </g>
    })}
    {hidden.length > 0 && <HiddenLines objects={hidden} view={view} x={x} y={y} scale={scale}/>}
    {objects.filter(b=>!print&&!thumbnail&&b.part.kind==='board'&&(b.part.id===selected||props.selection?.includes(b.part.id))).flatMap(b=>b.faces.map(({axis,points}) =>
      <polygon key={b.part.id+axis} data-solid={b.part.id} pointerEvents="none" fill="none" stroke={accent} strokeWidth="1.1"
        strokeLinejoin="round" strokeDasharray="4 4"
        points={points.map(p => x(p.x) + ',' + y(p.y)).join(' ')}/>
    ))}
    {labels.map(({id,point,label},i) => {
      const tx = width*scale > labels.length*Math.max(46,...labels.map(l=>slot(l.id))) ? x(label)
        : (w-margin-span)/2 + labels.slice(0,i).reduce((sum,l)=>sum+slot(l.id),0) + slot(id)/2
      const ty = y(box.top)-25
      return <g key={id} pointerEvents="none">
        <path d={`M${tx},${ty+8}V${ty+14}L${x(point.x)},${y(point.y)}`} stroke="#333" strokeWidth=".85" fill="none"/>
        <circle cx={x(point.x)} cy={y(point.y)} r="1.9" fill="#111" />
        <text x={tx} y={ty} fontFamily="'IBM Plex Mono', monospace" fontSize="12" fontWeight="600" textAnchor="middle"
          dominantBaseline="central">{id}</text>
      </g>
    })}
    {dim && parts.length > 0 && !props.sketch?.preview?.board && <>
      <Dimension from={x(measure.left)} to={x(measure.right)} start={y(measure.bottom)}
        at={pan.enabled ? Math.min(h-23,Math.max(12,y(box.bottom)+22)) : y(box.bottom)+22}
        limit={pan.enabled ? w : undefined} color={color} text={format(measure.right-measure.left,unit)}/>
      <Dimension vertical from={-y(measure.bottom)} to={-y(measure.top)} start={x(measure.right)}
        at={pan.enabled ? Math.min(w-23,Math.max(12,x(box.right)+22)) : x(box.right)+22}
        limit={pan.enabled ? h : undefined} color={color} text={format(measure.bottom-measure.top,unit)}/>
    </>}
    {(preview?.position || preview?.blocked) && <text x={w/2} y={14} textAnchor="middle" fontSize="12"
      fontFamily="'IBM Plex Mono', monospace" fill={accent} stroke="white"
      strokeWidth="5" paintOrder="stroke" pointerEvents="none">
      {preview.blocked ? (w >= 335 ? 'No surface · Turn off magnet to move freely' :
        w >= 185 ? 'Turn off magnet to move' : 'Magnet locked') : axes.filter(a => preview.position![a] !== preview.part[a])
        .map(a => a.toUpperCase()+' '+format(preview.position![a]-preview.part[a],unit)).join('  ·  ')}
    </text>}
    {props.sketch && <Sketch sketch={props.sketch} view={view} selected={current ? current.part : undefined}
      visible={objects} hidden={props.hiddenParts} magnetic={props.magnetic} x={x} y={y} scale={scale} w={w} h={h}/>}
  </svg>
}
