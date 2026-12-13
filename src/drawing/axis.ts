import type { Axis, Point, Unit } from '../model'
import { camera } from './geometry'
import { snap } from '../units'

const { right, down } = camera('Three-quarter')

// A positive unit of movement on a world axis, projected in drawing
// coordinates. Keep the foreshortening for the inverse calculation.
export function axisVector(axis: Axis) {
  return { x: right[axis], y: down[axis] }
}

export function axisDrag(origin: Point, axis: Axis, unit: Unit, dx: number, dy: number): Point {
  const v = axisVector(axis)
  const along = (dx * v.x + dy * v.y) / (v.x * v.x + v.y * v.y)
  const point = { x: origin.x, y: origin.y, z: origin.z }
  if (Math.abs(along) > 1e-12) point[axis] = snap(origin[axis] + along, unit) || 0
  return point
}
// In the fixed oblique view drag parallel to the front face, preserving depth.
export function frontDrag(origin:Point,unit:Unit,dx:number,dy:number):Point {
  const x=dx/right.x
  const y=(dy-down.x*x)/down.y
  return {x:Math.abs(x)>1e-10?snap(origin.x+x,unit):origin.x,
    y:Math.abs(y)>1e-10?snap(origin.y+y,unit):origin.y,z:origin.z}
}
