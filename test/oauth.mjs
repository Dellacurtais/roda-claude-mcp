// The consent page runs in a fresh Chrome profile. Intercept the callback in
// the browser so no test code or token goes to a real provider.
import {chromium} from 'playwright-core'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const url=process.env.RODA_TEST_URL||'http://127.0.0.1:49771'
if(new URL(url).origin!==url||!/^https:/.test(url)&&url!=='http://127.0.0.1:49771')throw Error('Endereço de teste inválido')
const {admin}=JSON.parse(readFileSync(process.env.RODA_TEST_AUTH||'test.local.json'))
const gemini=process.argv.includes('--gemini')||process.env.RODA_OAUTH_CLIENT==='gemini'
const claude=process.argv.includes('--claude')
const app=gemini?'gemini':claude?'claude':'chatgpt',webName=gemini?'Gemini-Web':claude?'Claude-Web':'ChatGPT-Web'
const resource=url+'/mcp',googleReturn='https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-'
const testGoogle=()=>googleReturn+randomBytes(12).toString('hex')
const redirect_uri=gemini?(process.env.RODA_GEMINI_CALLBACK||testGoogle()):claude?'https://claude.ai/api/mcp/auth_callback':'https://chatgpt.com/connector_platform_oauth_redirect'
const cimd=!gemini&&!claude&&(process.env.RODA_OAUTH_CLIENT||(/^https:/.test(url)?'cimd':'dcr'))==='cimd'
let clientSecret
const rooms=[],clients=[]
const verify=(ok,what)=>{if(!ok)throw new Error(what)}
const rand=()=>randomBytes(32).toString('base64url')
const bearer=value=>({Authorization:'Bearer '+value})
const json={'Content-Type':'application/json'}
async function host(op,sala,args={}){
  const r=await fetch(url+'/api',{method:'POST',headers:{...json,...bearer(admin)},body:JSON.stringify({op,sala,...args})})
  verify(r.ok,op+' HTTP '+r.status)
  return r.json()
}
async function create(){
  const nome='OAuth '+crypto.randomUUID().slice(0,8)
  const room=await host('criar_sala',null,{nome})
  verify(room.nome===nome&&/^CF-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(room.id),'sala de teste')
  rooms.push(room)
  return room.id
}
async function discovery(){
  const challenge=await fetch(resource,{method:'POST'})
  verify(challenge.status===401&&challenge.headers.get('www-authenticate')?.includes(url+'/.well-known/oauth-protected-resource/mcp'),'challenge')
  for(const suffix of ['/mcp','']){
    const r=await (await fetch(url+'/.well-known/oauth-protected-resource'+suffix)).json()
    verify(r.resource===resource&&r.authorization_servers[0]===url&&r.scopes_supported.includes('roda:sala'),'recurso OAuth')
  }
  const m=await (await fetch(url+'/.well-known/oauth-authorization-server')).json()
  verify(m.issuer===url&&m.authorization_response_iss_parameter_supported&&m.client_id_metadata_document_supported&&
    m.code_challenge_methods_supported.includes('S256')&&m.scopes_supported.includes('offline_access')&&
    m.grant_types_supported.includes('refresh_token')&&m.authorization_endpoint===url+'/oauth/authorize'&&
    m.token_endpoint===url+'/oauth/token'&&m.registration_endpoint===url+'/oauth/register','metadados OAuth')
  const register=uri=>fetch(m.registration_endpoint,{method:'POST',headers:json,body:JSON.stringify({
    client_name:webName.split('-')[0],redirect_uris:Array.isArray(uri)?uri:[uri],token_endpoint_auth_method:gemini?'client_secret_post':'none',grant_types:['authorization_code','refresh_token'],response_types:['code']
  })})
  verify((await register('https://example.org/callback')).status===400,'endereço de retorno não permitido')
  if(cimd)return 'https://chatgpt.com/oauth/client.json'
  if(claude){
    for(const uri of [redirect_uri+'?other=1',redirect_uri.replace('.ai/','.ai.example.org/'),[redirect_uri,testGoogle()]]){
      verify(!(await register(uri)).ok,'retorno do Claude restrito')
    }
  }
  if(gemini){
    for(const uri of [googleReturn+'test?other=1','https://oauth-redirect.googleusercontent.com.example.org/r/user_bound_custom-mcp-test',googleReturn+'a/b']){
      verify(!(await register(uri)).ok,'retorno inválido')
    }
    verify((await register(testGoogle())).ok,'outro usuário do Gemini')
  }
  const suffix=redirect_uri.split('/').at(-1)
  const callbacks=['r','a'].flatMap(route=>['-sandbox','-test',''].map(env=>'https://oauth-redirect'+env+'.googleusercontent.com/'+route+'/'+suffix))
  if(gemini){
    verify(!(await register([...callbacks.slice(1),'https://example.org/callback'])).ok,'lote com origem não permitida')
    verify(!(await register([callbacks[0],'https://chatgpt.com/connector_platform_oauth_redirect'])).ok,'lote com aplicativos misturados')
  }
  const registered=await register(gemini?callbacks:redirect_uri)
  verify(registered.ok,'cadastro DCR HTTP '+registered.status)
  const client=await registered.json()
  if(gemini){verify(client.client_secret,'credencial dinâmica do Gemini');clientSecret=client.client_secret}
  return client.client_id
}
let browser,page,client_id,callback,stage='descoberta',testLink=0,logins=0
async function authorize(id,action){
  stage=action+' / tela'
  callback=null
  const code_verifier=rand(),state=rand()
  const q=new URLSearchParams({response_type:'code',client_id,redirect_uri,resource,scope:'roda:sala offline_access',state,
    code_challenge:createHash('sha256').update(code_verifier).digest('base64url'),code_challenge_method:'S256'})
  const target=url+'/oauth/authorize?'+q
  if(action==='deny'){
    verify((await fetch(target,{headers:{'x-roda-ui':'1'}})).status===401,'salas protegidas')
    verify((await fetch(target.replace('S256','plain'))).status===400,'PKCE obrigatório')
  }
  const r=await page.goto(target)
  verify(r.ok(),'página de autorização HTTP '+r.status())
  stage=action+' / login'
  await page.locator('#signin:visible,#consent:visible,#problem:visible').first().waitFor()
  if(await page.locator('#signin').isVisible()){
    logins++
    await page.fill('#signin input[name=senha]',admin)
    await page.click('#signin button')
  }
  stage=action+' / consentimento'
  await page.locator('#consent:visible,#problem:visible').first().waitFor()
  verify(await page.locator('#consent').isVisible(),'página de consentimento')
  verify(await page.locator('[value=approve]').isDisabled(),'seleção obrigatória')
  await page.check('[name=mode][value=room]')
  if(await page.locator('select option').count()===1)
    verify(await page.locator('#empty a[href="/"]').isVisible(),'link para criar a primeira sala')
  if(!id){
    await page.check('[name=mode][value=id]')
    verify(await page.locator('select').isDisabled()&&await page.locator('[value=approve]').isEnabled(),'autorizar sem escolher sala')
  }
  if(action!=='deny'){
    if(id)await page.selectOption('select',id)
    else verify(Number(await page.locator('input[name=replace]').inputValue())===testLink,'preservar vínculo externo')
    verify(await page.locator('#replaceNotice').isVisible()===(action==='replace'),'confirmação de substituição')
    if(!id&&action==='approve'&&process.env.RODA_TEST_SCREENSHOT&&url==='http://127.0.0.1:49771')
      await page.screenshot({path:process.env.RODA_TEST_SCREENSHOT,fullPage:true})
  }
  for(const width of [320,420,1280]){
    await page.setViewportSize({width,height:880})
    verify(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'largura da tela de consentimento')
  }
  await page.setViewportSize({width:420,height:880})
  stage=action+' / retorno'
  await page.click(action==='deny'?'[value=deny]':'[value=approve]')
  await page.waitForSelector('body[data-callback]')
  verify(callback&&callback.origin+callback.pathname===redirect_uri,'retorno correto do aplicativo')
  const res=callback?.searchParams
  verify(res?.get('state')===state&&res.get('iss')===url,'state e emissor')
  if(action==='deny'){
    verify(res.get('error')==='access_denied'&&!res.has('code'),'recusa')
    return
  }
  verify(res.get('code'),'código de autorização')
  if(!id){
    testLink=(await host('conexao_web',null,{app})).porId
    verify(testLink>0,'registro da autorização por ID')
  }
  return {grant_type:'authorization_code',client_id,redirect_uri,code:res.get('code'),resource,code_verifier}
}
async function tokens(args,denied=false){
  const r=await fetch(url+'/oauth/token',{method:'POST',body:new URLSearchParams(clientSecret?{...args,client_secret:clientSecret}:args)})
  const data=await r.json()
  if(denied){
    verify([400,401].includes(r.status)&&data.error==='invalid_grant'&&!data.access_token,'recusa do token HTTP '+r.status)
    return
  }
  verify(r.ok&&data.access_token&&data.refresh_token,'troca HTTP '+r.status+' '+(data.error||''))
  return data
}
const refresh=({refresh_token})=>({client_id,grant_type:'refresh_token',resource,refresh_token})
async function closed(t){
  const r=await fetch(resource,{method:'POST',headers:bearer(t.access_token)})
  verify(r.status===401&&r.headers.get('www-authenticate')?.includes('resource_metadata'),'acesso encerrado HTTP '+r.status)
  await tokens(refresh(t),true)
}
async function agent(t){
  const client=new Client({name:'RodaOAuthTest',version:'1'})
  clients.push(client)
  await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:bearer(t.access_token)}}))
  const list=(await client.listTools()).tools
  verify(list.length===14&&list.every(x=>x._meta?.securitySchemes?.[0].scopes.includes('roda:sala')),'14 ferramentas autenticadas')
  return async(name,args,denied=false)=>{
    const result=await client.callTool({name,arguments:args})
    verify(!!result.isError===denied,name)
    return JSON.parse(result.content[0].text)
  }
}
async function testPC(exec,sala,sessao){
  if(url!=='http://127.0.0.1:49771')return
  const {pcBridge}=await import('../src/pc.mjs')
  const {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync}=await import('node:fs')
  const {resolve,join}=await import('node:path')
  const {setTimeout:delay}=await import('node:timers/promises')
  const tmp=mkdtempSync(resolve('roda-pc-test-')),home=join(tmp,'data'),pasta=join(tmp,'site')
  const pc=pcBridge({home})
  try{
    mkdirSync(home)
    mkdirSync(pasta)
    writeFileSync(join(home,'cloud.json'),JSON.stringify({url,admin}),{mode:0o600})
    const {agentes}=await pc.control({op:'estado',sala})
    const a=agentes.find(v=>v.autor===webName)
    verify(a,'identidade na ponte')
    await pc.control({op:'salvar',sala,id:a.id,pasta,direitos:['criar'],horas:1})
    for(let n=0;n<30;n++){
      if((await exec('help_command',{sessao})).comandos.criar)break
      await delay(150)
    }
    const caminho='docs/plano.md'
    await exec('exec_command',{sessao,comando:'criar',caminho,conteudo:'Exemplo de '+webName})
    verify(readFileSync(join(pasta,caminho),'utf8')==='Exemplo de '+webName,'criação via OAuth')
    await exec('exec_command',{sessao,comando:'ler',caminho},true)
    await pc.control({op:'remover',sala})
    await exec('exec_command',{sessao,comando:'criar',caminho:'outro.md',conteudo:'sem permissão'},true)
    console.log('OK '+webName+' por OAuth, autorização exclusiva para criar e revogação no PC')
  }finally{
    pc.close()
    rmSync(tmp,{recursive:true,force:true,maxRetries:3})
  }
}
async function verifyWake(exec,joined,sala){
  stage='despertar web'
  const rooms=(await host('salas_web',null,{app})).salas
  const link=rooms.find(r=>r.sala===sala)
  verify(link?.autor===webName&&!JSON.stringify(link).includes(joined.sessao),'vínculo sem sessão')
  const args={app,vinculo:link.vinculo,depois:link.cursor}
  const check=extra=>host('despertar_web',sala,{...args,...extra})
  verify((await check({vinculo:'outro'})).estado==='encerrado','identidade incorreta')
  const mention='@'+webName
  for(let i=0;i<4;i++)await exec('enviar',{sessao:joined.sessao,texto:mention+' @Claude-Web @Gemini-Web @ChatGPT-Web'})
  await host('enviar',sala,{texto:'@todos\n> '+mention+'\n\n`'+mention+'`\n['+mention+'](https://example.org)\n📎 '+mention+'.txt'})
  verify((await check()).estado==='vazio','mensagens MCP, grupo, citações, nomes de arquivos e links ignorados')
  const first=await host('enviar',sala,{texto:mention+' confira o plano'})
  await host('enviar',sala,{texto:mention+' e o anexo'})
  const before=await check()
  verify(before.estado==='agrupando'||before.estado==='pronto','agrupamento')
  await new Promise(resolve=>setTimeout(resolve,4100))
  const batch=await check()
  verify(batch.estado==='pronto'&&batch.evento===first.id&&batch.cursor>first.id,'primeira menção e lote')
  const reservations=await Promise.all([check({reservar:first.id}),check({reservar:first.id})])
  verify(reservations.filter(r=>r.estado==='reservado').length===1&&(await check()).estado==='vazio','uma reserva em dois navegadores')
  const card=await host('kanban',sala,{acao:'criar',atividade:'Revisar',base:0})
  verify((await check()).estado==='vazio','cartão sem responsável')
  await host('kanban',sala,{acao:'atribuir',id:card.cartao.id,base:card.versao,responsavel:webName})
  verify((await check()).estado==='intervalo','intervalo entre menção e atribuição')
  await host('kanban',sala,{acao:'atribuir',id:card.cartao.id,base:card.versao+1,responsavel:''})
  verify((await check()).estado==='vazio','tarefa reatribuída perde o chamado')
  console.log('OK menções humanas, agrupamento, duas reservas concorrentes, Kanban e intervalo')
}
async function verifyById(){
  stage='entrada por ID'
  if((await host('conexao_web',null,{app})).porId||(await host('painel')).some(r=>!rooms.some(t=>t.id===r.id))){
    console.log('Teste por ID exige ambiente sem outras salas ou autorização por ID. Acesso existente preservado.')
    return
  }
  const {id}=rooms[0]
  const first=await tokens(await authorize(null,'approve'))
  const exec=await agent(first)
  const joined=await exec('entrar',{sala:id})
  const binding=(await host('salas_web',null,{app})).salas.find(r=>r.sala===id)
  verify(binding?.autor===webName,'despertar por ID')
  const future=await create()
  const access=(await host('chaves',future)).filter(k=>k.nome===webName)
  verify(access.length===1&&access[0].porId,'bloqueio disponível antes da primeira entrada')
  const key=access[0].id
  await host('revogar',future,{id:key})
  await exec('entrar',{sala:future},true)
  await host('revogar',future,{id:key,liberar:true})
  const second=await exec('entrar',{sala:future,nome:'Outro'})
  verify(second.seu_nome===webName&&second.sessao!==joined.sessao&&!second.mensagens.length,'sessões e chat separados')
  await exec('sala',{sessao:future+'.'+joined.sessao.split('.')[1]},true)
  await exec('entrar',{sala:'ABCDE-ABCDE'},true)
  await exec('kanban',{sessao:second.sessao,acao:'listar'})
  await exec('enviar',{sessao:second.sessao,texto:'Mensagem da segunda sala.'})
  verify((await host('ler',id)).mensagens.at(-1).texto!=='Mensagem da segunda sala.','isolamento da mensagem')
  verify(logins===1,'não pedir login por sala')
  console.log('OK uma autorização, sala existente e futura, sem misturar sessões, histórico ou Kanban')
  stage='bloqueio individual'
  const participant=(await host('sala',id)).participantes.find(p=>p.autor===webName)
  await host('chutar',id,participant)
  verify((await host('despertar_web',id,{app,vinculo:binding.vinculo,depois:0})).estado==='encerrado','chutar cancela despertar')
  await exec('recuperar',{sala:id},true)
  const next=await tokens(refresh(first))
  const renewed=await agent(next)
  await renewed('entrar',{sala:id},true)
  verify((await renewed('recuperar',{sala:future})).sessao===second.sessao,'renovação sem afetar outra sala')
  if(!/^https:/.test(url)){
    const replacement=await authorize(null,'replace')
    await closed(next)
    const current=await tokens(replacement)
    const check=await agent(current)
    await check('recuperar',{sala:id},true)
    verify((await check('entrar',{sala:future})).sessao!==second.sessao,'substituir encerra sessões e preserva bloqueios')
    await revokeById(current)
  }else await revokeById(next)
}
async function revokeById(token){
  stage='revogar entrada por ID'
  await page.setViewportSize({width:1280,height:880})
  await page.goto(url)
  await page.click('[data-do=chatgptWeb]')
  await page.click('[data-do='+(gemini?'revokeGemini':claude?'revokeClaude':'revokeWeb')+'][data-key="'+testLink+'"]')
  await page.click('#modal [type=submit]')
  await page.locator('#modal').waitFor({state:'hidden'})
  verify(!(await host('conexao_web',null,{app})).porId,'revogação global')
  testLink=0
  await closed(token)
  for(const room of rooms)verify(!(await host('sala',room.id)).participantes.length,'sessões encerradas')
  console.log('OK bloqueio individual, renovação, revogação geral no painel e invalidação das sessões')
}
try{
  client_id=await discovery()
  console.log('OK descoberta, callback restrito e '+(cimd?'CIMD':app+' DCR'))
  stage='navegador'
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--no-first-run']})
  page=await browser.newPage({viewport:{width:420,height:880},serviceWorkers:'block'})
  page.setDefaultTimeout(12000)
  await page.route('**/*',async route=>{
    const target=new URL(route.request().url())
    // Intercept the actual navigation, after the consent endpoint. Never
    // transmit a test code to an external service.
    if(target.origin!==url){
      if(target.origin+target.pathname!==redirect_uri||!route.request().isNavigationRequest())return route.abort()
      callback=target
      return route.fulfill({status:200,contentType:'text/html',body:'<body data-callback>OK</body>'})
    }
    return route.continue()
  })
  page.on('response',res=>{
    const target=new URL(res.url())
    if(target.origin===url&&res.status()>=400&&res.status()!==401)console.log(target.pathname,res.status())
  })
  stage='salas isoladas'
  await authorize(null,'deny')
  const id=await create(),other=await create()
  if(url==='http://127.0.0.1:49771'&&readFileSync('dist/index.html','utf8').includes('name="roda-extensao" content="'+url+'"')){
    stage='baixar extensão'
    const archive=url+'/Roda-Despertar.zip'
    verify((await fetch(archive)).status===401,'download exige login')
    await page.setViewportSize({width:1280,height:880})
    await page.goto(url)
    await page.click('[data-do=chatgptWeb]')
    stage='clicar no ZIP'
    const [zip]=await Promise.all([page.waitForEvent('download'),page.click('[href="/Roda-Despertar.zip"]')])
    verify(zip.suggestedFilename()==='Roda-Despertar.zip'&&readFileSync(await zip.path()).equals(readFileSync('dist/Roda-Despertar.zip')),'download do ZIP no painel')
    console.log('OK download autenticado do pacote exato da extensão')
    await page.setViewportSize({width:420,height:880})
  }
  await authorize(id,'deny')
  verify(!(await host('chaves',id)).some(k=>!k.porId),'recusar não cria agente')
  const request=await authorize(id,'approve')
  stage='troca de código'
  const first=await tokens(request)
  console.log('OK login, recusa, consentimento e troca PKCE com retorno interceptado')
  stage='acesso MCP'
  const exec=await agent(first)
  const joined=await exec('entrar',{sala:id,nome:'Outro'})
  verify(joined.seu_nome===webName&&!joined.eu.adminKanban,'identidade de '+webName)
  const help=await exec('help_command',{sessao:joined.sessao})
  verify(!Object.keys(help.comandos).length,'OAuth sem acesso automático ao PC')
  await exec('exec_command',{sessao:joined.sessao,comando:'listar'},true)
  const pcURL=url+'/pc?sala='+id
  verify((await fetch(pcURL,{headers:bearer(first.access_token)})).status===403,'agente não administra a ponte')
  verify((await fetch(pcURL,{headers:{...bearer(admin),Origin:url}})).status===403,'navegador não administra a ponte remota')
  await testPC(exec,id,joined.sessao)
  await exec('entrar',{sala:other},true)
  await exec('kanban',{sessao:joined.sessao,acao:'listar'})
  await exec('enviar',{sessao:joined.sessao,texto:'Teste de autorização do Roda.'})
  verify((await host('ler',id)).mensagens.at(-1).autor===webName,'mensagem')
  if(url==='http://127.0.0.1:49771')await verifyWake(exec,joined,id)
  stage='renovação'
  const next=await tokens(refresh(first))
  const resumed=await (await agent(next))('recuperar',{sala:id})
  verify(resumed.sessao===joined.sessao&&resumed.participantes.length===1,'retomada sem duplicação')
  console.log('OK 14 ferramentas, limite de sala, Kanban, mensagem e renovação sem duplicar o agente')
  const replacement=await authorize(id,'replace')
  stage='substituição'
  await closed(next)
  const fresh=await tokens(replacement)
  await (await agent(fresh))('entrar',{sala:id})
  const keys=(await host('chaves',id)).filter(k=>!k.porId)
  verify(keys.length===1&&keys[0].nome===webName,'conexão única')
  stage='revogação'
  await page.setViewportSize({width:1280,height:880})
  await page.goto(url)
  await page.locator('[data-do=room][data-key="'+id+'"]').click()
  await page.getByRole('heading',{name:rooms[0].nome,exact:true}).waitFor()
  await page.locator('header [data-do=invite]').click()
  await page.locator('[data-do=accessKeys]').click()
  await page.locator('[data-do=revokeKey][data-key="'+keys[0].id+'"]').click()
  await page.locator('#modal [type=submit]').click()
  await page.locator('#modal input[name=nome]').waitFor()
  verify(!(await host('chaves',id)).some(k=>!k.porId),'revogação pelo painel')
  await closed(fresh)
  console.log('OK substituição e revogação invalidam acesso e renovação')
  await verifyById()
  await page.click('[data-do=logoutMobile]')
  await page.locator('#login').waitFor()
  console.log('OK saída do painel')
}catch(e){
  console.error('Falha em '+stage+' — '+e.name+': '+String(e.message).split('\n')[0].replace(/https?:\S+|[\w:-]{25,}/g,'[oculto]').slice(0,155))
  process.exitCode=1
}finally{
  await Promise.allSettled(clients.map(c=>c.close()))
  if(testLink&&(await host('conexao_web',null,{app})).porId===testLink)await host('revogar_web',null,{data:testLink,app})
  if(page)await page.context().request.post(url+'/sair',{headers:{Origin:url,'x-roda-ui':'1'}}).catch(()=>{})
  if(browser)await browser.close()
  for(const room of rooms){
    const {token,nome}=await host('preparar_exclusao',room.id)
    verify(nome===room.nome,'nome de teste')
    await host('excluir_sala',room.id,{token,confirmacao:nome})
  }
  if(rooms.length)console.log(rooms.length+' salas de teste removidas')
}
