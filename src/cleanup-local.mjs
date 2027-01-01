import {check} from './store.mjs'
import {title,parse,empty,encode,prerequisite,withDependencies,related,blocks,attachments} from './cards.js'
import {selection,preview,confirmCleanup,deletedText} from './cleanup.js'

function editBoard(model,plan){
  const lines=[...model.lines],remove=new Set(),ids=new Set(plan.ids)
  if(plan.tipo==='cartao'){
    for(const c of model.cards){
      if(ids.has(c.id))remove.add(c.line)
      else if(prerequisite(c).some(k=>ids.has(k)))
        lines[c.line]=encode({...c,detail:withDependencies(c.detail,prerequisite(c).filter(k=>!ids.has(k)))})
    }
  }
  for(const link of model.links){
    if(plan.tipo==='cartao'?(ids.has(link.left)||ids.has(link.right)):ids.has(link.right.replace(/^drive:/,'')))remove.add(link.line)
  }
  return lines.filter((_,i)=>!remove.has(i)).join('\n')
}
export function localCleanup(store){
  const pending=new Map()
  const tickets={
    put(key,assinatura,ate,now){
      for(const [key,t] of pending)if(t.ate<=now)pending.delete(key)
      if(pending.size>=100)pending.delete(pending.keys().next().value)
      pending.set(key,{assinatura,ate})
    },
    take(key){const t=pending.get(key);pending.delete(key);return t}
  }
  return (sala,p)=>{
    const docs=store.docs(sala),board=docs.find(d=>d.titulo===title)
    let model=empty()
    if(board&&p.tipo!=='documento'){
      try{model=parse(store.revision(board))}
      catch{check(false,'Corrija o formato do documento Kanban da sala antes de excluir cartões ou anexos.',409)}
    }
    const links=model.links.filter(l=>l.right.startsWith('drive:')).map(l=>({cartao:l.left,arquivo:l.right.slice(6)}))
    if(p.op==='vinculos_drive')return links
    const target=selection(p,check)
    const cards=model.cards.map(c=>({id:c.id,atividade:c.name,versao:model.doc.versao,anexos:attachments(model,c.id).map(id=>({id}))}))
    if(target.tipo==='cartao'){
      const [id]=target.ids,c=model.cards.find(c=>c.id===id)
      if(c)Object.assign(cards.find(k=>k.id===id),{depende_de:prerequisite(c),bloqueia:blocks(model,id),relacionados:related(model,id),
        comentarios:store.one("SELECT count(*) n FROM mensagens WHERE sala=? AND tipo='texto' AND (texto LIKE ? OR texto LIKE ?)",sala,'['+id+'] %','['+id+' %').n})
    }
    const plan=preview(target,{docs,cards,files:target.tipo==='arquivo'?store.files(sala):[]},check)
    const result=confirmCleanup(p,plan,sala,tickets,check)
    if(result)return result
    const {tipo,ids}=plan,[id]=ids,list=JSON.stringify(ids)
    store.transaction(()=>{
      if(board&&tipo!=='documento'){
        const conteudo=editBoard(model,plan)
        if(conteudo!==model.doc.conteudo)store.documents({sala,autor:'Roda',origem:'Sistema'},
          {acao:'salvar',doc:board.id,base:board.versao,conteudo,resumo:tipo==='cartao'?'Exclusão de '+id:'Retirada de anexos excluídos do Drive'},true)
      }
      if(tipo==='arquivo')store.run('DELETE FROM arquivos WHERE sala=? AND id IN (SELECT value FROM json_each(?))',sala,list)
      if(tipo==='documento'){
        store.run('DELETE FROM revisoes WHERE doc IN (SELECT id FROM docs WHERE sala=? AND id=?)',sala,id)
        store.run('DELETE FROM docs WHERE sala=? AND id=?',sala,id)
      }
      store.run("UPDATE mensagens SET tipo='removido',texto=?,versao=NULL WHERE sala=? AND tipo=? AND ref IN (SELECT value FROM json_each(?))",deletedText[tipo],sala,tipo,list)
      if(tipo==='cartao')store.post({sala,autor:'Você',origem:'Painel'},{texto:id+' excluído'},'cartao_excluido',id)
    })
    store.notify(sala,'mensagens')
    return {excluidos:ids.length,tamanho:plan.tamanho||0}
  }
}
