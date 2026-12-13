import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Part, Point, ProjectionProps } from '../model'
import { axes, dragged, type extent } from './geometry'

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
}

export function useDrag({view, unit, print, onSelect, onMove, onPreview}: Props) {
  const enabled = !print && view !== 'Three-quarter' && !!onMove
  const current = useRef<Drag | null>(null)
  const [preview,setPreview] = useState<Drag | null>(null)
  const notify = useRef(onPreview)
  notify.current = onPreview

  function finish(commit: boolean) {
    const drag = current.current
    current.current = null
    if (!drag?.position) return
    const { part, position } = drag
    setPreview(null)
    notify.current?.(part.id, null)
    if (commit && axes.some(a => part[a] !== position[a])) onMove?.(part.id, position)
  }

  useEffect(() => {
    const cancel = (e:KeyboardEvent) => {
      if (e.key === 'Escape') finish(false)
    }
    window.addEventListener('keydown', cancel)
    return () => {
      window.removeEventListener('keydown', cancel)
      finish(false)
    }
  },[view,unit])

  function start(e:PointerEvent<SVGGElement>, part:Part, scale:number, frame:Drag['frame']) {
    if (print || !e.isPrimary || e.button !== 0) return
    onSelect?.(part.id)
    if (!enabled) return
    const svg = e.currentTarget.ownerSVGElement!
    svg.setPointerCapture(e.pointerId)
    current.current = {
      pointer:e.pointerId, part, x:e.clientX, y:e.clientY,
      scale:scale*(svg.getScreenCTM()?.a ?? 1), frame,
    }
  }

  function move(e:PointerEvent<SVGSVGElement>) {
    const d = current.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX-d.x, dy = e.clientY-d.y
    if (!d.position && Math.hypot(dx,dy) < 3) return
    const position = dragged(d.part,view,unit,dx/d.scale,dy/d.scale)
    if (d.position && axes.every(a => d.position![a] === position[a])) return
    current.current = { ...d, position }
    setPreview(current.current)
    onPreview?.(d.part.id,position)
  }

  function end(e:PointerEvent<SVGSVGElement>) {
    if (current.current?.pointer !== e.pointerId) return
    if (e.type === 'pointerup') move(e)
    finish(e.type === 'pointerup')
  }
  return {
    enabled, start, preview,
    events:{onPointerMove:move, onPointerUp:end, onPointerCancel:end, onLostPointerCapture:end},
  }
}
