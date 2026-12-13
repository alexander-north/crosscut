import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Axis, Part, Point, ProjectionProps } from '../model'
import { axes, dragged, type extent } from './geometry'
import { contact, contactTargets } from './contact'
import { axisDrag } from './axis'

export type Props = ProjectionProps & {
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

export function useDrag({parts, hiddenParts, view, unit, print, thumbnail, magnetic, zoom, onSelect, onMove, onPreview}: Props) {
  const interactive = !print && !thumbnail && !!onMove
  const enabled = interactive && view !== 'Three-quarter'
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
      if (e.key === 'Escape') finish(false)
    }
    if (!interactive) return
    window.addEventListener('keydown', cancel)
    return () => {
      window.removeEventListener('keydown', cancel)
      finish(false)
    }
  },[view,unit,interactive,magnetic,zoom])

  function start(e:PointerEvent<SVGGElement>, part:Part, scale:number, frame:Drag['frame'], axis?:Axis) {
    if (print || thumbnail || !e.isPrimary || e.button !== 0 || e.shiftKey) return
    if (!axis) onSelect?.(part.id)
    if (!interactive || (!enabled && !axis)) return
    const svg = e.currentTarget.ownerSVGElement!
    svg.setPointerCapture(e.pointerId)
    current.current = {
      pointer:e.pointerId, part, axis, x:e.clientX, y:e.clientY,
      scale:scale*(svg.getScreenCTM()?.a ?? 1), frame,
      targets:magnetic ? contactTargets(part,parts,hiddenParts) : undefined,
    }
  }

  function move(e:PointerEvent<SVGSVGElement>) {
    const d = current.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX-d.x, dy = e.clientY-d.y
    if (!d.position && Math.hypot(dx,dy) < 3) return
    const desired = d.axis ? axisDrag(d.part,d.axis,unit,dx/d.scale,dy/d.scale) :
      dragged(d.part,view,unit,dx/d.scale,dy/d.scale)
    const position = d.targets ? contact(d.part,desired,d.targets,unit) : desired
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
    if (current.current?.pointer !== e.pointerId) return
    if (e.type === 'pointerup') move(e)
    finish(e.type === 'pointerup')
  }
  return {
    enabled, handles:interactive && view === 'Three-quarter', start, preview,
    events:{onPointerMove:move, onPointerUp:end, onPointerCancel:end, onLostPointerCapture:end},
  }
}
