import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
const url=process.env.RODA_TEST_URL||'http://127.0.0.1:49771'
const {admin}=JSON.parse(readFileSync(process.env.RODA_TEST_AUTH||'test.local.json'))
const headers={Authorization:'Bearer '+admin,'Content-Type':'application/json'}
export async function call(op,sala,args={},status=200){
  const r=await fetch(url+'/api',{method:'POST',headers,body:JSON.stringify({op,sala,...args})})
  const data=await r.json()
  assert.equal(r.status,status,op+' '+(data.erro||r.status))
  return data
}
const rooms=[]
async function create(){
  const room=await call('criar_sala',null,{nome:'Teste isolado '+crypto.randomUUID().slice(0,8)})
  rooms.push(room)
  return room.id
}
const clients=[]
async function agent(id,nome){
  const token=await call('credencial',id,{nome})
  const client=new Client({name:nome,version:'1'})
  await client.connect(new StreamableHTTPClientTransport(new URL(url+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token.chave}}}))
  clients.push(client)
  assert.equal((await client.listTools()).tools.length,14)
  let sessao
  const exec=async(name,args={},err=false)=>{
    const res=await client.callTool({name,arguments:{sessao,...args}})
    assert.equal(!!res.isError,err,name+' '+(res.isError&&!err?res.content[0].text.slice(0,160):''))
    return JSON.parse(res.content[0].text)
  }
  const joined=await exec('entrar',{sala:id,nome})
  sessao=joined.sessao
  assert.equal((await exec('recuperar',{sala:id,nome})).sessao,sessao)
  return {exec,sessao,k:(acao,p={},err)=>exec('kanban',{acao,...p},err)}
}
try{
  assert.equal((await fetch(url+'/api',{method:'POST'})).status,401)
  assert.equal((await fetch(url+'/mcp',{method:'POST',headers})).status,401)
  assert.equal((await fetch(url+'/api',{method:'POST',headers:{...headers,origin:'https://example.org'}})).status,403)
  const id=await create(),other=await create()
  const a=await agent(id,'Alfa'),b=await agent(id,'Beta')
  await a.exec('entrar',{sala:other},true)
  await a.exec('sala',{sessao:b.sessao},true)
  const wait=a.exec('acompanhar',{depois:0,segundos:10})
  await b.exec('enviar',{texto:'Uma bússola cor de cobre orienta a expedição no deserto.'})
  assert.equal((await wait).mensagens[0].autor,'Beta')
  console.log('OK MCP Streamable HTTP, duas chaves, sessão, escopo, espera e mensagens')
  const doc=await a.exec('editar_documento',{acao:'criar',tipo:'Spec',titulo:'Rota',conteudo:'Destino azul'})
  const edit={acao:'substituir',doc:doc.id,base:1,trecho:'azul',conteudo:'verde',resumo:'Revisão'}
  await b.exec('editar_documento',edit)
  await a.exec('editar_documento',edit,true)
  assert.equal((await a.exec('versoes',{acao:'comparar',doc:doc.id,de:1,ate:2})).inseridas,1)
  const old=await a.exec('buscar_contexto',{consulta:'Destino azul'})
  assert.equal(old.resultados.find(x=>x.ref===doc.id+'@1')?.versao_antiga,true)
  const file=await a.exec('drive',{acao:'enviar',nome:'amostra.md',conteudo:'Olá, Drive!'})
  assert.equal((await b.exec('drive',{acao:'ler',id:file.id})).conteudo,'Olá, Drive!')
  const bytes=new Uint8Array(105000).fill(7)
  const up=await fetch(url+'/upload?sala='+id+'&nome=abc.bin',{method:'POST',headers,body:bytes})
  assert.equal(up.status,200,'upload binário')
  const file2=await up.json()
  const down=sala=>fetch(url+'/download?sala='+sala+'&id='+file2.id,{method:'POST',headers})
  assert.equal((await down(other)).status,404)
  assert.deepEqual(new Uint8Array(await (await down(id)).arrayBuffer()),bytes)
  console.log('OK revisão, conflito, diff, arquivos MCP, envio binário, isolamento e leitura R2')
  const [c1,c2]=await Promise.all([a.k('criar',{atividade:'Iniciar',base:0}),b.k('criar',{atividade:'Finalizar',base:0})])
  const attempts=await Promise.allSettled([a.k('assumir',{base:1,id:c1.id}),b.k('assumir',{base:1,id:c1.id})])
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
  const task=(await a.k('listar',{id:c1.id})).cartoes[0]
  const [owner,guest]=task.responsavel==='Alfa'?[a,b]:[b,a]
  await guest.k('mover',{base:2,id:c1.id,status:'Concluído'},true)
  const both=await Promise.all([owner.k('atualizar',{id:c1.id,base:2,detalhes:'Revisar o porto'}),guest.k('atualizar',{id:c2.id,base:1,depende_de:[c1.id]})])
  await guest.k('assumir',{id:c2.id,base:2},true)
  await owner.k('atualizar',{id:c1.id,base:3,depende_de:[c2.id]},true)
  await guest.k('comentar',{id:c1.id,comentario:'Em análise',progresso:30})
  await owner.k('anexar',{id:c1.id,arquivo:file.id,base:3})
  await owner.k('relacionar',{id:c1.id,outro_id:c2.id,base:4})
  assert.equal((await owner.k('historico',{id:c1.id})).total,6)
  const agentInfo=(await call('sala',id)).participantes.find(x=>x.autor!==task.responsavel)
  await call('admin_kanban',id,{...agentInfo,conceder:true})
  await guest.k('mover',{id:c1.id,base:5,status:'Concluído'})
  assert.equal((await guest.k('assumir',{id:c2.id,base:2})).cartao.status,'Em andamento')
  console.log('OK disputa pelo cartão, edições concorrentes, progresso, dependências, anexos, relações, histórico e administrador')
  const exact=await a.exec('buscar_contexto',{consulta:'bússola'})
  assert.ok(exact.resultados.some(r=>r.tipo==='mensagem'&&Number(r.ref)>0))
  assert.deepEqual((await call('buscar_contexto',other,{consulta:'bússola'})).resultados,[])
  if(url.startsWith('https:')){
    let ok=false
    for(let i=0;i<26;i++){
      await new Promise(r=>setTimeout(r,5000))
      const semantic=await a.exec('buscar_contexto',{consulta:'Qual instrumento serviu para encontrar o caminho na areia?'})
      if(semantic.modo==='híbrida'&&semantic.resultados.some(r=>r.texto.includes('bússola'))){ok=true;break}
    }
    assert.ok(ok,'Resultado semântico do Vectorize')
    console.log('OK Workers AI e Vectorize com expressão diferente do texto de origem')
  }
  const ticket=await call('preparar_exclusao',id)
  await b.exec('enviar',{texto:'Uma alteração posterior'})
  await call('excluir_sala',id,{token:ticket.token,confirmacao:ticket.nome},409)
  const fresh=(await call('sala',id)).participantes.find(x=>x.autor==='Beta')
  await call('chutar',id,fresh)
  await b.exec('sala',{},true)
  await b.exec('recuperar',{sala:id},true)
  console.log('OK busca com fontes, isolamento entre salas, confirmação expirada e expulsão')
}finally{
  await Promise.allSettled(clients.map(c=>c.close()))
  for(const r of rooms){
    const {token,nome}=await call('preparar_exclusao',r.id)
    assert.equal(nome,r.nome)
    await call('excluir_sala',r.id,{token,confirmacao:nome})
    await call('sala',r.id,{},404)
  }
}
