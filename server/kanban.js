import {roomPeople} from './accounts.js'
import {deletedCards} from '../src/cleanup.js'
import {nextNumber} from '../src/cards.js'
import {statuses,levels,validateCard,prerequisite,rev,deps} from '../src/cards.js'
import {comment,commentText} from '../src/activity.js'
import {line,text,check,update,msg,remember,Problem} from './base.js'
import {mentionTarget} from '../src/wake-mentions.js'

function history(d,a,id,v,changes){
  return d.sql("INSERT INTO atividade(sala,cartao,tipo,autor,data,versao,mudancas) VALUES(?,?,'alteracao',?,?,?,?)",
    a.sala,id,a.autor,Date.now(),v,JSON.stringify(changes))
}
export async function post(d,a,p){
  const id=a.sala,raw=text(p.texto,'Mensagem',16000).trim(),reply=p.resposta??null
  const body=mentionTarget(raw,p.chamar)
  check(body.length<=16000,'A mensagem com a menção ultrapassa o limite de 16000 caracteres.')
  if(reply!==null)check(Number.isSafeInteger(reply)&&await d.one('SELECT id FROM mensagens WHERE id=? AND sala=?',reply,id),'Mensagem citada inválida.')
  const c=comment({texto:body,tipo:'texto'})
  if(c)check(c.comentario.length<=4000,'O comentário com a menção ultrapassa o limite de 4000 caracteres.')
  const ops=[msg(d,a,body,'texto',p.chamar??null,null,reply)]
  ops.push(remember(d,a,'mensagem',null,a.autor+' · '+body))
  if(c){
    const card=await d.one('SELECT status FROM cartoes WHERE sala=? AND id=?',id,c.id)
    check(card&&card.status!=='Arquivado','Cartão inexistente ou arquivado.')
    ops.push(d.sql("INSERT INTO atividade(sala,cartao,tipo,autor,data,comentario,progresso) VALUES(?,?,'comentario',?,?,?,?)",
      id,c.id,a.autor,Date.now(),c.comentario,c.progresso))
  }
  ops.push(update(d,id,!!c))
  const [result]=await d.batch(ops)
  const sent=result.results[0]
  return {...sent,publicado:true,mensagem:sent.id,...(p.chamar?{chamar:p.chamar}:{}),...(c?{cartao:c.id,progresso:c.progresso}:{})}
}
const active='SELECT autor FROM agentes WHERE sala=? AND expulso=0'
export async function board(d,id){
  const [cards,refs,files,owners]=await d.batch([
    d.sql(`SELECT c.*,
      (SELECT count(*) FROM atividade WHERE sala=c.sala AND cartao=c.id AND tipo='comentario') comentarios,
      (SELECT progresso FROM atividade WHERE sala=c.sala AND cartao=c.id AND progresso IS NOT NULL ORDER BY evento DESC LIMIT 1) progresso
      FROM cartoes c WHERE sala=? ORDER BY length(id),id`,id),
    d.sql('SELECT a,b,tipo FROM relacoes WHERE sala=?',id),
    d.sql('SELECT a.cartao,f.id,f.nome,f.tamanho,f.autor,f.data,f.sha256,coalesce(l.pasta,\'\') pasta FROM anexos a JOIN arquivos f ON a.arquivo=f.id AND a.sala=f.sala LEFT JOIN localizacoes l ON l.arquivo=f.id AND l.sala=f.sala WHERE a.sala=?',id),
    d.sql(active,id)])
  const list=cards.results,byId=new Map(list.map(c=>[c.id,c]))
  for(const c of list)Object.assign(c,{depende_de:[],bloqueia:[],relacionados:[],anexos:[]})
  for(const {a,b,tipo} of refs.results){
    const dep=tipo==='depende'
    byId.get(a)[dep?'depende_de':'relacionados'].push(b)
    byId.get(b)[dep?'bloqueia':'relacionados'].push(a)
  }
  for(const f of files.results)byId.get(f.cartao).anexos.push(f)
  return {list,byId,owners:owners.results.map(m=>m.autor)}
}
const labels={atividade:'Atividade',responsavel:'Responsável',status:'Status',prioridade:'Prioridade',detalhes:'Detalhes',revisor:'Revisor',depende_de:'Depende de'}
const relation={anexar:'Anexou',desanexar:'Desanexou',relacionar:'Relacionou',desvincular:'Desvinculou'}
const publicCard=c=>({...c,base:c.versao})
export async function kanban(d,r,a,p){
  const id=r.id,action=p.acao,create=action==='criar'
  if(action==='comentar'){
    let texto
    try{texto=commentText(p.id,p.comentario,p.progresso)}catch(e){throw new Problem(e.message)}
    return post(d,a,{texto,chamar:p.chamar})
  }
  if(action==='historico'){
    const pagina=p.pagina??1,limit=a.host?Math.min(500,p.limite||50):25
    check(Number.isSafeInteger(pagina)&&pagina>=1&&Number.isSafeInteger(limit)&&limit>0,'Página inválida.')
    const where=' WHERE sala=? AND cartao=?',k=String(p.id)
    const total=(await d.one('SELECT count(*) n FROM atividade'+where,id,k)).n
    check(total,'Cartão não encontrado.',404)
    const rows=await d.all('SELECT * FROM atividade'+where+' ORDER BY evento DESC LIMIT ? OFFSET ?',id,k,limit,(pagina-1)*limit)
    return {total,pagina,mais:total>pagina*limit,atividades:rows.map(x=>({...x,mudancas:JSON.parse(x.mudancas||'[]')}))}
  }
  const {list,byId,owners}=await board(d,id)
  owners.push(...(await roomPeople(d,id)).map(p=>p.autor))
  if(action==='listar'){
    const filtered=list.filter(c=>(!p.id||p.id===c.id)&&(!p.status||c.status===p.status)&&(!p.prioridade||c.prioridade===p.prioridade)
      &&(p.responsavel==null||c.responsavel===p.responsavel.replace(/^@/,''))&&(p.id||p.status||p.arquivados||a.host||c.status!=='Arquivado'))
    return {versao:r.quadro,participantes:owners,seu_nome:a.autor,admin_kanban:!!a.adminKanban,cartoes:filtered.map(publicCard)}
  }
  const old=byId.get(p.id)
  check(create?!p.id:old,create?'O ID é criado automaticamente.':'Cartão não encontrado.',404)
  if(!create)check(old.versao===p.base,'Este cartão mudou. Leia o cartão e use a base atual.',409,{atual:old.versao})
  const own=!!a.adminKanban||!old?.responsavel||a.autor===old.responsavel
  const key=old?.id||'K-'+String(nextNumber(list,(await d.all(deletedCards,id)).map(c=>c.ref))).padStart(3,'0')
  const ops=[],v=(old?.versao||0)+1
  let changes=[],next
  if(Object.hasOwn(relation,action)){
    const file=['anexar','desanexar'].includes(action)
    const add=['anexar','relacionar'].includes(action)
    check(add||own,'Somente o responsável ou administrador pode desfazer o vínculo.',403)
    const target=file?p.arquivo:p.outro_id
    if(file){
      const f=await d.one('SELECT nome FROM arquivos WHERE sala=? AND id=?',id,String(target))
      check(f,'Anexo fora da sala.')
      check(old.anexos.some(x=>x.id===target)!==add,'Esse vínculo já está atualizado.',409)
      ops.push(d.sql(add?'INSERT INTO anexos VALUES(?,?,?)':'DELETE FROM anexos WHERE sala=? AND cartao=? AND arquivo=?',id,key,target))
      changes=[relation[action]+' · '+f.nome]
    }else{
      check(byId.has(target)&&target!==key,'Escolha outro cartão da sala.')
      check(old.relacionados.includes(target)!==add,'Esse vínculo já está atualizado.',409)
      const pair=[key,target].sort()
      ops.push(d.sql(add?"INSERT INTO relacoes VALUES(?,?,?,'relacionado')":"DELETE FROM relacoes WHERE sala=? AND a=? AND b=? AND tipo='relacionado'",id,...pair))
      changes=[relation[action]+' · '+target]
      ops.push(history(d,a,target,byId.get(target).versao,[relation[action]+' · '+key]))
    }
    ops.push(d.sql('UPDATE cartoes SET versao=?,atualizado=? WHERE sala=? AND id=?',v,Date.now(),id,key))
  }else{
    check(['criar','atualizar','mover','assumir','atribuir'].includes(action),'Ação de Kanban inválida.')
    const reviewing=old?.status==='Em revisão'&&a.autor===old.revisor&&['mover','atualizar'].includes(action)
    check(own||reviewing,'Apenas o responsável ou administrador pode editar este cartão. Você pode comentar.',403)
    check(a.adminKanban||old?.status!=='Arquivado','Cartão arquivado.',403)
    if(!own)check(!p.atividade&&!p.prioridade&&!p.revisor&&!p.depende_de&&!p.responsavel&&(!p.status||['Concluído','A fazer','Em andamento'].includes(p.status)),'O revisor pode aprovar ou devolver a tarefa.',403)
    if(action==='assumir')check(!old.responsavel||old.responsavel===a.autor,'O cartão já tem responsável.',409)
    if(action==='atribuir')check(typeof p.responsavel==='string','Informe o responsável.')
    if(action==='mover')check(p.status,'Informe o status.')
    const member=value=>{
      if(!value)return ''
      const found=['Você',...owners,old?.responsavel,old?.revisor].find(n=>n&&n.toLowerCase()===String(value).replace(/^@/,'').toLowerCase())
      check(found,'Confira o nome do participante.')
      return found
    }
    const detail=text(p.detalhes??old?.detalhes??'','Detalhes',4000,true).trim()
    const depends=p.depende_de??(deps.test(detail)?prerequisite({detail}):old?.depende_de??[])
    check(Array.isArray(depends)&&depends.length<=30&&depends.every(x=>byId.has(x)),'Confira os pré-requisitos.')
    next={id:key,atividade:line(p.atividade??old?.atividade,'Atividade',150),
      responsavel:action==='assumir'?a.autor:member(p.responsavel??old?.responsavel),
      status:action==='assumir'?'Em andamento':p.status??old?.status??statuses[0],
      prioridade:p.prioridade??old?.prioridade??'Normal',
      detalhes:detail.replace(rev,' ').replace(deps,' ').trim(),
      revisor:member(p.revisor??detail.match(rev)?.[1]??old?.revisor),
      depende_de:[...new Set(depends)]}
    if(!own)check(old.revisor===next.revisor&&JSON.stringify(old.depende_de)===JSON.stringify(next.depende_de),'O revisor não pode alterar as dependências.',403)
    check([...statuses,'Arquivado'].includes(next.status)&&levels.includes(next.prioridade),'Status ou prioridade inválida.')
    const validation=c=>({id:c.id,status:c.status,detail:'Depende de: '+c.depende_de.join(', ')})
    try{validateCard(list.map(validation),validation(next),true)}catch(e){throw new Problem(e.message,409)}
    changes=create?['Criou '+key+' · '+next.atividade]:Object.keys(labels).filter(k=>String(old[k])!==String(next[k])).map(k=>k==='detalhes'?'Atualizou os detalhes':labels[k]+' · '+(old[k]||'—')+' → '+(next[k]||'—'))
    if(!changes.length)return {cartao:publicCard(old),versao:old.versao,alterado:false}
    const values=[next.atividade,next.responsavel,next.status,next.prioridade,next.detalhes,next.revisor,v,Date.now()]
    ops.push(create?d.sql('INSERT INTO cartoes VALUES(?,?,?,?,?,?,?,?,?,?)',id,key,...values):
      d.sql('UPDATE cartoes SET atividade=?,responsavel=?,status=?,prioridade=?,detalhes=?,revisor=?,versao=?,atualizado=? WHERE sala=? AND id=? AND versao=?',...values,id,key,p.base))
    if(!create)ops.push(d.sql("DELETE FROM relacoes WHERE sala=? AND a=? AND tipo='depende'",id,key))
    for(const target of next.depende_de)ops.push(d.sql("INSERT INTO relacoes VALUES(?,?,?,'depende')",id,key,target))
  }
  const summary=key+' · '+changes.join(' · ')
  ops.push(history(d,a,key,v,changes),update(d,id,true),msg(d,a,summary,'cartao',key,v),remember(d,a,'cartao',key,summary+'\n'+(next?.detalhes||'')))
  const results=await d.batch(ops)
  const mensagem=results.at(-2).results[0].id
  const review=next?.status==='Em revisão'&&next.revisor
  const chamar=next&&!['Concluído','Arquivado'].includes(next.status)&&(
    review?(old?.status!==next.status||old?.revisor!==next.revisor)&&next.revisor:
    next.responsavel!==old?.responsavel&&next.responsavel)
  return {id:key,cartao:publicCard((await board(d,id)).byId.get(key)),versao:v,alterado:true,mensagem,...(chamar?{chamar}:{})}
}
