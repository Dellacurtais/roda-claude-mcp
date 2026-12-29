import {tmpdir} from 'node:os'
import {join,resolve,dirname} from 'node:path'
import fs from 'node:fs'
import net from 'node:net'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {spawn,execFile,execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {defaultHome,fromHook,identify,autoLink,recordJoin} from '../src/autolink.mjs'
import {openLedger,createEngine} from '../src/wake-engine.mjs'
import {makeReader} from '../src/wake-server.mjs'

const root=fs.mkdtempSync(join(tmpdir(),'roda-links-')),dir=resolve(import.meta.dirname,'..')
const app=join(dir,'roda.cjs'),home=defaultHome(root),data=join(home,'dados'),file=join(home,'despertar','chamados.sqlite')
const env={USERPROFILE:root,HOME:root}
const uuids=Array.from({length:6},()=>randomUUID())
const clients=[]
let db,hub,port
function write(file,body){fs.mkdirSync(dirname(file),{recursive:true});fs.writeFileSync(file,body)}
async function launch(client,vars={}){
  const c=new Client({name:client,version:'1'})
  clients.push(c)
  await c.connect(new StdioClientTransport({command:process.execPath,env:{...env,...vars},
    args:['--disable-warning=ExperimentalWarning',app,'--mcp','--cliente',client,'--dados',data,'--porta',port]}))
  const tools=await c.listTools()
  assert(tools.tools.some(t=>t.name==='kanban'))
  return async (name,args,_meta={},fail=false)=>{
    const r=await c.callTool({name,arguments:args,_meta})
    if(fail&&r.isError&&r.content[0].text.startsWith('MCP error -32602'))return {erro:r.content[0].text}
    const obj=JSON.parse(r.content[0].text)
    assert.equal(!!r.isError,fail,JSON.stringify(obj).slice(0,240))
    return obj
  }
}
async function main(){
  const actual=execFileSync(process.execPath,['-e','process.stdout.write(require("node:os").homedir())'],{env:{...process.env,...env},encoding:'utf8',windowsHide:true})
  assert.equal(actual,root,'A simulação exige diretório de usuário temporário')
  const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening')
  port=String(socket.address().port)
  socket.close()
  const url='http://127.0.0.1:'+port
  assert.notEqual(port,'47321')
  const base=process.env.RODA_BASE||dir
  hub=spawn(process.execPath,['--disable-warning=ExperimentalWarning',join(base,'roda.cjs'),'--servidor','--dados',data,'--porta',port],
    {windowsHide:true,stdio:['ignore','pipe','inherit']})
  await once(hub.stdout,'data')
  const read=makeReader(url,join(data,'local.key'))
  const [room]=await read('painel')
  const sala=room.id
  await fetch(url+'/api',{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:JSON.stringify({op:'enviar',sala,texto:'@todos antigo'})})
  write(join(root,'.codex/session_index.jsonl'),[uuids[0],uuids[3],uuids[4]].map(id=>JSON.stringify({id,thread_name:'Mesmo título',updated_at:new Date().toISOString()})).join('\n'))
  write(join(root,'.claude/sessions/1.json'),JSON.stringify({pid:process.pid,sessionId:uuids[1],kind:'interactive',name:'Projeto',status:'busy'}))
  write(join(root,'.gemini/antigravity/conversations',uuids[2]+'.db'),'')
  write(join(root,'.gemini/antigravity/annotations',uuids[2]+'.pbtxt'),'title: "Ensaio de integração"')
  fs.mkdirSync(join(home,'despertar'),{recursive:true})
  db=openLedger(file)
  const engine=createEngine({db,api:read,adapters:{status:()=>({}),list:()=>[],prepare(){assert.fail('Nunca enviar chamado no teste de entrada.')}}})
  const [x,y,z]=await Promise.all([launch('ChatGPT'),launch('Claude',{CLAUDE_CODE_SESSION_ID:uuids[1]}),launch('Antigravity')])
  const [a,b,c]=await Promise.all([x('entrar',{sala,nome:'Codex',threadId:uuids[4]},{threadId:uuids[0]}),y('entrar',{sala}),z('entrar',{sala})])
  assert.match(a.despertar,/confirmado/);assert.match(b.despertar,/confirmado/);assert.match(c.despertar,/Aguardando/)
  assert.equal(db.one('SELECT count(*) AS n FROM bindings').n,2)
  const repeats=await Promise.all([1,2,3].map(()=>x('entrar',{sala,nome:'Codex'},{threadId:uuids[0]})))
  for(const r of repeats){
    assert.equal(r.seu_nome,'Codex','a mesma conversa deve retomar o próprio nome')
    assert.equal(r.sessao,a.sessao)
  }
  const resumed=await z('entrar',{sala,sessao:c.sessao})
  assert.equal(resumed.sessao,c.sessao)
  assert.equal((await read('sala',{sala})).participantes.length,3)
  await y('entrar',{sala,sessao:c.sessao},{},true)
  if(!process.env.RODA_BASE){
    const other=await launch('ChatGPT')
    const again=await other('entrar',{sala,nome:'Codex'},{threadId:uuids[0]})
    assert.notEqual(again.sessao,a.sessao)
    assert.equal(again.seu_nome,'Codex')
    assert.equal(again.participantes.length,3)
    await x('sala',{sessao:again.sessao},{},true)
    await other('sair',{sessao:again.sessao})
    assert.equal((await x('sala',{sessao:a.sessao})).participantes.length,3)
  }
  const direct={hookEventName:'PostToolUse',conversationId:uuids[2],toolCall:{name:'mcp_roda_entrar',args:{sala}},result:JSON.stringify(c)}
  const lazy={...direct,toolCall:{name:'call_mcp_tool',args:{ServerName:'roda',ToolName:'entrar',Arguments:JSON.stringify({sala})}}}
  const fake=fromHook('Antigravity',lazy)
  const runHook=(client,event)=>new Promise((res,rej)=>{
    const child=execFile(process.execPath,['--disable-warning=ExperimentalWarning',join(dir,'vinculo.cjs'),client,'--porta',port],
      {env:{...process.env,...env},windowsHide:true,timeout:7000},(error,stdout,stderr)=>error?rej(error):res([stdout.trim(),stderr]))
    child.stdin.end(JSON.stringify(event))
  })
  assert.equal(fake.target,uuids[2]);assert.equal(fromHook('Antigravity',direct).target,uuids[2])
  assert(!fromHook('Antigravity',{...lazy,error:'erro'}))
  assert(!fromHook('Antigravity',{...lazy,toolCall:{name:'call_mcp_tool',args:{ServerName:'outro',ToolName:'entrar',Arguments:{sala}}}}))
  assert.deepEqual(await runHook('Antigravity',lazy),['{}',''])
  assert.match(await autoLink({root,home,url,...fake}),/preservado/)
  const hook={hook_event_name:'PostToolUse',session_id:uuids[1],tool_name:'mcp__roda__entrar',tool_input:{sala},tool_response:[{type:'text',text:JSON.stringify(b)}]}
  assert.equal(fromHook('Claude',hook).target,uuids[1])
  assert.deepEqual(await runHook('Claude',hook),['{}',''])
  assert.deepEqual(await runHook('ChatGPT',{...hook,session_id:uuids[0],tool_response:{content:[{type:'text',text:JSON.stringify(a)}]}}),['{}',''])
  assert(!fromHook('Claude',{...hook,tool_input:{sala:'ALGUM-IDERR'}}))
  assert(!fromHook('ChatGPT',{...hook,agent_id:'child'}))
  assert.equal(fromHook('ChatGPT',{...hook,session_id:uuids[0],tool_response:{content:[{type:'text',text:JSON.stringify(a)}]}}).target,uuids[0])
  assert.equal(identify('ChatGPT',{threadId:uuids[0],thread_id:uuids[3]}),null)
  assert.equal(identify('Claude',{}, {},root,process.pid),uuids[1])
  const initial=await engine.action({op:'view',room:sala})
  assert.equal(initial.bindings.length,3)
  for(const [i,name] of ['Codex','Claude','Antigravity'].entries()){
    const binding=initial.bindings.find(t=>t.name===name)
    assert.equal(binding.target,uuids[i]);assert.equal(binding.automatic,1);assert.equal(binding.afterID,1)
  }
  const d=await x('entrar',{sala,nome:'Codex'},{threadId:uuids[3]})
  assert.equal(d.seu_nome,'Codex-2')
  assert.equal(db.one('SELECT target FROM bindings WHERE name=?','Codex-2').target,uuids[3])
  await x('sair',{sessao:d.sessao})
  const f=await x('entrar',{sala,nome:'SemID',threadId:uuids[4]})
  assert.match(f.despertar,/Aguardando/)
  assert.equal(db.one('SELECT count(*) AS n FROM bindings').n,4)
  await engine.tick()
  assert.equal(db.one('SELECT count(*) AS n FROM log').n,0)
  const one=initial.bindings.find(t=>t.name==='Codex')
  await engine.action({...one,op:'mute',value:true})
  assert.equal(recordJoin({...one,file,cursor:1}),'existing')
  assert.equal(db.one('SELECT enabled FROM bindings WHERE name=?','Codex').enabled,0)
  assert.equal(recordJoin({...one,file,cursor:1,target:uuids[4]}),'conflict')
  await engine.action({...one,op:'remove'})
  assert.equal(recordJoin({...one,file,cursor:1}),'removed')
  assert.equal(recordJoin({...one,name:'Codex-3',file,cursor:1}),'removed')
  console.log('OK vínculo automático dos três clientes, hook imediato e indireto, duas conversas homônimas, sem ID, conflito, remoção e nenhuma chamada retroativa')
  const use=(fn,t)=>(acao,input={},fail=false)=>fn('kanban',{sessao:t.sessao,acao,...input},{},fail)
  const A=use(x,a),B=use(y,b),C=use(z,c)
  const empty=await A('listar')
  assert.equal(empty.versao,0)
  assert(empty.responsaveis.includes('Codex-2')&&!empty.participantes.includes('Codex-2'))
  const created=await A('criar',{base:0,atividade:'Montar | cena',prioridade:'Alta'})
  assert.equal(created.cartao.atividade,'Montar | cena')
  assert.equal(created.versao,1)
  const id=created.cartao.id
  const race=await Promise.all([y,z].map((fn,i)=>fn('kanban',{sessao:[b,c][i].sessao,acao:'assumir',base:1,id}).then(()=>true,()=>false)))
  assert.equal(race.filter(Boolean).length,1)
  const winner=race[0]?B:C,loser=race[0]?C:B
  assert.match((await loser('assumir',{base:2,id},true)).erro,/pertence/)
  const transferred=await winner('atribuir',{base:2,id,responsavel:'@Codex'})
  assert.equal(transferred.cartao.responsavel,'Codex')
  const other=await B('criar',{base:3,atividade:'Validar',depende_de:[id]})
  const id2=other.cartao.id
  assert.match((await C('assumir',{base:4,id:id2},true)).erro,/conclusão/)
  assert.match((await A('atualizar',{base:4,id,depende_de:[id2]},true)).erro,/circular/)
  const review=await A('mover',{base:4,id,status:'Em revisão',revisor:'Claude',detalhes:'Feito'})
  assert.equal(review.cartao.revisor,'Claude')
  await B('mover',{base:5,id,status:'Concluído'})
  await C('assumir',{base:6,id:id2})
  const updated=await C('atualizar',{base:7,id:id2,detalhes:'Teste aprovado'})
  assert.deepEqual(updated.cartao.depende_de,[id])
  assert.match((await C('mover',{base:6,id:id2,status:'Concluído'},true)).erro,/Versão/)
  const view=await A('listar')
  assert.equal(view.versao,8);assert.equal(view.cartoes[1].responsavel,'Antigravity')
  const hist=await x('versoes',{acao:'historico',sessao:a.sessao,doc:created.doc})
  assert.equal(hist.length,8)
  assert.equal((await read('sala',{sala})).documentos.length,1)
  assert.equal(db.one('SELECT count(*) AS n FROM log').n,0)
  console.log('OK quadro único, disputa pelo cartão, repasse, revisão, conclusão, dependências, versões e conflitos')
  const notes=await Promise.all([B('comentar',{id:id2,comentario:'Revisão **parcial**',progresso:40}),A('comentar',{id:id2,comentario:'Testes OK'})])
  assert.notEqual(notes[0].mensagem,notes[1].mensagem)
  assert.equal((await B('listar',{id:id2})).cartoes[0].comentarios,2)
  await B('comentar',{id:'K-987',comentario:'Inválido'},true)
  await B('comentar',{id:id2,comentario:'Inválido',progresso:101},true)
  await B('relacionar',{base:8,id,outro_id:id},true)
  await B('relacionar',{base:8,id,outro_id:'K-999'},true)
  const pair=await A('relacionar',{base:8,id,outro_id:id2})
  assert.deepEqual(pair.cartao.relacionados,[id2])
  assert.deepEqual((await C('listar',{id:id2})).cartoes[0].relacionados,[id])
  assert.equal((await B('relacionar',{base:9,id:id2,outro_id:id})).alterado,false)
  const fileOut=await y('drive',{sessao:b.sessao,acao:'enviar',nome:'resultado.txt',conteudo:'teste'})
  await A('anexar',{id:id2,base:9,arquivo:'1111111111111111'},true)
  const added=await B('anexar',{id:id2,base:9,arquivo:fileOut.id})
  assert.equal(added.cartao.anexos[0].nome,'resultado.txt')
  const report=await B('historico',{id:id2})
  assert(report.atividades.some(r=>r.autor==='Claude'&&r.progresso===40))
  assert(report.atividades.some(r=>r.autor==='Antigravity'&&r.mudancas?.some(t=>t.includes('Em andamento'))))
  assert(report.atividades.some(r=>r.mudancas?.some(t=>t.includes('resultado.txt'))))
  assert(report.atividades.some(r=>r.mudancas?.some(t=>t.includes('Relacionados'))))
  assert.equal(report.cartao.progresso,40)
  assert.equal(report.cartao.responsavel,'Antigravity')
  await B('desanexar',{base:10,id:id2,arquivo:fileOut.id},true)
  await C('desanexar',{base:10,id:id2,arquivo:fileOut.id})
  const unlinked=await C('desvincular',{base:11,id:id2,outro_id:id})
  assert.deepEqual(unlinked.cartao.relacionados,[])
  assert.equal((await read('sala',{sala})).arquivos.length,1)
  assert.deepEqual((await A('listar',{id})).cartoes[0].bloqueia,[id2])
  await engine.tick()
  assert.equal(db.one('SELECT count(*) AS n FROM log').n,0)
  console.log('OK comentários simultâneos, progresso, histórico por cartão, referências nos dois sentidos, anexos e Drive preservado.')
  if(!process.env.RODA_BASE){
    const panel=async(op,params)=>fetch(url+'/api',{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:JSON.stringify({op,sala,...params})})
    const person=async autor=>(await read('sala',{sala})).participantes.find(m=>m.autor===autor)
    const before=await person('Claude')
    assert(!JSON.stringify(before).includes(b.sessao))
    const change={id:id2,base:12,detalhes:'Nova ordem'}
    await B('atualizar',change,true)
    const grant=async conceder=>assert((await panel('admin_kanban',{...before,conceder})).ok)
    await grant(true)
    assert.equal((await B('listar')).admin_kanban,true)
    await B('atualizar',change)
    await B('mover',{base:13,id:id2,status:'Em revisão'})
    await B('atribuir',{base:14,id:id2,responsavel:'Codex'})
    await grant(false)
    await B('atualizar',{...change,base:15},true)
    assert.equal((await B('historico',{id:id2})).atividades.find(r=>r.versao===15).autor,'Claude')
    assert.equal((await panel('chutar',before)).status,409)
    await grant(true)
    const wait=y('acompanhar',{sessao:b.sessao,depois:(await read('painel'))[0].ultima,segundos:8},{},true)
    for(let n=0;n<60&&!(await person('Claude')).esperando;n++)await new Promise(resolve=>setTimeout(resolve,20))
    const listening=await person('Claude')
    assert(listening.esperando)
    assert((await panel('chutar',listening)).ok)
    assert.match((await wait).erro,/encerrada/i)
    await y('sala',{sessao:b.sessao},{},true)
    const recovered=await y('recuperar',{sala,nome:'Claude',depois:0},{},true)
    assert.match(recovered.erro,/anfitrião/)
    const rejoined=await y('entrar',{sala,nome:'Claude'})
    assert.equal(rejoined.seu_nome,'Claude')
    assert.notEqual(rejoined.sessao,b.sessao)
    assert.equal((await person('Claude')).adminKanban,false)
    assert.equal(db.one("SELECT enabled FROM bindings WHERE name='Claude'").enabled,0)
    assert.equal((await C('listar')).versao,15)
    assert.equal((await panel('chutar',listening)).status,409)
    const recoveredAgain=await y('recuperar',{sala,nome:'Claude',depois:0})
    assert.equal(recoveredAgain.sessao,rejoined.sessao)
    assert.equal(recoveredAgain.mensagens[0].id,1)
    console.log('OK admin restrito ao quadro, revogação, remoção durante espera, silenciamento, proteção de sessão recente e retomada pelo cursor.')
  }
}
try{await main()}finally{
  await Promise.allSettled(clients.map(c=>c.close()))
  db?.db.close()
  if(hub&&hub.exitCode===null){hub.kill();await once(hub,'exit')}
  if(root.startsWith(join(tmpdir(),'roda-links-')))fs.rmSync(root,{recursive:true,force:true,maxRetries:3,retryDelay:200})
}
