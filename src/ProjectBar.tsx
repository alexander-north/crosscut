import {useState,useEffect, type ReactNode} from 'react'
import {Undo2,Redo2,ChevronDown,Printer,Save,FolderOpen,Files,FilePlus2,Box,LogOut,X,ArrowUpRight} from 'lucide-react'
import {type useProjects,fresh} from './projects'
import {example} from './design'
import type { PaperProps } from './model'
import {Paper} from './paper'

export function Modal({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
 return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}} onKeyDown={e=>{if(e.key==='Escape')close()}}>
  <section className="dialog" role="dialog" aria-modal="true" aria-label={title}>
   <div className="row"><h2>{title}</h2><div className="spacer"/><button title="Close" onClick={close}><X/></button></div>
   {children}
  </section>
 </div>
}
export function ProjectBar({project:p,opened,blocked}:{blocked:boolean;project:ReturnType<typeof useProjects>;opened:()=>void}){
 const [menu,set]=useState<''|'menu'|'save'|'copy'|'open'|'print'>('')
 const [name,rename]=useState('')
 const [sheets,choose]=useState<PaperProps['sheets']>('both')
 const {unit,title}=p.design
 const close=()=>set('')
 const rev=p.dirty?0:p.doc.revision
 function safe(){return !p.dirty||confirm('Leave your unsaved changes? Cancel to save them first.')}
 function newProject(sample:boolean){
  if(!safe())return
  p.replace(fresh(sample?example():{title:'Untitled project',parts:[],unit}));opened();close()
 }
 function promptSave(copy=false){rename(copy?(title.slice(0,153)+' (copy)'):title);set(copy?'copy':'save')}
 function save(){if(!p.doc.id)promptSave();else void p.save(title)}
 useEffect(()=>{
   function keys(e:KeyboardEvent){
    if(e.key==='Escape'){close();return}
    if(blocked||!p.ready||p.busy||menu||(!e.ctrlKey&&!e.metaKey))return
    const key=e.key.toLowerCase()
    if((key==='p'||key==='s')&&e.target instanceof HTMLInputElement){
      e.preventDefault();e.target.blur()
      requestAnimationFrame(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:true})))
      return
    }
    if(key==='p'){e.preventDefault();set('print');return}
    if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return
    if(key==='s'){e.preventDefault();save()}
    if(key==='z'){e.preventDefault();if(e.shiftKey)p.redo();else p.undo()}
    if(key==='y'){e.preventDefault();p.redo()}
   }
   window.addEventListener('keydown',keys)
   return ()=>window.removeEventListener('keydown',keys)
 })
 return <>
 <header inert={blocked}><div className="brand"><img src="/mark.svg" alt="" width={32}/>Crosscut</div><i/>
 <div className="project"><button aria-label={'Project menu · '+title} onClick={()=>set(menu==='menu'?'':'menu')}><span>{title}</span><ChevronDown size={15}/></button>
 {menu==='menu'&&<><div className="scrim" onClick={close}/><div className="menu">
 <button onClick={()=>newProject(false)}><FilePlus2/>New blank project</button>
 <button onClick={()=>newProject(true)}><Box/>Open example</button>
 <button onClick={async()=>{if(await p.browse())set('open')}}><FolderOpen/>Open project…</button>
 <button onClick={()=>promptSave()}><Save/>Name and save…</button>
 <button onClick={()=>promptSave(true)}><Files/>Save a copy…</button>
 {p.account&&<button onClick={async()=>{if(safe()&&await p.logout()){opened();close()}}}><LogOut/>Sign out</button>}
 </div></>}</div>
 <small className="saved">{rev?'Rev '+rev+' · '+(p.account?'Saved':'On this device'):p.account?'Unsaved draft':'Local draft'}</small>
 <div className="spacer"/>
 <button title="Undo" disabled={!p.canUndo} onClick={p.undo}><Undo2/></button>
 <button title="Redo" disabled={!p.canRedo} onClick={p.redo}><Redo2/></button>
 <i/><div className="switch">{(['in','mm'] as const).map(u=><button key={u} className={unit===u?'on':''} onClick={()=>p.commit({...p.design,unit:u})}>{u}</button>)}</div>
 <i/>
 {p.account?<button className="user" title={p.account.name+' · Sign out'} onClick={()=>set('menu')}>{p.account.name}</button>:p.signIn?<button onClick={()=>location.assign('/auth/login')}>Sign in</button>:location.hostname.endsWith('.workers.dev')?<a className="site" title="Open the sign-in site. Drafts stay on this device and hostname." href="https://crosscut.northstarsoftware.com" target="_blank" rel="noreferrer">Account site <ArrowUpRight size={13}/></a>:null}
 <button title="Save project" onClick={save}><Save/><span className="word">Save</span></button>
 <button disabled={!p.design.parts.length} title="Print drawings" className="primary" onClick={()=>set('print')}><Printer/><span className="word">Print</span></button></header>
 {(menu==='save'||menu==='copy')&&<Modal title={menu==='copy'?'Save a copy':'Save project'} close={close}>
 <form onSubmit={async e=>{e.preventDefault();if(await p.save(name,menu==='copy'))close()}}>
 <label>Project name<input className="control" value={name} autoFocus onFocus={e=>e.target.select()} onChange={e=>rename(e.target.value)} required maxLength={160}/></label>
 <p>{p.account?'Private to '+p.account.name:'Stored in this browser on this device.'}</p>
 <button className="primary" disabled={p.busy||!name.trim()}>{menu==='copy'?'Save copy':'Save project'}</button>
 </form></Modal>}
 {menu==='open'&&<Modal title={p.account?'My projects':'Projects on this device'} close={close}>
 {!p.projects.length&&<p>You have no saved projects here yet.</p>}
 {p.projects.map(d=><button key={d.id} className="file" onClick={async()=>{if(safe()&&await p.open(d.id)){opened();close()}}}><b>{d.title}</b><small>Rev {d.revision} · {new Date(d.updatedAt).toLocaleString()}</small></button>)}
 </Modal>}
 {menu==='print'&&<div className="preview" role="dialog" aria-label="Print drawings">
 <div className="bar"><button onClick={close}><X/>Close</button><div className="spacer"/>
 <select aria-label="Drawing sheets" value={sheets} onChange={e=>choose(e.target.value as typeof sheets)}>
 <option value="both">Both sheets</option><option value="concept">01 · Concept</option><option value="parts">02 · Parts</option>
 </select><div className="spacer"/><button className="primary" onClick={()=>window.print()}><Printer/>Print / PDF</button></div>
 <div className="pages"><Paper design={p.design} revision={rev} sheets={sheets}/></div></div>}
 </>
}
