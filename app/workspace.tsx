"use client"
import {useState,useEffect,useRef,FormEvent,ReactNode} from 'react'
import {Plus,Check,ChevronRight,Files,Users,Headphones,Settings2,Upload,Download,RefreshCw,Trash2,Pencil,Music2} from 'lucide-react'
import {plans,limits,categories,ticketStates,kinds,statuses,Roster} from './shared'
type Row=Record<string,any>
type Data={accounts:Row[],me:Row,admin:boolean,tickets:Row[],messages:Row[],assets:Row[],releases:Row[]}
const date=(d:number)=>new Date(d).toLocaleDateString('en-CA',{month:'short',day:'numeric',year:'numeric'})
function go(to:string){location.hash=to}
function Select({items,name,value,onChange}:{items:string[],name:string,value?:string,onChange?:(s:string)=>void}){return <select name={name} defaultValue={value} onChange={e=>onChange?.(e.target.value)}>{items.map(x=><option key={x}>{x}</option>)}</select>}
function getFields(e:FormEvent<HTMLFormElement>){e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget))}
function Info({title,children,link,cta}:{title:string,children?:ReactNode,link?:string,cta?:string}){return <div className="card empty"><h3>{title}</h3>{children}{link&&<a className="btn" href={'#'+link}>{cta}</a>}</div>}
class SessionExpired extends Error{}
async function api(path:string,body?:Row,file?:File){
 const response=await fetch('/api'+path,{cache:'no-store',redirect:'manual',...(body||file?{method:file?'PUT':'POST',headers:{'x-9to5':'app','Content-Type':file?'application/octet-stream':'application/json'},body:file||JSON.stringify(body)}:{})})
 if(response.status===401||response.type==='opaqueredirect')throw new SessionExpired('Please log in again.')
 const json:any=await response.json().catch(()=>({error:'The server did not respond. Try again.'}))
 if(!response.ok||json.error)throw new Error(json.error||'Something went wrong.')
 return json
}
export function Workspace({page,isAdmin,onExpired}:{page:string,isAdmin:boolean,onExpired:()=>void}){
 const [base,tab='',id='']=page.split('/'),admin=base==='admin',dashboard=base==='dashboard',support=base==='support'
 const [data,load]=useState<Data>(),[err,error]=useState(''),[busy,lock]=useState(false),[toast,say]=useState(''),[search,filter]=useState(''),[state,pick]=useState('All'),[edit,select]=useState(-1),[plan,setPlan]=useState(tab),[files,attach]=useState<File[]>([])
 const [sending,progress]=useState(''),msg=useRef<HTMLDivElement>(null)
 const refresh=async()=>{const d=await api(admin?'?admin=1':'');load(d);return d}
 useEffect(()=>{refresh().catch(e=>e instanceof SessionExpired?onExpired():error(e.message))},[])
 useEffect(()=>{if(err)msg.current?.scrollIntoView({block:'nearest'});if(toast){const i=setTimeout(()=>say(''),3200);return()=>clearTimeout(i)}},[err,toast])
 async function act(fn:()=>Promise<any>,success='Saved'){
  if(busy)return
  lock(true);error('');say('')
  try{await fn();await refresh();say(success)}catch(e){if(e instanceof SessionExpired)onExpired();else error((e as Error).message)}finally{lock(false);progress('')}
 }
 function mutate(b:Row,success?:string,then?:(id:string)=>void){return act(async()=>{const r=await api('',b);then?.(r.id)},success)}
 if(!data)return <section className="work">{err?<Info title={err}><a className="btn" href="#home">Home</a></Info>:<div className="loading">Loading…</div>}</section>
 const {me,accounts,releases,assets,tickets,messages}=data
 const roster:Roster=me.roster
 const email=(uid:string)=>accounts.find(x=>x.id===uid)?.email
 const canManage=data.admin||isAdmin
 const isTickets=support||admin&&tab==='support',isUsers=admin&&tab==='members',isPlan=base==='plan',isRoster=dashboard&&tab==='roster'
 const prefix=admin?'admin/support':'support/thread'
 const ticket=tickets.find(x=>x.id===id),rel=releases.find(x=>x.id===id),user=accounts.find(x=>x.id===id)
 const active=me.state==='Active',target=plans.find(x=>x.name===tab)
 const heading=admin?'Admin':isPlan?'Choose a plan':support?'Support':'Dashboard'
 const list=isTickets?tickets:isUsers?accounts:releases.filter(x=>!admin||x.status!=='Draft')
 const shown=list.filter(x=>(state==='All'||state===(isUsers?(x.requested?'Requested':x.state):x.status))&&[x.email,x.title,x.artist,x.label,x.subject,email(x.owner),x.category].join(' ').toLowerCase().includes(search.toLowerCase()))
 function accountBox(a:Row,manage=false){
  const cap=limits(a.plan,a.extra)
  return <div className="card stack">
  <h3>{manage?a.email:'Your plan'}</h3>
  <p>{a.plan?a.plan+' · '+a.state:'No active plan'}{a.plan==='Label'?' · '+cap.artists+' artist slots':''}</p>
  {a.requested&&<div className="notice stack"><b>{a.requested} requested{a.slots?' · '+a.slots+' extra slots':''}</b><div className="flex">{manage&&<button className="btn" onClick={()=>mutate({action:'activate',id:a.id,plan:a.requested,extra:a.slots},'Plan approved')}>Approve</button>}<button className="textlink" onClick={()=>mutate({action:'withdraw',id:a.id},manage?'Request declined':'Request withdrawn')}>{manage?'Decline':'Withdraw request'}</button></div></div>}
  {manage?<><form className="stack" onSubmit={e=>{const form=getFields(e);mutate({action:'activate',id:a.id,...form},'Plan updated')}}><label>Set active plan<Select items={plans.map(x=>x.name)} name="plan" value={a.plan||'Artist'} onChange={setPlan}/></label>{(plans.some(p=>p.name===plan)?plan:a.plan)==='Label'&&<label>Additional artist slots<input name="extra" type="number" min="0" defaultValue={a.extra}/></label>}<button className="btn">Save active plan</button></form>{a.state==='Active'&&<button className="textlink" onClick={()=>{if(confirm(a.plan==='Artist'?'End this plan and flag Artist releases for manual takedown?':'End this subscription? The releases will stay online.'))mutate({action:'end',id:a.id},'Subscription ended')}}>End subscription</button>}<h3>Roster</h3>{a.roster.map((r:Row,i:number)=><p key={i}>{r.artist}{r.label?' · '+r.label:''}</p>)}{!a.roster.length&&<p>No artists yet.</p>}</>:<>
  <a className="textlink" href="#pricing">{active?'Change plan':'View plans'}</a>{active&&me.plan==='Label'&&<a href="#plan/Label" className="textlink">Request extra slots</a>}
  {active&&<a className="textlink" href="#support/new/billing">Contact support to cancel</a>}
  </>}
  </div>
 }
 function ticketView(t:Row){
  return <div className="stack"><a href={admin?'#admin/support':'#support'} className="textlink">All tickets</a><article className="card stack"><div className="between"><h3>{t.subject}</h3><span className="badge">{t.status}</span></div><p>{t.category} · {admin?email(t.owner):me.email}</p>
  {messages.filter(x=>x.tid===id).map(x=><div key={x.id} className={'message '+(x.admin?'staff':'')}><small>{x.admin?'9to5 Support':admin?'Member':'You'} · {date(x.created)}</small><p>{x.body}</p></div>)}
  <form className="stack" onSubmit={e=>{const el=e.currentTarget;mutate({action:'reply',id,asAdmin:admin,...getFields(e)},'Reply sent',()=>el.reset())}}><label>Reply<textarea name="body" maxLength={3500} required/></label><button className="btn">{t.status==='Resolved'?'Reply and reopen':'Send reply'}</button></form>
  {admin&&<label>Ticket status<select value={t.status} onChange={e=>mutate({action:'ticketStatus',status:e.target.value,id},'Status updated')}>{ticketStates.map(s=><option key={s}>{s}</option>)}</select></label>}</article></div>
 }
 function releaseView(r?:Row){
  const editable=!admin&&(!r||['Draft','Changes requested'].includes(r.status))
  const attached=assets.filter(x=>x.rid===id)
  const current=roster.findIndex(x=>x.artist===r?.artist&&x.label===r?.label)
  async function save(e:FormEvent<HTMLFormElement>){
   const fields=getFields(e)
   const submit=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='submit'
   const artist=roster[Number(fields.roster)]
   await act(async()=>{
    const saved=await api('',{...fields,...artist,id:r?.id,action:'draft'})
    try{
     for(const [i,f] of files.entries()){
      progress('Uploading '+(i+1)+' of '+files.length+'…')
      await api('?release='+saved.id+'&name='+encodeURIComponent(f.name),undefined,f)
     }
     attach([])
     if(submit)await api('',{id:saved.id,action:'submit'})
     go('dashboard/release/'+saved.id)
    }catch(e){if(!r)go('dashboard/release/'+saved.id+'/_retry');else {attach([]);await refresh()}throw e}
   },submit?'Sent for review':'Draft saved')
  }
  return <div className="stack">
  <a className="textlink" href={'#'+base}>All releases</a>
  {page.endsWith('/_retry')&&<div className="notice">Your draft was saved, but the upload or submission was interrupted. Check the files below and try again.</div>}
  <div className="card stack">
  <div className="between"><h3>{r?.title||'New release'}</h3><span className="badge">{r?.status||'Draft'}</span></div>
  {r&&<p>{[r.artist,r.label,r.kind,r.date,admin&&email(r.owner)].filter(Boolean).join(' · ')}</p>}
  {r?.feedback&&<div className="notice">Review notes · {r.feedback}</div>}
  {r?.notes&&!editable&&<p>{r.notes}</p>}
  {attached.map(f=><div key={f.id} className="between file"><a href={'/api?file='+f.id} download><Download size={16}/> {f.name} · {(f.bytes/1048576).toFixed(1)} MB</a>{editable&&<button aria-label={'Remove '+f.name} onClick={()=>{if(confirm('Remove this file?'))mutate({action:'removeFile',id:f.id},'Removed')}}><Trash2 size={18}/></button>}</div>)}
  {editable&&(roster.length?<form onSubmit={save} className="stack">
  <label>Release title<input name="title" maxLength={120} required defaultValue={r?.title}/></label>
  <label>Artist<select name="roster" defaultValue={current>=0?current:''} required><option value="">Choose artist</option>{roster.map((x,i)=><option key={i} value={i}>{[x.artist,x.label].filter(Boolean).join(' · ')}</option>)}</select></label>
  <div className="pair"><label>Format<Select name="kind" items={kinds} value={r?.kind}/></label><label>Target release date<input name="date" type="date" required defaultValue={r?.date}/></label></div>
  <label>Track list, credits and notes<textarea name="notes" maxLength={2000} defaultValue={r?.notes}/></label>
  <label className="drop"><Upload/>Add audio and cover art<input type="file" multiple accept=".wav,.mp3,.flac,.aif,.aiff,.m4a,.png,.jpg,.jpeg,.webp" onChange={e=>{attach(prev=>[...prev,...Array.from(e.target.files||[])]);e.target.value=''}}/><small>WAV, FLAC, AIFF, MP3 or M4A up to 90 MB per file. JPG, PNG or WebP up to 10 MB.</small></label>
  {files.map((f,i)=><div key={i} className="between file">{f.name}<button type="button" aria-label="Remove attachment" onClick={()=>attach(files.filter((_,j)=>i!==j))}><Trash2 size={17}/></button></div>)}
  <p className="hint">{active?'Submitting sends your release to an admin for manual review.':'Save your draft now. An active plan is needed to submit for review.'}</p>
  <div className="flex"><button className="btn">{sending||'Save draft'}</button>{active?<button className="btn" value="submit">Submit for review</button>:<a className="textlink" href="#pricing">View plans</a>}</div></form>:<a className="btn" href="#dashboard/roster">Add an artist first</a>)}
  {admin&&r&&r.status!=='Draft'&&<form className="stack" onSubmit={e=>mutate({action:'status',id,...getFields(e)},'Release status updated')}><label>Release status<Select name="status" items={statuses} value={r.status}/></label><label>Feedback for artist<textarea name="feedback" defaultValue={r.feedback} maxLength={1500}/></label><p className="hint">Updates appear in the dashboard. Delivery and removal on streaming services are manual.</p><button className="btn">Update release</button></form>}
  </div></div>
 }
 function rosterView(){
  const limit=limits(me.plan,me.extra)
  const groups=Array.from(new Set(roster.map(x=>x.label)))
  return <div className="split"><div className="stack"><h3>Artists and labels</h3><p>{roster.length} of {limit.artists===Infinity?'unlimited':limit.artists} artists{limit.labels?' · '+groups.length+' of '+(limit.labels===Infinity?'unlimited':limit.labels)+' labels':''}</p>
  {!roster.length&&<Info title="Start your roster"><p>Add your first artist to create a release.</p></Info>}
  {groups.map(g=><div className="card stack" key={g}><h3>{g||'Artists'}</h3>{roster.map((r,i)=>r.label===g&&<div className="between file" key={i}><b>{r.artist}</b><div className="flex"><button aria-label={'Edit '+r.artist} onClick={()=>select(i)}><Pencil size={18}/></button><button aria-label={'Remove '+r.artist} onClick={()=>{if(confirm('Remove this artist from the roster? Saved releases will keep their original credits.'))mutate({action:'roster',rows:roster.filter((_,j)=>i!==j)},'Artist removed',()=>select(-1))}}><Trash2 size={18}/></button></div></div>)}</div>)}
  </div><form key={edit} className="card stack" onSubmit={e=>{const el=e.currentTarget;const fields=getFields(e);const row={artist:String(fields.artist),label:String(fields.label||'')};const rows=[...roster];rows[edit<0?rows.length:edit]=row;mutate({action:'roster',rows},'Roster saved',()=>{el.reset();select(-1)})}}>
  <h3>{edit<0?'Add artist':'Edit artist'}</h3><label>Artist name<input required maxLength={80} name="artist" defaultValue={roster[edit]?.artist}/></label>
  {!!limit.labels&&<label>Label name<input required maxLength={80} list="labels" name="label" defaultValue={roster[edit]?.label||(limit.labels===1?groups[0]:'')}/><datalist id="labels">{groups.map(g=><option key={g}>{g}</option>)}</datalist></label>}
  {limit.labels===1&&roster.length>0&&<button type="button" className="textlink" onClick={()=>{const label=prompt('Rename label for the entire roster',groups[0]);if(label)mutate({action:'roster',rows:roster.map(r=>({...r,label}))},'Label renamed')}}>Rename label for everyone</button>}
  <button className="btn">{edit<0?'Add artist':'Save changes'}</button>{edit>=0&&<button type="button" onClick={()=>select(-1)}>Cancel</button>}</form></div>
 }
 function content(){
  if(target&&isPlan)return <div className="narrow"><form className="card stack" onSubmit={e=>mutate({action:'plan',plan:tab,extra:0,...getFields(e)},'Plan requested',()=>go('dashboard/plan'))}><h3>{tab} · ${target.price} / month</h3><p>{target.share}% royalties</p>{target.items.map(x=><span key={x}><Check size={15}/> {x}</span>)}{tab==='Label'&&<label>Extra artist slots at $1 each<input name="extra" type="number" min={0} defaultValue={me.slots||me.extra||0} required/></label>}<p className="hint">Send this plan to the team for manual approval. No payment will be taken. Pre-save links and contract tools are planned for Max.</p><button className="btn">Request {tab}</button><a className="textlink" href="#pricing">Compare plans</a></form></div>
  if(tab==='plan')return <div className="narrow">{accountBox(me)}</div>
  if(support&&tab==='new')return <form className="card stack narrow" onSubmit={e=>mutate({action:'ticket',...getFields(e)},'Ticket sent',x=>go(prefix+'/'+x))}><h3>Contact an admin</h3><label>Category<Select name="category" items={categories} value={id==='billing'?categories[1]:categories[0]}/></label><label>Subject<input name="subject" maxLength={120} required/></label><label>How can we help?<textarea name="body" maxLength={3500} required rows={6}/></label><p className="hint">Replies appear in your support inbox.</p><button className="btn">Send ticket</button></form>
  if(isRoster)return rosterView()
  if(id&&!user&&!ticket&&!rel)return <Info title="Item unavailable" link={base} cta="Go back"/>
  if(isUsers&&user)return <div className="stack narrow"><a className="textlink" href="#admin/members">All members</a>{accountBox(user,true)}</div>
  if(isTickets&&ticket)return <div className="narrow">{ticketView(ticket)}</div>
  if(rel||tab==='new')return <div className="narrow">{releaseView(rel)}</div>
  const title=isTickets?'Support tickets':isUsers?'Members':'Releases'
  return <div className="stack">
  <div className="between"><h3>{title}</h3>{!admin&&<a className="btn" href={support?'#support/new':roster.length?'#dashboard/new':'#dashboard/roster'}><Plus size={18}/>{support?'New ticket':roster.length?'New release':'Add artist'}</a>}</div>
  {support&&<p>Send a question to the admins and follow the conversation here.</p>}
  {list.length>0?<><div className="filters"><input aria-label={'Search '+title} placeholder={'Search '+title.toLowerCase()} value={search} onChange={e=>filter(e.target.value)}/><select aria-label="Filter by status" value={state} onChange={e=>pick(e.target.value)}>{['All',...(isTickets?ticketStates:isUsers?['Requested','Active','New','Ended']:admin?statuses:['Draft',...statuses])].map(s=><option key={s} value={s}>{s==='All'?'All statuses':s}</option>)}</select></div>
  <div className="card table">{shown.map(x=><a key={x.id} href={'#'+(isTickets?prefix:isUsers?'admin/members':base+'/release')+'/'+x.id}><span><b>{x.title||x.subject||x.email}</b><small>{isUsers?[x.plan||'No plan',x.requested&&x.requested+' requested',x.roster.length+' artists'].filter(Boolean).join(' · '):[x.artist,x.label,x.kind,x.category,admin&&email(x.owner),date(x.updated)].filter(Boolean).join(' · ')}</small></span><span className="badge">{isUsers?(x.requested?'Requested':x.state):x.status}</span><ChevronRight size={18}/></a>)}{!shown.length&&<p>No matches.</p>}</div></>:<Info title={isTickets?'No tickets yet':'No releases yet'}><p>{admin?'New submissions will appear here.':support?'Your inbox is empty.':roster.length?'Create a release to start uploading music.':'Add an artist to your roster to start a release.'}</p></Info>}
  {dashboard&&<div className="notice between"><span>{me.requested?me.requested+' plan requested':active?me.plan+' plan':'Choose a plan to submit releases'}</span><a className="textlink" href="#dashboard/plan">Manage plan</a></div>}
  </div>
 }
 return <section className="work"><div className="between top"><h2>{heading}</h2><button aria-label="Refresh" onClick={()=>act(async()=>{},'Updated')}><RefreshCw size={20}/></button></div>
 {!isPlan&&<div className="tabs">{(admin?[['admin','Releases',Files],['admin/members','Members',Users],['admin/support','Support',Headphones],['dashboard','Dashboard',Music2]] as const:[['dashboard','Releases',Files],['dashboard/roster','Roster',Users],['dashboard/plan','Plan',Settings2],['support','Support',Headphones],...canManage?[['admin','Admin',Settings2] as const]:[]] as const).map(([path,name,Icon])=><a href={'#'+path} key={path} className={(path===page||path===base+'/'+tab||support&&path==='support'||path===base&&['new','release'].includes(tab))?'current':''}><Icon size={17}/>{name}</a>)}</div>}
 {err&&<div className="notice alert" role="alert" ref={msg}>{err}</div>}{toast&&<div role="status" className="toast">{toast}</div>}
 <fieldset disabled={busy}>{content()}</fieldset></section>
}
