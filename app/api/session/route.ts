import { env } from 'cloudflare:workers'
import { getChatGPTUser, chatGPTSignInPath, chatGPTSignOutPath } from '../../chatgpt-auth'

export const dynamic = 'force-dynamic'
export async function GET(request:Request) {
  const user = await getChatGPTUser()
  const dest = new URL(request.url).searchParams.get('next') || ''
  const next = /^(dashboard|admin|support|plan)(\/[a-zA-Z0-9_-]{1,100}){0,3}$/.test(dest) ? dest : 'dashboard'
  const adminEmail = (env as {ADMIN_EMAIL?:string}).ADMIN_EMAIL?.trim().toLowerCase()
  const session = user ? {
    signedIn:true, name:user.displayName,email:user.email,
    admin:!!adminEmail && user.email.toLowerCase() === adminEmail,
    logout:chatGPTSignOutPath('/')
  } : {signedIn:false,login:chatGPTSignInPath('/#'+next)}
  return Response.json(session,{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
}
