import { hardwareTypes, type Part } from '../model'
import { boxes } from '../drawing/geometry'
import { hardwareName, hardwarePreset, hardwareType } from './presets'
import { HardwareShape } from './shape'
import './picker.css'
export * from './presets'

function Preview({ part, active }: { part: Part; active: boolean }) {
  // Keep the preview independent of the part's position in the project.
  const view = 'Three-quarter'
  const [box] = boxes([part], view)
  const scale = Math.min(78/(box.right-box.left), 45/(box.bottom-box.top))
  const x = (v:number) => 42 + scale*(v-(box.left+box.right)/2)
  const y = (v:number) => 25 + scale*(v-(box.top+box.bottom)/2)
  return <svg aria-hidden="true" viewBox="0 0 84 50" stroke="currentColor" strokeWidth="1.15">
    <HardwareShape part={part} view={view} x={x} y={y} active={active} />
  </svg>
}

export function HardwarePicker({part, onChange}: {part:Part; onChange:(part:Part)=>void}) {
  return <div className="hardware-picker" role="group" aria-label="Hardware style">
    {hardwareTypes.map(type => {
      const active = hardwareType(part) === type
      const preset = hardwarePreset(part,type)
      const icon = { ...preset, x:0, y:0, z:0 }
      if (type === 'screw' || type === 'nail') icon.orientation = 'xyz'
      return <button type="button" key={type} aria-pressed={active}
        onClick={() => { if (!active) onChange(preset) }}>
        <Preview part={icon} active={active} />
        {hardwareName(preset)}
      </button>
    })}
  </div>
}
