import { useEffect, useRef, useState } from 'react'
import type { Design } from './model'
import { example, resolve } from './design'
import { downloadDesign } from './exportDesign'

export type Document = { id:string; title:string; revision:number; updatedAt:string; design:Design }
type Account = { id:string; name:string }
type Page = { projects:Document[]; more:boolean }
type Draft = { design:Design; base?:Document }
export type Recovery = Draft & {key:string}
const libraryKey = 'crosscut.library.1'
const endpoint = '/api/projects'
const same = (a:Design, b:Design) => JSON.stringify(a) === JSON.stringify(b)
const message = (error:unknown) => error instanceof Error ? error.message : 'Could not save the project.'
const stale = 'This project changed in another tab. Return to Projects to recover your draft.'
const fresh = (design:Design):Document => ({
  id:'', title:design.title, updatedAt:new Date().toISOString(), revision:0, design,
})
function read<T>(storage:Storage,key:string):T|null {
  return JSON.parse(storage.getItem(key) ?? 'null')
}
function localDocs():Document[] {
  return read<Document[]>(localStorage, libraryKey) ?? []
}
function draftStore(owner:Account|null) {
  return owner ? sessionStorage : localStorage
}
function draftKey(owner:Account|null) {
  return 'crosscut.pending.1.' + (owner?.id ?? 'guest')
}

// Keep earlier local work accessible without moving it into an account.
function recovery(owner:Account|null):Recovery[] {
  const store = draftStore(owner), prefix=draftKey(owner)
  const pending:Recovery[]=[]
  // Each editor journals to its own key. Saving, closing or copying an editor
  // cannot clear another tab's work, even for the very same project.
  for(let i=0;i<store.length;i++){
    const key=store.key(i)!
    if (!key.startsWith(prefix+'.draft.')) continue
    const item=read<Draft>(store,key)
    if(item) pending.push({...item,key})
  }
  const key=prefix+'.imported'
  if (store.getItem(key)) return pending
  if (owner) {
    const old = read<{owner:string; doc:Document; design:Design}>(store,'crosscut.session.1')
    if (old?.owner === owner.id && (!old.doc.id || !same(old.design, old.doc.design)))
      pending.push({key,design:old.design,base:old.doc})
  } else {
    const guest = read<Draft>(store, 'crosscut.guest.2')
    const design = guest?.design ?? read<Design>(store,'crosscut.local.1')
    if (design && (!guest?.base?.id || !same(guest.base.design,design)) && !same(design,example()))
      pending.push({key,design,base:guest?.base})
  }
  return pending
}

class ServiceError extends Error {
  constructor(message:string, readonly status:number) { super(message) }
}
async function api<T>(path:string, owner:Account|null, method='GET', data?:unknown):Promise<T> {
  const headers = new Headers()
  if (data) headers.set('Content-Type','application/json')
  if (owner) headers.set('X-Crosscut-Owner',owner.id)
  const response = await fetch(path, {method, headers, body:JSON.stringify(data), signal:AbortSignal.timeout(15000)})
  const result = await response.json() as T & { error?:string }
  if (!response.ok) throw new ServiceError(result.error || 'Project service unavailable.',response.status)
  return result
}

function changeLibrary<T>(action:(all:Document[])=>T) {
  const change = () => action(localDocs())
  return navigator.locks ? navigator.locks.request(libraryKey,change) : Promise.resolve(change())
}
async function load(id:string, owner:Account|null) {
  const item = owner ? await api<Document>(endpoint+'/'+encodeURIComponent(id), owner) : localDocs().find(p=>p.id===id)
  if (!item) throw Error('Project unavailable. Refresh your projects and try again.')
  return item
}
async function persist(owner:Account|null, design:Design, base?:Document):Promise<Document> {
  if (!design.title.trim()) throw Error('Enter a project name.')
  if (owner) {
    if (!base) return api<Document>(endpoint,owner,'POST',{design})
    try {
      return await api<Document>(endpoint+'/'+encodeURIComponent(base.id),owner,'PUT',{design,revision:base.revision})
    } catch (error) {
      if (!(error instanceof ServiceError) || error.status !== 409) throw error
      // A response may have been lost after the database committed the save.
      const current = await load(base.id,owner)
      if (same(current.design,design)) return current
      throw new ServiceError(stale,409)
    }
  }
  return changeLibrary(all=>{
    if (base && all.find(p=>p.id===base.id)?.revision !== base.revision) throw new ServiceError(stale,409)
    const next = {...fresh(design),id:base?.id ?? crypto.randomUUID(),revision:(base?.revision ?? 0)+1}
    localStorage.setItem(libraryKey,JSON.stringify([next,...all.filter(p=>p.id!==next.id)]))
    return next
  })
}

export function useProjects() {
  const [doc,setDoc] = useState(()=>fresh(example()))
  const [design,setDesign] = useState(doc.design)
  const [account,setAccount] = useState<Account|null>(null)
  const [signIn,setSignIn] = useState(false)
  const [ready,setReady] = useState(false)
  const [busy,lock] = useState(false)
  const [error,report] = useState('')
  const [home,setHome] = useState(true)
  const [projects,list] = useState<Document[]>([])
  const [more,setMore] = useState(false)
  const [drafts,setDrafts] = useState<Recovery[]>([])
  const journalId=useRef(crypto.randomUUID())
  const [history,setHistory] = useState<Design[]>([]), [future,setFuture] = useState<Design[]>([])
  const [saving,setSaving] = useState(false), [saveError,setSaveError] = useState('')
  const [needsLogin,setNeedsLogin] = useState(false)
  const active = useRef({doc,design})
  const flight = useRef<Promise<boolean>|null>(null)
  const locked = useRef(false)
  const dirty = !same(design,doc.design)

  async function page(owner:Account|null,offset=0) {
    const result = owner ? await api<Page>(endpoint+'?drawings=1&offset='+offset,owner)
      : {projects:localDocs(),more:false}
    list(previous=>offset ? [...previous,...result.projects.filter(item=>!previous.some(p=>p.id===item.id))] : result.projects)
    setMore(result.more)
  }

  function enter(stored:Document) {
    const next = resolve(stored.design)
    // Every editor gets a new journal, including after leaving a conflicted draft.
    journalId.current=crypto.randomUUID()
    active.current = {doc:stored,design:next}
    setDoc(stored); setDesign(next); setHistory([]); setFuture([]); setSaveError('')
    setHome(false); setNeedsLogin(false)
    window.history.replaceState(null,'','#project/'+stored.id)
  }

  useEffect(()=>{
    async function start() {
      let owner:Account|null = null
      try {
        const session = await api<{user:Account|null;signIn:boolean}>('/api/session',null)
        owner = session.user
        setAccount(owner); setSignIn(session.signIn)
      } catch {
        report('Could not reach your account. Showing projects on this device.')
      }
      if (new URLSearchParams(location.search).get('auth')==='error') {
        report('Sign-in did not finish. Check your account and try again.')
        window.history.replaceState(null,'','/')
      }
      const pending = recovery(owner)
      setDrafts(pending)
      const id = location.hash.match(/^#project\/([a-zA-Z0-9-]+)$/)?.[1]
      if (id && !pending.some(item=>item.base?.id===id)) {
        try { enter(await load(id,owner)); return }
        catch { report('Could not reopen that project. Choose one below.') }
      }
      await page(owner)
    }
    start().catch(e=>report(message(e))).finally(()=>setReady(true))
  },[])

  // Journal changes before the debounce. Explicitly preserve a recovered draft
  // until the user makes a copy. A saved project is never silently overwritten.
  function journal() {
    const {doc,design} = active.current
    try {
      const storage = draftStore(account), key = draftKey(account)+'.draft.'+journalId.current
      if (same(design,doc.design) && !flight.current) storage.removeItem(key)
      else storage.setItem(key,JSON.stringify({base:doc,design}))
    } catch { report('Draft recovery is unavailable. Keep this tab open until saving finishes.') }
  }

  // One writer per editor. Never replace a newer edit with an older response.
  // A save requested during an in-flight save joins that writer.
  function flush():Promise<boolean> {
    if (flight.current) return flight.current
    if (same(active.current.design,active.current.doc.design)) return Promise.resolve(true)
    setSaving(true); setSaveError(''); setNeedsLogin(false)
    async function write() {
      let failures = 0
      while (!same(active.current.design,active.current.doc.design)) {
        const {doc:base,design:next} = active.current
        try {
          const stored = await persist(account,next,base)
          active.current.doc = {...stored,design:next}
          setDoc(active.current.doc)
          journal()
          failures = 0
        } catch (e) {
          if (!account || (e instanceof ServiceError && e.status < 500) || ++failures > 2) {
            setNeedsLogin(e instanceof ServiceError && [401,403].includes(e.status))
            setSaveError(message(e)); return false
          }
          await new Promise(resolve=>setTimeout(resolve, failures * 750))
        }
      }
      return true
    }
    flight.current = write().finally(()=>{flight.current=null; journal(); setSaving(false)})
    return flight.current
  }

  useEffect(()=>{
    if (home || !dirty || busy || saving || saveError) return
    const timer = setTimeout(flush,500)
    return ()=>clearTimeout(timer)
  },[design,dirty,home,busy,saving,saveError])
  useEffect(()=>{
    if (home || (!dirty && !saving)) return
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    function hide(){if (document.hidden && !saveError) void flush()}
    window.addEventListener('beforeunload',warn)
    document.addEventListener('visibilitychange',hide)
    return ()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',hide)}
  },[home,dirty,saving,saveError])

  function edit(next:Design) {
    active.current.design=next
    setDesign(next); report(''); setSaveError('')
    journal()
  }
  function commit(next:Design) {
    if (locked.current) return
    try {
      const valid=resolve(next)
      if (same(valid,active.current.design)) return
      setHistory([...history.slice(-79),active.current.design]); setFuture([]); edit(valid)
    } catch(e){report(message(e))}
  }
  function undo() {
    if (history.length && !locked.current) {
      setFuture([design,...future]); setHistory(history.slice(0,-1)); edit(history.at(-1)!)
    }
  }
  function redo() {
    if (future.length && !locked.current) {
      setHistory([...history,design]); setFuture(future.slice(1)); edit(future[0])
    }
  }

  async function run(action:()=>Promise<void>) {
    if (locked.current) return false
    locked.current=true; lock(true); report('')
    try {await action();return true}
    catch(e){report(message(e));return false}
    finally {locked.current=false;lock(false)}
  }
  const browse = (offset=0)=>run(async()=>{setDrafts(recovery(account));await page(account,offset)})
  const open = (id:string)=>run(async()=>enter(await load(id,account)))
  const create = (next:Design)=>run(async()=>enter(await persist(account,resolve(next))))
  function toHome() {
    return run(async()=>{
      if (!saveError || flight.current) await flush()
      const pending=recovery(account)
      const {design,doc}=active.current
      if (!same(design,doc.design) && !pending.some(item =>
        item.key===draftKey(account)+'.draft.'+journalId.current && same(item.design,design)
      )) throw Error('Draft recovery is unavailable. Retry saving or export your design before leaving.')
      setHome(true); list([]); setMore(false)
      window.history.replaceState(null,'','/')
      setDrafts(pending)
      await page(account)
    })
  }
  const rename = (item:Document,title:string)=>run(async()=>{
    const changed=await persist(account,{...item.design,title:title.trim()},item)
    list(all=>[changed,...all.filter(p=>p.id!==item.id)])
  })
  const remove = (item:Document)=>run(async()=>{
    if (account) await api(endpoint+'/'+encodeURIComponent(item.id),account,'DELETE',{revision:item.revision})
    else await changeLibrary(all=>{
      if (all.find(p=>p.id===item.id)?.revision!==item.revision) throw Error('This project changed. Refresh before deleting.')
      localStorage.setItem(libraryKey,JSON.stringify(all.filter(p=>p.id!==item.id)))
    })
    list(all=>all.filter(p=>p.id!==item.id))
  })
  const exportJSON = ()=>downloadDesign(active.current.design)
  const recover = (draft:Recovery)=>run(async()=>{
    const next = resolve({...draft.design,title:(draft.design.title.slice(0,148)+' (recovered)')})
    const stored = await persist(account,next)
    const store=draftStore(account)
    if(draft.key.endsWith('.imported')) store.setItem(draft.key,'1')
    else {
      const latest=read<Draft>(store,draft.key)
      if (latest && same(latest.design,draft.design)) store.removeItem(draft.key)
    }
    setDrafts(recovery(account)); enter(stored)
  })
  const logout = ()=>run(async()=>{
    if (!home && !await flush()) return
    await api('/auth/logout',account,'POST')
    window.location.replace('/')
  })
  function reauthenticate() {
    // Re-enter through the account chooser only after the current draft is
    // safely in this tab. Recovery remains scoped to the original owner.
    try {
      const pending=read<Draft>(draftStore(account),draftKey(account)+'.draft.'+journalId.current)
      if (pending && same(pending.design,active.current.design)) {
        window.location.assign('/auth/login?prompt=login')
        return
      }
    } catch { /* storage may be disabled */ }
    report('Draft recovery is unavailable. Keep your editor open and sign in from another tab, then retry.')
  }
  const login = ()=>run(async()=>{
    if (home || await flush()) window.location.assign('/auth/login')
  })
  return {design,commit,open,browse,projects,account,doc,dirty,signIn,logout,busy,ready,error,report,
    home,toHome,create,exportJSON,rename,remove,more,drafts,recover,saving,saveError,flush,login,needsLogin,reauthenticate,
    canUndo:!!history.length,canRedo:!!future.length,undo,redo}
}
export type Projects = ReturnType<typeof useProjects>
