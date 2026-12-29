import {OAuthProvider,OAuthError,AuthorizationError,CimdFetchError} from '@cloudflare/workers-oauth-provider'
import {Db,uid,validRoom,digest,check,webApp,webName} from './base.js'
import {account,logged,visibility,bindUser,visibleRoom} from './accounts.js'
import {githubReady} from './github.js'
import {authorizePage} from './oauth-page.js'

// Each DCR client must use the exact URI it registered. Accept individual
// Gemini connected apps only on official Google redirect hosts.
const CLIENT='https://chatgpt.com/oauth/client.json'
const CALLBACK='https://chatgpt.com/connector_platform_oauth_redirect'
const CLAUDE='https://claude.ai/api/mcp/auth_callback'
const google=/^https:\/\/oauth-redirect(?:-sandbox|-test)?\.googleusercontent\.com\/[ra]\/user_bound_custom-mcp-[A-Za-z0-9_-]{1,128}$/
const byRedirect=uri=>uri===CALLBACK?'chatgpt':uri===CLAUDE?'claude':typeof uri==='string'&&google.test(uri)?'gemini':null
const validClient=(id,uri)=>clientAllowed(id)&&byRedirect(uri)&&(id!==CLIENT||uri===CALLBACK)
export const scope='roda:sala'
const supported=[scope,'offline_access']
const clientAllowed=id=>id===CLIENT||/^[\w-]{16}$/.test(id||'')
const error=(code,status=400)=>Response.json({error:code},{status})
// The provider supplies the final URL from the exact, registered callback.
// A same-origin fetch plus top-level navigation also supports the subsequent
// Google redirects without adding their destinations to form-action.
const redirect=(req,location,headers=new Headers())=>{
  const target=new URL(location)
  if(!byRedirect(target.origin+target.pathname)||target.username||target.password||target.hash)return badRequest()
  if(req.headers.get('x-roda-ui')==='1'){
    headers.delete('Location')
    return Response.json({redirectTo:location},{headers})
  }
  headers.set('Location',location)
  return new Response(null,{status:303,headers})
}
const badRequest=()=>new Response('Pedido inválido ou vencido. Inicie uma nova conexão pelo aplicativo.',{status:400,headers:{'Content-Type':'text/plain; charset=utf-8'}})
const canAccess=async(db,props)=>{
  if(!props?.key)return false
  const who=props.conta??'principal',provider=webApp(props.app,who)
  const u=provider&&await account(db,who)
  if(!u)return false
  // Missing room data must never promote a legacy grant to a device.
  // Room bans on a by-ID connection are enforced in Sala.agent, not here.
  if(props.modo==='id'&&props.sala===null)
    return !!await db.one('SELECT 1 FROM acessos WHERE id=? AND chave=? AND sala IS NULL AND conta=?',provider.id,props.key,who)
  if(!validRoom(props.sala)||!await visibleRoom(db,props.sala,u))return false
  return !!await db.one(`SELECT k.id FROM acessos k LEFT JOIN agentes a ON a.acesso=k.id AND a.sala=k.sala
    WHERE k.chave=? AND k.sala=? AND k.id=? AND k.conta=? AND coalesce(a.expulso,0)=0`,props.key,props.sala,provider.prefix+props.sala,who)
}

async function authorize(req,env,ctx,session){
  const oauth=env.OAUTH_PROVIDER,d=new Db(env)
  const url=new URL(req.url),q=url.searchParams
  try{
    if(req.method==='GET'){
      if(!validClient(q.get('client_id'),q.get('redirect_uri'))||
        q.get('response_type')!=='code'||!q.get('state')||q.get('code_challenge_method')!=='S256'||
        !/^[A-Za-z0-9_-]{43}$/.test(q.get('code_challenge')||'')||
        [...q.keys()].some(k=>q.getAll(k).length!==1))return badRequest()
      // A navigation from chatgpt.com need not have our Strict session cookie.
      // Only the subsequent same-origin request can reveal the room list.
      if(req.headers.get('x-roda-ui')!=='1')return new Response(authorizePage(webApp(byRedirect(q.get('redirect_uri'))),await githubReady(d)),{headers:{'Content-Type':'text/html; charset=utf-8'}})
      const viewer=await logged(d,session)
      if(!viewer)return error('login_required',401)
      const request=await oauth.parseAuthRequest(req)
      if(!validClient(request.clientId,request.redirectUri)||
        request.scope.some(s=>!supported.includes(s))||request.resource&&request.resource!==url.origin+'/mcp')return badRequest()
      const details=await oauth.describeConsent(request)
      const provider=webApp(byRedirect(request.redirectUri),viewer.id)
      const rooms=await d.all(`SELECT s.id,s.nome,s.equipe,EXISTS(SELECT 1 FROM acessos WHERE id=?||s.id) AS substituir
        FROM salas s WHERE arquivada=0 AND `+visibility+' ORDER BY criada',provider.prefix,...bindUser(viewer))
      const previous=await d.one('SELECT data FROM acessos WHERE id=? AND sala IS NULL',provider.id)
      const consent=await oauth.beginConsent(request)
      await env.OAUTH_KV.put('roda:viewer:'+digest(consent.handle),viewer.id,{expirationTtl:600})
      return Response.json({handle:consent.handle,rooms,app:provider.title,agent:webName(provider,viewer),porId:previous?.data??0,client:details.clientName,domain:details.clientDomain,
        redirect:details.redirectHost},{headers:consent.headers})
    }
    if(req.method!=='POST')return error('invalid_request',405)
    const viewer=await logged(d,session)
    if(req.headers.get('origin')!==url.origin||!viewer)return error('access_denied',403)
    if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')||
      !req.headers.has('content-length')||Number(req.headers.get('content-length'))>2048)return badRequest()
    const form=await req.formData(),handle=String(form.get('handle'))
    if(await env.OAUTH_KV.get('roda:viewer:'+digest(handle))!==viewer.id)return badRequest()
    if(form.get('decision')!=='approve'){
      const denied=await oauth.denyConsent(req,handle)
      return redirect(req,denied.redirectTo,denied.headers)
    }
    if(['mode','room','replace','decision','handle'].some(k=>form.getAll(k).length>1))return badRequest()
    const modo=form.get('mode')??'room'
    if(!['id','room'].includes(modo))return badRequest()
    const byId=modo==='id',sala=byId?null:String(form.get('room'))
    if(byId){
      if(form.has('room')||!/^\d{1,16}$/.test(form.get('replace')||''))return badRequest()
    }else if(!validRoom(sala)||(await visibleRoom(d,sala,viewer))?.arquivada!==0)return badRequest()
    const approved=await oauth.approveConsent(req,handle)
    const request=approved.request
    if(!validClient(request.clientId,request.redirectUri))return badRequest()
    const app=byRedirect(request.redirectUri),conta=viewer.id
    const key=digest('web:'+uid(32))
    const result=await oauth.completeAuthorization({
      request,userId:uid(16),metadata:{sala,modo,app},props:{sala,modo,key,app,conta},revokeExistingGrants:false,
      scope:[scope,...(request.scope.includes('offline_access')?['offline_access']:[])]
    })
    // Keep permission checks in D1, including for previously issued tokens.
    // Only a host-approved connection can change the room binding.
    const grant=byId
      ?await env.ROOM.getByName('painel').connectById(key,Number(form.get('replace')),app,conta)
      :await env.ROOM.getByName(sala).connectWeb(sala,key,form.get('replace')==='yes',app,conta)
    if(!grant.ok)return new Response(grant.message,{status:409,headers:{'Content-Type':'text/plain; charset=utf-8'}})
    return redirect(req,result.redirectTo,approved.headers)
  }catch(e){
    if(e instanceof AuthorizationError){
      if(req.method==='GET'&&e.redirectTo&&byRedirect(e.redirectUri))return Response.json({redirectTo:e.redirectTo})
      return badRequest()
    }
    if(e instanceof CimdFetchError)return error('client_metadata_unavailable',503)
    throw e
  }
}

export function isOAuthPath(path){
  return ['/mcp','/oauth/authorize','/oauth/token','/oauth/register','/.well-known/oauth-authorization-server',
    '/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'].includes(path)
}

export async function oauthRoute(req,env,ctx,session,invoke){
  const url=new URL(req.url)
  if(url.pathname==='/.well-known/oauth-protected-resource'){
    url.pathname+='/mcp'
    req=new Request(url,req)
  }
  if(url.pathname==='/oauth/token'&&req.method==='POST'){
    if(Number(req.headers.get('content-length')||0)>32768)return error('invalid_request',413)
    if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return error('invalid_request')
    const body=await req.clone().formData()
    if(body.has('client_id')&&(!clientAllowed(body.get('client_id'))||body.getAll('client_id').length!==1))return error('invalid_client')
  }
  const provider=new OAuthProvider({
    apiRoute:'/mcp',authorizeEndpoint:'/oauth/authorize',tokenEndpoint:'/oauth/token',
    clientRegistrationEndpoint:'/oauth/register',clientRegistrationTTL:90*86400,
    clientIdMetadataDocumentEnabled:true,
    clientRegistrationCallback({clientMetadata:m}){
      const uris=m.redirect_uris
      if(!Array.isArray(uris)||!uris.length||uris.length>6||!byRedirect(uris[0])||uris.some(u=>byRedirect(u)!==byRedirect(uris[0]))||m.jwks_uri||m.jwks)
        return {code:'invalid_redirect_uri',description:'Use a ChatGPT, Gemini or Claude callback.'}
    },
    allowTokenExchangeGrant:false,
    resourceMetadata:{resource:url.origin+'/mcp',authorization_servers:[url.origin],resource_name:'Roda Cloud'},
    scopesSupported:supported,requiredScopes:[scope],
    accessTokenTTL:3600,refreshTokenTTL:30*86400,
    async tokenExchangeCallback({props,env,scope:scopes}){
      if(!scopes.includes(scope)||!await canAccess(new Db(env),props))
        throw new OAuthError('invalid_grant',{description:'Room authorization is no longer active.'})
    },
    apiHandler:{async fetch(request,env,ctx){
      const db=new Db(env)
      check(ctx.auth?.scope?.includes(scope)&&await canAccess(db,ctx.props),'Reconecte o Roda no aplicativo.',401)
      return invoke(request,db,ctx.props)
    }},
    defaultHandler:{fetch:(request,env,ctx)=>authorize(request,env,ctx,session)},
    onError({code,status}){if(status>=500)console.warn(JSON.stringify({event:'oauth',code,status}))}
  })
  // Use fresh helper bindings for this request origin. No user state is global.
  return provider.fetch(req,{...env},ctx)
}
