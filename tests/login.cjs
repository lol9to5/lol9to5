const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const ts=require('typescript')
let headers=new Headers()
function load(file,modules){
 const js=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText
 const exports={}
 new Function('exports','require',js)(exports,key=>modules[key])
 return exports
}
const auth=load('app/chatgpt-auth.ts',{'next/headers':{headers:async()=>headers}})
const {GET}=load('app/api/session/route.ts',{'../../chatgpt-auth':auth,'cloudflare:workers':{env:{ADMIN_EMAIL:'owner@example.test'}}})
async function session(next){
 const url=new URL('https://example.test/api/session')
 url.searchParams.set('next',next)
 const result=await GET(new Request(url))
 assert.match(result.headers.get('cache-control'),/no-store/)
 return result.json()
}
;(async()=>{
 for(const page of ['dashboard','support/new/billing','plan/Label','admin/support/123','dashboard/release/test-id']){
  const s=await session(page)
  assert.deepEqual(s,{signedIn:false,login:'/signin-with-chatgpt?return_to='+encodeURIComponent('/#'+page)})
 }
 assert.equal((await session('login')).login,'/signin-with-chatgpt?return_to=%2F%23dashboard')
 headers.set('oai-authenticated-user-id','test-member')
 assert.equal((await session('home')).signedIn,false)
 headers.set('oai-authenticated-user-email','person@example.test')
 headers.set('oai-authenticated-user-full-name','Test%20Artist')
 headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8')
 assert.deepEqual(await session('dashboard'),{signedIn:true,name:'Test Artist',email:'person@example.test',admin:false,logout:'/signout-with-chatgpt?return_to=%2F'})
 headers=new Headers({'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'OWNER@example.test'})
 assert.equal((await session('admin')).admin,true)
 headers=new Headers()
 assert.equal((await session('dashboard')).signedIn,false)
 console.log('Login checks passed: private session responses, return paths, member and owner identities, logout, expiry.')
})()
