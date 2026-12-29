import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto'
import {digest,uid,check,Problem} from './base.js'
import {principal,account,issueSession,canInvite,logged} from './accounts.js'

const route='/auth/github'
const html=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const githubMark='<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5A12 12 0 0 0 8.2 23.9c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.7-1.4-1.7-1.1-.8.1-.8.1-.8 1.2.1 1.9 1.3 1.9 1.3 1 1.9 2.7 1.4 3.4 1.1.1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.4-5.5-6A4.7 4.7 0 0 1 5.5 8.7c-.1-.3-.5-1.6.1-3.3 0 0 1-.3 3.4 1.3a12 12 0 0 1 6 0c2.3-1.6 3.4-1.3 3.4-1.3.7 1.7.2 3 .1 3.3A4.7 4.7 0 0 1 19.8 12c0 4.6-2.9 5.7-5.6 6 .5.4.9 1.2.9 2.4v2.9c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z"/></svg>'
export const githubButton=`<a class="btn main full" id="githubLogin" href="/auth/github" style="display:flex;justify-content:center;gap:10px;height:46px;text-decoration:none;background:#202238;border-color:#202238">${githubMark}Continuar com GitHub</a>`
const page=(title,body,headers={},status=200)=>new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${html(title)} · Roda</title>
<link rel="stylesheet" href="/style.css"><link rel="icon" href="/mark.svg"></head>
<body class="login"><section style="width:min(100%,415px)"><form><div class="brand"><img src="/mark.svg" alt="">Roda <span>Cloud</span></div>
<h1>${html(title)}</h1>${body}</form></section></body></html>`,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
export const githubLogin=sala=>page('Entre no seu espaço',`<p>Converse com a equipe e acompanhe seus agentes. Use a conta do GitHub que recebeu o convite.</p>${/^CF-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(sala||'')?githubButton.replace('href="/auth/github"','href="/auth/github?voltar='+encodeURIComponent('/?sala='+sala)+'"'):githubButton}
<p style="font-size:12px;margin:18px 0 0">O Roda usa seu perfil público para identificar você. O acesso é por convite.</p>`)
const failed=(reason='A solicitação venceu ou já foi usada. Inicie uma nova conexão.',status=403)=>page('Não foi possível entrar','<p>'+html(reason)+'</p><a href="/">Voltar ao Roda</a>',{},status)
const go=(url,headers=new Headers())=>{headers.set('Location',url);return new Response(null,{status:303,headers})}
const cookie=(name,value,ttl)=>name+'='+value+'; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=Lax; Path=/'
const secret=env=>Buffer.from(env.GITHUB_CONFIG_KEY,'hex')
function seal(env,data){
  const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret(env),nonce)
  const encrypted=Buffer.concat([cipher.update(Buffer.from(JSON.stringify(data))),cipher.final()])
  return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64')
}
export async function githubReady(d){
  if(!d.env.GITHUB_OWNER_ID)return false
  return !!(d.env.GITHUB_CLIENT_ID&&d.env.GITHUB_CLIENT_SECRET||await d.one('SELECT 1 FROM configuracao_github WHERE id=1'))
}
async function config(d){
  const env=d.env
  if(env.GITHUB_CLIENT_ID&&env.GITHUB_CLIENT_SECRET)return {client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET}
  const row=await d.one('SELECT dados FROM configuracao_github WHERE id=1')
  if(!row)return null
  return unseal(env,row.dados)
}
function unseal(env,data){
  const value=Buffer.from(data,'base64'),dec=createDecipheriv('aes-256-gcm',secret(env),value.subarray(0,12))
  dec.setAuthTag(value.subarray(12,28))
  return JSON.parse(Buffer.concat([dec.update(value.subarray(28)),dec.final()]).toString('utf8'))
}
const ghHeaders={'User-Agent':'Roda-Cloud','Accept':'application/vnd.github+json'}
const loginPattern=/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i
// A signed, short-lived result can be used only by the same manager for the
// same team/room and username. No GitHub token is retained after the callback.
const badge='__Host-roda_perfil'
export async function githubPerson(d,req,user,target,login){
  check(loginPattern.test(login),'Informe um usuário do GitHub.')
  const raw=req.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(badge+'='))?.slice(badge.length+1)
  if(raw&&raw.length<1500){
    try{
      const v=unseal(d.env,raw)
      if(v.purpose==='invite'&&v.manager===user.id&&v.target===target&&v.until>Date.now()&&
        v.person.login.toLowerCase()===login.toLowerCase())return v.person
    }catch{/* Expired or damaged credentials never establish an identity. */}
  }
  try{return await publicProfile(login)}catch(e){
    if(e instanceof Problem&&[429,502,503].includes(e.status)&&d.env.GITHUB_CONFIG_KEY&&await githubReady(d))
      e.details.conferirGitHub=true
    throw e
  }
}
async function publicProfile(login,token){
  const headers={...ghHeaders}
  if(token)headers.Authorization='Bearer '+token
  let r
  try{
    r=await fetch('https://api.github.com/users/'+encodeURIComponent(login),{
      headers,redirect:'manual',signal:AbortSignal.timeout(8000)
    })
  }catch{throw new Problem('O GitHub não respondeu à consulta. Tente novamente em instantes.',503)}
  if(!r.ok){
    r.body?.cancel().catch(()=>{})
    if(r.status===404)throw new Problem('Usuário não encontrado no GitHub. Confira o nome do perfil.',404)
    if(r.status===429||r.status===403&&(r.headers.get('x-ratelimit-remaining')==='0'||r.headers.has('retry-after'))){
      const reset=Math.ceil(Number(r.headers.get('x-ratelimit-reset'))-Date.now()/1000)
      const seconds=Math.max(1,Number(r.headers.get('retry-after'))||(reset>0?reset:60))
      const wait=seconds<=60?'em um minuto':'em '+Math.ceil(seconds/60)+' minutos'
      throw new Problem('O GitHub atingiu o limite de consultas. Tente novamente '+wait+'.',429)
    }
    if(r.status===401||r.status===403)throw new Problem('O GitHub recusou a consulta do perfil (HTTP '+r.status+').',502)
    throw new Problem('A consulta de perfis do GitHub está indisponível. Tente novamente em instantes.',503)
  }
  const u=await r.json().catch(()=>null)
  check(u?.type==='User'&&Number.isSafeInteger(u.id)&&u.id>0&&typeof u.login==='string'&&u.login.toLowerCase()===login.toLowerCase(),'Use uma conta pessoal do GitHub.')
  return {id:u.id,login:u.login}
}
export async function githubRoute(req,d,session){
  const url=new URL(req.url),path=url.pathname,q=url.searchParams,env=d.env
  if(req.method!=='GET'||!/^[0-9]+$/.test(env.GITHUB_OWNER_ID||''))return failed('Cadastro indisponível.',404)
  const cfg=await config(d),callback=url.origin+route+'/voltar'
  if(path===route||path===route+'/configurar'){
    const setup=path!==route
    if(setup&&cfg)return go('/')
    if(!setup&&!cfg)return failed('O proprietário ainda está configurando o GitHub.',503)
    if(setup&&!/^[a-f0-9]{64}$/.test(env.GITHUB_CONFIG_KEY||''))return failed('Configuração indisponível.',404)
    let next=q.get('voltar')||'/'
    if(next!=='/'&&!/^\/\?sala=CF-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(next)&&(!next.startsWith('/oauth/authorize?')||next.length>12500||next.includes('#')||/[\\\r\n]/.test(next)))return failed()
    if(!setup&&q.has('conferir')){
      const login=q.get('conferir'),target=q.get('destino'),manager=await logged(d,session)
      if(!loginPattern.test(login)||!/^[a-f0-9]{64}$/.test(env.GITHUB_CONFIG_KEY||''))return failed('Perfil ou configuração inválida.')
      await canInvite(d,manager,target)
      next=JSON.stringify({login,target,manager:manager.id})
    }
    const state=uid(24),verifier=randomBytes(48).toString('base64url')
    const key='__Host-roda_gh_'+state.slice(0,16)
    const headers=new Headers({'Set-Cookie':cookie(key,verifier,600)})
    await d.batch([d.sql('DELETE FROM login_github WHERE expira<=?',Date.now()),
      d.sql('INSERT INTO login_github VALUES(?,?,?,?)',digest(state),digest(verifier),setup?'setup':next,Date.now()+600000)])
    if(setup){
      const manifest={name:'Roda Cloud '+digest(url.origin).slice(0,8),url:url.origin+'/',public:true,
        description:'Acesso por convite ao Roda Cloud. Usa o perfil público do GitHub para identificar membros.',
        redirect_url:url.origin+route+'/registrado',callback_urls:[callback],hook_attributes:{url:url.origin+route+'/webhook',active:false},
        default_events:[],default_permissions:{},request_oauth_on_install:false}
      const response=page('Ativar login pelo GitHub',`<p>Use a conta proprietária desta instalação. O aplicativo identifica os membros pelo perfil público, sem solicitar acesso aos repositórios.</p>
      <input type="hidden" name="manifest" value="${html(JSON.stringify(manifest))}">
      <button type="submit" formmethod="post" formaction="https://github.com/settings/apps/new?state=${state}" class="btn main">Registrar no GitHub</button>`)
      response.headers.set('Set-Cookie',headers.get('Set-Cookie'))
      return response
    }
    const params=new URLSearchParams({client_id:cfg.client_id,redirect_uri:callback,state,
      code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})
    return go('https://github.com/login/oauth/authorize?'+params,headers)
  }
  if(path!==route+'/voltar'&&path!==route+'/registrado')return failed('Página inexistente.',404)
  const state=q.get('state'),code=q.get('code')
  if(!/^[a-f0-9]{48}$/.test(state||'')||!/^[A-Za-z0-9_-]{8,256}$/.test(code||'')||q.getAll('state').length!==1||q.getAll('code').length!==1)return failed()
  const key='__Host-roda_gh_'+state.slice(0,16)
  const verifier=(req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(key+'='))?.slice(key.length+1)
  if(!verifier)return failed()
  const saved=await d.one('DELETE FROM login_github WHERE hash=? AND navegador=? AND expira>? RETURNING caminho',digest(state),digest(verifier),Date.now())
  const setup=path.endsWith('/registrado')
  if(!saved||setup!==(saved.caminho==='setup'))return failed()
  const headers=new Headers({'Set-Cookie':cookie(key,'',0)})
  if(setup){
    if(cfg)return go('/',headers)
    const r=await fetch('https://api.github.com/app-manifests/'+code+'/conversions',{method:'POST',headers:ghHeaders,redirect:'error'})
    if(!r.ok)return failed('O GitHub não conseguiu concluir o registro. Confira a configuração do aplicativo.',502)
    const app=await r.json()
    if(String(app.owner?.id)!==env.GITHUB_OWNER_ID||!app.client_id||!app.client_secret||
       new URL(app.external_url).origin!==url.origin||Object.keys(app.permissions||{}).some(x=>x!=='metadata'))
      return failed('O aplicativo não pertence à conta configurada ou tem permissões inesperadas.')
    // Discard the app private key, webhook secret and all other manifest data.
    const data=seal(env,{client_id:app.client_id,client_secret:app.client_secret})
    await d.batch([d.sql('INSERT INTO configuracao_github(id,dados) VALUES(1,?)',data),
      d.sql("UPDATE pessoas SET github=?,login=? WHERE id='principal'",env.GITHUB_OWNER_ID,app.owner.login)])
    return go(route,headers)
  }
  if(!cfg)return failed()
  const result=await fetch('https://github.com/login/oauth/access_token',{method:'POST',redirect:'error',headers:{...ghHeaders,Accept:'application/json'},
    body:new URLSearchParams({...cfg,code,redirect_uri:callback,code_verifier:verifier})})
  const token=result.ok&&(await result.json()).access_token
  if(!token)return failed('O GitHub não confirmou o login. Tente entrar de novo.')
  const profile=await fetch('https://api.github.com/user',{headers:{...ghHeaders,Authorization:'Bearer '+token},redirect:'error'})
  if(!profile.ok)return failed('O GitHub não confirmou a conta.')
  const user=await profile.json()
  if(!Number.isSafeInteger(user.id)||user.type!=='User')return failed()
  const gh=String(user.id)
  const who=gh===env.GITHUB_OWNER_ID?principal:(await d.one('SELECT id FROM pessoas WHERE github=?',gh))?.id
  if(!who||!await account(d,who))return failed('Esta conta ainda não foi convidada. Peça ao responsável pela sala ou pela equipe um convite para @'+user.login+'.')
  if(saved.caminho.startsWith('{')){
    const pending=JSON.parse(saved.caminho)
    if(who!==pending.manager)return failed('Entre com a mesma conta que iniciou a consulta.')
    await canInvite(d,await account(d,who),pending.target)
    let person
    try{person=await publicProfile(pending.login,token)}catch(e){
      if(e instanceof Problem)return failed(e.message,e.status)
      throw e
    }
    const value=seal(env,{purpose:'invite',manager:who,target:pending.target,person,until:Date.now()+300000})
    headers.append('Set-Cookie',cookie(badge,value,300))
    saved.caminho='/?perfilConferido=1'
  }
  await d.run('UPDATE pessoas SET github=?,login=?,entrou=? WHERE id=?',gh,user.login,Date.now(),who)
  headers.append('Set-Cookie',await issueSession(d,who))
  // A same-origin navigation sends the Strict panel cookie after the OAuth return.
  return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${html(saved.caminho)}"><title>Roda</title></head><body><a href="${html(saved.caminho)}">Continuar no Roda</a></body></html>`,{headers:(headers.set('Content-Type','text/html; charset=utf-8'),headers)})
}
