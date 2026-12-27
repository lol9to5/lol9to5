const assert=require('node:assert/strict'),fs=require('fs'),{DatabaseSync}=require('node:sqlite'),ts=require(process.cwd()+'/node_modules/typescript')
const sql=new DatabaseSync(':memory:');for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'))
let who='A';const files=new Map();
const env={ADMIN_EMAIL:'admin@test.local',DB:{prepare:s=>({bind:(...v)=>{const p=sql.prepare(s);return{run:()=>p.run(...v),first:()=>p.get(...v),all:()=>({results:p.all(...v)})}}}),batch:q=>q.map(p=>p.run())},BUCKET:{put:async(k,v)=>files.set(k,await new Response(v).text()),get:k=>({body:files.get(k)}),delete:k=>files.delete(k)}}
const compile=(path,imports={})=>{const result={};new Function('require','exports',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(key=>imports[key],result);return result}
const api=compile('app/api/route.ts',{'../shared':compile('app/shared.ts'),'cloudflare:workers':{env},'../chatgpt-auth':{getChatGPTUser:async()=>who?{userId:who,email:who+'@test.local'}:null}})
async function call(user,b,expect=200){
 who=user;const path=typeof b==='string'?b:'',method=path.startsWith('?release')?'PUT':typeof b==='object'?'POST':'GET'
 const r=await api[method](new Request('https://test.local/api'+path,{method,headers:{'x-9to5':'app','content-type':'application/json','content-length':'4'},body:method==='POST'?JSON.stringify(b):method==='PUT'?'test':undefined}))
 const raw=await r.text();assert.equal(r.status,expect,raw);return raw==='test'?raw:JSON.parse(raw)
}
;(async()=>{
 const clock=Date.now()
 Date.now=()=>clock
 await call('',{action:'ticket'},401)
 await call('','?release=id&name=test.wav',401)
 await call('',undefined,401);await call('A','?admin',403)
 for(const name of ['A','B','admin'])await call(name)
 const rows=[{artist:'Example',label:''}]
 await call('A',{action:'roster',rows})
 await call('A',{action:'roster',rows:[1,2,3,4].map(i=>({artist:'A'+i,label:''}))},400)
 await call('A',{action:'plan',plan:'Artist'})
 const req={action:'activate',id:'A',plan:'Artist'}
 await call('A',req,403);await call('admin',req)
 let {id}=await call('A',{action:'draft',...rows[0],kind:'Single',title:'Track',date:'2027-05-01',notes:''})
 await call('A',{action:'submit',id},400)
 await call('B','?release='+id+'&name=test.wav',404)
 sql.prepare("UPDATE request_limits SET bytes=? WHERE owner='A'").run(2*1024**3)
 await call('A','?release='+id+'&name=test.wav',429)
 assert.equal(files.size,0)
 Date.now=()=>clock+86400000
 for(let name of ['sample.wav','art.png']){const f=await call('A','?release='+id+'&name='+name);await call('B','?file='+f.id,404);await call('admin','?file='+f.id,404)}
 await call('A',{action:'submit',id})
 const live={action:'status',id,status:'Live',feedback:'Ready'}
 await call('A',live,403);await call('admin',live)
 await call('admin',{action:'end',id:'A'})
 assert.equal((await call('A')).releases[0].status,'Takedown requested')
 await call('admin',{...req,plan:'Label',extra:2});await call('admin',live)
 await call('admin',{action:'end',id:'A'})
 assert.equal((await call('A')).releases[0].status,'Live')
 assert.equal((await call('B')).releases.length,0)
 let t=await call('A',{action:'ticket',subject:'Help',category:'Releases',body:'Question'})
 const reply={action:'reply',id:t.id,body:'Answer'}
 await call('B',reply,404);await call('A',{...reply,asAdmin:true},403)
 await call('admin',{...reply,asAdmin:true})
 assert.equal((await call('A')).messages.length,2);assert.equal((await call('B')).messages.length,0)
 const groups=[1,2,3,4].map(i=>({artist:'Artist'+i,label:'Label'+i}))
 await call('admin',{...req,plan:'Business'});await call('A',{action:'roster',rows:groups},400)
 await call('A',{action:'roster',rows:groups.slice(0,3)})
 await call('admin',{...req,plan:'Max'});await call('A',{action:'roster',rows:groups})
 Date.now=()=>clock+86520000
 const change={action:'plan',plan:'Artist'}
 for(let i=0;i<60;i++)await call('B',change)
 await call('B',change,429)
 await call('A',change)
 Date.now=()=>clock+86580000
 await call('B',change)
 console.log('Passed: anonymous writes blocked, upload quota, write limits and resets')
 console.log('Passed: access isolation, approvals, roster limits, draft uploads, review, cancellations, threaded tickets')
})()
