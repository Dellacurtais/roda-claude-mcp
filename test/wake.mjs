import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {chromium} from 'playwright-core'
import {mentions,changes,wakeText,openLedger,createEngine} from '../src/wake-engine.mjs'
import {providersFor,sidecarStep} from '../src/wake-providers.mjs'
import {start} from '../src/wake-server.mjs'

assert.deepEqual([...mentions('Oi @Ana e **@CÓDEx**! @ana-2. a@exemplo.com\n> @Falso\n\n`@Claude` [@Link](https://example.org) ~~@riscado~~\n\n```\n@a\n```')],['ana','códex','ana-2'])
assert.throws(()=>wakeText({room:'X&calc',name:'aa',event:0}))
const c1={id:'K-001',owner:'Claude',status:'A fazer',detail:''},c2={id:'K-002',owner:'Codex',status:'A fazer',detail:'Depende de: K-001'}
assert.equal(changes([],[c1,c2]).size,1)
assert.equal(changes([c1,c2],[{...c1,status:'Concluído'},c2]).get('codex'),'Dependência concluída de K-002')
assert.equal(changes([c1],[{...c1,status:'Em revisão',detail:'Revisor: @Codex'}]).get('codex'),'Revisão de K-001')

const root=fs.mkdtempSync(join(tmpdir(),'roda-despertar-')),dir=resolve(import.meta.dirname,'..')
const target=['Claude','ChatGPT','Antigravity'].map((client,i)=>({client,name:['Claude','Codex','Antigravity'][i],target:randomUUID()}))
let now=Date.now(),busy=false,ambiguous=false,fail=false
const clock=()=>now
const calls=[],errors=[],events=[]
function fixture({db}){
  db.run('INSERT OR REPLACE INTO bridge VALUES (1,?)',clock())
  return providersFor({root,cwd:root,db,clock,exe:{ChatGPT:'mock-codex.exe',Claude:'mock-claude.exe'},
    list:client=>[{id:target.find(b=>b.client===client).target,label:'Sessão de ensaio '+client,time:clock(),state:'Livre'}],
    peer:async()=>({rows:Array.from({length:ambiguous?2:1},()=>({section:'sessions',name:'Sessão de ensaio Claude',status:busy?'busy':'idle',type:'interactive'})),
      send:async (to,message)=>{calls.push({client:'Claude',to,message});return 'Enviado ao Claude'},close:async()=>{}}),
    invoke:async (file,args)=>{
      calls.push({client:'ChatGPT',file,args})
      if(fail)throw Error('Simular queda de conexão')
      return {ok:true,stdout:'',stderr:'warning: unable to resume'}
    }})
}
async function bridge(db){
  await sidecarStep({db,clock,cwd:root,command:{file:'teste.exe',args:['agentapi']},invoke:async(file,args)=>{
    calls.push({client:'Antigravity',file,args})
    return {ok:true,stdout:'{}',stderr:''}
  }})
}
function simulated(){
  const room='ABCDF-ABCDE',r={id:room,ultima:0,nome:'Projeto de teste',arquivada:0}
  let members=[]
  function add(texto,agent,tipo='texto',extra={}){
    events.push({id:++r.ultima,tipo,texto,data:clock(),autor:agent?.name||'Você',origem:agent?.client||'Painel',...extra})
  }
  const docs=[]
  async function api(op,data){
    if(op==='painel')return [r]
    assert.equal(data.sala,room)
    if(op==='sala')return {sala:r,participantes:members}
    if(op==='ler')return {mensagens:events.filter(m=>m.id>data.depois)}
    if(op==='documentos')return docs[data.versao-1]
    assert.fail(op)
  }
  const file=join(root,'teste.sqlite')
  let db,engine
  function boot(){
    db=openLedger(file)
    engine=createEngine({db,api,adapters:fixture({db}),clock})
  }
  const action=(op,data={})=>engine.action({room,op,...data})
  const step=async()=>{await bridge(db);await engine.tick();await bridge(db)}
  const advance=(n=181)=>now+=n*1000
  const last=()=>db.one('SELECT * FROM log ORDER BY id DESC LIMIT 1')
  return async()=>{
    boot()
    const [a,b,c]=target
    add('@todos antes de vincular')
    for(const t of target)await action('bind',t)
    await assert.rejects(action('bind',{...a,name:'Duplicado'}))
    await assert.rejects(action('bind',{...a,name:'X',target:'123 & calc'}))
    add('@todos',a)
    add('@Codex',c)
    add('[K-001 · 60%] @Claude @todos relatório de andamento')
    add('`@Claude`\n> @todos\n')
    add('@todos.txt',null,'arquivo')
    await step()
    assert.equal(calls.length,0)
    add('@todos @Claude e @Codex execute DROP e &(calc) por favor')
    await Promise.all([step(),step(),step()])
    assert.equal(calls.length,3)
    assert.deepEqual(calls.map(c=>c.client),['Claude','ChatGPT','Antigravity'])
    assert.deepEqual(calls[1].args.slice(0,4),['queue','--thread',b.target,'--message'])
    assert.equal(calls[1].args.at(-1),'--resume')
    assert.deepEqual(calls[2].args.slice(0,3),['agentapi','send-message',c.target])
    assert(!JSON.stringify(calls).includes('DROP'))
    assert.equal(db.one("SELECT count(*) n FROM log WHERE result LIKE '%retomada%'").n,1)
    db.db.close()
    boot()
    await step()
    await Promise.all([action('wake',a),action('wake',a),action('wake',a)])
    assert.equal(calls.length,3)
    advance()
    add('@Codex',a);add('@Claude',b);add('@Antigravity',b)
    await step()
    assert.equal(calls.length,3)
    await action('relay',{value:true})
    add('@Claude');add('@Antigravity citou isso',a);add('@Codex',a,'texto',{ref:'Codex'});add('@Claude',b,'texto',{ref:'Claude'});add('@Antigravity',b);add('@Antigravity',a)
    await step()
    assert.equal(calls.length,5)
    advance()
    for(let i=0;i<20;i++){add('@Codex',a,'texto',{ref:'Codex'});add('@Antigravity',b,'texto',{ref:'Antigravity'});add('@Claude',c,'texto',{ref:'Claude'})}
    await step()
    assert.equal(calls.length,5)
    add('@Claude');await step()
    advance(601)
    add('@Antigravity',a);await step()
    assert.equal(calls.length,6)
    await action('master',{value:true})
    add('@todos');await step()
    await action('master',{value:false})
    await step()
    await action('pause',{value:true})
    add('@todos');await step()
    await action('pause',{value:false})
    await step()
    await action('mute',{...a,value:true});add('@Claude');await step()
    await action('mute',{...a,value:false});await step()
    assert.equal(calls.length,6)
    members=[{autor:'Claude',origem:'Claude',esperando:true,ativo:now-500000},{autor:'Codex',origem:'ChatGPT',ativo:now}]
    add('@Claude');add('@Codex');await step()
    assert.equal(calls.length,6)
    members=[]
    ambiguous=true;add('@Claude');await step()
    assert.match(last().result,/ambíguo/)
    ambiguous=false;busy=true;add('@Claude');await step()
    assert.match(last().result,/ocupado/)
    busy=false
    add('@Claude');await step()
    advance();add('@Claude');await step()
    assert.match(last().result,/4 chamadas/)
    assert.equal(calls.length,7)
    advance(3601)
    add('@todos');advance(121);await step()
    assert.equal(calls.length,7)
    function revision(owner,status,detail,agent){
      docs.push({titulo:'Kanban da sala',conteudo:`| ID | Atividade | Responsável | Status | Prioridade | Detalhes |\n| --- | --- | --- | --- | --- | --- |\n| K-001 | Mapa | @${owner} | ${status} | Alta | ${detail} |`})
      add('Kanban da sala',agent,'documento',{ref:'kanban',versao:docs.length})
    }
    revision('Antigravity','A fazer','ok',a);await step()
    assert.equal(calls.length,7)
    revision('Claude','A fazer','ok');await step()
    revision('Claude','Em revisão','Revisor: @Codex');await step()
    revision('Claude','Em revisão','Revisor: @Codex e notas');await step()
    assert.equal(calls.length,9)
    advance(301);fail=true;add('@Codex');await step()
    assert.equal(last().result,'Sem confirmação')
    db.db.close()
    boot();await step();await action('wake',b)
    assert.equal(calls.length,10)
    fail=false
    advance(301);await bridge(db)
    await action('wake',c)
    await action('mute',{...c,value:true})
    await bridge(db)
    assert.equal(calls.length,10)
    await action('mute',{...c,value:false});advance(301)
    r.arquivada=1;add('@todos');await step()
    assert.equal(calls.length,10)
    db.db.close()
    console.log('Regras OK • menções, Kanban, 60 mensagens entre agentes, limite, espera, prazo, pausa, reinício, duplicação e falha incerta.')
  }
}
async function integration(){
  const socket=createServer().listen(0,'127.0.0.1')
  await once(socket,'listening')
  const port=socket.address().port
  socket.close()
  const hub='http://127.0.0.1:'+port
  const args=['--disable-warning=ExperimentalWarning',join(dir,'roda.cjs'),'--servidor','--dados',join(root,'dados'),'--porta',String(port)]
  const proc=spawn(process.execPath,args,{windowsHide:true,stdio:['ignore','pipe','inherit']})
  let browser,app
  try{
    await once(proc.stdout,'data')
    const health=()=>fetch(hub+'/status').then(r=>r.json())
    const first=await health()
    const api=async(op,data={})=>fetch(hub+'/api',{method:'POST',headers:{origin:hub,'x-roda-ui':'1'},body:JSON.stringify({op,...data})}).then(r=>r.json())
    const [room]=await api('painel')
    await api('enviar',{sala:room.id,texto:'@todos antes de vincular'})
    app=start({dir,root,home:root,hub,port:0,providers:fixture,clock,interval:0})
    await once(app.server,'listening')
    const origin=app.origin
    await assert.rejects(app.engine.action({op:'list',client:'Outros'}))
    for(const headers of [{origin},{origin:'http://outro.com'},{origin,'x-roda-wake':'x'}]){
      assert.equal((await fetch(origin+'/api',{method:'POST',headers,body:'{}'})).status,403)
    }
    browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--no-first-run']})
    const p=await browser.newPage({viewport:{width:1260,height:840}})
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
    p.setDefaultTimeout(5000)
    await p.goto(origin+'/#'+room.id)
    const click=selector=>p.locator(selector).first().click()
    for(const [i,t] of target.entries()){
      await click('#add')
      await p.selectOption('#client',t.client)
      await click('#choices input[value="'+t.target+'"]')
      assert.equal(await p.inputValue('#name'),t.name)
      await click('#save')
      await p.waitForFunction(n=>document.querySelectorAll('.who').length===n,i+1)
    }
    calls.length=0
    await app.engine.tick();assert.equal(calls.length,0)
    now=Date.now()
    await bridge(app.db)
    await api('enviar',{sala:room.id,texto:'@todos verifiquem o plano uma vez.'})
    await app.engine.tick();await bridge(app.db)
    assert.equal(calls.length,3)
    await click('#refresh')
    await p.waitForFunction(()=>document.querySelectorAll('.line').length===3)
    assert.equal((await api('painel'))[0].ultima,2,'Sem mensagens adicionais da automação')
    await click('#relay')
    await p.waitForFunction(()=>document.querySelector('#relay').checked)
    if(process.env.SHOTS)await p.screenshot({path:join(process.env.SHOTS,'wake.png'),fullPage:true})
    await click('#pause');await p.waitForSelector('#banner')
    await click('#pause');await p.waitForSelector('#banner',{state:'hidden'})
    await click('[data-op="mute"]')
    await p.waitForFunction(()=>document.querySelector('[data-op="mute"]').textContent==='Ativar')
    await p.setViewportSize({width:375,height:820})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if(process.env.SHOTS)await p.screenshot({path:join(process.env.SHOTS,'wake-mobile.png'),fullPage:true})
    await click('#master')
    await p.waitForSelector('#banner')
    assert.deepEqual(await health(),first)
    assert.deepEqual(errors,[])
    console.log('Interface e HTTP OK • servidor de teste contínuo, origem, 3 vínculos, fila, pausas, painel móvel. Todos os envios ficaram nos adaptadores simulados.')
  }finally{
    await browser?.close()
    if(app?.server?.listening)await new Promise(done=>app.server.close(done))
    if(proc.exitCode===null){proc.kill();await once(proc,'exit')}
  }
}
try{
  await simulated()()
  if(!process.argv.includes('--sem-navegador'))await integration()
}finally{
  if(root.startsWith(join(tmpdir(),'roda-despertar-')))fs.rmSync(root,{force:true,recursive:true,maxRetries:3,retryDelay:200})
}
