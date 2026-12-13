import {useEffect,useState} from 'react'
import type {Design} from './model'
import {example,resolve} from './design'
type Summary={id:string;title:string;revision:number;updatedAt:string}
export type Document=Summary & {design:Design}
type Account={id:string;name:string}
export function fresh(design:Design):Document {
 return {id:'',revision:0,title:design.title,design,updatedAt:new Date().toISOString()}
}
const legacy='crosscut.local.1'
const libraryKey='crosscut.library.1'
const guestKey='crosscut.guest.2'
const accountKey='crosscut.session.1'
function localDocs():Document[]{return JSON.parse(localStorage.getItem(libraryKey)??'[]')}
function initial(){
 try {
  const doc=JSON.parse(localStorage.getItem(guestKey)??'null')
  if(doc) return fresh(resolve(doc.design))
  return fresh(resolve(JSON.parse(localStorage.getItem(legacy)!)))
 } catch {return fresh(example())}
}
async function api<T>(path:string,method='GET',data?:unknown):Promise<T>{
 const r=await fetch(path,{method,headers:data?{'Content-Type':'application/json'}:{},body:JSON.stringify(data)})
 const result=await r.json() as T & {error?:string}
 if(!r.ok)throw Error(result.error||'Project service unavailable.')
 return result
}
export function useProjects(){
 const [doc,setDoc]=useState<Document>(initial)
 const [design,setDesign]=useState(doc.design)
 const [account,setAccount]=useState<Account|null>(null)
 const [signIn,setSignIn]=useState(false)
 const [ready,setReady]=useState(false)
 const [busy,lock]=useState(false)
 const [error,report]=useState('')
 const [projects,list]=useState<Summary[]>([])
 const [history,setHistory]=useState<Design[]>([]),[future,setFuture]=useState<Design[]>([])
 const dirty=JSON.stringify(design)!==JSON.stringify(doc.design)
 function replace(d:Document,next=d.design){
  setDoc(d);setDesign(next);setHistory([]);setFuture([])
 }
 useEffect(()=>{
  api<{user:Account|null;signIn:boolean}>('/api/session').then(({user,signIn})=>{
    setSignIn(signIn);setAccount(user)
    if(user){
      const last=JSON.parse(sessionStorage.getItem(accountKey)??'null')
      if(last?.owner===user.id)replace(last.doc,resolve(last.design))
      else replace(fresh(initial().design))
    }else {
      sessionStorage.removeItem(accountKey)
      const last=JSON.parse(localStorage.getItem(guestKey)??'null')
      if(last?.base)replace(last.base,resolve(last.design))
    }
  }).catch(()=>report('Working locally. Could not connect to the project service.')).finally(()=>setReady(true))
  if(new URLSearchParams(location.search).get('auth')==='error'){
    report('Sign-in did not finish. Check your current account and try again.')
    window.history.replaceState(null,'','/')
  }
 },[])
 useEffect(()=>{
  if(!ready)return
  try{
   if(account)sessionStorage.setItem(accountKey,JSON.stringify({owner:account.id,doc,design}))
   else localStorage.setItem(guestKey,JSON.stringify({base:doc,design}))
  }catch{report('Draft storage is unavailable. Save your work before leaving.')}
 },[account,ready,doc,design])
 useEffect(()=>{
  function warn(e:BeforeUnloadEvent){if(account&&(dirty||!doc.id)){e.preventDefault();e.returnValue=true}}
  window.addEventListener('beforeunload',warn)
  return ()=>window.removeEventListener('beforeunload',warn)
 },[dirty,doc.id,account])
 function commit(next:Design){
  try{
   const valid=resolve(next)
   if(JSON.stringify(valid)===JSON.stringify(design))return
   setHistory([...history.slice(-79),design]);setDesign(valid);setFuture([]);report('')
  }catch(e){report((e as Error).message)}
 }
 function undo(){if(history.length){setFuture([design,...future]);setDesign(history.at(-1)!);setHistory(history.slice(0,-1))}}
 function redo(){if(future.length){setHistory([...history,design]);setDesign(future[0]);setFuture(future.slice(1))}}
 async function run(action:()=>Promise<void>){
  if(busy)return false
  lock(true);report('')
  try{await action();return true}catch(e){report((e as Error).message);return false}finally{lock(false)}
 }
 function save(title:string,copy=false){
  return run(async()=>{
   const next={...design,title:title.trim()}
   if(!next.title)throw Error('Enter a project name.')
   const id=copy?'':doc.id
   let stored:Document
   if(account){
    stored=await api<Document>(id?'/api/projects/'+id:'/api/projects',id?'PUT':'POST',id?{design:next,revision:doc.revision}:{design:next})
   }else{
    const all=localDocs()
    if(id && all.find(p=>p.id===id)?.revision!==doc.revision)throw Error('A newer version exists. Save a copy or reopen your project.')
    stored={...fresh(next),revision:id?doc.revision+1:1,id:id||crypto.randomUUID()}
    localStorage.setItem(libraryKey,JSON.stringify([stored,...all.filter(p=>p.id!==id)]))
   }
   setDoc(stored);setDesign(stored.design)
   if(copy){setHistory([]);setFuture([])}
  })
 }
 function browse(){return run(async()=>{list(account?(await api<{projects:Summary[]}>('/api/projects')).projects:localDocs())})}
 function open(id:string){return run(async()=>{
   const stored=account?await api<Document>('/api/projects/'+id):localDocs().find(p=>p.id===id)
   if(!stored)throw Error('Project unavailable.')
   replace(stored,resolve(stored.design))
 })}
 function logout(){return run(async()=>{
   await api('/auth/logout','POST')
   sessionStorage.removeItem(accountKey)
   setAccount(null);const last=JSON.parse(localStorage.getItem(guestKey)??'null');replace(last?.base??initial(),initial().design)
 })}
 return {design,commit,replace,open,browse,projects,save,account,doc,dirty,signIn,logout,busy,ready,error,report,
  canUndo:!!history.length,canRedo:!!future.length,undo,redo}
}
