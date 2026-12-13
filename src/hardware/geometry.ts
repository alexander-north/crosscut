import { camera, type XY } from '../drawing/geometry'
import { partFrame, type Axis, type Part, type View } from '../model'
import { gaugeOf, hardwareType } from './presets'

type Pair = [number, number]
type Profile = Pair[]
type Index = 0 | 1 | 2
type Surface = { points: XY[]; shade: 0 | 1 | 2; detail?: boolean }
const tau = Math.PI * 2

// A projected circular frustum is the convex hull of its two end rings.
function hull(points: XY[]) {
  const sorted = points.sort((a,b) => a.x - b.x || a.y - b.y)
  const chain = (input: XY[]) => {
    const out: XY[] = []
    for (const p of input) {
      while (out.length >= 2) {
        const a = out[out.length - 2], b = out[out.length - 1]
        if ((b.x-a.x)*(p.y-a.y) > (b.y-a.y)*(p.x-a.x)) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...chain(sorted), ...chain(sorted.reverse())]
}

// Replace specified sharp corners with tangent quadratic segments.
function radiused(profile: [number, number, number?][]): Profile {
  const result: Profile = []
  profile.forEach(([x,y,r], i) => {
    if (!r) return result.push([x,y])
    const [px,py] = profile[(i + profile.length - 1) % profile.length]
    const [nx,ny] = profile[(i + 1) % profile.length]
    for (let j = 0; j <= 6; j++) {
      const t = j / 6, a = r*(1-t)**2, b = r*t*t
      result.push([x + Math.sign(px-x)*a + Math.sign(nx-x)*b,
        y + Math.sign(py-y)*a + Math.sign(ny-y)*b])
    }
  })
  return result
}

// Local axes are length, width and thickness. Reorder the camera basis,
// not the stored measurements, to preserve every orientation and origin.
export function hardwareGeometry(p: Part, view: View, scale = Infinity) {
  const {eye, project} = camera(view)
  const axes = p.orientation.split('') as Axis[]
  const { basis, transform } = partFrame(p)
  // The inverse rotation of the camera is the transpose of the basis.
  const direction = axes.map(axis => {
    const n = eye.dot(basis[axis])
    return Math.abs(n) < 1e-12 ? 0 : Math.abs(1-Math.abs(n)) < 1e-12 ? Math.sign(n) : n
  })
  function point(i: number, a: number, j: number, b: number, k: number, c: number) {
    const local = { x:0, y:0, z:0 }
    local[axes[i]] = a
    local[axes[j]] = b
    local[axes[k]] = c
    return project(transform(local))
  }
  const surfaces: Surface[] = []
  function detail(points: XY[]) { surfaces.push({ points, shade:0, detail:true }) }

  // Sweep the side edges of a concave section. Adjacent bend segments
  // share one silhouette, so a curved surface has no tessellation lines.
  function extrude(profile: Profile, u: Index, v: Index, d: Index, depth: number, bead?: Profile) {
    const far = direction[d] < 0 ? depth : 0, near = depth - far
    const at = ([x,y]: Pair, z: number) => point(u,x,v,y,d,z)
    const runs: { section: Profile; order: number; angle: number }[] = []
    for (let i = 0; i < profile.length; i++) {
      const a = profile[i], b = profile[(i+1)%profile.length]
      const dx = b[0]-a[0], dy = b[1]-a[1]
      if (dy*direction[u] - dx*direction[v] <= 1e-12) continue
      const angle = Math.atan2(dy, dx)
      const last = runs.at(-1)
      if (last && last.section.at(-1) === a && Math.cos(angle-last.angle) > 0.85) {
        last.section.push(b)
        last.angle = angle
      } else {
        const order = (a[0]+b[0])*direction[u] + (a[1]+b[1])*direction[v]
        runs.push({section:[a,b], order, angle})
      }
    }
    for (const {section, angle} of runs.sort((a,b) => a.order-b.order)) {
      const points = [...section.map(a => at(a, far)), ...section.map(a => at(a, near)).reverse()]
      surfaces.push({points, shade: Math.cos(angle) < -0.5 ? 0 : 2})
    }
    if (direction[d]) {
      surfaces.push({points:profile.map(a => at(a,near)), shade:1})
      if (bead) detail(bead.map(a => at(a,near)))
    }
  }

  // Turned parts use a sequence of convex profiles, back to front.
  // The two transverse coordinates follow the longitudinal axis cyclically.
  function lathe(axis: Index, u: number, v: number) {
    const a = (axis+1)%3, b = (axis+2)%3
    const azimuth = Math.atan2(direction[b], direction[a])
    const facing = direction[axis]
    const at = (pos:number, r:number, angle:number) =>
      point(axis,pos,a,u+r*Math.cos(angle),b,v+r*Math.sin(angle))
    const ring = (pos:number,r:number) => {
      const n = r*scale > 35 ? 80 : r*scale > 10 ? 36 : 16
      return Array.from({length:n}, (_,i) => at(pos,r,tau*i/n))
    }
    function body(profile:Profile) {
      const points = hull(profile.flatMap(([pos,r]) => r ? ring(pos,r) : [at(pos,0,0)]))
      surfaces.push({points, shade:1})
      const [end,r] = facing > 0 ? profile[profile.length-1] : profile[0]
      if (facing && r && r*scale > 1) surfaces.push({points:ring(end,r),shade:0})
    }
    function threads(lo:number,hi:number,r:number, ridged = false) {
      if (Math.abs(facing) === 1 || r*scale < 1.25) return
      const turns = Math.min(52, Math.floor((hi-lo)/Math.max(r*1.07, 3/scale)))
      for (let i = 0; i < turns; i++) {
        const pitch = (hi-lo)/turns
        const helix = (radius:number, phase:number) => Array.from({length:13}, (_,j) =>
          at(lo+pitch*(i+phase+j/24),radius,azimuth-Math.PI/2+Math.PI*j/12))
        if (ridged && r*scale >= 4) {
          // A triangular thread profile flares out from the core and
          // returns to it each turn, with the far half hidden by the shaft.
          const crest = helix(r,0.25)
          surfaces.push({points:[...helix(r*0.76,0),...crest.slice().reverse()],shade:2})
          surfaces.push({points:[...crest,...helix(r*0.76,0.5).reverse()],shade:0})
        } else detail(helix(r,0.25))
      }
    }
    return { body, threads, facing, at }
  }

  const {length:l, width:w, thickness:t} = p
  const g = gaugeOf(p)
  const type = hardwareType(p)
  if (type === 'strap') {
    extrude([[0,0],[l,0],[l,w],[0,w]],0,1,2,t)
  } else if (type === 'l-bracket' || type === 'c-bracket') {
    const r = Math.min(g/2,(l-2*g)/3,(w-g)/2)
    const bend = Math.max(0,r)
    const top: [number,number,number?][] = type === 'l-bracket'
      ? [[g,l],[0,l]]
      : [[g,l-g,bend],[w,l-g],[w,l],[0,l,g+bend]]
    extrude(radiused([[0,0,g+bend],[w,0],[w,g],[g,g,bend],...top]),1,0,2,t)
  } else if (type === 'c-clamp') {
    // Width runs vertically, thickness toward the open jaws.
    const travel = Math.min(g, (w-2*g)/3)
    const barrel = Math.min(l/2, g, (t-g)*0.38)
    const spindle = t-barrel
    const bend = Math.min(g*0.65, (t-g)*0.2, travel*0.7)
    const low = travel, high = low+g
    const shoulder = high + travel, pressure = shoulder+travel
    const section = radiused([
      [0,low,g+bend],[spindle,low],[spindle,high],[g,high,bend],
      [g,w-g,bend],[t,w-g],[t,w],[0,w,g+bend],
    ])
    const web:Profile = [[spindle-barrel,low+g/2],[g,low+g/2],[g/2,high],
      [g/2,w-g],[g,w-g/2],[t-g*0.5,w-g/2]]
    const frame = () => extrude(section,2,1,0,l, g*scale > 4 ? web : undefined)
    const screw = lathe(1,spindle,l/2)
    const bar = lathe(0,low*0.32,spindle)
    const shank = barrel*0.42
    const shaft = () => {
      const handle = Math.min(low*0.3,shank*0.46)
      bar.body([[0,handle],[l,handle]])
      screw.body([[0,barrel*0.5],[low*0.1,barrel*0.62],[low*0.6,barrel*0.62]])
      screw.body([[low*0.6,shank],[low,shank]])
      screw.body([[low,barrel*0.9],[high,barrel*0.9]])
      screw.body([[high,shank],[shoulder+0.5*travel,shank]])
      screw.threads(high,shoulder+0.5*travel,shank)
      screw.body([[shoulder+0.4*travel,shank],[pressure-0.25*travel,barrel],[pressure,barrel]])
    }
    if (direction[2] < 0 || direction[1] > 0 && !direction[2]) { shaft(); frame() }
    else { frame(); shaft() }
  } else {
    const screw = type === 'screw'
    const radius = w/2, r = g/2
    const turn = lathe(0,radius,radius)
    const tip = Math.min(l*0.22, g*1.7)
    const seat = l-Math.min(l*0.23, radius*(screw ? 1.05 : 0.32))
    const head = () => {
      turn.body(screw ? [[seat,r],[l-(l-seat)*0.18,radius],[l,radius]]
        : [[seat,radius*0.91],[seat+(l-seat)*0.3,radius],[l-(l-seat)*0.25,radius],[l,radius*0.9]])
      if (turn.facing > 0 && radius*scale > 3) {
        if (screw) {
          const drive = [0,1,2,3].flatMap(i => {
            const a = i*Math.PI/2 + 0.1
            return [turn.at(l,radius*0.62,a-0.2),turn.at(l,radius*0.62,a+0.2),
              turn.at(l,radius*0.23,a+Math.PI/4)]
          })
          surfaces.push({points:drive,shade:2})
        }
      }
    }
    const shaft = () => {
      const core = screw && r*scale >= 4 && Math.abs(turn.facing) < 1 ? r*0.76 : r
      turn.body([[0,0],[tip,core],[seat,core]])
      if (screw) turn.threads(tip,seat-(seat-tip)*0.08,r,true)
    }
    if (turn.facing < 0) {head();shaft()} else {shaft();head()}
  }
  return surfaces
}
