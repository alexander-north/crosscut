import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { View } from '../model'
import type { XY } from './geometry'

const zero = { x:0, y:0 }
export function usePan(view:View, zoom:number, width:number, height:number, w:number, h:number) {
  const enabled = zoom > 1
  const [offset, setOffset] = useState(zero)
  const [active, setActive] = useState(false)
  const current = useRef<{pointer:number; x:number; y:number; offset:XY} | null>(null)
  useEffect(() => {
    setOffset(zero)
    current.current = null
    setActive(false)
  }, [view,enabled])

  // Keep part of the drawing reachable and scale the pan with zoom.
  const limitX = Math.max(0,(width+w)/2-50)
  const limitY = Math.max(0,(height+h)/2-50)
  const x = enabled ? Math.min(limitX,Math.max(-limitX,offset.x*zoom)) : 0
  const y = enabled ? Math.min(limitY,Math.max(-limitY,offset.y*zoom)) : 0
  function start(e:PointerEvent<SVGSVGElement>) {
    if (!enabled || !e.isPrimary || (e.button !== 0 && e.button !== 1)) return
    if (e.target !== e.currentTarget && !e.shiftKey && e.button !== 1) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    current.current = {pointer:e.pointerId, x:e.clientX, y:e.clientY, offset:{x,y}}
    setActive(true)
  }
  function move(e:PointerEvent<SVGSVGElement>) {
    const d = current.current
    if (!d || d.pointer !== e.pointerId) return
    const scale = e.currentTarget.getScreenCTM()?.a ?? 1
    const dx = d.offset.x+(e.clientX-d.x)/scale, dy = d.offset.y+(e.clientY-d.y)/scale
    setOffset({x: Math.min(limitX,Math.max(-limitX,dx))/zoom,
      y: Math.min(limitY,Math.max(-limitY,dy))/zoom})
  }
  function end(e:PointerEvent<SVGSVGElement>) {
    if (e.pointerId !== current.current?.pointer) return
    if (e.type === 'pointerup') move(e)
    current.current = null
    setActive(false)
  }
  return { enabled, active, x,y, start,move,end }
}
