"use client"
import {useEffect,useState,useCallback,useRef} from 'react'
import {Menu,X} from 'lucide-react'
import {Home} from './showcase'
import {Workspace} from './workspace'
import {AccountMenu,Login,type Session} from './account'
function Logo(){return <a className="logo" href="#home" aria-label="9to5 Music home"><img alt="9to5" src="/logo.webp"/></a>}
const publicPages=['home','distribution','pricing']
export default function Page(){
 const [page,route]=useState('home'),[menu,toggle]=useState(false)
 const [auth,identity]=useState<Session|'error'|null>(null)
 const seq=useRef(0)
 const check=useCallback(async()=>{
  const request=++seq.current
  const next=location.hash.slice(1)
  try{
   const response=await fetch('/api/session?next='+encodeURIComponent(next),{cache:'no-store',redirect:'manual'})
   if(response.type==='opaqueredirect'){location.reload();return}
   if(!response.ok)throw Error()
   const data=await response.json() as Session
   if(request===seq.current)identity(data)
  }catch{if(request===seq.current)identity('error')}
 },[])
 useEffect(()=>{
  const nav=()=>{
   const name=location.hash.slice(1)||'home'
   route(name);toggle(false)
   if(!['distribution','pricing'].includes(name))window.scrollTo(0,0)
   identity(prev=>prev && prev!=='error' && prev.signedIn?prev:null)
   void check()
  }
  const restore=(e:PageTransitionEvent)=>{if(e.persisted){identity(null);void check()}}
  const focus=()=>{if(document.visibilityState==='visible')void check()}
  nav()
  window.addEventListener('hashchange',nav)
  window.addEventListener('pageshow',restore)
  document.addEventListener('visibilitychange',focus)
  return()=>{
   window.removeEventListener('hashchange',nav)
   window.removeEventListener('pageshow',restore)
   document.removeEventListener('visibilitychange',focus)
  }
 },[check])
 const main=publicPages.includes(page)
 useEffect(()=>{
  if(!main)return
  const target=document.getElementById(page)
  if(target)requestAnimationFrame(()=>target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}))
  const io=new IntersectionObserver(entries=>entries.forEach(x=>{if(x.isIntersecting)x.target.classList.add('visible')}),{threshold:.03})
  document.querySelectorAll('.reveal').forEach(el=>io.observe(el))
  return()=>io.disconnect()
 },[page,main])
 const user=auth&&auth!=='error'&&auth.signedIn?auth:null
 const dashboardLink=main||!user||page==='login'
 return <div className="wrap"><header><Logo/>
  <nav className={menu?'open':''} onClick={()=>toggle(false)}>
    <a href="#distribution">Distribution</a><a href="#pricing">Pricing</a><a href="#support">Support</a>
    {user&&<a href="#dashboard" className="mobile">Dashboard</a>}
    {user?.admin&&<a className="mobile" href="#admin">Admin</a>}
  </nav>
  <div className="actions">
   {user?<AccountMenu user={user} page={page}/>:<a className="loginLink" href="#login">Log in</a>}
   <a className="btn" href={dashboardLink?user?'#dashboard':'#pricing':'#dashboard/new'}>{dashboardLink?user?'Dashboard':'Get started':'New release'}</a>
   <button className="mobile" aria-label="Toggle navigation" aria-expanded={menu} onClick={()=>toggle(!menu)}>{menu?<X/>:<Menu/>}</button>
  </div>
 </header>
 <main>{main?<Home choose={name=>{location.hash='plan/'+name}}/>:page==='login'||!user?<Login session={auth} page={page} retry={check}/>:<Workspace key={user.email+page} page={page} isAdmin={user.admin} onExpired={check}/>}</main>
 <footer><Logo/><span>© 2026 9to5 Music</span><a href="#pricing">Pricing</a><a href="#support">Support</a><a href="#dashboard">Dashboard</a>{user?.admin&&<a href="#admin">Admin</a>}{user?<a href={user.logout} target="_top">Log out</a>:<a href="#login">Log in</a>}</footer></div>
}
