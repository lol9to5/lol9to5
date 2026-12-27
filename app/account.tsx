"use client"
import { useEffect, useRef, useState } from 'react'
import { UserRound, LogOut, LayoutDashboard, Settings2, ShieldCheck, Headphones, ChevronDown } from 'lucide-react'

export type Account={signedIn:true,name:string,email:string,admin:boolean,logout:string}
export type Session=Account|{signedIn:false,login:string}
export function AccountMenu({user,page}:{user:Account,page:string}){
 const [open,toggle]=useState(false)
 const container=useRef<HTMLDivElement>(null)
 const trigger=useRef<HTMLButtonElement>(null)
 useEffect(()=>{toggle(false)},[page])
 useEffect(()=>{
   if(!open)return
   const outside=(e:Event)=>{if(!container.current?.contains(e.target as Node))toggle(false)}
   const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){toggle(false);trigger.current?.focus()}}
   document.addEventListener('keydown',escape)
   document.addEventListener('pointerdown',outside)
   document.addEventListener('focusin',outside)
   return()=>{document.removeEventListener('keydown',escape);document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside)}
 },[open])
 return <div ref={container} className="account">
  <button ref={trigger} className="userbtn" onClick={()=>toggle(!open)} aria-label="Account" aria-expanded={open}><UserRound size={19}/><span>Account</span><ChevronDown size={15}/></button>
  {open&&<div className="accountLinks card" onClick={()=>toggle(false)}>
   <div className="who"><b>{user.name}</b>{user.name!==user.email&&<small>{user.email}</small>}</div>
   <a href="#dashboard"><LayoutDashboard/>Dashboard</a>
   <a href="#dashboard/plan"><Settings2/>My plan</a>
   <a href="#support"><Headphones/>Support</a>
   {user.admin&&<a href="#admin"><ShieldCheck/>Admin</a>}
   <a href={user.logout} target="_top"><LogOut/>Log out</a>
  </div>}
 </div>
}

export function Login({session,page,retry}:{session:Session|'error'|null,page:string,retry:()=>void}){
 const destination=page.startsWith('support')?'support':page.startsWith('plan/')?'your plan request':page.startsWith('admin')?'the admin area':'your dashboard'
 return <section className="loginShell"><article className="card loginBox">
  <div className="logo"><img src="/logo.webp" alt="9to5"/></div>
  {!session?<p role="status">Checking your account…</p>:session==='error'?<>
    <h2>Connection issue</h2><p>We couldn’t check your account. Try again to continue.</p>
    <button className="btn" onClick={retry}>Try again</button>
   </>:session.signedIn?<>
    <h2>Your account</h2><p>{session.email}</p>
    <a className="btn" href="#dashboard">Open dashboard</a>
    <a href={session.logout} target="_top" className="textlink">Log out</a>
   </>:<>
    <h2>Log in to 9to5</h2><p>Sign in to open {destination}.</p>
    <a className="btn" target="_top" href={session.login}>Continue with ChatGPT</a>
    <a href="#home" className="secondaryLink">Back to home</a>
   </>}
 </article></section>
}
