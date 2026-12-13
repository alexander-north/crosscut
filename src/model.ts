// All coordinates are in inches. Origin at minimum corner, X right, Y up, Z toward viewer.
export type Unit = 'in' | 'mm'
export type View = 'Three-quarter' | 'Top' | 'Underside' | 'Side' | 'Front' | 'Back'
export type Axis = 'x' | 'y' | 'z'
export type Point = Record<Axis, number>
export type Anchor = { target: string; from: 0 | 0.5 | 1; to: 0 | 0.5 | 1; offset: number }
export const hardwareTypes = ['screw', 'nail', 'c-clamp', 'l-bracket', 'c-bracket', 'strap'] as const
export type HardwareType = (typeof hardwareTypes)[number]
export const rotationSteps = ['x','-x','y','-y','z','-z'] as const
export type RotationStep = (typeof rotationSteps)[number]
export type Part = Point & {
  // Ordered 45 degree turns about world axes, using the right-hand rule.
  rotation?: RotationStep[]
  hardware?: HardwareType
  gauge?: number
  anchors?: Partial<Record<Axis, Anchor>>
  id: string
  name: string
  material: string
  kind: 'board' | 'hardware' | 'reference'
  length: number
  width: number
  thickness: number
  // axes correspond to length, width and thickness in order
  orientation: 'xyz' | 'xzy' | 'yxz' | 'yzx' | 'zxy' | 'zyx'
}
export interface Design {
  title: string
  unit: Unit
  parts: Part[]
}
export function size(p: Part): Point {
  const s = { x: 0, y: 0, z: 0 }
  const [l, w, t] = p.orientation.split('') as Axis[]
  s[l] = p.length
  s[w] = p.width
  s[t] = p.thickness
  return s
}
export const views: View[] = ['Three-quarter', 'Top', 'Underside', 'Side', 'Front', 'Back']
export interface ProjectionProps {
  parts: Part[]
  unit: Unit
  view: View
  selected?: string
  hiddenParts?: Part[]
  onSelect?: (id: string) => void
  onMove?: (id: string, position: Point) => void
  print?: boolean
  zoom?: number
  magnetic?: boolean
  thumbnail?: boolean
}
export interface PaperProps {
  design: Design
  revision: number
  sheets: 'both' | 'concept' | 'parts'
}
