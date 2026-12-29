import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {empty,encode,parse,title,levels,statuses,prerequisite,rev,deps,validateCard,related,blocks,relate,attachments} from './cards.js'
import {commentText,indexComments,indexHistory} from './activity.js'

export {fields} from './tools.js'
const cleanName=s=>s.replace(/^@/,'')
const same=(a,b)=>a.normalize('NFC').toLowerCase()===b.normalize('NFC').toLowerCase()
function check(ok,message){if(!ok)throw Error(message)}

function exposed(c,model,files,comments){
  return {id:c.id,atividade:c.name,responsavel:c.owner||null,status:c.status,prioridade:c.priority,detalhes:c.detail,
    relacionados:related(model,c.id),bloqueia:blocks(model,c.id),
    anexos:attachments(model,c.id).map(id=>files.find(f=>f.id===id)||{id,indisponivel:true}),...comments?.info(c),
    revisor:c.detail.match(rev)?.[1]||null,depende_de:prerequisite(c)}
}
function possibleOwners(home,summary,cards){
  const names=new Set([...summary.participantes.map(m=>m.autor),...cards.map(c=>c.owner).filter(Boolean),'Você'])
  const file=join(home,'..','despertar','chamados.sqlite')
  // Só os nomes da própria sala, inclusive os de agentes vinculados que saíram.
  if(existsSync(file)){
    let db
    try{
      db=new DatabaseSync(file,{readOnly:true})
      for(const b of db.prepare('SELECT name FROM bindings WHERE room=?').all(summary.sala.id))names.add(b.name)
    }catch{}finally{db?.close()}
  }
  return [...names]
}
function edit(model,p,actor,owners,admin){
  const {cards}=model
  const creating=p.acao==='criar'
  const existing=cards.find(c=>c.id===p.id)
  check(creating?!p.id&&p.atividade:existing,creating?'Informe atividade e deixe o ID em branco.':'Informe o ID de um cartão existente.')
  const member=value=>{
    const who=cleanName(value)
    const found=owners.find(n=>same(n,who))
    check(found,'Participante ausente. Confira os nomes da sala.')
    return found
  }
  const next=Math.max(0,...cards.map(c=>Number(c.id.slice(2))))+1
  const c=creating?{id:'K-'+String(next).padStart(3,'0'),name:p.atividade,owner:'',status:'A fazer',priority:'Normal',detail:''}:{...existing}
  const own=admin||!c.owner||same(actor,c.owner)
  const reviewing=c.status==='Em revisão'&&same(c.detail.match(rev)?.[1]||'',actor)
  check(own||reviewing&&['atualizar','mover'].includes(p.acao),'Este cartão pertence a @'+c.owner+'. Peça o repasse ao responsável.')
  check(creating||admin||c.status!=='Arquivado','Reabra o cartão arquivado no painel antes de editar.')
  if(!own)check(!p.atividade&&!p.prioridade&&!p.revisor&&!p.depende_de,'Somente o responsável ou administrador pode editar estes campos.')
  if(p.acao==='assumir'){
    check(!c.owner||same(c.owner,actor),'Para trocar o responsável use atribuir.')
    check(!['Em revisão','Concluído'].includes(c.status),'O cartão já foi entregue.')
    c.owner=actor;c.status='Em andamento'
  }
  if(p.acao==='atribuir')check(p.responsavel,'Informe o novo responsável.')
  if(p.responsavel){
    check(creating||p.acao==='atribuir','Para transferir uma atividade use atribuir.')
    c.owner=member(p.responsavel)
  }
  if(p.acao==='mover')check(p.status,'Informe o novo status.')
  if(p.status){
    check(creating||p.acao==='mover','Para mudar o status use mover.')
    if(!own)check(['Concluído','Em andamento','A fazer'].includes(p.status),'O revisor pode aprovar ou devolver o cartão.')
    c.status=p.status
  }
  if(p.atividade)c.name=p.atividade
  if(p.prioridade)c.priority=p.prioridade
  // Notas e metadados permanecem legíveis e editáveis pelos clientes antigos.
  const previousReviewer=c.detail.match(rev)?.[1]
  const previousDeps=prerequisite(c)
  let notes=(p.detalhes??c.detail).trim()
  const reviewer=p.revisor?member(p.revisor):notes.match(rev)?.[1]||previousReviewer
  const requires=p.depende_de??(deps.test(notes)?prerequisite({detail:notes}):previousDeps)
  if(p.detalhes!==undefined||p.depende_de!==undefined||p.revisor){
    notes=notes.replace(rev,' ').replace(deps,' ').trim()
    check(!rev.test(notes)&&!deps.test(notes),'Use uma indicação de revisor e uma lista de dependências.')
    c.detail=[notes,reviewer?'Revisor: @'+reviewer:'',requires.length?'Depende de: '+[...new Set(requires)].join(', '):''].filter(Boolean).join('\n')
  }
  validateCard(cards,c,p.acao==='assumir'||!!p.status)
  if(creating)model.lines.splice(model.at,0,encode(c))
  else model.lines[existing.line]=encode(c)
  const conteudo=model.lines.join('\n')
  const confirm=parse({conteudo}).cards.find(item=>item.id===c.id)
  check(confirm,'A alteração não pôde ser representada no quadro.')
  return {card:confirm,conteudo}
}

// Usa as operações de documentos já disponíveis na versão anterior do servidor.
// Só serializa o primeiro cartão entre processos. As demais edições usam base.
export async function boardCall({p,actor,request,signal,home}){
  check(actor,'Use a sessão retornada por entrar nesta conversa.')
  async function read(op,other={}){
    const result=await request({sessao:p.sessao,op,...other},signal)
    const value=JSON.parse(result.content[0].text)
    check(!result.isError,value.erro||'Falha ao consultar o Roda.')
    return value
  }
  let lock
  try{
    if(p.acao==='criar'&&p.base===0){
      lock=new DatabaseSync(join(home,'kanban-lock.sqlite'))
      try{lock.exec('BEGIN IMMEDIATE')}catch{throw Error('Outro agente está criando o quadro. Use listar novamente.')}
    }
    const summary=await read('sala')
    const matches=summary.documentos.filter(d=>d.titulo===title)
    check(matches.length<=1,'Há dois quadros com o mesmo título. Confira os documentos no painel.')
    const doc=matches[0]
    const model=doc?parse(await read('documentos',{acao:'ler',doc:doc.id})):empty()
    const base=model.doc.versao
    const owners=possibleOwners(home,summary,model.cards)
    const files=summary.arquivos,admin=summary.eu?.adminKanban===true
    actor=summary.eu?.autor||actor
    const show=(card,state=model,comments)=>exposed(card,state,files,comments)
    const current=model.cards.find(c=>c.id===p.id)
    if(p.acao!=='listar'&&p.acao!=='criar')check(current,'Informe o ID de um cartão existente.')
    if(p.acao==='comentar'){
      check(current.status!=='Arquivado','Reabra o cartão antes de comentar.')
      const sent=await read('enviar',{texto:commentText(p.id,p.comentario,p.progresso)})
      return {versao:base,id:p.id,mensagem:sent.id,autor:sent.autor,progresso:p.progresso,publicado:true}
    }
    if(['listar','historico'].includes(p.acao)){
      const comments=indexComments()
      if(doc)await comments.sync(args=>read('ler',args))
      if(p.acao==='historico'){
        const history=await indexHistory()(model,versao=>read('documentos',{acao:'ler',doc:doc.id,versao}),p.id,comments,files)
        const pagina=p.pagina||1,offset=(pagina-1)*20
        return {versao:base,cartao:show(current,model,comments),pagina,total:history.length,mais:history.length>offset+20,atividades:history.slice(offset,offset+20)}
      }
      return {versao:base,doc:doc?.id||null,seu_nome:actor,admin_kanban:admin,administradores:summary.participantes.filter(m=>m.adminKanban).map(m=>m.autor),participantes:summary.participantes.map(m=>m.autor),
        responsaveis:owners,cartoes:model.cards.filter(c=>p.id?c.id===p.id:c.status!=='Arquivado').map(c=>show(c,model,comments))}
    }
    check(p.base===base,'Versão atual '+base+'. Use listar, confira as alterações e informe base igual à versão lida.')
    const verbs={relacionar:'Relacionou',desvincular:'Desvinculou',anexar:'Anexou',desanexar:'Desanexou'}
    let card,conteudo,resumo
    if(verbs[p.acao]){
      const file=['anexar','desanexar'].includes(p.acao)
      check(file?p.arquivo:p.outro_id,file?'Informe arquivo com o ID do Drive.':'Informe outro_id.')
      const add=['anexar','relacionar'].includes(p.acao)
      check(add||admin||!current.owner||same(actor,current.owner),'Somente o responsável ou administrador pode remover o vínculo.')
      const ref=file?'drive:'+p.arquivo:p.outro_id
      conteudo=relate(model,p.id,ref,add,files)
      card=current
      resumo=(p.id+' · '+verbs[p.acao]+' '+(file?files.find(f=>f.id===p.arquivo)?.nome||ref:ref)).slice(0,178)
    }else{
      const updated=edit(model,p,actor,owners,admin)
      card=updated.card;conteudo=updated.conteudo
      resumo=(card.id+' · '+card.status+' · '+(card.owner?'@'+card.owner:'Livre')+' · '+card.name).slice(0,178)
    }
    if(conteudo===model.doc.conteudo)return {versao:base,cartao:show(card),alterado:false}
    const result=await read('documentos',{...(doc?{acao:'salvar',doc:doc.id,base}:{acao:'criar',titulo:title,tipo:'Plano'}),conteudo,resumo})
    return {versao:result.versao,doc:result.id,cartao:show(card,parse({conteudo})),alterado:true}
  }finally{lock?.close()}
}
