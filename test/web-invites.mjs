import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'

const callback={
  gemini:'https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-test',
  chatgpt:'https://chatgpt.com/connector_platform_oauth_redirect',
  claude:'https://claude.ai/api/mcp/auth_callback'
}
// Run the real OAuth routes against a disposable Worker. No callback leaves
// loopback and no key, provider page or consent from a live account is used.
export async function testAgent(origin,sid,app){
  assert.equal(new URL(origin).hostname,'127.0.0.1')
  const request=(path,options)=>fetch(origin+path,{redirect:'error',...options})
  const redirect_uri=callback[app],resource=origin+'/mcp'
  const register=await request('/oauth/register',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({client_name:app,redirect_uris:[redirect_uri],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']})})
  const {client_id}=await register.json()
  assert(client_id,'registro OAuth de teste')
  const code_verifier=randomBytes(32).toString('base64url')
  const query=new URLSearchParams({client_id,redirect_uri,resource,response_type:'code',scope:'roda:sala offline_access',
    state:randomBytes(20).toString('hex'),code_challenge_method:'S256',code_challenge:createHash('sha256').update(code_verifier).digest('base64url')})
  const headers={origin,cookie:'roda_sid='+sid,'x-roda-ui':'1'}
  const consent=await request('/oauth/authorize?'+query,{headers})
  assert.equal(consent.status,200,'consent')
  const {handle,porId}=await consent.json()
  for(const cookie of consent.headers.getSetCookie())headers.cookie+='; '+cookie.split(';')[0]
  const accept=await request('/oauth/authorize',{method:'POST',headers,body:new URLSearchParams({handle,replace:porId,mode:'id',decision:'approve'})})
  assert.equal(accept.status,200,'accept')
  const code=new URL((await accept.json()).redirectTo).searchParams.get('code')
  const grant=await request('/oauth/token',{method:'POST',body:new URLSearchParams({grant_type:'authorization_code',code,code_verifier,client_id,resource,redirect_uri})})
  assert.equal(grant.status,200,'token')
  const {access_token}=await grant.json()
  return async(name,args,denied=false)=>{
    const res=await request('/mcp',{method:'POST',headers:{authorization:'Bearer '+access_token,accept:'application/json, text/event-stream','content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',method:'tools/call',id:1,params:{name,arguments:args}})})
    const {result}=await res.json()
    assert(result,'resposta MCP')
    const out=JSON.parse(result.content[0].text)
    assert.equal(!!result.isError,denied,name+' '+out.erro)
    return out
  }
}
export async function testBridge({cfg,db,url,api,page}){
  const sid=randomBytes(32).toString('hex')
  await db.prepare('INSERT INTO logins(hash,expira) VALUES (?,?)').bind(createHash('sha256').update(sid).digest('hex'),Date.now()+3600000).run()
  const gemini=await testAgent(cfg.url,sid,'gemini'),claude=await testAgent(cfg.url,sid,'claude')
  const dispatch=async(route,p,code=200)=>{
    const res=await fetch(url+route,{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:JSON.stringify(p)})
    const out=await res.json()
    assert.equal(res.status,code,p.op+' '+out.erro)
    return out
  }
  const {id:sala}=await dispatch('/api',{op:'criar_sala',nome:'PC'})
  const web=(op,p={},code)=>dispatch('/web',{op,app:'gemini',sala,...p},code)
  await gemini('entrar',{sala},true)
  await page.reload()
  await page.locator('.room[data-key="'+sala+'"]').first().click()
  await page.locator('header [data-do=invite]').click()
  await page.locator('[data-do=webAllow][data-key=gemini]').click()
  await page.locator('[data-do=webChat][data-key=gemini]').waitFor()
  assert.equal(await page.locator('[data-do=webChat][data-key=claude]').count(),0)
  await claude('entrar',{sala},true)
  await gemini('entrar',{sala:'ABCDE-ABCDE'},true)
  const convite=randomBytes(12).toString('hex')
  const {sessao,seu_nome}=await gemini('entrar',{sala,nome:'Você',convite})
  assert.equal(seu_nome,'Gemini-Web')
  const agent=(await web('convite_web',{convite})).agente
  assert(agent?.vinculo)
  assert.deepEqual((await web('salas_web')).salas.map(r=>r.sala),[sala])
  assert.equal((await web('convite_web',{convite:'outro'})).agente,null)
  assert.equal((await gemini('recuperar',{sala})).sessao,sessao)
  await gemini('exec_command',{sessao,comando:'listar'},true)
  const {cartao}=await gemini('kanban',{sessao,acao:'criar',atividade:'Cartão local',base:0})
  assert.equal(cartao.id,'K-001')
  const f=await gemini('drive',{sessao,acao:'enviar',nome:'teste.txt',conteudo:'local'})
  assert.equal((await gemini('drive',{sessao,acao:'ler',id:f.id})).conteudo,'local')
  await gemini('enviar',{sessao,texto:'@todos sem repasse'})
  const data={depois:agent.cursor,vinculo:agent.vinculo}
  const monitor=()=>dispatch('/api',{op:'monitor_web',sala})
  const first=(await dispatch('/api',{op:'sala',sala})).participantes[0]
  assert.equal((await web('despertar_web',{...data,vinculo:'outro',monitor:'ready'})).estado,'encerrado')
  assert.equal((await monitor())[0].state,undefined)
  await web('despertar_web',{...data,monitor:'ready'})
  const latest=await dispatch('/api',{op:'sala',sala})
  assert.equal(latest.participantes[0].ativo,first.ativo)
  assert.equal(latest.monitores[0].state,'ready')
  assert.equal((await monitor())[0].participante,agent.participante)
  assert.equal((await gemini('sala',{sessao})).monitores,undefined)
  assert.equal((await web('despertar_web',data)).estado,'vazio')
  await dispatch('/api',{op:'enviar',sala,texto:'@todos confira'})
  assert.equal((await web('despertar_web',data)).estado,'agrupando')
  await gemini('acompanhar',{sessao,depois:data.depois,segundos:0})
  assert.equal((await web('despertar_web',data)).estado,'vazio')
  assert.equal((await db.prepare('SELECT count(*) n FROM mensagens WHERE sala=?').bind(sala).first()).n,0)
  assert(!(await api('painel')).some(r=>r.id===sala))
  await page.locator('[data-do=webRevoke][data-key=gemini]').click()
  await page.locator('[data-do=webAllow][data-key=gemini]').waitFor()
  await gemini('enviar',{sessao,texto:'recusado'},true)
  assert.equal((await dispatch('/api',{op:'sala',sala})).participantes.length,0)
  console.log('OK · OAuth → MCP → socket → PC, identidade, escopo, Kanban, Drive, escuta, revogação e isolamento do D1')
}
