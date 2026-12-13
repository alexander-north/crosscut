import { useState } from 'react'
import { ArrowUpRight, Box, Clock3, Ellipsis, Files, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Projection } from './drawing'
import { example } from './design'
import { Account, Modal } from './ProjectBar'
import type { Document, Projects } from './projects'
import type { Design } from './model'
import './home.css'

function Drawing({design}:{design:Design}) {
  const solids=design.parts.filter(p=>p.kind!=='reference')
  return <span className="project-thumb" aria-hidden="true">
    {design.parts.length?<Projection parts={solids.length?solids:design.parts} unit={design.unit} view="Three-quarter" thumbnail/>:<Box size={36}/>}
  </span>
}

type Action = {type:'New project'} | {type:'Rename'|'Delete'|'Save a copy';item:Document}
const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'})

export function Home({project:p,opened}:{project:Projects;opened?:()=>void}) {
  const [menu,setMenu]=useState('')
  const [dialog,setDialog]=useState<Action|null>(null)
  const [name,setName]=useState('')
  const close=()=>{setDialog(null);setMenu('')}
  function show(action:Action){
    setMenu('')
    setName(action.type==='New project'?'Untitled project':action.type==='Save a copy'?action.item.title.slice(0,153)+' (copy)':action.item.title)
    setDialog(action)
  }
  async function enter(action:Promise<boolean>){
    if(await action){opened?.();close()}
  }
  async function submit(){
    if(!dialog)return
    const title=name.trim()
    switch(dialog.type){
      case 'New project': return enter(p.create({title,unit:'in',parts:[]}))
      case 'Save a copy': return enter(p.create({...dialog.item.design,title}))
      case 'Delete': if(await p.remove(dialog.item))close();return
      case 'Rename': if(await p.rename(dialog.item,title))close();return
    }
  }
  return <div className="project-home" onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <header inert={!!dialog}>
      <div className="brand"><img src="/mark.svg" alt="" width={32}/>Crosscut</div>
      <div className="spacer"/>{p.ready&&<Account project={p}/>}
    </header>
    <main inert={!!dialog || !p.ready || p.busy}>
      <div className="gallery-heading">
        <div><h1>Projects</h1><small>{!p.ready?'Loading…':p.account?'Private to your account':'Saved in this browser on this device'}</small></div>
        <div className="spacer"/>
        <button title="Refresh projects" onClick={()=>void p.browse()}><RefreshCw/></button>
        <button className="primary" onClick={()=>show({type:'New project'})}><Plus/>New project</button>
      </div>
      {p.drafts.map(draft=><div className="recovery" key={draft.key}>
        <Clock3/><span>Unsaved changes to <b>{draft.design.title}</b></span><div className="spacer"/>
        <button onClick={()=>void enter(p.recover(draft))}>Recover as a copy</button>
      </div>)}
      {p.ready&&<div className="gallery">
        {p.projects.map(item=><article key={item.id}>
          <button className="project-card" onClick={()=>void enter(p.open(item.id))}>
            <Drawing design={item.design}/>
            <span className="card-caption"><b>{item.title}</b><small>{date.format(new Date(item.updatedAt))} · Rev {item.revision}</small></span>
          </button>
          <button className="card-menu" aria-label={'Options for '+item.title} aria-expanded={menu===item.id} onClick={()=>setMenu(item.id)}><Ellipsis/></button>
          {menu===item.id&&<>
            <div className="scrim" onClick={close}/>
            <div className="menu">
              <button onClick={()=>show({type:'Rename',item})}><Pencil/>Rename</button>
              <button onClick={()=>show({type:'Save a copy',item})}><Files/>Save a copy</button>
              <button className="danger" onClick={()=>show({type:'Delete',item})}><Trash2/>Delete</button>
            </div>
          </>}
        </article>)}
        {!p.more&&<article>
          <button className="project-card example" onClick={()=>void enter(p.create(example()))}>
            <Drawing design={example()}/>
            <span className="card-caption"><b>Desk backboard</b><small>Start from example</small></span>
            <ArrowUpRight/>
          </button>
        </article>}
      </div>}
      {p.more&&<button className="more-projects" onClick={()=>void p.browse(p.projects.length)}>Load more projects</button>}
    </main>
    {dialog&&<Modal title={dialog.type==='Delete'?'Delete project?':dialog.type} close={close}>
      <form onSubmit={e=>{e.preventDefault();void submit()}}>
        {dialog.type==='Delete'?<p>This permanently deletes <b>{dialog.item.title}</b>{p.account?' and all its revisions':''}. This cannot be undone.</p>
        :<label>Project name<input className="control" value={name} onChange={e=>setName(e.target.value)} required autoFocus onFocus={e=>e.target.select()} maxLength={160}/></label>}
        <div className="row dialog-actions">
          <button type="button" autoFocus={dialog.type==='Delete'} onClick={close}>Cancel</button>
          <button type="submit" className={dialog.type==='Delete'?'primary danger':'primary'} disabled={!name.trim()||p.busy}>
            {dialog.type==='New project'?'Create project':dialog.type}
          </button>
        </div>
      </form>
    </Modal>}
    {p.busy&&<div className="loading" aria-busy="true"/>}
    {p.error&&<button className="error" role="alert" onClick={()=>p.report('')}>{p.error} ×</button>}
  </div>
}
