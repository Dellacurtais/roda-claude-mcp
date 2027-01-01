import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {readFileSync,readdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {build} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {chromium} from 'playwright-core'
import {Store,Problem} from '../src/store.mjs'
import {spawn} from 'node:child_process'
import {relay} from '../src/online.mjs'
import {empty,encode,title} from '../src/cards.js'
import {snapshot,sendSnapshot} from '../src/migrate.mjs'

const admin=randomBytes(32).toString('hex')
const {outputFiles}=await build({entryPoints:['server/worker.js'],format:'esm',platform:'node',target:'es2022',bundle:true,write:false,external:['cloudflare:*']})
const mf=new Miniflare(convertV4MiniflareOptions({
  modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-25',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],
  d1Databases:['DB'],r2Buckets:['DRIVE'],kvNamespaces:['OAUTH_KV'],durableObjects:{ROOM:{className:'Sala',useSQLite:true}},
  bindings:{ADMIN_HASH:createHash('sha256').update(admin).digest('hex')}
}))
const home=mkdtempSync(join(tmpdir(),'roda-mover-'))
let browser,hub,store
try{
  const db=await mf.getD1Database('DB')
  for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
    const source=readFileSync('migrations/'+file,'utf8').replace(/^--.*$/gm,'').replace(/;\s*END;/g,'__END__')
    for(const stmt of source.split(';').map(x=>x.trim()).filter(Boolean))await db.prepare(stmt.replace('__END__','; END;')).run()
  }
  const cfg={url:(await mf.ready).origin,admin}
  assert.equal(new URL(cfg.url).hostname,'127.0.0.1')
  writeFileSync(join(home,'cloud.json'),JSON.stringify(cfg))
  const api=async(op,p={},code=200)=>{
    const r=await relay(cfg,'/api',JSON.stringify({op,...p}))
    const out=await r.json()
    assert.equal(r.status,code,op+' '+out.erro)
    return out
  }
  const other=await api('criar_sala',{nome:'Outra'})
  await api('enviar',{sala:other.id,texto:'Não pode ser a resposta'})
  assert.equal((await relay({...cfg,admin:'outra'},'/importar','{}')).status,403)
  store=new Store(home,()=>{})
  const {id}=store.panel()[0],a={sala:id,autor:'Teste',origem:'MCP',owner:'qa'},owner={sala:id,autor:'Você',origem:'Painel'}
  const act=(acao,p={},actor=a)=>store.drive(actor,{acao,...p})
  const one=store.post(a,{texto:'Olá 👩🏾‍💻'})
  for(let i=0;i<162;i++)store.post(a,{texto:'Teste '+i,resposta:one.id})
  const root=act('enviar',{nome:'repetido.txt',conteudo:'antigo'})
  assert.throws(()=>act('criar_pasta',{pasta:'../pasta'}))
  act('criar_pasta',{pasta:'Teste/Arte'})
  const f=act('enviar',{nome:'repetido.txt',conteudo:'é 👍',pasta:'Teste/Arte'})
  const zero=act('enviar',{nome:'vazio.txt',conteudo:''})
  assert.throws(()=>act('mover',{ids:[root.id,'fora'],pasta:'Teste'}))
  assert.throws(()=>act('mover',{id:root.id,pasta:'Teste'},{...a,autor:'Outro'}))
  assert.throws(()=>act('excluir_pasta',{pasta:'Teste'},owner))
  assert.equal(act('listar',{pasta:''}).length,2)
  assert.equal(act('listar').length,3)
  const doc=store.documents(owner,{acao:'criar',tipo:'Spec',titulo:'Exemplo',conteudo:'versão 1'})
  store.documents(owner,{acao:'salvar',doc:doc.id,base:1,conteudo:'👍'.repeat(30000),resumo:'segunda'})
  const card={id:'K-001',name:'Criar',owner:'Teste',status:'A fazer',priority:'Normal',detail:'Revisor: @Ana'}
  const first=empty().lines.concat(encode(card)).join('\n')
  const board=store.documents(owner,{acao:'criar',tipo:'Plano',titulo:title,conteudo:first})
  const next=first+'\n'+encode({...card,id:'K-002',detail:'Depende de: K-001'})+'\n\n## Relações do Kanban\n- K-001 ↔ K-002\n- K-001 ↔ drive:'+f.id
  store.documents(owner,{acao:'salvar',doc:board.id,base:1,conteudo:next,resumo:'Anexo e relação'})
  store.post(a,{texto:'[K-001 · 40%] progresso'})
  const plan=await snapshot(store,id)
  const stop=async(cfg,path,body)=>{
    if(path.includes('acao=arquivo'))throw new Problem('pausa',409)
    return relay(cfg,path,body)
  }
  await assert.rejects(sendSnapshot(store,id,cfg,plan,{},stop),/pausa/)
  assert.equal((await api('painel')).length,1)
  assert.equal(store.room(id).arquivada,0)
  const moved=await sendSnapshot(store,id,cfg,plan,{})
  assert(moved.pronta)
  const sala=moved.sala
  assert.equal((await sendSnapshot(store,id,cfg,plan,{})).sala,sala)
  assert.equal((await api('painel')).length,2)
  const state=await api('sala',{sala})
  assert.equal(state.arquivos.length,3)
  assert.equal(state.documentos.length,2)
  assert.deepEqual(state.pastas,['Teste','Teste/Arte'])
  assert.equal((await api('documentos',{sala,acao:'ler',doc:doc.id,versao:1})).hash,doc.hash)
  const chat=await api('ler',{sala,depois:0})
  assert.notEqual(chat.mensagens[0].id,one.id)
  assert.equal(chat.mensagens[1].resposta,chat.mensagens[0].id)
  const list=(await api('kanban',{sala,acao:'listar'})).cartoes
  assert.equal(list[0].comentarios,1)
  assert.equal(list[0].progresso,40)
  assert.equal(list[0].revisor,'Ana')
  assert.equal(list[0].anexos[0].id,f.id)
  assert.deepEqual(list[1].depende_de,['K-001'])
  assert.deepEqual(list[0].relacionados,['K-002'])
  assert.equal((await api('kanban',{sala,acao:'historico',id:'K-001'})).total,3)
  assert.equal((await api('drive',{sala,acao:'ler',id:f.id})).conteudo,'é 👍')
  assert.equal((await api('buscar_contexto',{sala,consulta:'progresso'})).resultados.length,1)
  await api('drive',{sala,acao:'mover',ids:[root.id,f.id,zero.id],pasta:'Teste'})
  await api('drive',{sala,acao:'excluir_pasta',pasta:'Teste/Arte'})
  assert.equal((await api('drive',{sala,acao:'listar',pasta:'Teste'})).length,3)
  await api('drive',{sala:other.id,acao:'mover',ids:[f.id],pasta:''},404)
  await api('drive',{sala,acao:'mover',ids:[root.id],pasta:''})
  await api('drive',{sala,acao:'excluir_pasta',pasta:'Teste'},409)
  assert.equal((await api('kanban',{sala,acao:'listar'})).cartoes[0].anexos[0].id,f.id)
  const {chave}=await api('credencial',{sala,nome:'QA'})
  async function tool(name,args,denied=false){
    const r=await fetch(cfg.url+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+chave,
      'content-type':'application/json',accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',method:'tools/call',id:1,params:{name,arguments:args}})})
    const {result}=await r.json()
    assert.equal(!!result?.isError,denied,result?.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const {sessao}=await tool('entrar',{sala,nome:'QA'})
  const forAgent=(acao,p={},denied=false)=>tool('drive',{sessao,acao,...p},denied)
  assert.deepEqual(await forAgent('listar_pastas'),['Teste'])
  await forAgent('criar_pasta',{pasta:'Equipe/QA'})
  await forAgent('mover',{id:root.id,pasta:'Equipe/QA'},true)
  const own=await forAgent('enviar',{nome:'a.md',conteudo:'Texto',pasta:'Equipe/QA'})
  assert.equal((await forAgent('listar',{pasta:'Equipe/QA'}))[0].id,own.id)
  await forAgent('mover',{id:own.id,pasta:''})
  assert((await forAgent('listar',{pasta:''})).some(row=>row.id===own.id))
  console.log('OK · agentes MCP criam subpastas, enviam e movem só os próprios anexos na nuvem')
  store.changeRoom(store.room(id),{arquivada:true})
  const local=store.createRoom('Outra local')
  store.addFile({...owner,sala:local.id},'tela.txt',Buffer.from('tela'))
  store.db.close();store=null
  console.log('OK · dados, vínculos, versões, repetição, privacidade, pesquisa e permissões')
  const socket=createServer().listen(0,'127.0.0.1')
  await once(socket,'listening')
  const port=socket.address().port,url='http://127.0.0.1:'+port
  socket.close()
  hub=spawn(process.execPath,['--disable-warning=ExperimentalWarning',resolve('roda.cjs'),'--servidor','--dados',home,'--porta',String(port)],{
    windowsHide:true,stdio:['ignore','pipe','inherit']})
  await once(hub.stdout,'data')
  const localMove=async(acao,confirmacao)=>fetch(url+'/mover',{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:JSON.stringify({acao,confirmacao,sala:local.id})})
  assert.equal((await localMove('iniciar','inválido')).status,400)
  browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--no-first-run']})
  const page=await browser.newPage({viewport:{width:1280,height:840}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(20000)
  const click=act=>page.locator('[data-do="'+act+'"]:visible').first().click()
  const submit=()=>page.locator('dialog [type=submit]').click()
  const field=(name,text)=>page.locator('dialog input[name="'+name+'"]').fill(text)
  const drive=()=>page.locator('#tabs [data-key=drive]').click()
  await page.goto(url)
  await page.locator('.room[data-key="'+local.id+'"]').first().click()
  await drive()
  await click('newFolder')
  await field('nome','Arte')
  await submit()
  await page.locator('.crumb[data-key=Arte]').waitFor()
  await page.locator('#upload').setInputFiles({name:'exemplo.txt',mimeType:'text/plain',buffer:Buffer.from('arquivo')})
  await page.getByText('exemplo.txt',{exact:true}).waitFor()
  await page.locator('#driveFind').fill('tela')
  await page.locator('.pick-file').check()
  await click('moveFiles')
  await page.selectOption('dialog select','Arte')
  await submit()
  await page.locator('dialog[open]').waitFor({state:'hidden'})
  await page.getByText('Arquivos movidos para Arte',{exact:true}).waitFor()
  await page.locator('#driveFind').fill('')
  await page.locator('.drive-file').nth(1).waitFor()
  if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'drive.png')})
  await page.setViewportSize({width:390,height:844})
  await page.waitForFunction(()=>document.querySelector('aside').getBoundingClientRect().right<5)
  assert(await page.locator('#drive').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
  if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'mobile.png')})
  await page.setViewportSize({width:1280,height:840})
  await click('roomMenu')
  await click('moveRoom')
  await field('nome',local.nome)
  if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'mover.png')})
  await submit()
  await page.getByText('Sala transferida',{exact:true}).waitFor()
  await click('close')
  const job=await (await localMove('estado')).json()
  assert(job.destino.startsWith('CF-'))
  assert.equal(job.estado,'concluida')
  const localPanel=await fetch(url+'/api',{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:'{"op":"painel"}'}).then(r=>r.json())
  assert.equal(localPanel.find(r=>r.id===local.id).arquivada,1)
  assert.equal(localPanel.find(r=>r.id===local.id).destinoNuvem,job.destino)
  assert.equal((await api('drive',{sala:job.destino,acao:'listar',pasta:'Arte'})).length,2)
  await (await import('./cleanup.mjs')).testCleanup({api,db,mf,page,url})
  await (await import('./web-invites.mjs')).testBridge({cfg,db,url,api,page})
  assert.deepEqual(errors,[])
  console.log('OK · Drive, celular e mudança pelo painel local')
}finally{
  await browser?.close()
  if(hub&&hub.exitCode===null){hub.kill();await once(hub,'exit')}
  store?.db.close()
  await mf.dispose()
  rmSync(home,{recursive:true,force:true,maxRetries:3})
}
