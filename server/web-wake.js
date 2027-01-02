import {check,digest,webApp} from './base.js'
import {visibility,bindUser} from './accounts.js'
import {mentions} from '../src/wake-mentions.js'
import {pulse,heartbeatTTL} from '../src/web-monitor.js'

// A binding follows one account, grant and participant. It survives an idle
// session refresh but not a replacement grant. Never return an MCP session.
const fingerprint=row=>digest(JSON.stringify([row.sala,row.acesso,row.data,row.participante]))
const identity=` FROM agentes a JOIN acessos k ON k.id=a.acesso JOIN salas s ON s.id=a.sala
  WHERE k.conta=? AND (k.id=? OR k.id=?||s.id) AND (k.sala IS NULL OR k.sala=s.id)
  AND a.sessao IS NOT NULL AND a.expulso=0 AND s.arquivada=0`
function params(app,viewer){
  const provider=typeof app==='string'&&webApp(app,viewer.id)
  check(provider,'Aplicativo inválido.')
  return [viewer.id,provider.id,provider.prefix]
}
const selection=`SELECT a.sala,a.participante,a.acesso,a.autor,k.data,s.nome,
  coalesce((SELECT max(m.id) FROM mensagens m WHERE m.sala=s.id),0) cursor`
export async function webRooms(d,user,app){
  const rooms=await d.all(selection+identity+' AND '+visibility+' ORDER BY s.nome',...params(app,user),...bindUser(user))
  return {login:user.login,salas:rooms.map(row=>({
    sala:row.sala,nome:row.nome,autor:row.autor,cursor:row.cursor,vinculo:fingerprint(row),participante:row.participante
  }))}
}

const minute=60000
import {rate} from '../src/web-rate.js'
export {rate}

// Only the room's Durable Object may produce or consume these events. Store
// identifiers, not chat content, secrets, or a client-supplied read cursor.
const ttl=5*minute
const pollGrace=65000
const alias=s=>s.normalize('NFC').toLowerCase()
// Match both types of OAuth grant by exact ID, regardless of display name.
export const isWeb=a=>['chatgpt','gemini','claude'].some(app=>{
  const provider=webApp(app,a.conta)
  return a.acesso===provider.id||a.acesso===provider.prefix+a.sala
})
const ownerOf=c=>['Concluído','Arquivado'].includes(c.status)?'':c.status==='Em revisão'&&c.revisor||c.responsavel
export class WebCalls{
  constructor(sql){
    this.sql=sql
    sql.exec('CREATE TABLE IF NOT EXISTS despertar_web(destino TEXT PRIMARY KEY,evento INTEGER NOT NULL,horas TEXT NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS repasse_web(conta TEXT PRIMARY KEY)')
    sql.exec('CREATE TABLE IF NOT EXISTS rodada_web(conta TEXT, agente TEXT, PRIMARY KEY(conta,agente))')
    sql.exec('CREATE TABLE IF NOT EXISTS escuta_web(agente TEXT PRIMARY KEY, ate INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS monitor_web(agente TEXT PRIMARY KEY, estado TEXT NOT NULL, visto INTEGER NOT NULL, acesso INTEGER NOT NULL)')
    sql.exec(`CREATE TABLE IF NOT EXISTS chamada_web(
      alvo TEXT,evento INTEGER,conta TEXT,origem TEXT,criada INTEGER,acesso INTEGER,cartao TEXT,versao INTEGER,
      PRIMARY KEY(alvo,evento))`)
  }
  one(q,...args){return this.sql.exec(q,...args).toArray()[0]}
  settings(conta,ativo){
    if(ativo!==undefined){
      check(typeof ativo==='boolean','Opção inválida.')
      if(ativo)this.sql.exec('INSERT OR IGNORE INTO repasse_web VALUES(?)',conta)
      else{
        this.sql.exec('DELETE FROM repasse_web WHERE conta=?',conta)
        this.sql.exec('DELETE FROM chamada_web WHERE conta=? AND origem IS NOT NULL',conta)
      }
    }
    return {ativo:!!this.one('SELECT 1 FROM repasse_web WHERE conta=?',conta),mencaoColetiva:true}
  }
  blocked(conta,from,to){
    return !!this.one('SELECT 1 FROM rodada_web WHERE conta=? AND agente IN (?,?)',conta,from,to)
  }
  // Build candidates only from committed actions. Never infer an agent's
  // intent from @mentions, quoted prose, or a user-editable card summary.
  async record(d,waiting,a,p,out){
    const conta=a.viewer?.id??a.conta
    const human=!!a.viewer,card=out.alterado&&out.cartao
    const now=Date.now(),sql=this.sql
    sql.exec('DELETE FROM chamada_web WHERE criada<?',now-ttl)
    if(card){
      // If a card was reassigned, even assigning it back cannot revive the old call.
      if(out.chamar||!ownerOf(card))sql.exec('DELETE FROM chamada_web WHERE cartao=?',card.id)
    }
    const humanText=human&&(p.op==='enviar'?p.texto:p.acao==='comentar'?p.comentario:null)
    if(!human&&(!out.chamar||!this.settings(conta).ativo||
      this.one("SELECT 1 FROM rodada_web WHERE conta=? AND agente='@todos'",conta)))return
    const names=out.chamar?new Set([alias(out.chamar)]):
      humanText?mentions(humanText.replace(/^📎 .*$/gmu,'')):new Set()
    const everyone=human&&names.has('todos')
    // A human broadcast already reaches the whole group. Block new automatic
    // handoffs until another human action, including from agents in long poll.
    // The reserved marker cannot collide with a participant ID (random hex).
    if(everyone)sql.exec("INSERT OR IGNORE INTO rodada_web VALUES(?,'@todos')",conta)
    else if(humanText||human&&card&&out.chamar)sql.exec('DELETE FROM rodada_web WHERE conta=?',conta)
    if(!names.size)return
    const people=await d.all(`SELECT a.participante,a.autor,a.acesso,a.sala,k.conta,k.data FROM agentes a JOIN acessos k ON k.id=a.acesso
      WHERE a.sala=? AND k.conta=? AND a.expulso=0 AND a.sessao IS NOT NULL`,a.sala,conta)
    for(const row of people){
      const target=row.participante
      if(!isWeb(row)||waiting.has(target)||(!everyone&&!names.has(alias(row.autor))))continue
      if(!human&&(target===a.participante||this.blocked(conta,a.participante,target)))continue
      sql.exec('INSERT OR IGNORE INTO chamada_web VALUES(?,?,?,?,?,?,?,?)',
        target,out.mensagem,conta,human?null:a.participante,now,row.data,card?.id??null,card?.versao??null)
    }
  }
  // A read consumes only the concrete messages/cards returned to this agent.
  // A large cursor, an older history page or another listener cannot consume them.
  received(a,p,result){
    if(a.host||!isWeb(a))return result
    const id=a.participante,sql=this.sql
    if((p.op==='acompanhar'||p.op==='ler'&&p.depois!=null)&&p.antes==null){
      sql.exec('INSERT OR REPLACE INTO escuta_web VALUES(?,?)',id,Date.now()+pollGrace)
    }
    if(result.mensagens?.length){
      sql.exec('DELETE FROM chamada_web WHERE alvo=? AND evento IN (SELECT value FROM json_each(?))',
        id,JSON.stringify(result.mensagens.map(m=>m.id)))
    }
    if(result.cartoes?.length){
      sql.exec(`DELETE FROM chamada_web WHERE alvo=? AND EXISTS(SELECT 1 FROM json_each(?) c
        WHERE cartao=c.key AND versao<=c.value)`,id,JSON.stringify(Object.fromEntries(result.cartoes.map(c=>[c.id,c.versao]))))
    }
    return result
  }
  clearAgent(id){
    this.sql.exec('DELETE FROM chamada_web WHERE alvo=? OR origem=?',id,id)
    this.sql.exec('DELETE FROM escuta_web WHERE agente=?',id)
    this.sql.exec('DELETE FROM monitor_web WHERE agente=?',id)
  }
  signals(){
    const rows=this.sql.exec('SELECT agente,estado,visto,acesso FROM monitor_web WHERE visto>?',Date.now()-heartbeatTTL).toArray()
    return new Map(rows.map(r=>[r.agente,r]))
  }
  heartbeat(row,value){
    const seen=pulse(value)
    if(!seen)return
    const prior=this.one('SELECT * FROM monitor_web WHERE agente=?',row.participante)
    if(prior?.estado===seen.state&&prior.acesso===row.data&&seen.at-prior.visto<30000)return
    this.sql.exec('DELETE FROM monitor_web WHERE visto<=?',seen.at-heartbeatTTL)
    this.sql.exec('INSERT OR REPLACE INTO monitor_web VALUES(?,?,?,?)',row.participante,seen.state,seen.at,row.data)
  }
  // Revalidate the target and pending action in the same serialized turn as
  // the reservation. A second browser, a late read or a kick wins only once.
  async check(d,waiting,user,p){
    const {sala,app,depois,vinculo,reservar}=p
    check(Number.isSafeInteger(depois)&&depois>=0&&
      (reservar==null||Number.isSafeInteger(reservar)&&reservar>0),'Cursor inválido.')
    const row=await d.one(selection+identity+' AND s.id=?',...params(app,user),sala)
    if(!row||fingerprint(row)!==vinculo)return {estado:'encerrado'}
    if(!reservar)this.heartbeat(row,p.monitor)
    const {cursor,participante:target}=row,empty={estado:'vazio',cursor}
    if(cursor<=depois)return empty
    const dest=digest(JSON.stringify([user.id,app]))
    const previous=this.one('SELECT evento,horas FROM despertar_web WHERE destino=?',dest)
    const after=Math.max(depois,previous?.evento??0)
    if(after>=cursor)return empty
    const now=Date.now(),sql=this.sql
    const candidates=sql.exec(`SELECT * FROM chamada_web WHERE alvo=? AND evento>? AND evento<=?
      AND criada>=? AND conta=? AND acesso=? ORDER BY evento`,target,after,cursor,now-ttl,user.id,row.data).toArray()
    if(!candidates.length)return empty
    const hold=this.one('SELECT ate FROM escuta_web WHERE agente=?',target)?.ate-now
    if(waiting.has(target)||hold>0)return {estado:'agrupando',espera:hold>0?Math.min(hold,15000):5000}
    // One check per kind, even if the agent received many requests at once.
    const sources=new Set(),assigned=new Set()
    if(candidates.some(c=>c.origem)&&this.settings(user.id).ativo){
      const agents=await d.all(`SELECT a.participante FROM agentes a JOIN acessos k ON k.id=a.acesso
        WHERE a.sala=? AND k.conta=? AND a.expulso=0 AND a.sessao IS NOT NULL`,sala,user.id)
      for(const a of agents)if(!this.blocked(user.id,a.participante,target))sources.add(a.participante)
    }
    const ids=[...new Set(candidates.map(c=>c.cartao).filter(Boolean))]
    if(ids.length){
      const cards=await d.all(`SELECT id,responsavel,revisor,status FROM cartoes WHERE sala=?
        AND id IN (SELECT value FROM json_each(?))`,sala,JSON.stringify(ids))
      for(const c of cards)if(ownerOf(c)===row.autor)assigned.add(c.id)
    }
    const pending=candidates.filter(c=>(!c.origem||sources.has(c.origem))&&(!c.cartao||assigned.has(c.cartao)))
    if(!pending.length)return empty
    const first=pending[0],evento=first.evento
    const limit=rate(JSON.parse(previous?.horas||'[]'),now)
    if(limit.estado)return limit
    if(now-first.criada<4000)return {estado:'agrupando',espera:4000-(now-first.criada)}
    if(reservar!==evento)return {estado:'pronto',evento,cursor}
    // Both ends of an automatic handoff are spent for this human round.
    // Replies need no parent ID to be protected. Time alone never rearms them.
    for(const origin of new Set(pending.map(c=>c.origem).filter(Boolean))){
      sql.exec('INSERT OR IGNORE INTO rodada_web VALUES(?,?),(?,?)',user.id,origin,user.id,target)
      sql.exec('DELETE FROM chamada_web WHERE conta=? AND origem IS NOT NULL AND (origem IN (?,?) OR alvo IN (?,?))',
        user.id,origin,target,origin,target)
    }
    sql.exec('INSERT OR REPLACE INTO despertar_web(destino,evento,horas) VALUES (?,?,?)',dest,cursor,JSON.stringify([...limit.recent,now]))
    sql.exec('DELETE FROM chamada_web WHERE alvo=? AND evento<=?',target,cursor)
    return {estado:'reservado',evento,cursor}
  }
}
