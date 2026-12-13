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
