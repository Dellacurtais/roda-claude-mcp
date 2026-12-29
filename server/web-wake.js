import {check,digest,webApp} from './base.js'
import {visibility,bindUser} from './accounts.js'
import {mentions} from '../src/wake-mentions.js'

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
    sala:row.sala,nome:row.nome,autor:row.autor,cursor:row.cursor,vinculo:fingerprint(row)
  }))}
}

const minute=60000
export function rate(times,now){
  const recent=times.filter(t=>now-t<60*minute)
  if(recent.length>=4)return {estado:'limite',espera:recent[0]+60*minute-now}
  const delay=(recent.at(-1)??-Infinity)+3*minute-now
  if(delay>0)return {estado:'intervalo',espera:delay}
  return {recent}
}
function addressed(m,alias){
  if(m.tipo==='texto'){
    // Filenames appended by the panel are not instructions to the agent.
    const body=m.texto.replace(/^📎 .*$/gmu,'')
    return mentions(body).has(alias)
  }
  // Compare the assignment in the structured activity with the current owner.
  // A card title, comment, reminder or status change cannot simulate a handoff.
  return m.responsavel?.normalize('NFC').toLowerCase()===alias&&
    !['Arquivado','Concluído'].includes(m.status)&&
    (m.versao===1||JSON.parse(m.mudancas||'[]').some(change=>change.startsWith('Responsável · ')&&change.endsWith(' → '+m.responsavel)))
}

// Runs in Sala.turn. Only the signed-in panel can reserve. Read again before
// reserving so a kick, reassignment or archived room cancels pending delivery.
export async function webWake(d,sql,waiting,user,p){
  const {sala,app,depois,vinculo,reservar}=p
  check(Number.isSafeInteger(depois)&&depois>=0&&
    (reservar==null||Number.isSafeInteger(reservar)&&reservar>0),'Cursor inválido.')
  const row=await d.one(selection+identity+' AND s.id=?',...params(app,user),sala)
  if(!row||fingerprint(row)!==vinculo)return {estado:'encerrado'}
  const cursor=row.cursor
  if(cursor<=depois)return {estado:'vazio',cursor}
  const dest=digest(JSON.stringify([user.id,app]))
  const previous=sql.exec('SELECT evento,horas FROM despertar_web WHERE destino=?',dest).toArray()[0]
  const after=Math.max(depois,previous?.evento??0)
  if(after>=cursor)return {estado:'vazio',cursor}
  const now=Date.now()
  // Only own human actions. The origin is assigned by the server. MCP replies,
  // @todos, uploads and mentions in quoted text are inert.
  const rows=await d.all(`SELECT m.id,m.tipo,m.texto,m.data,m.versao,c.responsavel,c.status,h.mudancas
    FROM mensagens m LEFT JOIN cartoes c ON m.tipo='cartao' AND c.sala=m.sala AND c.id=m.ref
    LEFT JOIN atividade h ON h.sala=c.sala AND h.cartao=c.id AND h.tipo='alteracao' AND h.versao=m.versao
    WHERE m.sala=? AND m.id>? AND m.id<=? AND m.data>=? AND m.origem='Painel' AND m.autor=?
    AND m.tipo IN ('texto','cartao') ORDER BY m.id DESC LIMIT 100`,sala,after,cursor,now-5*minute,user.login)
  const alias=row.autor.normalize('NFC').toLowerCase()
  const first=rows.reverse().find(m=>addressed(m,alias))
  if(!first||waiting.has(row.participante))return {estado:'vazio',cursor}
  const limit=rate(JSON.parse(previous?.horas||'[]'),now)
  if(limit.estado)return limit
  if(now-first.data<4000)return {estado:'agrupando',espera:4000-(now-first.data)}
  const evento=first.id
  if(reservar!==evento)return {estado:'pronto',evento,cursor}
  // Persist before granting permission to click. In a crash the event is spent.
  sql.exec('INSERT OR REPLACE INTO despertar_web(destino,evento,horas) VALUES (?,?,?)',dest,cursor,JSON.stringify([...limit.recent,now]))
  return {estado:'reservado',evento,cursor}
}
