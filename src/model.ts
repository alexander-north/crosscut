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
  stock?: import('./stock').Stock
  title: string
  unit: Unit
  parts: Part[]
}
export function baseSize(p: Part): Point {
  const s = { x: 0, y: 0, z: 0 }
  const [l, w, t] = p.orientation.split('') as Axis[]
  s[l] = p.length
  s[w] = p.width
  s[t] = p.thickness
  return s
}

// Columns of the rotation matrix. Left-multiplying each 45° turn keeps
// the chosen axis in world space, independent of all earlier turns.
type Basis = Record<Axis, Point>
const plane: Record<Axis, [Axis, Axis]> = { x:['y','z'], y:['z','x'], z:['x','y'] }
function rotationBasis(steps: RotationStep[]): Basis {
  const basis = { x:{x:1,y:0,z:0}, y:{x:0,y:1,z:0}, z:{x:0,y:0,z:1} }
  const vectors = Object.values(basis)
  for (const step of steps) {
    const [u,v] = plane[step.slice(-1) as Axis]
    const sign = step.startsWith('-') ? -1 : 1
    for (const vector of vectors) {
      const a = vector[u], b = vector[v]
      vector[u] = (a-sign*b)*Math.SQRT1_2
      vector[v] = (b+sign*a)*Math.SQRT1_2
    }
  }
  // Prevent phantom slivers or drift after quarter turns and inverse pairs.
  for (const vector of vectors) {
    for (const a of ['x','y','z'] as const) {
      if (Math.abs(vector[a]) < 1e-12) vector[a] = 0
      else if (Math.abs(1-Math.abs(vector[a])) < 1e-12) vector[a] = Math.sign(vector[a])
    }
  }
  return basis
}

export function isAngled(part: Part): boolean {
  if (!part.rotation?.length) return false
  // A quarter turn (including compound turns) still has axis-aligned faces.
  return Object.values(rotationBasis(part.rotation)).some(vector =>
    Object.values(vector).some(component => component !== 0 && Math.abs(component) !== 1))
}

function envelope(base: Point, basis: Basis): Point {
  const span = (a: Axis) => Math.abs(basis.x[a])*base.x +
    Math.abs(basis.y[a])*base.y + Math.abs(basis.z[a])*base.z
  return { x:span('x'), y:span('y'), z:span('z') }
}

export function size(p: Part): Point {
  const base = baseSize(p)
  return p.rotation?.length ? envelope(base, rotationBasis(p.rotation)) : base
}

// Part positions always denote the world envelope minimum. A local point
// is measured from the minimum of the unrotated, oriented box.
export function partFrame(p: Part) {
  const base = baseSize(p)
  const basis = rotationBasis(p.rotation ?? [])
  const size = envelope(base, basis)
  const center = { x:p.x+size.x/2, y:p.y+size.y/2, z:p.z+size.z/2 }
  function transform(local: Point): Point {
    const coordinate = (a: Axis) => p[a] +
      basis.x[a]*(basis.x[a] < 0 ? local.x-base.x : local.x) +
      basis.y[a]*(basis.y[a] < 0 ? local.y-base.y : local.y) +
      basis.z[a]*(basis.z[a] < 0 ? local.z-base.z : local.z)
    return { x:coordinate('x'), y:coordinate('y'), z:coordinate('z') }
  }
  return { base, basis, size, center, transform }
}
export const views: View[] = ['Three-quarter', 'Top', 'Underside', 'Side', 'Front', 'Back']
export interface ProjectionProps {
  parts: Part[]
  unit: Unit
  view: View
  selected?: string
  hiddenParts?: Part[]
  selection?: string[]
  onSelect?: (id: string, additive?:boolean) => void
  onMove?: (id: string, position: Point) => void
  print?: boolean
  zoom?: number
  magnetic?: boolean
  thumbnail?: boolean
}
export interface PaperProps {
  design: Design
  revision: number
  sheets: 'both' | 'concept' | 'parts' | 'stock' | 'assembly' | 'all'
}
