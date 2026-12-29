import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {openLedger} from '../src/wake-engine.mjs'
import {Store} from '../src/store.mjs'
import {roomDeletion} from '../src/delete-room.mjs'

const root=fs.mkdtempSync(join(tmpdir(),'roda-delete-'))
const data=join(root,'dados'),wake=join(root,'despertar'),dir=resolve(import.meta.dirname,'..')
fs.mkdirSync(data);fs.mkdirSync(wake)
let proc,browser,url,port,key,db,ledger
const owner='ab'.repeat(16)
async function start(){
  const socket=createServer().listen(0,'127.0.0.1')
  await once(socket,'listening')
  port=socket.address().port
  socket.close()
  assert(![47321,47322,47323].includes(port))
  url='http://127.0.0.1:'+port
  proc=spawn(process.execPath,['--disable-warning=ExperimentalWarning',join(dir,'roda.cjs'),'--servidor','--dados',data,'--porta',String(port)],{windowsHide:true,stdio:['ignore','pipe','inherit']})
  await once(proc.stdout,'data')
  key=fs.readFileSync(join(data,'local.key'),'utf8')
}
async function stop(){
  if(proc&&proc.exitCode===null){proc.kill();await once(proc,'exit')}
}
async function api(op,p={},code=200,mcp=false){
  const headers=mcp?{'x-roda-key':key,'x-roda-client':'Claude','x-roda-owner':owner}:{origin:url,'x-roda-ui':'1'}
  const r=await fetch(url+(mcp?'/mcp':'/api'),{method:'POST',headers,body:JSON.stringify({op,...p})})
  const body=await r.json()
  assert.equal(r.status,code,op+' · '+(body.erro||''))
  return body
}
const prepare=sala=>api('preparar_exclusao',{sala})
const remove=(p,code=200)=>api('excluir_sala',{sala:p.id,token:p.token,confirmacao:p.nome},code)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function run(){
  let time=0
  const sample=new Store(data,()=>{})
  const [initial]=sample.panel()
  const check=roomDeletion(sample,()=>time)
  const t=check.prepare({sala:initial.id})
  time=301000
  assert.throws(()=>check.remove({sala:t.id,confirmacao:t.nome,token:t.token}),/expirada/)
  assert.equal(sample.panel().length,1)
  sample.db.close()
  await start()
  const [kept]=await api('painel'),sala=kept.id
  const other=await api('criar_sala',{nome:'Sala de revisão'})
  const who=await api('entrar',{sala},200,true)
  const stable=await api('sala',{sala})
  await api('admin_kanban',{sala,...stable.participantes[0],conceder:true})
  const pending=api('acompanhar',{sessao:who.sessao,depois:0,segundos:30},200,true)
  const first=await prepare(other.id)
  await api('excluir_sala',{sala:other.id,token:first.token,confirmacao:'Geral'},400)
  await remove({...first,id:sala},409)
  await api('excluir_sala',{sala:other.id,confirmacao:other.nome},409)
  await api('excluir_sala',{sala:other.id,confirmacao:other.nome,sessao:who.sessao,token:first.token},404,true)
  await api('preparar_exclusao',{sala:other.id,sessao:who.sessao},404,true)
  const agent=await api('entrar',{sala:other.id},200,true)
  await remove(first,409)
  const second=await prepare(other.id)
  const m=await api('enviar',{sala:other.id,texto:'oi'})
  await api('enviar',{sala:other.id,resposta:m.id,texto:'olá'})
  await remove(second,409)
  const doc=await api('documentos',{sala:other.id,acao:'criar',tipo:'Plano',titulo:'Rascunho',conteudo:'v1'})
  await api('documentos',{sala:other.id,acao:'salvar',base:1,doc:doc.id,resumo:'Revisão',conteudo:'v2'})
  const card=await api('documentos',{sala:other.id,acao:'criar',tipo:'Plano',titulo:'Kanban da sala',conteudo:'K-001'})
  const file=await api('drive',{sessao:agent.sessao,acao:'enviar',nome:'teste.txt',conteudo:'anexo'},200,true)
  const otherWait=api('acompanhar',{sessao:agent.sessao,depois:99999,segundos:30},403,true)
  for(let i=0;i<50&&!(await api('sala',{sala:other.id})).participantes[0]?.esperando;i++)await sleep(15)
  const info=await prepare(other.id)
  assert.deepEqual([info.mensagens,info.documentos,info.revisoes,info.arquivos,info.tamanho,info.agentes],[2,2,3,1,5,1])
  ledger=openLedger(join(wake,'chamados.sqlite'))
  for(const id of [sala,other.id]){
    const target=randomUUID()
    ledger.run('INSERT INTO rooms(room,cursor) VALUES (?,0)',id)
    ledger.run('INSERT INTO bindings(room,alias,name,client,target,label,afterID) VALUES (?,?,?,?,?,?,0)',id,'tester','Tester','Claude',target,'Ensaio')
    ledger.run("INSERT INTO log(room,name,client,target,event,time,sent,result) VALUES (?,?,?,?,1,?,1,'Pendente no Antigravity')",id,'Tester','Claude',target,Date.now())
    ledger.run('INSERT INTO settings VALUES (?,1)','removed:'+id+':outro')
  }
  db=new DatabaseSync(join(data,'roda.sqlite'))
  db.exec("CREATE TRIGGER falha BEFORE DELETE ON arquivos BEGIN SELECT RAISE(ABORT,'Falha simulada'); END;")
  await remove(info,503)
  assert.equal((await api('sala',{sala:other.id})).arquivos[0].id,file.id)
  assert.equal((await api('sala',{sala:other.id})).participantes[0].esperando,true)
  assert.equal(ledger.one('SELECT count(*) n FROM bindings').n,2)
  db.exec('DROP TRIGGER falha')
  ledger.run("UPDATE log SET result='Em envio' WHERE room=?",other.id)
  await remove(info,409)
  ledger.run("UPDATE log SET result='Pendente no Antigravity' WHERE room=?",other.id)
  await remove(info)
  assert.match((await otherWait).erro,/encerrada/)
  await remove(info,409)
  await api('sala',{sala:other.id},404)
  await api('sala',{sessao:agent.sessao},403,true)
  await api('entrar',{sala:other.id},404,true)
  for(const table of ['mensagens','docs','arquivos'])assert.equal(db.prepare('SELECT count(*) n FROM '+table+' WHERE sala=?').get(other.id).n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM revisoes WHERE doc IN (?,?)').get(doc.id,card.id).n,0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  for(const table of ['rooms','bindings','log'])assert.deepEqual(ledger.all('SELECT room FROM '+table).map(x=>x.room),[sala])
  assert.deepEqual(ledger.all("SELECT k FROM settings WHERE k LIKE 'removed:%'").map(x=>x.k),['removed:'+sala+':outro'])
  const [agentKept]=(await api('sala',{sala})).participantes
  assert(agentKept.esperando&&agentKept.adminKanban)
  await api('enviar',{sala,texto:'continua aqui'})
  assert.equal((await pending).mensagens[0].texto,'continua aqui')
  console.log('OK expiração, nome e sala, isolamento MCP, concorrência, reversão de falha, dados e Despertar, espera e administrador de outra sala.')
  if(!process.argv.includes('--sem-navegador'))await ui(sala)
}
async function ui(sala){
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--no-first-run']})
  const ctx=await browser.newContext({viewport:{width:1220,height:840}})
  const errors=[]
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort())
  ctx.on('page',p=>{p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message))})
  const p=await ctx.newPage(),w=await ctx.newPage()
  const click=selector=>p.locator(selector).first().click()
  const view=selector=>p.locator(selector).first().waitFor({state:'visible'})
  const shot=async label=>{if(process.env.SHOTS)await p.screenshot({path:join(process.env.SHOTS,label+'.png')})}
  const room=await api('criar_sala',{nome:'Projeto Aurora'})
  const id=room.id
  await api('enviar',{sala:id,texto:'teste'})
  await api('documentos',{sala:id,acao:'criar',tipo:'Plano',titulo:'Objetivos',conteudo:'Item'})
  await p.goto(url);await view('#roomInfo h1')
  await click('.room[data-key="'+id+'"]')
  await view('h1:has-text("Projeto Aurora")')
  await p.fill('#message','rascunho antigo')
  await w.goto(url);await w.waitForSelector('h1:has-text("Projeto Aurora")')
  await click('#rooms .current + [data-do=deleteRoom]')
  await view('#roomConfirm')
  const submit='#modal [type=submit]'
  assert(await p.isDisabled(submit))
  await p.fill('#roomConfirm','Aurora')
  assert(await p.isDisabled(submit))
  await click('#modal .modal-foot [data-do=close]')
  assert.equal((await api('sala',{sala:id})).documentos.length,1)
  await click('[data-do=roomMenu]');await click('#popover [data-do=deleteRoom]')
  await p.fill('#roomConfirm',room.nome)
  assert(await p.isEnabled(submit))
  await shot('excluir-sala')
  await api('enviar',{sala:id,texto:'alteração concorrente'})
  await click(submit)
  await view('#modal .warning:has-text("mudou")')
  assert.equal(await p.inputValue('#roomConfirm'),'')
  await p.fill('#roomConfirm',room.nome);await click(submit)
  for(const tab of [p,w]){
    await tab.waitForSelector('h1:has-text("Geral")')
    assert.equal(await tab.evaluate(id=>localStorage.getItem('msg:'+id),id),null)
    assert.equal(await tab.locator('.room').count(),1)
    assert.equal(await tab.inputValue('#message'),'')
  }
  const archived=await api('criar_sala',{nome:'Arquivada'})
  await api('editar_sala',{sala:archived.id,arquivada:true})
  await p.reload();await view('#roomInfo h1')
  await p.setViewportSize({width:375,height:814})
  await click('header [data-do=menu]');await click('#sidebar [data-do=archives]')
  await click('.archived-room [data-do=deleteRoom]')
  await p.fill('#roomConfirm',archived.nome)
  await shot('excluir-celular')
  assert(await p.evaluate(()=>document.getElementById('modal').scrollWidth<=document.getElementById('modal').clientWidth))
  await click(submit)
  await p.waitForSelector('#modal',{state:'hidden'})
  assert.equal((await api('painel')).length,1)
  assert.equal((await api('painel'))[0].id,sala)
  await click('#sidebar .current + [data-do=deleteRoom]')
  await p.fill('#roomConfirm','Geral');await click(submit)
  await view('#noRooms')
  assert.equal((await api('painel')).length,0)
  await w.waitForSelector('#noRooms')
  assert.deepEqual(errors,[])
  await ctx.close()
  db.close();db=null
  ledger.db.close();ledger=null
  await stop()
  await start()
  assert.equal((await api('painel')).length,0)
  const next=await browser.newPage()
  next.setDefaultTimeout(5000)
  await next.goto(url)
  await next.click('#noRooms [data-do=newRoom]')
  await next.fill('input[name=nome]','Nova')
  await next.click('dialog [type=submit]')
  await next.waitForSelector('h1:has-text("Nova")')
  assert.equal((await api('painel')).length,1)
  console.log('OK lixeira, menu, cancelamento, nova confirmação, duas abas, celular, arquivadas, última sala e persistência após reinício.')
}
try{await run()}finally{
  await browser?.close()
  db?.close();ledger?.db.close()
  await stop()
  if(root.startsWith(join(tmpdir(),'roda-delete-')))fs.rmSync(root,{recursive:true,force:true,maxRetries:3,retryDelay:200})
}
