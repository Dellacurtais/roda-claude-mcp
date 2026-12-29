import {parse,related,blocks,prerequisite,rev,attachments} from './cards.js'

// O chat já tem autor, hora, ordem e persistência, inclusive na primeira versão
// do servidor. Uma mensagem é uma atualização, sem editar a descrição do cartão.
export function commentText(id,text,progress){
  if(!/^K-\d{1,8}$/.test(id))throw Error('Informe o ID do cartão.')
  if(typeof text!=='string'||!text.trim()||text.trim().length>4000)throw Error('Escreva um comentário de até 4.000 caracteres.')
  if(progress!=null&&(!Number.isInteger(progress)||progress<0||progress>100))throw Error('Informe um percentual inteiro de 0 a 100.')
  return '['+id+(progress==null?'':' · '+progress+'%')+'] '+text.trim()
}
export function comment(m){
  if(m.tipo!=='texto')return null
  const match=/^\[(K-\d{1,8})(?:\s*(?:·|-)\s*(100|[1-9]?\d)%)?\]\s+(\S[\s\S]*)$/i.exec(m.texto)
  if(!match)return null
  return {tipo:'comentario',id:match[1].toUpperCase(),mensagem:m.id,autor:m.autor,data:m.data,
    comentario:match[3],progresso:match[2]==null?null:Number(match[2])}
}
export function indexComments(){
  const byID=new Map()
  let cursor=0
  const get=id=>byID.get(id)||[]
  function add(list){
    for(const m of list){
      if(m.id<=cursor)continue
      const item=comment(m)
      if(item){
        if(!byID.has(item.id))byID.set(item.id,[])
        byID.get(item.id).push(item)
      }
    }
  }
  async function sync(read){
    let next
    do{
      const start=cursor
      next=await read({depois:start,limite:100,so_cartoes:true})
      // Outra abertura do painel pode ter terminado esta página primeiro.
      if(start!==cursor)continue
      add(next.mensagens)
      cursor=Math.max(cursor,next.cursor)
      if(next.mais&&cursor===start)throw Error('Não foi possível avançar nas atividades.')
    }while(next.mais)
  }
  function info(c){
    const rows=get(c.id)
    const progress=rows.findLast(t=>t.progresso!==null)?.progresso
    return {comentarios:rows.length,progresso:c.status==='Concluído'?100:progress??null}
  }
  return {sync,get,info}
}

function snapshot(model){
  const map=new Map()
  for(const card of model.cards){
    const {id,name,owner,priority,status,detail}=card
    map.set(id,{
      atividade:name,responsavel:owner?'@'+owner:'Livre',status,prioridade:priority,
      detalhes:detail,revisor:detail.match(rev)?.[1]||'',
      depende_de:prerequisite(card).join(', '),bloqueia:blocks(model,id).join(', '),
      relacionados:related(model,id).sort().join(', '),arquivos:attachments(model,id)
    })
  }
  return map
}
const labels={atividade:'Título',responsavel:'Responsável',status:'Status',prioridade:'Prioridade',detalhes:'Detalhes',
  revisor:'Revisor',depende_de:'Depende de',bloqueia:'Bloqueia',relacionados:'Relacionados'}
function diff(old,current,files){
  if(!old)return ['Criou o cartão · '+current.atividade+' · '+current.status+' · '+current.responsavel]
  if(!current)return ['Removeu o cartão']
  const out=[]
  for(const [after,before,action] of [[current,old,'Anexou'],[old,current,'Desvinculou']]){
    for(const id of after.arquivos)if(!before.arquivos.includes(id)){
      const f=files.find(f=>f.id===id)
      out.push(action+' · '+(f?.nome||id))
    }
  }
  for(const key of Object.keys(labels))if(old[key]!==current[key]){
    if(key==='detalhes')out.push('Atualizou os detalhes')
    else out.push(labels[key]+' · '+(old[key]||'—')+' → '+(current[key]||'—'))
  }
  return out
}

// Calcula a atividade a partir das revisões reais. Nenhum texto de resumo
// determina a autoria. Guarda apenas as diferenças e o último estado do quadro.
export function indexHistory(){
  let version=0,previous=new Map(),tail=Promise.resolve(),gap=false
  const records=new Map()
  async function sync(model,read,files){
    for(let v=version+1;v<=model.doc.versao;v++){
      const doc=v===model.doc.versao?model.doc:await read(v)
      let current
      try{current=snapshot(parse(doc))}catch{gap=true;version=v;continue}
      const keys=new Set([...previous.keys(),...current.keys()])
      for(const id of keys){
        const changes=diff(previous.get(id),current.get(id),files)
        if(!changes.length)continue
        if(!records.has(id))records.set(id,[])
        records.get(id).push({tipo:'alteracao',id,autor:doc.autor,data:doc.data,versao:v,mudancas:changes,
          ...(gap?{aviso:'Há revisões intermediárias fora do formato do quadro.'}:{})})
      }
      previous=current;version=v;gap=false
    }
  }
  return async(model,read,id,comments,files=[])=>{
    const pending=tail.then(()=>sync(model,read,files))
    tail=pending.catch(()=>{})
    await pending
    return [...(records.get(id)||[]),...comments.get(id)].sort((a,b)=>b.data-a.data||(b.mensagem??b.versao)-(a.mensagem??a.versao))
  }
}
