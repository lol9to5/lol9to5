"use client"
import {useState,useRef,useEffect} from 'react'
import {Upload,Layers,ChartNoAxesColumn,Check,Music2,Play,Search,Plus,Ellipsis,ChevronDown,Pause} from 'lucide-react'
import {plans} from './shared'
const releaseRows=[['Single','1 track','Live'],['EP','4 tracks','In progress'],['Album','12 tracks','Draft']]
const notes=[['Release live','Your release is now in distribution.','2h ago'],['Files processed','Audio files are ready.','4h ago'],['Release created','Your release draft has been saved.','5h ago']]
function Demo(){
 const frame=useRef<HTMLDivElement>(null)
 const [playing,set]=useState(false)
 const [progress,tick]=useState(0)
 useEffect(()=>{if(!playing)return;const i=setInterval(()=>tick(p=>(p+1)%101),130);return()=>clearInterval(i)},[playing])
 return <div className="stage" ref={frame} onPointerMove={e=>{
 if(e.pointerType!=='mouse')return
 const r=e.currentTarget.getBoundingClientRect()
 e.currentTarget.style.setProperty('--mx',(e.clientX-r.left)/r.width-.5+'')
 e.currentTarget.style.setProperty('--my',(e.clientY-r.top)/r.height-.5+'')
 }} onPointerLeave={e=>{e.currentTarget.style.setProperty('--mx','0');e.currentTarget.style.setProperty('--my','0')}} role="group" aria-label="Animated preview of a sample release dashboard">
 <div className="panel catalog" aria-hidden="true">
 <div className="between"><strong>Releases</strong><span className="tinyBtn"><Plus/> New release</span></div>
 <div className="bar"><span className="tinyBtn">All</span><span>In progress</span><span>Live</span><span>Drafts</span><span className="search"><Search/> Search releases</span></div>
 <div className="relist">{releaseRows.map(([kind,count,state],i)=><div key={kind}><i className={'art a'+i}/><div><b>{kind}</b><small>{count}</small></div><span className="pill"><i/>{state}</span><Ellipsis/></div>)}</div>
 </div>
 <div className="panel up" aria-hidden="true"><strong>Upload release</strong><div className="flex"><span className="ficon"><Music2/></span><div><b>My Release</b><small>Uploading 3 of 4 files…</small></div><span>75%</span></div><div className="meter"><i/></div></div>
 <div className="panel flow" aria-hidden="true"><strong>Release status</strong>{['Upload','Details','Distribution','Live'].map((x,i)=><div key={x}><i>{i<2&&<Check/>}</i>{x}</div>)}</div>
 <div className="panel graph" aria-hidden="true"><div className="between"><strong>Streams</strong><span>Last 30 days <ChevronDown/></span></div>
 <svg viewBox="0 0 360 81" preserveAspectRatio="none"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#9999a5" stopOpacity=".25"/><stop offset="1" stopColor="#9999a5" stopOpacity="0"/></linearGradient></defs><path fill="url(#fade)" d="M1 63 C22 63 21 45 44 49 S66 62 91 49 S125 29 147 38 S174 52 190 43 S218 22 235 30 S254 36 276 20 S305 29 328 15 L350 6 V81 H1Z"/><path className="trend" fill="none" stroke="#8b8b93" strokeWidth="1.8" d="M1 63 C22 63 21 45 44 49 S66 62 91 49 S125 29 147 38 S174 52 190 43 S218 22 235 30 S254 36 276 20 S305 29 328 15 L350 6"/><circle cx="350" cy="6" r="4" fill="#8b8b93"/></svg></div>
 <div className="panel wave"><button onClick={()=>set(!playing)} aria-label={playing?'Pause waveform animation':'Animate preview waveform'} className="ficon">{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button><div>{Array.from({length:54},(_,i)=><i key={i} style={{height:(15+Math.abs(Math.sin(i*2.1)*Math.cos(.192*i))*82)+'%',background:i<progress*.54?'#29292c':undefined,animationDelay:(-i*.16)+'s'}}/>)}</div><span>3:24</span></div>
 <div className="panel events" aria-hidden="true">{notes.map(([a,b,c],i)=>{const Icon=[Check,Upload,Layers][i];return <div key={a}><span className="ficon"><Icon/></span><div><b>{a}</b><small>{b}</small></div><span>{c}</span></div>})}</div>
 </div>
}
export function Home({choose,preview=false}:{preview?:boolean,choose:(name:string)=>void}){
 const [feature,open]=useState(-1)
 const features=[
 ['Release','Upload your music and set your release.','Create a draft, add cover art and audio, then choose your target release date. Once your plan is active, submit the release for review.'],
 ['Distribute','Get your music to major platforms.','Our team reviews each submission. Distribution is handled manually during early access. You can follow the review and respond to requests in your dashboard.'],
 ['Track','Follow your release status.','See what needs attention, what’s scheduled and what’s live. The streams chart is an example. Listening data will appear once reporting is connected.']]
 return <>
 <section className="hero"><div className="intro"><h1>Release on your<br/>own terms.</h1><p>Music distribution built for independent artists.</p><a className="btn big" href="#pricing">{preview?'Explore plans':'Get started'}</a></div><Demo/></section>
 <section className="features" id="distribution" aria-label="Distribution features">{features.map(([a,b],i)=>{const Icon=[Upload,Layers,ChartNoAxesColumn][i];return <button key={a} className={'tile '+(feature===i?'selected':'')} aria-expanded={feature===i} onClick={()=>open(feature===i?-1:i)}><span className="ficon"><Icon/></span><span><strong>{a}</strong><span>{b}</span></span></button>})}</section>
 {feature!==-1&&<div className="detail" key={feature}>{features[feature][2]}</div>}
 <section id="pricing" className="pricing reveal"><h2>Pricing</h2><p>{preview?'Compare proposed plans and try a royalty split with sample data.':'Monthly plans for independent artists and labels.'}</p><div className="plans">{plans.map(p=><article className="card" key={p.name}><h3>{p.name}</h3><div className="price">${p.price}<small> / month</small></div><ul>{[p.share+'% royalties',...p.items].map(item=><li key={item}><Check size={17}/>{item}</li>)}</ul><button className="btn" onClick={()=>choose(p.name)}>{preview?'Try '+p.share+'% split':'Choose '+p.name}</button></article>)}</div>
 <p className="hint">Already released music on Artist? Upgrade before your subscription ends to keep it online.</p></section>
 <section className="faqs reveal" id="questions"><h2>Questions</h2><div>{[['What happens when my plan ends?','On Label, Business and Max, your existing music stays online. Artist releases are subject to removal when the subscription ends. Upgrade to Label or higher before the end date to keep them online.'],['Can I add more artists?','Artist includes 3 artists. Label includes 15 and you can request as many extra slots as you need at $1 each. Business and Max both support unlimited artists.'],['How do I manage multiple labels?','With Business, group artists under up to 3 custom label names in your roster. Max gives you unlimited labels.'],[preview?'Can I upload here?':'How do I get started?',preview?'This preview uses sample releases. It does not take payments, create accounts or accept files.':'Select a plan and send your request for admin approval. You can save drafts right away. During early access, requests are reviewed manually and no payments are collected here.']].map(([q,a])=><details key={q}><summary>{q}<Plus size={20}/></summary><p>{a}</p></details>)}{!preview&&<a className="textlink" href="#support">Contact support</a>}</div></section>
 </>
}
