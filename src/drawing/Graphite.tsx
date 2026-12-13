import type { Axis } from '../model'
import type { XY } from './geometry'

// The same marks follow an edge through a drag. All variations are in
// screen pixels, never in the coordinates used to measure the part.
function generator(seed:number) {
  let state = seed
  return () => {
    state = (Math.imul(state,1664525)+1013904223) >>> 0
    return state/4294967296
  }
}
function vec(x:number,y:number) { return x.toFixed(2)+','+y.toFixed(2) }

function strokes(points:XY[], seed:number) {
  const random = generator(seed)
  let outline = '', marks = '', guides = ''
  for (const [i,p] of points.entries()) {
    const q = points[(i+1)%points.length]
    const length = Math.hypot(q.x-p.x,q.y-p.y)
    if (length < .1) continue
    const dx = (q.x-p.x)/length, dy = (q.y-p.y)/length
    const at = (t:number,n:number) => vec(p.x+t*dx-n*dy,p.y+t*dy+n*dx)
    const weight = Math.min(1,length/28)
    const segments = Math.min(120,Math.ceil(length/8))
    const bow = weight*(random()-.5)
    outline += 'M'+at(-weight*random()*2,0)
    for (let j=1; j<=segments; j++) {
      const r = j/segments
      const offset = Math.sin(Math.PI*r)*bow + (random()-.5)*weight*.7
      outline += 'L'+at(r*length,offset)
      if (weight === 1 && random() < .45)
        marks += 'M'+at(r*length-8,offset+.45)+'L'+at(r*length,offset+random())
    }
    if (length > 10) {
      const side = random() > .5 ? 1 : -1
      guides += 'M'+at(-2-random()*4,side*.3)+'Q'+at(length*.48,side*1.6)+' '+at(length+2+random()*4,side*.4)
      marks += 'M'+at(-random()*2,-.5)+'L'+at(Math.min(length*.4,18),.55)
        +'M'+at(length+random()*2,.4)+'L'+at(length-Math.min(length*.38,14),-.6)
    }
  }
  return {outline,marks,guides}
}

export function Hatch({id}:{id:string}) {
  const random = generator(374)
  return <pattern id={id} width="88" height="88" patternUnits="userSpaceOnUse" patternTransform="rotate(-36)">
    {Array.from({length:29},(_,i)=>{
      const x = i*3+random()*1.3
      return <path key={i} d={`M${x},-2q${random()*2-1},45 0,92`}
        stroke="#35332e" strokeWidth={.5+random()*.5} opacity={.25+random()*.6} fill="none"/>
    })}
  </pattern>
}

export function Graphite({id,axis,points,active,hatch}:{
  id:string; axis:Axis; points:XY[]; active:boolean; hatch:string
}) {
  let seed = axis.charCodeAt(0)
  for (const c of id) seed = Math.imul(seed,31)+c.charCodeAt(0)
  const {outline,marks,guides} = strokes(points,seed)
  const line = active ? '#086f67' : '#292927'
  const face = active ? {x:'#c4e3dc',y:'#e7f4f1',z:'#d7eeea'} : {x:'#f2f1ed',y:'#fffefa',z:'#fdfcf9'}
  const corners = points.map(p=>vec(p.x,p.y)).join(' ')
  return <>
    <polygon points={corners} fill={face[axis]} stroke={line} strokeWidth=".5"/>
    <g pointerEvents="none" fill="none" stroke={line} strokeLinecap="round">
      <polygon points={corners} stroke="none" fill={`url(#${hatch})`} opacity={axis==='x'?.36:axis==='z'?.105:.055}/>
      <path d={guides} strokeWidth=".8" opacity=".45"/>
      <path d={outline} strokeWidth={active ? 1.45 : 1.18} opacity=".88"/>
      <path d={marks} strokeWidth=".7" opacity=".63"/>
    </g>
  </>
}
