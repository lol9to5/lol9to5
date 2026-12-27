import {env} from 'cloudflare:workers'
import {getChatGPTUser} from '../chatgpt-auth'
import {plans,rosterError,statuses,ticketStates,categories,kinds} from '../shared'
export const dynamic='force-dynamic'
type Row=Record<string,any>
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
function check(pass:unknown,message='Invalid request',status=400):asserts pass{if(!pass)throw json({error:message},status)}
function str(v:unknown,max=120,required=true){
 check(typeof v==='string'&&v.trim().length<=max&&(!required||v.trim()),'Please check the required fields and their lengths.')
 return v.trim()
}
const uuid=()=>crypto.randomUUID()
async function handle(req:Request){
 try{
 const u=await getChatGPTUser()
 check(u,'Please sign in.',401)
 const owner=u.userId, now=Date.now()
 const admin=!!(env as any).ADMIN_EMAIL && u.email.toLowerCase()===(env as any).ADMIN_EMAIL.trim().toLowerCase()
 const db=env.DB!, bucket=env.BUCKET!
 const query=(s:string,...a:unknown[])=>db.prepare(s).bind(...a)
 const one=(s:string,...a:unknown[])=>query(s,...a).first<Row>()
 const all=async(s:string,...a:unknown[])=>(await query(s,...a).all<Row>()).results
 const url=new URL(req.url),q=url.searchParams
 const account=async(id:string)=>{const row=await one('SELECT * FROM accounts WHERE id=?',id);check(row,'Account unavailable',404);return {...row,roster:JSON.parse(row.roster)} as Row}
 const access=async(table:'releases'|'tickets',id:string)=>{
  const row=await one('SELECT * FROM '+table+' WHERE id=?',id)
  check(row&&(row.owner===owner||(admin&&row.status!=='Draft')),'Item unavailable',404);return row
 }
 const editable=async(id:string)=>{
  const row=await access('releases',id)
  check(row.owner===owner&&['Draft','Changes requested'].includes(row.status),'This release is locked.',403)
  return row
 }
 if(req.method==='GET'){
  const file=q.get('file')
  if(file){
   const asset=await one('SELECT * FROM assets WHERE id=?',file);check(asset,'File unavailable',404)
   await access('releases',asset.rid)
   const obj=await bucket.get(file);check(obj,'File unavailable',404)
   return new Response(obj.body as any,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(asset.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
  }
  if(q.has('identity'))return json({admin})
  const manage=q.has('admin')
  check(!manage||admin,'Administrator access required',403)
  await query('INSERT INTO accounts (id,email,created) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email WHERE email!=excluded.email',owner,u.email,now).run()
  const filter=manage?'':' WHERE owner=?',args=manage?[]:[owner]
  const releaseFilter=manage?" WHERE releases.status!='Draft'":filter
  const [me,accounts,releases,assets,tickets,messages]=await Promise.all([
   account(owner),manage?all('SELECT * FROM accounts ORDER BY created DESC'):[],
   all('SELECT * FROM releases'+releaseFilter+' ORDER BY updated DESC',...args),
   all('SELECT assets.* FROM assets JOIN releases ON releases.id=assets.rid'+releaseFilter+' ORDER BY created',...args),
   all('SELECT * FROM tickets'+filter+' ORDER BY updated DESC',...args),
   all('SELECT messages.* FROM messages JOIN tickets ON messages.tid=tickets.id'+filter+' ORDER BY created',...args)])
  return json({me,admin,accounts:accounts.map(r=>({...r,roster:JSON.parse(r.roster)})),releases,assets,tickets,messages})
 }
 check(req.headers.get('x-9to5')==='app'&&req.headers.get('sec-fetch-site')!=='cross-site','Invalid origin',403)
 // Reserve capacity atomically so simultaneous uploads share one allowance.
 const upload=req.method==='PUT'
 const bytes=upload?Number(req.headers.get('content-length')):0
 if(upload)check(req.body&&Number.isSafeInteger(bytes)&&bytes>0&&bytes<=90*1024*1024,'Check your file size.')
 const minute=Math.floor(now/60000),day=Math.floor(now/86400000)
 const reserved=await one(`INSERT INTO request_limits(owner,minute,writes,day,bytes)
  VALUES(?,?,1,?,?)
  ON CONFLICT(owner) DO UPDATE SET
   minute=excluded.minute,writes=CASE WHEN minute=excluded.minute THEN writes+1 ELSE 1 END,
   day=excluded.day,bytes=CASE WHEN day=excluded.day THEN bytes+excluded.bytes ELSE excluded.bytes END
  WHERE (minute!=excluded.minute OR writes<60)
   AND (day!=excluded.day OR bytes+excluded.bytes<=?)
  RETURNING writes`,owner,minute,day,bytes,2*1024**3)
 check(reserved,'Too many changes or uploads. Allow 60 changes per minute and 2 GiB of uploads per UTC day.',429)
 if(upload){
  const rid=str(q.get('release')),name=str(q.get('name'),240)
  await editable(rid)
  const cover=/\.(jpg|jpeg|png|webp)$/i.test(name)
  check(cover||/\.(wav|mp3|flac|aif|aiff|m4a)$/i.test(name),'Unsupported file type.')
  check(!cover||bytes<=10*1024*1024,'Check your file size.')
  const id=uuid()
  await bucket.put(id,req.body as any)
  try{await query('INSERT INTO assets VALUES(?,?,?,?,?,?)',id,rid,name,cover?'Cover':'Audio',bytes,now).run()}catch(e){await bucket.delete(id);throw e}
  return json({id})
 }
 check(req.headers.get('content-type')?.startsWith('application/json')&&Number(req.headers.get('content-length')||0)<500000,'Invalid data format.')
 const b=await req.json().catch(()=>null) as Row
 check(b&&typeof b==='object'&&!Array.isArray(b))
 const id=b.id?str(b.id,256):uuid()
 const me=await account(owner)
 if(b.action==='plan'||b.action==='activate'){
  const change=b.action==='activate'
  check(!change||admin,'Administrator access required',403)
  check(plans.some(p=>p.name===b.plan),'Choose a plan.')
  const n=b.plan==='Label'?Number(b.extra):0
  check(Number.isSafeInteger(n)&&n>=0,'Enter a valid number of additional artists.')
  if(change){
   const user=await account(id)
   const rows=user.roster.map((x:Row)=>({...x,label:b.plan==='Artist'?'':x.label||'My label'}))
   const err=rosterError(rows,b.plan,n);check(!err,err)
   await query("UPDATE accounts SET plan=?,extra=?,state='Active',requested='',slots=0,roster=? WHERE id=?",b.plan,n,JSON.stringify(rows),id).run()
  }else await query('UPDATE accounts SET requested=?,slots=? WHERE id=?',b.plan,n,owner).run()
 }else if(b.action==='withdraw'){
  check(admin||id===owner,'Access denied',403)
  await query("UPDATE accounts SET requested='',slots=0 WHERE id=?",id).run()
 }else if(b.action==='end'){
  check(admin,'Administrator access required',403)
  const target=await account(id);check(target.state==='Active')
  const updates=[query("UPDATE accounts SET state='Ended',requested='',slots=0 WHERE id=?",id)]
  if(target.plan==='Artist')updates.push(query("UPDATE releases SET status='Takedown requested',updated=? WHERE owner=? AND status IN ('Live','Approved','Scheduled','In review')",now,id))
  await db.batch(updates)
 }else if(b.action==='roster'){
  check(Array.isArray(b.rows))
  const rows=b.rows.map((r:Row)=>({artist:str(r.artist,80),label:str(r.label,80,false)}))
  const err=rosterError(rows,me.plan,me.extra);check(!err,err)
  await query('UPDATE accounts SET roster=? WHERE id=?',JSON.stringify(rows),owner).run()
 }else if(b.action==='draft'){
  const title=str(b.title),artist=str(b.artist,80),label=str(b.label,80,false),date=str(b.date,10),notes=str(b.notes,2000,false)
  check(kinds.includes(b.kind)&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date)),'Check the format and release date.')
  check(me.roster.some((x:Row)=>x.artist===artist&&x.label===label),'Choose an artist on your roster.')
  if(b.id){
   await editable(id)
   await query('UPDATE releases SET title=?,artist=?,label=?,date=?,kind=?,notes=?,updated=? WHERE id=?',title,artist,label,date,b.kind,notes,now,id).run()
  }else await query("INSERT INTO releases(id,owner,title,artist,label,date,kind,notes,status,updated) VALUES(?,?,?,?,?,?,?,?,'Draft',?)",id,owner,title,artist,label,date,b.kind,notes,now).run()
 }else if(b.action==='removeFile'){
  const asset=await one('SELECT * FROM assets WHERE id=?',id);check(asset);await editable(asset.rid)
  await bucket.delete(id);await query('DELETE FROM assets WHERE id=?',id).run()
 }else if(b.action==='submit'){
  const rel=await editable(id)
  check(me.state==='Active','Request a plan and wait for approval before submitting.')
  check(me.roster.some((x:Row)=>x.artist===rel.artist&&x.label===rel.label),'Update the artist on this release first.')
  const files=await all('SELECT * FROM assets WHERE rid=?',id)
  check(files.some(f=>f.type==='Cover')&&files.some(f=>f.type==='Audio'),'Upload cover art and audio before submitting.')
  await query("UPDATE releases SET status='In review',updated=? WHERE id=?",now,id).run()
 }else if(b.action==='status'){
  check(admin&&statuses.includes(b.status),'Administrator access required',403)
  const rel=await access('releases',id)
  check(rel.status!=='Draft','This release is still a draft.')
  if(['Live','Scheduled','Approved'].includes(b.status)){
   const a=await account(rel.owner);check(a.state==='Active'||(a.state==='Ended'&&a.plan!=='Artist'),'This Artist plan has ended.')
  }
  await query('UPDATE releases SET status=?,feedback=?,updated=? WHERE id=?',b.status,str(b.feedback,1500,false),now,id).run()
 }else if(b.action==='ticket'||b.action==='reply'){
  const body=str(b.body,3500),staff=b.asAdmin===true
  check(!staff||admin,'Administrator access required',403)
  if(b.action==='ticket'){
   check(!b.id)
   check(categories.includes(b.category))
   await db.batch([query("INSERT INTO tickets VALUES(?,?,?,?,'Open',?)",id,owner,str(b.subject),b.category,now),query('INSERT INTO messages VALUES(?,?,?,?,?)',uuid(),id,body,0,now)])
  }else{
   await access('tickets',id)
   await db.batch([query('INSERT INTO messages VALUES(?,?,?,?,?)',uuid(),id,body,staff?1:0,now),query('UPDATE tickets SET status=?,updated=? WHERE id=?',staff?'Awaiting reply':'Open',now,id)])
  }
 }else if(b.action==='ticketStatus'){
  check(admin&&ticketStates.includes(b.status),'Administrator access required',403)
  await query('UPDATE tickets SET status=?,updated=? WHERE id=?',b.status,now,id).run()
 }else throw json({error:'Unknown request'},400)
 return json({id})
 }catch(e){if(e instanceof Response)return e;console.error(e);return json({error:'Could not complete this request. Please try again.'},500)}
}
export {handle as GET,handle as POST,handle as PUT}
