import { useState, useRef, useEffect, type CSSProperties } from 'react'
import { Magnet, Minus, Plus } from 'lucide-react'
import type { Part } from './model'

const zoomSteps = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32,
]
const normal = zoomSteps.indexOf(1)
const limit = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
function load<T>(k: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem('crosscut.view.' + k) ?? 'null') ?? initial
  } catch {
    return initial
  }
}
function store(k: string, data: unknown) {
  try {
    localStorage.setItem('crosscut.view.' + k, JSON.stringify(data))
  } catch {
    /* View preferences are optional. */
  }
}

export function useWorkspace(parts: Part[], projectId: string, readOnly = false) {
  const paneArea = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(normal)
  const [reset, setReset] = useState(0)
  const [magnetic, lock] = useState(() => load('magnet', true))
  const [width, setWidth] = useState<number | null>(() => load('width', null))
  const [vw, resize] = useState(() => window.innerWidth)
  const ceiling = Math.max(310, Math.min(720, vw - 420))
  const sidebar = limit(width ?? Math.min(vw * 0.24, 370), 310, ceiling)
  const style = { '--sidebar': sidebar + 'px' } as CSSProperties
  function adjust(value: number | null) {
    const valueToSave = value === null ? null : limit(value, 310, ceiling)
    store('width', valueToSave)
    setWidth(valueToSave)
  }
  useEffect(() => {
    const update = () => resize(window.innerWidth)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  function bump(delta: number) {
    setStep((n) => limit(n + delta, 0, zoomSteps.length - 1))
  }
  useEffect(() => {
    const area = paneArea.current
    if (!area) return
    let sum = 0,
      last = 0
    function wheel(e: WheelEvent) {
      if (!(e.target instanceof Element) || !e.target.closest('.pane') || !e.deltaY) return
      e.preventDefault()
      const delta = e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 100 : 1)
      if (e.timeStamp - last > 180 || Math.sign(delta) !== Math.sign(sum)) sum = 0
      sum += delta
      last = e.timeStamp
      if (Math.abs(sum) >= 36) {
        bump(sum < 0 ? 1 : -1)
        sum = 0
      }
    }
    area.addEventListener('wheel', wheel, { passive: false })
    return () => area.removeEventListener('wheel', wheel)
  }, [])
  const [hidden, setHidden] = useState(
    () =>
      new Set<string>(
        projectId
          ? load(
              'hidden.' + projectId,
              parts.filter((p) => p.kind === 'reference').map((p) => p.id),
            )
          : parts.filter((p) => p.kind === 'reference').map((p) => p.id),
      ),
  )
  function visibility(ids: string[], visible: boolean) {
    setHidden((current) => {
      const changed = new Set(current)
      for (const id of ids) {
        if (visible) changed.delete(id)
        else changed.add(id)
      }
      return changed
    })
  }
  useEffect(() => {
    if (projectId) store('hidden.' + projectId, [...hidden])
  }, [projectId, hidden])
  const [dragging, drag] = useState(false)
  const divider = (
    <div
      role="separator"
      aria-label="Resize parts panel"
      aria-orientation="vertical"
      tabIndex={0}
      aria-valuemin={310}
      aria-valuemax={ceiling}
      aria-valuenow={Math.round(sidebar)}
      title="Drag to resize · Double-click to reset"
      className={'divider' + (dragging ? ' dragging' : '')}
      onDoubleClick={() => adjust(null)}
      onKeyDown={(e) => {
        if (e.key === 'Home') adjust(null)
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          adjust(sidebar + (e.key === 'ArrowLeft' ? 16 : -16))
        }
      }}
      onPointerDown={(e) => {
        if (e.button === 0) {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag(true)
        }
      }}
      onLostPointerCapture={() => drag(false)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) adjust(window.innerWidth - e.clientX)
      }}
    />
  )
  const controls = (
    <>
      {!readOnly && (
        <>
          <button
            aria-label="Magnetic snapping"
            aria-pressed={magnetic}
            className={magnetic ? 'active' : ''}
            title={
              magnetic
                ? 'Magnet on · Snaps to axis-aligned bounding boxes. Angled faces may leave gaps.'
                : 'Magnet off · Drag freely on the grid'
            }
            onClick={() => {
              lock(!magnetic)
              store('magnet', !magnetic)
            }}
          >
            <Magnet />
          </button>
          <i />
        </>
      )}
      <button className="zoom-step" title="Zoom out" disabled={step === 0} onClick={() => bump(-1)}>
        <Minus size={15} />
      </button>
      <button
        className="zoom-fit"
        title="Fit all views"
        onClick={() => {
          setStep(normal)
          setReset((n) => n + 1)
        }}
      >
        {Math.round(zoomSteps[step] * 100)}%
      </button>
      <button
        className="zoom-step"
        title="Zoom in"
        disabled={step === zoomSteps.length - 1}
        onClick={() => bump(1)}
      >
        <Plus size={15} />
      </button>
    </>
  )
  return { style, divider, controls, paneArea, hidden, visibility, zoom: zoomSteps[step], magnetic, reset }
}
