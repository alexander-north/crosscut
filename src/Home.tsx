import { useState } from 'react'
import { designPrompt, exampleJSON } from './designPrompt'
import { ArrowUpRight, Box, Clock3, Download, Ellipsis, Files, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Projection } from './drawing'
import { downloadDesign } from './exportDesign'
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

type Action = {type:'New project'} | {type:'Rename'|'Delete'|'Duplicate';item:Document}
const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'})

export function Home({project:p,opened}:{project:Projects;opened?:()=>void}) {
  const [menu,setMenu]=useState('')
  const [dialog,setDialog]=useState<Action|null>(null)
  const [name,setName]=useState('')
  const [json,setJson]=useState('')
  const [invalid,setInvalid]=useState('')
  const [prompt,setPrompt]=useState<''|'copied'|'manual'>('')
  const [checking,setChecking]=useState(false)
  const close=()=>{if(!checking){setDialog(null);setMenu('')}}
  async function copyPrompt(){
    try {await navigator.clipboard.writeText(designPrompt);setPrompt('copied')}
    catch {setPrompt('manual')}
  }
  function editJSON(text:string){setJson(text);setInvalid('')}
  function show(action:Action){
    setMenu('')
    editJSON('');setPrompt('')
    setName(action.type==='New project'?'':action.type==='Duplicate'?action.item.title.slice(0,153)+' (copy)':action.item.title)
    setDialog(action)
  }
  async function enter(action:Promise<boolean>){
    if(await action){opened?.();close()}
  }
  async function submit(){
    if(!dialog)return
    const title=name.trim()
    switch(dialog.type){
      case 'New project': {
        if(!json.trim())return enter(p.create({title:title||'Untitled project',unit:'in',parts:[]}))
        setChecking(true)
        try {
          const {parseDesignJson}=await import('./designJson')
          const candidate=parseDesignJson(json,title)
          await enter(p.create(candidate))
        } catch (e) {setInvalid((e as Error).message)}
        finally {setChecking(false)}
        return
      }
      case 'Duplicate': return enter(p.create({...dialog.item.design,title}))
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
        <button onClick={()=>void enter(p.recover(draft))}>Recover project</button>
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
              <button onClick={()=>show({type:'Duplicate',item})}><Files/>Duplicate</button>
              <button onClick={()=>{close(); downloadDesign(item.design)}}><Download/>Export as JSON</button>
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
        :<label>Project name<input className="control" value={name} onChange={e=>setName(e.target.value)} required={dialog.type!=='New project'} placeholder={json.trim()?'Use the JSON title':'Untitled project'} autoFocus onFocus={e=>e.target.select()} maxLength={160}/></label>}
        {dialog.type==='New project'&&<div className="design-import">
          <div className="row">
            <label htmlFor="design-json">Design JSON <small>(optional)</small></label>
            <div className="spacer"/>
            <a href="/design-v1.schema.json" target="_blank" rel="noreferrer">v1 schema <ArrowUpRight size={13}/></a>
          </div>
          <textarea id="design-json" rows={6} spellCheck={false} autoCapitalize="off" autoCorrect="off"
            aria-invalid={!!invalid} aria-describedby={invalid?'json-error':undefined}
            value={json} onChange={e=>editJSON(e.target.value)} placeholder="Paste a design or leave blank to start empty."/>
          {invalid&&<p id="json-error" role="alert">{invalid}</p>}
          <div className="row">
            <button type="button" onClick={copyPrompt} title="Copy instructions and an example for your AI assistant">
              <Files/>{prompt==='copied'?'Prompt copied':'Copy AI prompt'}
            </button>
            <div className="spacer"/>
            {json.trim()?<a href="/design-v1.example.json" target="_blank" rel="noreferrer">View example <ArrowUpRight size={13}/></a>
              :<button type="button" onClick={()=>editJSON(exampleJSON)}>Use example</button>}
          </div>
          {prompt==='manual'&&<label>Copy this prompt manually
            <textarea readOnly rows={4} value={designPrompt} autoFocus onFocus={e=>e.target.select()}/>
          </label>}
        </div>}
        <div className="row dialog-actions">
          <button type="button" autoFocus={dialog.type==='Delete'} onClick={close}>Cancel</button>
          <button type="submit" className={dialog.type==='Delete'?'primary danger':'primary'} disabled={(!name.trim()&&dialog.type!=='New project')||p.busy||checking}>
            {dialog.type==='New project'?'Create project':dialog.type}
          </button>
        </div>
      </form>
    </Modal>}
    {p.busy&&<div className="loading" aria-busy="true"/>}
    {p.error&&<button className="error" role="alert" onClick={()=>p.report('')}>{p.error} ×</button>}
  </div>
}
