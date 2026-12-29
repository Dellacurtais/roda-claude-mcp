import fs from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {inventory} from './wake-providers.mjs'
import {openLedger,uuid,validRoom,validName,providers} from './wake-engine.mjs'
import {makeReader} from './wake-server.mjs'

export const defaultHome=root=>join(root,'AppData/Local/RodaMCP')
const parse=s=>{try{return JSON.parse(s)}catch{return null}}
const code=value=>String(value||'').toUpperCase().replace(/[\s-]/g,'').replace(/^(.{5})(.{5})$/,'$1-$2')
const fold=s=>s.normalize('NFC').toLowerCase()
const report={
  linked:'Vínculo automático confirmado.',
  existing:'Vínculo existente preservado.',
  conflict:'Há outro vínculo para esta conversa ou participante. Confira Acordar agentes.',
  removed:'Vínculo removido pelo usuário. Só o painel pode reativá-lo.',
  pending:'Aguardando identificação pelo aplicativo. Confira Acordar agentes se o vínculo não aparecer.'
}

// Somente metadados do host. Não usar "nome", parâmetros do modelo ou o chat
// como fonte do ID de destino. Em MCP compartilhado o contexto é por chamada.
export function identify(client,meta={},env=process.env,root=homedir(),parent=process.ppid){
  const candidates=client==='ChatGPT'?[meta?.threadId,meta?.thread_id,meta?.['openai.com/threadId'],meta?.['openai/threadId']]:
    client==='Claude'?[meta?.claudeSessionId,meta?.['claude.ai/sessionId'],meta?.sessionId]:
    client==='Antigravity'?[meta?.conversationId,meta?.conversation_id,meta?.['antigravity.google/conversationId']]:[]
  const ids=[...new Set(candidates.filter(uuid).map(fold))]
  if(ids.length)return ids.length===1?ids[0]:null
  const local=client==='ChatGPT'?env.CODEX_THREAD_ID:client==='Claude'?env.CLAUDE_CODE_SESSION_ID:
    client==='Antigravity'?env.ANTIGRAVITY_CONVERSATION_ID:null
  if(uuid(local))return fold(local)
  if(client==='Claude'){
    try{
      const dir=join(root,'.claude/sessions')
      const matching=fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>parse(fs.readFileSync(join(dir,f),'utf8')))
        .filter(r=>r?.pid===parent&&r.kind==='interactive'&&uuid(r.sessionId))
      if(matching.length===1)return fold(matching[0].sessionId)
    }catch{}
  }
  return null
}

// O resultado do MCP pode vir como objeto, texto JSON ou blocos de conteúdo.
function resultObject(value,depth=0){
  if(depth>6||!value)return null
  if(typeof value==='string'){
    const text=value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1')
    const decoded=parse(text)
    if(decoded)return resultObject(decoded,depth+1)
    const start=text.indexOf('{"sessao":')
    if(start>0&&start<200&&text.endsWith('}'))return resultObject(parse(text.slice(start)),depth+1)
    return null
  }
  if(value.isError||value.error)return null
  if(Array.isArray(value))return value.length===1?resultObject(value[0],depth+1):null
  if(value.sessao&&value.seu_nome&&value.sala?.id)return value
  return resultObject(value.structuredContent||value.content||value.text||value.result||value.output,depth+1)
}
export function fromHook(client,event){
  if(!event||event.error||event.is_error||event.agent_id||event.agentId&&client!=='Antigravity')return
  let input,response,target
  if(client==='Antigravity'){
    if(event.hookEventName!=='PostToolUse')return
    const tool=event.toolCall
    if(!tool)return
    const a=typeof tool.args==='string'?parse(tool.args):tool.args
    if(tool.name==='call_mcp_tool'){
      if(a?.ServerName!=='roda'||!['entrar','mcp_roda_entrar','mcp__roda__entrar'].includes(a.ToolName))return
      input=a.Arguments
    }else if(['mcp_roda_entrar','mcp__roda__entrar'].includes(tool.name))input=a
    else return
    target=event.conversationId
    response=event.result
  }else if(client==='Claude'||client==='ChatGPT'){
    if(event.hook_event_name!=='PostToolUse'||event.tool_name!=='mcp__roda__entrar')return
    input=event.tool_input
    target=event.session_id
    response=event.tool_response
  }else return
  if(!uuid(target))return
  if(typeof input==='string')input=parse(input)
  const out=resultObject(response)
  if(!out||code(input?.sala)!==out.sala.id)return
  return {client,target:fold(target),out}
}
function setup(db){
  // Alteração aditiva somente no banco do Despertar. Compatível com o serviço já aberto.
  if(!db.all('PRAGMA table_info(bindings)').some(c=>c.name==='automatic'))
    db.db.exec('ALTER TABLE bindings ADD COLUMN automatic INTEGER NOT NULL DEFAULT 0')
}
export function recordJoin({file,room,name,client,target,label,cursor}){
  if(!validRoom(room)||!validName(name)||!providers.includes(client)||!uuid(target)||!Number.isSafeInteger(cursor)||cursor<0)return 'pending'
  const alias=fold(name)
  const db=openLedger(file)
  try{
    return db.transaction(()=>{
      setup(db)
      const existing=db.one('SELECT * FROM bindings WHERE room=? AND alias=?',room,alias)
      if(existing)return existing.client===client&&existing.target===target?'existing':'conflict'
      if(db.one('SELECT 1 FROM bindings WHERE client=? AND target=?',client,target))return 'conflict'
      const original=alias.replace(/-\d+$/,'')
      if(db.one('SELECT 1 FROM settings WHERE k IN (?,?)','removed:'+room+':'+alias,'removed:'+room+':'+original))return 'removed'
      db.run('INSERT OR IGNORE INTO rooms(room,cursor) VALUES (?,?)',room,cursor)
      db.run('INSERT INTO bindings(room,alias,name,client,target,label,afterID,automatic) VALUES (?,?,?,?,?,?,?,1)',
        room,alias,name,client,target,label,cursor)
      return 'linked'
    })
  }finally{db.db.close()}
}

export async function autoLink({root=homedir(),home=defaultHome(root),url='http://127.0.0.1:47321',client,target,out}){
  try{
    const name=out?.seu_nome,room=out?.sala?.id
    if(!providers.includes(client)||!validName(name)||!validRoom(room)||!uuid(target)||!/^[0-9a-f]{16}$/.test(out.sessao))return report.pending
    const match=inventory(root,client).find(row=>fold(row.id)===fold(target))
    if(!match)return report.pending
    const api=makeReader(url,join(home,'dados','local.key'))
    const summary=await api('sala',{sala:room})
    const member=summary.participantes.find(m=>m.autor===name&&m.origem===client)
    if(summary.sala.arquivada||!member||Math.abs(Date.now()-member.ativo)>60000)return report.pending
    const r=(await api('painel')).find(r=>r.id===room)
    if(!r||r.arquivada)return report.pending
    const dir=join(home,'despertar')
    fs.mkdirSync(dir,{recursive:true})
    return report[recordJoin({file:join(dir,'chamados.sqlite'),room,name,client,target:match.id,label:match.label,cursor:r.ultima})]
  }catch{return report.pending}
}
