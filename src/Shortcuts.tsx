import { Modal } from './Modal'
import type { Unit } from './model'

export function Shortcuts({ unit, close }: { unit: Unit; close: () => void }) {
  const [step, large] = unit === 'in' ? ['1/16″', '1″'] : ['1 mm', '10 mm']
  const groups: [string, [string, string][]][] = [
    [
      'Move the selection',
      [
        ['← → ↑ ↓', 'Left, right, up, down by ' + step],
        ['Page Up / Down', 'Forward or back by ' + step],
        ['Shift + any of these', 'Move by ' + large],
      ],
    ],
    [
      'Parts',
      [
        ['Shift + click', 'Add to or remove from the selection'],
        ['Delete or Backspace', 'Remove the selection'],
        ['Ctrl + C, Ctrl + V', 'Copy and paste'],
        ['P', 'Pencil on or off'],
        ['Escape', 'Cancel a drag, drawing or field'],
      ],
    ],
    [
      'Project',
      [
        ['Ctrl + Z', 'Undo'],
        ['Ctrl + Y or Ctrl + Shift + Z', 'Redo'],
        ['Ctrl + S', 'Save'],
        ['Ctrl + P', 'Print preview'],
        ['?', 'This list'],
      ],
    ],
    [
      'Views',
      [
        ['Wheel', 'Zoom all views'],
        ['Shift + drag', 'Pan a zoomed view'],
      ],
    ],
  ]
  return (
    <Modal title="Shortcuts and measurements" close={close}>
      {groups.map(([name, rows]) => (
        <section key={name}>
          <h3>{name}</h3>
          <dl className="shortcuts">
            {rows.map(([keys, action]) => (
              <div key={keys}>
                <dt>{keys}</dt>
                <dd>{action}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <h3>Measurements</h3>
      <p>
        Type fractions, decimals, feet and inches or metric in any project, such as 23/32, 5' 6" or 18.5 mm. Sizes
        keep 1/64″ or 0.1 mm. ≈ marks a rounded display of an exact stored size. On a Mac, use ⌘ for Ctrl.
      </p>
    </Modal>
  )
}
