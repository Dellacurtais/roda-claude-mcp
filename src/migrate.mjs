import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {config,relay,remote} from './online.mjs'
import {check,Problem} from './store.mjs'
import {tables,whereRoom,asValues} from './transfer.js'
import {title,parse,rev,deps,prerequisite,related,attachments} from './cards.js'
import {indexHistory,indexComments} from './activity.js'

const sha=data=>createHash('sha256').update(data).digest('hex')
const hash=value=>sha(JSON.stringify(value))
function batchRows(table,rows,parts,chunks){
  let data=[],size=0,offset=0
  const flush=()=>{
    if(!data.length)return
    parts.push({table,offset,count:data.length,hash:hash(data)})
    chunks.push(data)
    offset+=data.length
    data=[];size=0
  }
  for(const row of asValues(table,rows)){
    const len=Buffer.byteLength(JSON.stringify(row))+1
    if(size+len>400000||data.length>=160)flush()
    data.push(row);size+=len
  }
  flush()
}
async function boardData(rows){
  const {docs,revisoes,mensagens,arquivos,cartoes,anexos,relacoes,atividade}=rows
  const board=docs.find(d=>d.titulo===title)
  if(!board)return 0
  const versions=revisoes.filter(r=>r.doc===board.id)
  const model=parse(versions.at(-1))
  const comments=indexComments(),history=indexHistory()
  await comments.sync(async()=>({mensagens,cursor:mensagens.at(-1)?.id||0,mais:false}))
  for(const card of model.cards){
    const id=card.id
    const events=await history(model,v=>versions[v-1],id,comments,arquivos)
    const last=events.find(e=>e.tipo==='alteracao')
    check(last,'Não foi possível recuperar a criação de '+id+'.')
    cartoes.push({id,atividade:card.name,responsavel:card.owner,status:card.status,prioridade:card.priority,
      detalhes:card.detail.replace(rev,' ').replace(deps,' ').trim(),revisor:card.detail.match(rev)?.[1]||'',
      versao:last.versao,atualizado:last.data})
    for(const b of new Set(prerequisite(card)))relacoes.push({a:id,b,tipo:'depende'})
    for(const b of related(model,id))if(id<b)relacoes.push({a:id,b,tipo:'relacionado'})
    for(const arquivo of attachments(model,id))anexos.push({cartao:id,arquivo})
    for(const e of events.reverse())atividade.push({...e,cartao:id,mudancas:e.mudancas?JSON.stringify(e.mudancas):null})
  }
  atividade.sort((a,b)=>a.data-b.data)
  for(const name of ['cartoes','relacoes','anexos']){
    const keys=tables[name][1].split(',')
    rows[name].sort((a,b)=>{
      for(const k of keys)if(a[k]!==b[k])return a[k]<b[k]?-1:1
      return 0
    })
  }
  return board.atual
}
export async function snapshot(store,id){
  const {nome,descricao,criada}=store.room(id)
  const data={cartoes:[],anexos:[],relacoes:[],atividade:[]}
  for(const [name,[fields,order]] of Object.entries(tables)){
    if(Object.hasOwn(data,name))continue
    const names=fields.replace('id_local','id,id AS id_local')
    data[name]=store.all('SELECT '+names+' FROM '+name+' WHERE '+whereRoom(name)+' ORDER BY '+order,id)
  }
  const latest=new Map()
  for(const {doc,versao,conteudo,autor,data:date,resumo,hash:expected,pai} of data.revisoes){
    const prev=latest.get(doc)
    check(versao===(prev?.v??0)+1&&pai===(prev?.h??null)&&hash([doc,versao,conteudo,autor,date,resumo,pai])===expected,
      'A cadeia de revisões de um documento está incompleta. A origem foi preservada.')
    latest.set(doc,{h:expected,v:versao})
  }
  check(data.docs.every(d=>d.atual===latest.get(d.id)?.v),'Documento sem revisão atual.')
  const quadro=await boardData(data)
  const parts=[],chunks=[],totais={}
  for(const name of Object.keys(tables)){
    totais[name]=data[name].length
    batchRows(name,data[name],parts,chunks)
  }
  const manifesto={nome,descricao,criada,quadro,totais,parts}
  return {origem:hash(['roda-v1',id,criada]),assinatura:hash(manifesto),manifesto,chunks,files:data.arquivos,
    tamanho:data.arquivos.reduce((n,f)=>n+f.tamanho,0)}
}

// Só o painel de loopback cria tarefas. O destino é sempre o Worker já vinculado.
export async function sendSnapshot(store,id,cfg,plan,job,send=relay){
  const {origem,assinatura,manifesto,chunks,files}=plan
  async function request(acao,args={},binary){
    const endpoint='/importar?'+new URLSearchParams({origem,assinatura,acao,...(binary?{arquivo:args.id}:{})})
    const body=binary??JSON.stringify(args)
    for(let attempt=0;;attempt++){
      try{
        const response=await send(cfg,endpoint,body)
        const result=await response.json().catch(()=>({}))
        if(!response.ok||!result.sala)throw new Problem(result.erro||'Confira a versão do servidor em nuvem.',response.status||502)
        check(remote(result.sala),'Resposta da nuvem inválida.')
        return result
      }catch(e){
        if(attempt>=3||e instanceof Problem&&e.status<500&&e.status!==429)throw e
        await delay(800*2**attempt)
      }
    }
  }
  job.etapa='Preparando sala privada'
  const start=await request('abrir',{manifesto})
  if(start.pronta)return start
  job.etapa='Copiando histórico, documentos e Kanban'
  let step=start.passo
  for(;step<chunks.length;step++){
    await request('gravar',{passo:step,rows:chunks[step]})
    job.lotes=step+1
  }
  const done=new Set(start.recebidos)
  const pending=files.filter(f=>!done.has(f.id))
  job.etapa='Enviando e conferindo arquivos'
  job.enviados=files.length-pending.length
  let error
  async function upload(){
    while(!error&&pending.length){
      const f=pending.shift()
      try{
        const {bytes}=store.file(id,f.id)
        check(f.tamanho===bytes.byteLength&&sha(bytes)===f.sha256,'Falha na verificação de um anexo local.')
        const response=await request('arquivo',f,bytes)
        check(response.sha256===f.sha256,'Falha na conferência do Drive.')
        job.enviados++
      }catch(e){error=e}
    }
  }
  await Promise.all([upload(),upload(),upload()])
  if(error)throw error
  job.etapa='Conferindo dados gravados na nuvem'
  for(;step<chunks.length*2;step++){
    await request('conferir',{passo:step})
    job.lotes=step+1
  }
  check((await snapshot(store,id)).assinatura===assinatura,'A sala mudou durante a cópia. Tente de novo.',409)
  job.etapa='Concluindo a transferência'
  return request('concluir')
}
export function migrations(store){
  const jobs=new Map()
  const busy=id=>jobs.get(id)?.estado==='copiando'
  const available=id=>check(!busy(id),'Sala em transferência. Tente novamente após a conclusão.',409)
  async function run(id,job,cfg){
    try{
      const plan=await snapshot(store,id)
      Object.assign(job,{totais:plan.manifesto.totais,tamanho:plan.tamanho,totalLotes:plan.chunks.length*2})
      const res=await sendSnapshot(store,id,cfg,plan,job)
      check(res.pronta&&res.assinatura===plan.assinatura,'A nuvem ainda não confirmou a cópia.')
      check((await snapshot(store,id)).assinatura===plan.assinatura,'A origem mudou. Confira as duas salas antes de arquivar.',409)
      store.transaction(()=>{
        store.run('INSERT INTO transferidas VALUES(?,?) ON CONFLICT(sala) DO UPDATE SET destino=excluded.destino',id,res.sala)
        store.run('UPDATE salas SET arquivada=1 WHERE id=?',id)
      })
      for(const a of store.sessions.values())if(a.sala===id)store.leave(a)
      store.notify(id,'salas')
      Object.assign(job,{estado:'concluida',etapa:'Cópia conferida',destino:res.sala})
    }catch(e){
      Object.assign(job,{estado:'erro',erro:e instanceof Problem?e.message:'Transferência interrompida. Verifique a conexão e tente de novo. A sala local foi preservada.'})
    }
  }
  return {available,active:()=>[...jobs.keys()].some(busy),control(p){
    const {id,nome,arquivada}=store.room(p.sala)
    const job=jobs.get(id)
    if(p.acao==='estado')return job||{estado:'ociosa'}
    check(p.acao==='iniciar'&&p.confirmacao===nome,'Confirme o nome da sala para mover.')
    if(busy(id))return job
    check(!arquivada,'A sala está arquivada.',409)
    const cfg=config(store.home)
    check(cfg,'Vincule o computador ao Roda Cloud antes de mover.')
    const next={estado:'copiando',etapa:'Conferindo a sala local',enviados:0,lotes:0}
    jobs.set(id,next)
    void run(id,next,cfg)
    return next
  }}
}
