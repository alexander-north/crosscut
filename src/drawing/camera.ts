import { Vector3 } from 'three'
import type { Axis, Point, View } from '../model'

export type Plane = Exclude<View, 'Three-quarter'>
export const normal: Record<Plane, Axis> = { Front: 'z', Back: 'z', Top: 'y', Underside: 'y', Side: 'x' }

// Direction from object to viewer, with front at +Z. Up is +Y except
// when looking straight down or up, when X must still point right.
const eyes: Record<View, [number, number, number]> = {
  'Three-quarter': [0.74, 0.59, 1],
  Top: [0, 1, 0], Underside: [0, -1, 0], Side: [1, 0, 0],
  Front: [0, 0, 1], Back: [0, 0, -1],
}

export function camera(view: View) {
  const eye = new Vector3(...eyes[view]).normalize()
  const right = Math.abs(eye.y) === 1 ? new Vector3(1, 0, 0)
    : new Vector3().crossVectors(new Vector3(0, 1, 0), eye).normalize()
  const down = new Vector3().crossVectors(right, eye)
  const project = (p: Point) => ({ x: right.dot(p), y: down.dot(p) })
  return { eye, right, down, project }
}

export type XY = { x: number; y: number }
