import { menuExit } from './MotionLayout'
import { useState, useEffect, useRef } from 'react'
import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  ChevronDown,
} from 'lucide-react'
import { alignParts } from './selection'
import type { Design } from './model'
const options = [
  ['Left', 'x', 0, AlignStartVertical],
  ['Center horizontally', 'x', 0.5, AlignCenterVertical],
  ['Right', 'x', 1, AlignEndVertical],
  ['Top', 'y', 1, AlignStartHorizontal],
  ['Center vertically', 'y', 0.5, AlignCenterHorizontal],
  ['Bottom', 'y', 0, AlignEndHorizontal],
] as const
export function Alignment({
  ids,
  design,
  apply,
  report,
}: {
  ids: string[]
  design: Design
  apply: (d: Design) => void
  report: (s: string) => void
}) {
  const [open, set] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node)) set(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div className="align-panel" ref={panel}>
      <button
        disabled={ids.length < 2}
        title={ids.length < 2 ? 'Shift-click parts to align' : 'Align selected parts'}
        aria-label="Align selected parts"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        <AlignStartVertical />
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="menu" ref={menuExit}>
          {options.map(([label, axis, edge, Icon]) => (
            <button
              key={label}
              onClick={() => {
                try {
                  apply(alignParts(design, ids, axis, edge))
                } catch (e) {
                  report((e as Error).message)
                }
                set(false)
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
