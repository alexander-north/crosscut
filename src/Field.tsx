import { useEffect, useState } from 'react'
import type { Unit } from './model'
import { approximate, format, measure, parseEdit, readField, ticks } from './units'

// An unreadable entry stays in place with its message until it is fixed or
// cancelled. Everything else applies when the field loses focus.
export function Field({
  value,
  name,
  label,
  positive,
  invalid,
  unit,
  onChange,
  onPreview,
  onProblem,
}: {
  value: number
  name: string
  label: string
  positive?: boolean
  invalid?: boolean
  unit: Unit
  onChange: (n: number, raw: string) => void
  onPreview: (n: number | null) => void
  onProblem: (message: string) => void
}) {
  const shown = measure(value, unit)
  const [input, set] = useState(shown)
  useEffect(() => set(shown), [shown])
  function draft(raw: string) {
    set(raw)
    onProblem('')
    const n = parseEdit(raw, unit)
    onPreview(raw === shown || !Number.isFinite(n) ? null : n)
  }
  return (
    <label className="field">
      {label}
      <span>
        <input
          aria-label={label}
          aria-invalid={!!invalid}
          aria-describedby={invalid ? 'field-problem' : undefined}
          title={
            format(value, unit) +
            (approximate(value, unit) ? ' · Rounded display. The model retains the original size.' : '')
          }
          value={input}
          onFocus={(e) => e.target.select()}
          onChange={(e) => draft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const n = parseEdit(input, unit)
              if (Number.isFinite(n)) draft(measure(n + (e.key === 'ArrowUp' ? 1 : -1) / ticks(unit), unit))
            }
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              e.currentTarget.value = shown
              e.currentTarget.blur()
            }
          }}
          onBlur={(e) => {
            const raw = e.target.value
            onPreview(null)
            onProblem('')
            if (raw !== shown) {
              try {
                onChange(readField(raw, unit, { key: name, label, positive }), raw)
              } catch (error) {
                onProblem((error as Error).message)
                return
              }
            }
            set(shown)
          }}
        />
        <small>
          {approximate(value, unit) && input === shown ? '≈ ' : ''}
          {unit}
        </small>
      </span>
    </label>
  )
}
