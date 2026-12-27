import {createRoot} from 'react-dom/client'
import {useEffect,useState,useRef} from 'react'
import {Menu,X} from 'lucide-react'
import {Home} from '../app/showcase'
import {plans} from '../app/shared'
import './preview.css'

function Logo(){
 return <a className="logo" href="#home" aria-label="9to5 Music home"><img alt="9to5" src="./logo.webp"/></a>
}
function Preview(){
 const [open,toggle]=useState(false)
 const [plan,select]=useState(plans[0])
 const [total,setTotal]=useState('1000')
 const modal=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>entries.forEach(x=>{if(x.isIntersecting)x.target.classList.add('visible')}))
  document.querySelectorAll('.reveal').forEach(el=>observer.observe(el))
  if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView()
  return()=>observer.disconnect()
 },[])
 const share=Math.max(Number(total)||0,0)*plan.share/100
 return <div className="wrap" id="home">
  <header><Logo/>
   <nav className={open?'open':''} onClick={()=>toggle(false)}>
    <a href="#distribution">Distribution</a><a href="#pricing">Plans</a><a href="#questions">Questions</a>
   </nav>
   <div className="actions"><span className="previewTag">Project preview</span>
    <button className="mobile" aria-label="Toggle navigation" aria-expanded={open} onClick={()=>toggle(!open)}>{open?<X/>:<Menu/>}</button>
   </div>
  </header>
  <main><Home preview choose={name=>{select(plans.find(x=>x.name===name)!);modal.current?.showModal()}}/></main>
  <footer><Logo/><span>© 2026 9to5 Music</span><a href="#home">Back to top</a><a href="https://github.com/lol9to5/lol9to5">Source on GitHub</a></footer>
  <dialog className="card estimate" ref={modal} aria-labelledby="estimate-title">
   <div className="between"><h3 id="estimate-title">{plan.name} royalties</h3><button aria-label="Close" onClick={()=>modal.current?.close()}><X/></button></div>
   <label>Example royalties ($)<input type="number" min="0" step="0.01" inputMode="decimal" value={total} onChange={e=>setTotal(e.target.value)}/></label>
   <output aria-live="polite">{share.toLocaleString('en-US',{style:'currency',currency:'USD'})}</output>
   <p>Your {plan.share}% share before subscription fees. This example uses sample data only.</p>
   <button className="btn" onClick={()=>modal.current?.close()}>Back to plans</button>
  </dialog>
 </div>
}
createRoot(document.getElementById('root')!).render(<Preview/>)
