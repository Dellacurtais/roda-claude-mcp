// Isolated D1, Durable Objects, R2 and mock GitHub. No network or real invitations.
import {Miniflare,Response,convertV4MiniflareOptions} from 'miniflare'
import {build} from 'esbuild'
import {readFileSync,readdirSync} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const origin='https://roda.test'
const secret=()=>randomBytes(32).toString('hex')
const users=['HostTeste','Bia','Caio','Fora'].map((login,i)=>({login,id:i+11,type:'User'}))
const auth=secret(),clientSecret=secret()
let restricted=false,lookups=0
const {outputFiles}=await build({entryPoints:['server/worker.js'],format:'esm',platform:'node',target:'es2022',bundle:true,write:false,external:['cloudflare:*']})
const mf=new Miniflare(convertV4MiniflareOptions({
  modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-25',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],
  d1Databases:['DB'],r2Buckets:['DRIVE'],kvNamespaces:['OAUTH_KV'],durableObjects:{ROOM:{className:'Sala',useSQLite:true}},
  bindings:{GITHUB_OWNER_ID:'11',GITHUB_CONFIG_KEY:secret(),ADMIN_HASH:createHash('sha256').update(auth).digest('hex')},
  outboundService:async request=>{
    const u=new URL(request.url)
    if(u.origin==='https://api.github.com'&&u.pathname==='/app-manifests/setup-test-123/conversions'){
      return Response.json({owner:users[0],client_id:'test',client_secret:clientSecret,external_url:origin,permissions:{}})
    }
    if(request.url==='https://github.com/login/oauth/access_token'){
      const body=new URLSearchParams(await request.text())
      if(body.get('client_secret')===clientSecret&&body.get('code_verifier'))return Response.json({access_token:body.get('code')})
    }
    if(u.origin==='https://api.github.com'){
      if(u.pathname.startsWith('/users/')){
        lookups++
        const credential=request.headers.get('Authorization')
        if(credential&&credential!=='Bearer test-code-HostTeste')return new Response('',{status:401})
        if(restricted&&!credential)return new Response('',{status:403,headers:{'x-ratelimit-remaining':'0'}})
        if(u.pathname==='/users/Limite')return new Response('',{status:403,headers:{'x-ratelimit-remaining':'0','retry-after':'85'}})
        if(u.pathname==='/users/Org')return Response.json({id:88,login:'Org',type:'Organization'})
        if(u.pathname==='/users/Redir')return new Response('',{status:302,headers:{Location:'https://invalid.example/profile'}})
      }
      const name=u.pathname==='/user'?request.headers.get('authorization')?.split('test-code-')[1]:u.pathname.split('/users/')[1]
      const user=users.find(v=>v.login===name)
      if(user)return Response.json(user)
    }
    return new Response('',{status:404})
  }
}))
const call=(path,init={})=>mf.dispatchFetch(origin+path,{...init,redirect:'manual'})
const cookie=r=>r.headers.get('set-cookie')?.split(';')[0]
async function login(name,status=200){
  const init=await call('/auth/github'),url=new URL(init.headers.get('location'))
  assert.equal(url.host,'github.com')
  assert.equal(url.searchParams.get('code_challenge_method'),'S256')
  const cb='/auth/github/voltar?code=test-code-'+name+'&state='+url.searchParams.get('state')
  assert.equal((await call(cb)).status,403)
  const r=await call(cb,{headers:{cookie:cookie(init)}})
  assert.equal(r.status,status,'login '+name)
  assert.equal((await call(cb,{headers:{cookie:cookie(init)}})).status,403)
  if(status===200){
    const session=r.headers.get('set-cookie').match(/roda_sid=[a-f0-9]{64}/)?.[0]
    assert.ok(session)
    return session
  }
}
async function api(session,op,args={},code=200){
  const r=await call('/api',{headers:{origin,'x-roda-ui':'1',cookie:session,'Content-Type':'application/json'},method:'POST',body:JSON.stringify({op,...args})})
  const result=await r.json()
  assert.equal(r.status,code,op+' '+r.status+' '+(result.erro||''))
  return result
}
const panel=async u=>(await api(u,'painel')).map(r=>r.id).sort()
async function agent(session,sala){
  const {chave}=await api(session,'credencial',{sala,nome:'QA'})
  return async(id,denied=false)=>{
    const raw=await call('/mcp',{headers:{authorization:'Bearer '+chave,accept:'application/json, text/event-stream','content-type':'application/json'},method:'POST',
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'entrar',arguments:{sala:id}}})})
    if(denied&&raw.status===401)return
    const res=await raw.json()
    assert.equal(!!res.result?.isError,denied,'permissão MCP')
  }
}
try{
  const db=await mf.getD1Database('DB')
  for(const path of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
    const source=readFileSync('migrations/'+path,'utf8').replace(/^--.*$/gm,'').replace(/;\s*END;/g,'__END__')
    for(const stmt of source.split(';').map(x=>x.trim()).filter(Boolean))await db.prepare(stmt.replace('__END__','; END;')).run()
  }
  const setup=await call('/auth/github/configurar')
  const form=await setup.text()
  const manifest=JSON.parse(form.match(/name="manifest" value="([^"]+)"/)[1].replaceAll('&quot;','"'))
  assert.deepEqual(manifest.hook_attributes,{active:false,url:origin+'/auth/github/webhook'})
  assert.deepEqual(manifest.default_permissions,{})
  assert.equal(manifest.public,true)
  const state=form.match(/state=([a-f0-9]+)/)?.[1]
  assert.ok(state)
  const done=await call('/auth/github/registrado?code=setup-test-123&state='+state,{headers:{cookie:cookie(setup)}})
  assert.equal(done.status,303)
  assert.ok(!(await db.prepare('SELECT dados FROM configuracao_github').first()).dados.includes(clientSecret))
  assert.equal((await call('/login',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({senha:auth})})).status,403)
  const owner=await login('HostTeste')
  await login('Fora',403)
  const personal=(await api(owner,'criar_sala',{nome:'Pessoal'})).id
  const team=(await api(owner,'criar_sala',{nome:'Projeto',espaco:'equipe'})).id
  const single=(await api(owner,'criar_sala',{nome:'Compartilhada'})).id
  const peek=login=>({destino:'equipe',login})
  const checked=await api(owner,'consultar_pessoa',peek(' @Bia '))
  assert.deepEqual(checked,{login:'Bia',github:'12'})
  await api(owner,'consultar_pessoa',peek('@NaoExiste'),404)
  await api(owner,'consultar_pessoa',peek('Org'),400)
  await api(owner,'consultar_pessoa',peek('Redir'),503)
  await api(owner,'consultar_pessoa',peek('../perfil'),400)
  const limited=await api(owner,'convidar_pessoa',peek('Limite'),429)
  assert.match(limited.erro,/2 minutos/)
  await api(owner,'convidar_pessoa',{...peek('Bia'),github:'99'},409)
  assert.deepEqual(await api(owner,'listar_pessoas',{destino:'equipe'}),[])
  await login('Bia',403)
  console.log('OK consulta autenticada sem convite, limite, erros, ID alterado e perfil pessoal')
  restricted=true
  if(process.argv.includes('--ui'))await (await import('./invite-ui.mjs')).testInviteUI(origin,owner,call)
  assert.equal((await api(owner,'consultar_pessoa',peek('Bia'),429)).conferirGitHub,true)
  assert.equal((await call('/auth/github?conferir=Bia&destino=equipe')).status,403)
  const begin=await call('/auth/github?conferir=Bia&destino=equipe',{headers:{cookie:owner}})
  assert.equal(begin.status,303)
  const authState=new URL(begin.headers.get('location')).searchParams.get('state')
  const callback=await call('/auth/github/voltar?code=test-code-HostTeste&state='+authState,{headers:{cookie:cookie(begin)}})
  assert.equal(callback.status,200)
  const header=callback.headers.get('set-cookie')
  assert.ok(header&&!header.includes('test-code-')&&!header.includes(clientSecret))
  assert.match(await callback.text(),/perfilConferido=1/)
  const badge=header.match(/__Host-roda_perfil=[^;]+/)[0]
  const verified=owner+'; '+badge
  assert.deepEqual(await api(verified,'consultar_pessoa',peek('Bia')),checked)
  await api(verified,'consultar_pessoa',{destino:single,login:'Bia'},429)
  await api(verified,'consultar_pessoa',peek('Fora'),429)
  await api(owner+'; '+badge.replace('perfil=','perfil=x'),'consultar_pessoa',peek('Bia'),429)
  assert.deepEqual(await api(verified,'listar_pessoas',{destino:'equipe'}),[])
  const [bia]=await api(verified,'convidar_pessoa',{destino:'equipe',login:'@Bia',github:checked.github})
  restricted=false
  console.log('OK limite de consultas, GitHub autenticado, escopo restrito e confirmação antes de conceder acesso')
  const [caio]=await api(owner,'convidar_pessoa',{destino:single,login:'Caio'})
  const b=await login('Bia'),c=await login('Caio')
  assert.deepEqual(await panel(b),[team])
  await api(b,'preparar_limpeza',{sala:team,tipo:'arquivo',ids:['0000000000000000']},403)
  await api(b,'excluir_itens',{sala:team},403)
  assert.deepEqual(await panel(c),[single])
  const own=(await api(b,'criar_sala',{nome:'Pessoal Bia'})).id
  assert.ok(!(await panel(owner)).includes(own))
  // A team invitation is not a grant for a personal room. Adding a known
  // member works even while GitHub is unavailable and changes only one room.
  restricted=true
  const before=lookups
  const add={destino:personal,pessoa:bia.id,criado:bia.criado,login:bia.login}
  const share=(u,p={},code=409)=>api(u,'convidar_integrante',{...add,...p},code)
  await share(b,{destino:own},403)
  await share(c,{},403)
  await share(owner,{destino:'equipe'},403)
  await share(owner,{destino:team})
  await share(owner,{criado:bia.criado-1})
  await share(owner,{login:caio.login})
  await share(owner,{pessoa:caio.id,criado:caio.criado,login:caio.login})
  assert.deepEqual(await api(owner,'listar_pessoas',{destino:personal}),[])
  if(process.argv.includes('--ui'))await (await import('./invite-ui.mjs')).testInviteUI(origin,owner,call,personal)
  const [direct]=await share(owner,{},200)
  assert.equal(direct.id,bia.id)
  await share(owner)
  assert.deepEqual(await panel(b),[personal,team,own].sort())
  assert.deepEqual(await panel(c),[single])
  const joined=await api(b,'sala',{sala:personal})
  assert.equal(joined.sala.gerenciar,false)
  assert.equal(joined.sala.equipe,0)
  assert.deepEqual(joined.pessoas.map(p=>p.autor),['HostTeste','Bia'])
  const assignees=async()=>(await api(owner,'kanban',{sala:personal,acao:'listar'})).participantes
  assert.ok((await assignees()).includes('Bia'))
  await api(owner,'retirar_pessoa',{destino:personal,pessoa:direct.id,criado:direct.criado})
  assert.ok(!(await assignees()).includes('Bia'))
  assert.deepEqual(await panel(b),[team,own].sort())
  assert.equal(lookups,before)
  restricted=false
  console.log('OK convite pela equipe sem consultar GitHub, conta fixa, sala pessoal, duplicata, permissões e revogação')
  const hostAgent=await agent(owner,personal)
  const [hostInvite]=await api(b,'convidar_pessoa',{destino:own,login:'HostTeste'})
  assert.ok((await panel(owner)).includes(own))
  await api(b,'retirar_pessoa',{destino:own,pessoa:hostInvite.id,criado:hostInvite.criado})
  assert.ok(!(await panel(owner)).includes(own))
  await hostAgent(personal)
  await api(b,'consultar_pessoa',{destino:'equipe',login:'Fora'},403)
  await api(b,'convidar_pessoa',{destino:'equipe',login:'Fora'},403)
  await api(c,'convidar_pessoa',{destino:single,login:'Fora'},403)
  await api(c,'criar_sala',{nome:'Oculta',espaco:'equipe'},403)
  await api(c,'sala',{sala:team},404)
  await api(b,'sala',{sala:personal},404)
  await api(b,'preparar_exclusao',{sala:team},403)
  await api(c,'enviar',{sala:single,texto:'oi'})
  assert.equal((await api(owner,'ler',{sala:single})).mensagens[0].autor,'Caio')
  await api(b,'enviar',{sala:team,texto:'Olá, time'})
  assert.equal((await api(owner,'ler',{sala:team})).mensagens[0].autor,'Bia')
  const app='gemini',name='Gemini-Web'
  await db.prepare("INSERT INTO acessos(chave,id,nome,data) VALUES(?,'gemini-por-id',?,?)").bind(secret(),name,Date.now()).run()
  await db.prepare("INSERT INTO agentes(sala,acesso,participante,autor,apelido,ativo,sessao) VALUES(?,'gemini-por-id',?,?,?,?,?)")
    .bind(team,secret(),name,name.toLowerCase(),Date.now(),secret()).run()
  const [link]=(await api(owner,'salas_web',{app})).salas
  assert.equal(link.sala,team)
  const wake={app,sala:team,vinculo:link.vinculo,depois:link.cursor}
  await api(owner,'despertar_web',{...wake,monitor:'ready'})
  assert.equal((await api(owner,'monitor_web',{sala:team}))[0].state,'ready')
  assert.deepEqual(await api(b,'monitor_web',{sala:team}),[])
  await api(b,'despertar_web',{...wake,monitor:'paused'})
  assert.equal((await api(owner,'sala',{sala:team})).monitores[0].state,'ready')
  assert.deepEqual((await api(b,'salas_web',{app})).salas,[])
  await api(b,'enviar',{sala:team,texto:'@Gemini-Web outra pessoa'})
  assert.equal((await api(owner,'despertar_web',wake)).estado,'vazio')
  await api(owner,'enviar',{sala:team,texto:'@Gemini-Web tarefa nova'})
  assert.equal((await api(b,'despertar_web',wake)).estado,'encerrado')
  assert.equal((await api(owner,'despertar_web',wake)).estado,'agrupando')
  await api(c,'despertar_web',wake,404)
  console.log('OK somente o dono do vínculo pode gerar, consultar e reservar o chamado')
  await (await import('./web-calls.mjs')).testCalls({db,call,api,owner,guest:b})
  const agentB=await agent(b,own)
  await agentB(own)
  await agentB(personal,true)
  const denied=await call('/download?sala='+personal+'&id=123',{method:'POST',headers:{origin,'x-roda-ui':'1',cookie:b}})
  assert.equal(denied.status,404)
  console.log('OK cadastro e login GitHub simulado, PKCE, convite obrigatório, equipe, salas privadas e convite individual')
  await api(owner,'retirar_pessoa',{destino:'equipe',pessoa:bia.id,criado:bia.criado})
  await share(owner)
  await api(b,'painel',{},401)
  await login('Bia',403)
  await agentB(own,true)
  assert.deepEqual(await panel(c),[single])
  await api(owner,'retirar_pessoa',{destino:single,pessoa:caio.id,criado:caio.criado})
  await api(c,'painel',{},401)
  console.log('OK isolamento de papéis, Drive, MCP, remoção de integrantes e encerramento de sessão')
}finally{await mf.dispose()}
