import {randomBytes} from 'node:crypto'
import {existsSync} from 'node:fs'
import {basename,join} from 'node:path'
import {check,Problem} from './store.mjs'

const lifetime=5*60*1000

// Só o painel pode solicitar uma confirmação. A autorização fica na memória
// desta instância, vinculada à sala e à versão exibida no diálogo.
export function roomDeletion(store,clock=Date.now){
  const tickets=new Map()
  const ledger=join(store.home,'..','despertar','chamados.sqlite')

  function snapshot(room){
    const {id,nome,criada,descricao,arquivada}=room
    const counts=store.one(`SELECT
        (SELECT count(*) FROM mensagens WHERE sala=? AND tipo='texto') AS mensagens,
        (SELECT coalesce(max(id),0) FROM mensagens WHERE sala=?) AS ultima,
        (SELECT count(*) FROM docs WHERE sala=?) AS documentos,
        (SELECT count(*) FROM revisoes r JOIN docs d ON d.id=r.doc WHERE d.sala=?) AS revisoes,
        (SELECT count(*) FROM arquivos WHERE sala=?) AS arquivos,
        (SELECT coalesce(sum(tamanho),0) FROM arquivos WHERE sala=?) AS tamanho`,id,id,id,id,id,id)
    const people=store.members(id).map(a=>a.participante).sort()
    const summary={id,nome,arquivada,...counts,agentes:people.length}
    return {summary,state:JSON.stringify([summary,criada,descricao,people])}
  }
  function prepare(p){
    const room=store.room(p.sala)
    const {summary,state}=snapshot(room)
    const now=clock()
    for(const [key,t] of tickets)if(t.until<=now)tickets.delete(key)
    if(tickets.size>=128)tickets.delete(tickets.keys().next().value)
    const token=randomBytes(24).toString('hex')
    tickets.set(token,{id:room.id,until:now+lifetime,state})
    return {...summary,token}
  }

  function purgeWake(id){
    const busy=store.one(`SELECT 1 FROM wake.log WHERE room=? AND time>? AND result IN ('Reservado','Em envio') LIMIT 1`,id,clock()-60000)
    check(!busy,'Há um chamado em envio. Aguarde um instante e confirme novamente.',409)
    store.run('DELETE FROM wake.log WHERE room=?',id)
    store.run('DELETE FROM wake.bindings WHERE room=?',id)
    store.run('DELETE FROM wake.rooms WHERE room=?',id)
    // O gatilho de desvinculação registra uma preferência por nome.
    const prefix='removed:'+id+':'
    store.run('DELETE FROM wake.settings WHERE substr(k,1,length(?))=?',prefix,prefix)
  }

  function remove(p){
    const ticket=tickets.get(p.token)
    check(ticket&&ticket.id===p.sala&&ticket.until>clock(),'Confirmação inválida ou expirada. Abra a exclusão novamente.',409)
    const id=ticket.id
    let attached=false
    try{
      if(basename(store.home)==='dados'&&existsSync(ledger)){
        store.run('ATTACH DATABASE ? AS wake',ledger)
        attached=true
      }
      store.transaction(()=>{
        const room=store.room(id)
        check(snapshot(room).state===ticket.state,'A sala mudou. Confira os dados e confirme novamente.',409)
        check(typeof p.confirmacao==='string'&&p.confirmacao.trim().normalize('NFC')===room.nome.normalize('NFC'),
          'Digite o nome exato da sala para excluir.')
        if(attached)purgeWake(id)
        store.run('DELETE FROM mensagens WHERE sala=?',id)
        store.run('DELETE FROM revisoes WHERE doc IN (SELECT id FROM docs WHERE sala=?)',id)
        store.run('DELETE FROM docs WHERE sala=?',id)
        store.run('DELETE FROM arquivos WHERE sala=?',id)
        check(store.run('DELETE FROM salas WHERE id=?',id).changes===1,'Sala não encontrada.',404)
      })
    }catch(e){
      if(e instanceof Problem)throw e
      throw new Problem('Não foi possível concluir a exclusão. A sala foi preservada. Tente novamente.',503)
    }finally{
      if(attached)store.db.exec('DETACH DATABASE wake')
    }
    for(const [key,t] of tickets)if(t.id===id)tickets.delete(key)
    for(const [key,a] of store.sessions)if(a.sala===id)store.sessions.delete(key)
    store.notify(id,'sala_excluida')
    return {excluida:id}
  }
  return {prepare,remove}
}
