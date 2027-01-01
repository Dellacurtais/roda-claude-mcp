import {check,update,msg} from './base.js'
import {docs} from './docs.js'
import {board} from './kanban.js'
import {driveList} from '../src/folders.js'
import {selection,preview,confirmCleanup,deletedText} from '../src/cleanup.js'

export async function cleanupItems(room,a,p){
  const d=room.d,sql=room.local,sala=a.sala
  if(p.op==='vinculos_drive')return d.all('SELECT cartao,arquivo FROM anexos WHERE sala=?',sala)
  const target=selection(p,check),{tipo,ids}=target,[id]=ids,list=JSON.stringify(ids)
  const data=tipo==='documento'?{docs:await docs(d,sala)}:{cards:(await board(d,sala)).list}
  if(tipo==='arquivo')data.files=await d.all(driveList+' WHERE f.sala=? AND f.id IN (SELECT value FROM json_each(?))',sala,list)
  const plan=preview(target,data,check)
  const result=confirmCleanup(p,plan,[sala,a.viewer.id],{
    put(key,sig,until,now){
      sql.exec('DELETE FROM confirmar_itens WHERE ate<=?',now)
      sql.exec('INSERT INTO confirmar_itens VALUES(?,?,?)',key,sig,until)
    },
    take(key){return sql.exec('DELETE FROM confirmar_itens WHERE chave=? RETURNING assinatura,ate',key).toArray()[0]}
  },check)
  if(result)return result
  const affected=plan.afetados||[],ops=[]
  if(affected.length){
    const where=' WHERE sala=? AND id IN (SELECT value FROM json_each(?))'
    const values=[sala,JSON.stringify(affected)]
    const change=tipo==='cartao'?'Retirou o vínculo com '+id+' (excluído)':'Retirou anexos excluídos do Drive'
    ops.push(d.sql('UPDATE cartoes SET versao=versao+1,atualizado=?'+where,Date.now(),...values),
      d.sql("INSERT INTO atividade(sala,cartao,tipo,autor,data,versao,mudancas) SELECT sala,id,'alteracao',?,?,versao,? FROM cartoes"+where,
        a.autor,Date.now(),JSON.stringify([change]),...values))
  }
  // Queue storage removals in the same D1 transaction that revokes access.
  const matching=' WHERE sala=? AND tipo=? AND '+(tipo==='documento'?"substr(ref,1,17)=?":"ref IN (SELECT value FROM json_each(?))")
  const args=[sala,tipo,tipo==='documento'?id+'@':list]
  ops.push(d.sql("INSERT OR IGNORE INTO limpeza SELECT sala||'/'||id,'vetor' FROM memoria"+matching,...args),
    d.sql('DELETE FROM memoria'+matching,...args),
    d.sql("UPDATE mensagens SET tipo='removido',texto=?,versao=NULL WHERE sala=? AND tipo=? AND ref IN (SELECT value FROM json_each(?))",deletedText[tipo],sala,tipo,list))
  if(tipo==='arquivo'){
    const where=' FROM arquivos WHERE sala=? AND id IN (SELECT value FROM json_each(?))'
    ops.push(d.sql("INSERT OR IGNORE INTO limpeza SELECT sala||'/'||id,'arquivo'"+where,sala,list),d.sql('DELETE'+where,sala,list))
  }else if(tipo==='documento')ops.push(d.sql('DELETE FROM docs WHERE sala=? AND id=?',sala,id))
  else ops.push(d.sql('DELETE FROM cartoes WHERE sala=? AND id=?',sala,id),msg(d,a,id+' excluído','cartao_excluido',id))
  ops.push(update(d,sala,tipo==='cartao'||!!affected.length))
  await d.batch(ops)
  if(tipo==='cartao')sql.exec('DELETE FROM chamada_web WHERE cartao=?',id)
  await room.schedule(sala)
  return {excluidos:ids.length,tamanho:plan.tamanho||0}
}
