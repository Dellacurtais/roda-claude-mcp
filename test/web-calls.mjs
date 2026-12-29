// Exercise the real MCP and panel routes against the isolated accounts Worker.
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

async function setup({db,call,api,owner,guest}){
  const sala=(await api(owner,'criar_sala',{nome:'Chamados',espaco:'equipe'})).id
  const host=(op,p={})=>api(owner,op,{...p,sala})
  async function agent(nome,prefix,viewer=owner){
    let key
    if(prefix||viewer!==owner){
      key='roda_'+randomBytes(32).toString('hex')
      const {identidade}=await api(viewer,'perfil')
      await db.prepare('INSERT INTO acessos(chave,id,sala,nome,data,conta) VALUES(?,?,?,?,?,?)')
        .bind(createHash('sha256').update(key).digest('hex'),prefix?prefix+sala:randomBytes(10).toString('hex'),sala,nome,Date.now(),identidade).run()
    }else key=(await api(viewer,'credencial',{sala,nome})).chave
    let sessao
    const exec=async(name,args={},fail=false)=>{
      const r=await call('/mcp',{method:'POST',headers:{authorization:'Bearer '+key,accept:'application/json, text/event-stream','content-type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{sessao,...args}}})})
      const data=await r.json()
      assert.equal(!!data.result?.isError,fail,name+' '+(data.result?.content?.[0]?.text||data.error?.message)?.slice(0,130))
      return JSON.parse(data.result.content[0].text)
    }
    sessao=(await exec('entrar',{sala,nome})).sessao
    return {exec,send:(chamar,texto='Pode verificar?',extra={})=>exec('enviar',{texto,chamar,...extra}),
      card:(acao,params)=>exec('kanban',{acao,...params}),read:(depois,params)=>exec('acompanhar',{depois,...params})}
  }
  async function link(app){
    const row=(await host('salas_web',{app})).salas.find(r=>r.sala===sala)
    assert.ok(row)
    return reservar=>host('despertar_web',{app,vinculo:row.vinculo,depois:row.cursor,reservar})
  }
  const g='Gemini-Web',c='Claude-Web',w='ChatGPT-Web'
  const desktop=await agent('Codex'),other=await agent('Outro',null,guest)
  const gemini=await agent(g,'gemini-'),claude=await agent(c,'claude-'),web=await agent(w,'web-')
  const G=await link('gemini'),C=await link('claude'),W=await link('chatgpt')
  const empty=async get=>assert.equal((await get()).estado,'vazio')
  const pending=async get=>assert.ok(['agrupando','pronto'].includes((await get()).estado))
  const latest=async()=>(await host('ler')).cursor
  async function listen(){
    const promise=gemini.read(await latest(),{segundos:15})
    for(let i=0;i<40;i++){
      const {participantes}=await host('sala')
      if(participantes.some(p=>p.autor===g&&p.esperando))return {promise}
      await delay(80)
    }
    assert.fail('O destinatário não iniciou a escuta')
  }
  return {sala,host,g,c,w,desktop,other,gemini,claude,web,G,C,W,empty,pending,listen}
}

async function everyone(ctx){
  const {sala,host,c,w,desktop,claude,web,G,C,W,empty,pending,listen}=await setup(ctx)
  const allEmpty=()=>Promise.all([G,C,W].map(empty))
  await ctx.api(ctx.guest,'enviar',{sala,texto:'@todos de outra conta'})
  await host('enviar',{texto:'> @todos\n\n`@todos` [@todos](https://example.org) @todos2 nome@todos.dev\n📎 @todos.txt'})
  await desktop.send(undefined,'@todos aviso automático')
  await allEmpty()
  const {promise}=await listen()
  const group=await host('enviar',{texto:'@TODOS, @Claude-Web e @todos podem revisar?'})
  assert.equal((await promise).mensagens[0].id,group.id)
  await empty(G)
  await pending(C)
  await pending(W)
  await delay(4150)
  for(const get of [C,W]){
    const both=await Promise.all([get(group.id),get(group.id)])
    assert.equal(both.filter(r=>r.estado==='reservado').length,1)
  }
  await allEmpty()
  await host('repasses_web',{ativo:true})
  await claude.send(w,'Veja o pedido')
  await web.card('criar',{base:0,atividade:'Segunda chamada',responsavel:c})
  await desktop.send(c)
  await allEmpty()
  await host('enviar',{texto:'Continuem o trabalho.'})
  await desktop.send(c)
  assert.equal((await C()).estado,'intervalo')
  const card=await host('kanban',{acao:'criar',base:0,atividade:'Conferir'})
  await host('kanban',{acao:'comentar',id:card.id,comentario:'@todos podem olhar?'})
  assert.equal((await W()).estado,'intervalo')
  console.log('OK @todos humano no chat e no Kanban, duas abas ociosas, uma em escuta, uma reserva por agente, sem repasses em cadeia')
}

export async function testCalls(ctx){
  await everyone(ctx)
  const {api,guest}=ctx
  const {sala,host,g,c,w,desktop,other,gemini,claude,web,G,C,W,empty,pending,listen}=await setup(ctx)
  await desktop.send(g)
  await empty(G)
  for(const chamar of ['@todos','@Codex','NãoExiste'])await desktop.exec('enviar',{chamar,texto:'Inválido'},true)
  assert.equal((await host('repasses_web',{ativo:true})).ativo,true)
  assert.equal((await api(guest,'repasses_web',{sala})).ativo,false)
  await api(guest,'repasses_web',{sala,ativo:true})
  await other.send(g)
  await desktop.send(undefined,'O @Gemini-Web já comentou. @todos')
  await empty(G)
  const {promise:live}=await listen()
  const direct=await desktop.send('@gemini-web')
  const arrived=await live
  assert.equal(arrived.mensagens[0].texto,'@Gemini-Web Pode verificar?')
  assert.equal(arrived.mensagens[0].chamar,g)
  assert.equal(arrived.cursor,direct.id)
  await empty(G)
  const task=await desktop.card('criar',{atividade:'Checar os dados',responsavel:g,base:0})
  const between=await G()
  assert.equal(between.estado,'agrupando')
  assert.ok(between.espera>4000)
  await gemini.card('listar',{id:task.id})
  await empty(G)
  const follow=await desktop.card('comentar',{id:task.id,comentario:'Veja o item.',chamar:g})
  const read=await gemini.read(task.mensagem)
  assert.equal(read.mensagens[0].id,follow.mensagem)
  assert.match(read.mensagens[0].texto,/^\[K-001\] @Gemini-Web Veja o item\./)
  await empty(G)
  console.log('OK escuta ativa e entre consultas, conta isolada, tarefa lida, comentário, @ simples e destinatários inválidos')
  const first=await desktop.send(c,'@Claude-Web uma vez')
  const msg=(await host('ler')).mensagens.at(-1)
  assert.equal(msg.texto,'@Claude-Web uma vez')
  await pending(C)
  await host('repasses_web',{ativo:false})
  await host('repasses_web',{ativo:true})
  await empty(C)
  const before=await desktop.card('criar',{atividade:'Tarefa @Claude-Web',responsavel:w,base:0})
  await pending(W)
  await host('kanban',{acao:'atribuir',id:before.id,base:1,responsavel:''})
  await empty(W)
  await desktop.card('comentar',{id:before.id,comentario:'Veja @Claude-Web'})
  await empty(C)
  const review=await desktop.card('atualizar',{id:before.id,base:2,revisor:c,status:'Em revisão'})
  await pending(C)
  const msg2=await other.send(w)
  await empty(W)
  await delay(4150)
  const ready=await C()
  assert.equal(ready.estado,'pronto')
  assert.equal(ready.evento,review.mensagem)
  assert.equal((await C(first.id)).estado,'pronto')
  const both=await Promise.all([C(ready.evento),C(ready.evento)])
  assert.equal(both.filter(r=>r.estado==='reservado').length,1)
  await empty(C)
  // Neither source nor woken target can start an automatic chain. They
  // can still communicate, including without a reply ID and via Kanban.
  await claude.send(w,'Passe adiante',{resposta:ready.evento})
  await claude.card('criar',{atividade:'Novamente',responsavel:w,base:0})
  await desktop.send(w)
  await claude.send('Codex')
  await empty(W)
  await host('enviar',{texto:'Outra rodada'})
  const next=await desktop.card('criar',{atividade:'Agora sim',responsavel:w,base:0})
  await pending(W)
  await delay(4150)
  assert.equal((await W()).evento,next.mensagem)
  await web.read(msg2.id)
  assert.equal((await W(next.mensagem)).estado,'vazio')
  await empty(W)
  await host('repasses_web',{ativo:false})
  await host('kanban',{acao:'comentar',id:next.id,comentario:'@Claude-Web confira o resultado.'})
  assert.equal((await C()).estado,'intervalo')
  console.log('OK menção da pessoa no Kanban funciona sem repasses e respeita o intervalo')
  console.log('OK revisão, reatribuição, duas reservas, nenhuma cadeia, nova rodada e leitura antes da reserva')
}
