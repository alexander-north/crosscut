import {useState, useEffect, type ReactNode} from 'react'
import {ChevronDown, Maximize2, Minimize2, LayoutGrid, Columns2, Rows2, Box, Plus, Eye, EyeOff, Layers, Undo2, Redo2, PanelTop, Cuboid, Component, RectangleHorizontal} from 'lucide-react'
import {Projection} from './drawing'
import {example, resolve, move, axes} from './design'
import {views, type Design, type Part, type View, type Unit} from './model'
import {format,measure,parseLength} from './units'

function Field({value,label,onChange,unit}:{value:number;label:string;unit:Unit;onChange:(n:number)=>void}){
 const [input,set]=useState(measure(value,unit))
 useEffect(()=>set(measure(value,unit)),[value,unit])
 return <label className="field">{label}<span><input value={input} onFocus={e=>e.target.select()} onChange={e=>set(e.target.value)}
 onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=measure(value,unit);e.currentTarget.blur()}}}
 onBlur={e=>{const raw=e.target.value;set(measure(value,unit));if(raw!==measure(value,unit))onChange(parseLength(raw,unit))}}/><small>{unit}</small></span></label>
}
function Pane({view,change,expand,full,children}:{view:View;change:(v:View)=>void;expand:()=>void;full:boolean;children:ReactNode}){
 const Icon=view==='Three-quarter'?Box:view==='Top'||view==='Underside'?PanelTop:RectangleHorizontal
 return <section className="pane"><div className="pane-head"><label className="view"><Icon/>{view}<ChevronDown size={14}/><select aria-label="View angle" value={view} onChange={e=>change(e.target.value as View)}>{views.map(v=><option key={v}>{v}</option>)}</select></label>
 <button title={full?'Restore layout':'Expand view'} onClick={expand}>{full?<Minimize2/>:<Maximize2/>}</button></div><div className="drawing">{children}</div></section>
}
const key='crosscut.local.1'
function initial():Design{try{return resolve(JSON.parse(localStorage.getItem(key)!))}catch{return example()}}
export function Studio(){
 const [design,setDesign]=useState(initial)
 const [selected,select]=useState('A02')
 const [history,setHistory]=useState<Design[]>([]),[future,setFuture]=useState<Design[]>([])
 const [angles,setAngles]=useState(views.slice(0,4))
 const [layout,layoutSet]=useState('grid')
 const [full,expand]=useState<number|null>(null)
 const [refs,toggleRefs]=useState(false)
 const [menu,toggle]=useState(false)
 const [error,report]=useState('')
 const {parts,unit}=design
 const part=parts.find(p=>p.id===selected)??parts[0]
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(design))}catch{report('Browser storage unavailable.')}},[design])
 function commit(next:Design){
  try{const valid=resolve(next);setHistory([...history.slice(-79),design]);setDesign(valid);setFuture([]);report('')}catch(e){report((e as Error).message)}
 }
 function update(p:Part){commit({...design,parts:parts.map(a=>a.id===p.id?p:a)})}
 function add(){
  let n=1
  while(parts.some(p=>p.id==='A'+String(n).padStart(2,'0')))n++
  const p:Part={id:'A'+String(n).padStart(2,'0'),name:'Board '+n,material:'Pine',length:24,width:5.5,thickness:0.75,x:0,y:0,z:0,orientation:'xzy',kind:'board'}
  commit({...design,parts:[...parts,p]});select(p.id)
 }
 const show=parts.filter(p=>refs||p.kind!=='reference')
 function choose(p:Part){select(p.id);if(p.kind==='reference')toggleRefs(true)}
 return <div className="app">
 <header><div className="brand"><img src="/mark.svg" alt="" width={32}/>Crosscut</div><i/>
 <div className="project"><button onClick={()=>toggle(!menu)}>{design.title}<ChevronDown size={15}/></button>
 {menu&&<div className="menu"><button onClick={()=>{commit({...design,title:'Untitled project',parts:[]});toggle(false)}}>New blank project</button>
 <button onClick={()=>{commit(example());select('A02');toggle(false)}}>Open example</button></div>}</div>
 <small className="saved">Saved on this device</small>
 <div className="spacer"/>
 <button title="Undo" disabled={!history.length} onClick={()=>{setFuture([design,...future]);setDesign(history.at(-1)!);setHistory(history.slice(0,-1))}}><Undo2/></button>
 <button title="Redo" disabled={!future.length} onClick={()=>{setHistory([...history,design]);setDesign(future[0]);setFuture(future.slice(1))}}><Redo2/></button>
 <i/><div className="switch">{(['in','mm'] as const).map(u=><button key={u} className={unit===u?'on':''} onClick={()=>commit({...design,unit:u})}>{u}</button>)}</div>
 </header>
 <main><div className="workspace">
 <div className="bar"><span>Drawing board</span><div className="spacer"/>
 <button className={refs?'active':''} onClick={()=>{toggleRefs(!refs);if(refs&&part?.kind==='reference')select(parts[0]?.id)}}>{refs?<Eye/>:<EyeOff/>}References</button>
 <i/>{[LayoutGrid,Columns2,Rows2].map((Icon,j)=><button key={j} title={['Four views','Side by side','Stacked'][j]} className={layout===['grid','columns','rows'][j]&&full==null?'active':''} onClick={()=>{layoutSet(['grid','columns','rows'][j]);expand(null)}}><Icon/></button>)}
 </div>
 {show.length?<div className={'panes '+(full==null?layout:'single')}>{angles.map((view,i)=>(full!==null?i===full:layout==='grid'||i<2)&&<Pane key={i} view={view} change={v=>setAngles(angles.map((a,j)=>i===j?v:a))} expand={()=>expand(full===null?i:null)} full={full!==null}>
 <Projection parts={show} unit={unit} view={view} selected={part?.id} onSelect={select} onMove={(id,pos)=>update(move(parts.find(p=>p.id===id)!,pos))}/>
 </Pane>)}</div>:<div className="empty"><Box size={36}/><h2>No visible parts</h2><button className="primary" onClick={add}><Plus/>Add board</button></div>}
 <footer><span>{part?part.id+' · '+part.name:'No selection'}</span><div className="spacer"/>Schematic · {unit==='in'?'Inches':'Millimetres'}</footer>
 </div>
 <aside><div className="bar"><Layers/><span>Parts</span><small>{parts.length}</small><div className="spacer"/><button className="primary" onClick={add}><Plus/>Add part</button></div>
 <div className="list">{parts.map(p=><button key={p.id} className={p.id===part?.id?'chosen':''} onClick={()=>choose(p)}>
 {p.kind==='board'?<Cuboid/>:p.kind==='hardware'?<Component/>:<RectangleHorizontal/>}<code>{p.id}</code><span>{p.name}</span>
 {p.kind==='reference'?<small>Ref</small>:p.kind==='board'?<small>{format(p.width,unit)}</small>:null}</button>)}</div>
 {part&&<div className="inspector" key={part.id}><h2>{part.name}</h2>
 <h3>Dimensions</h3><div className="fields">{(['length','width','thickness'] as const).map(k=><Field key={k} label={k==='width'&&part.orientation==='xzy'?'Depth':k[0].toUpperCase()+k.slice(1)} value={part[k]} unit={unit} onChange={n=>update({...part,[k]:n})}/>)}</div>
 <h3>Position</h3><div className="fields">{axes.map(a=><Field key={a} label={a.toUpperCase()} value={part[a]} unit={unit} onChange={n=>update(move(part,{[a]:n}))}/>)}</div>
 <h3>Material</h3>{part.material}
 </div>}</aside></main>
 {error&&<button className="error" role="alert" onClick={()=>report('')}>{error} ×</button>}
 </div>
}
