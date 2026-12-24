import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Axis, Part, Point, ProjectionProps } from '../model'
import { axes, dragged, type extent } from './geometry'
import { contact, contactTargets } from './contact'
import { axisDrag,frontDrag } from './axis'

export type Props = ProjectionProps & {
  // Taps add to the selection, for screens without a Shift key.
  additive?: boolean
  onPreview?: (id:string, position:Point | null) => void
}
interface Drag {
  pointer:number
  part:Part
  x:number
  y:number
  scale:number
  frame:ReturnType<typeof extent>
  position?:Point
  targets?:ReturnType<typeof contactTargets>
  blocked?:boolean
  axis?:Axis
}

export function useDrag({parts, hiddenParts, selection,view, unit, print, thumbnail, magnetic, zoom, additive, onSelect, onMove, onPreview}: Props) {
  const interactive = !print && !thumbnail && !!onMove
  const enabled = interactive
  const pending=useRef<{x:number;y:number;id:string;pointer:number;add:boolean}|null>(null)
  const current = useRef<Drag | null>(null)
  const [preview,setPreview] = useState<Drag | null>(null)
  const notify = useRef(onPreview)
  notify.current = onPreview

  function finish(commit: boolean) {
    const drag = current.current
    current.current = null
    if (!drag) return
    const { part, position } = drag
    setPreview(null)
    if (!position) return
    notify.current?.(part.id, null)
    if (commit && axes.some(a => part[a] !== position[a])) onMove?.(part.id, position)
  }

  useEffect(() => {
    const cancel = (e:KeyboardEvent) => {
      if (e.key === 'Escape') {pending.current=null;finish(false)}
    }
    if (!interactive) return
    window.addEventListener('keydown', cancel)
    return () => {
      window.removeEventListener('keydown', cancel)
      finish(false)
    }
  },[view,unit,interactive,magnetic,zoom])

  function start(e:PointerEvent<SVGGElement>, part:Part, scale:number, frame:Drag['frame'], axis?:Axis) {
    if (print || thumbnail || !e.isPrimary || e.button !== 0) return
    const svg = e.currentTarget.ownerSVGElement!
    svg.setPointerCapture(e.pointerId)
    if (!axis) {
      // Only a stationary Shift-click toggles a part. Shift-drag pans.
      const add = e.shiftKey || !!additive
      if(add || (selection?.includes(part.id) && selection.length>1)){
        pending.current={x:e.clientX,y:e.clientY,id:part.id,pointer:e.pointerId,add}
      } else onSelect?.(part.id)
      if(e.shiftKey)return
    }
    if (!interactive) return
    current.current = {
      pointer:e.pointerId, part, axis, x:e.clientX, y:e.clientY,
      scale:scale*(svg.getScreenCTM()?.a ?? 1), frame,
      targets:magnetic ? contactTargets(part,parts,hiddenParts,selection?.includes(part.id)?selection:undefined) : undefined,
    }
  }

  function move(e:PointerEvent<SVGSVGElement>) {
    const d = current.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX-d.x, dy = e.clientY-d.y
    if (!d.position && Math.hypot(dx,dy) < 3) return
    const desired = d.axis ? axisDrag(d.part,d.axis,unit,dx/d.scale,dy/d.scale) :
      view==='Three-quarter'?frontDrag(d.part,unit,dx/d.scale,dy/d.scale):
      dragged(d.part,view,unit,dx/d.scale,dy/d.scale)
    const single = !d.axis && !(selection?.includes(d.part.id) && selection.length > 1)
    const position = d.targets ? contact(d.part,desired,d.targets,unit,8/d.scale,single ? view : undefined) : desired
    if (!position) {
      if (d.blocked) return
      current.current = { ...d, position:undefined, blocked:true }
      setPreview(current.current)
      onPreview?.(d.part.id,null)
      return
    }
    if (d.position && axes.every(a => d.position![a] === position[a])) return
    current.current = { ...d, position, blocked:false }
    setPreview(current.current)
    onPreview?.(d.part.id,position)
  }

  function end(e:PointerEvent<SVGSVGElement>) {
    const click=pending.current
    if(click?.pointer===e.pointerId){
      pending.current=null
      if(e.type==='pointerup' && Math.hypot(e.clientX-click.x,e.clientY-click.y)<3)onSelect?.(click.id,click.add)
    }
    if (current.current?.pointer !== e.pointerId) return
    if (e.type === 'pointerup') move(e)
    finish(e.type === 'pointerup')
  }
  return {
    enabled, start, preview,
    events:{onPointerMove:move, onPointerUp:end, onPointerCancel:end, onLostPointerCapture:end},
  }
}
