import fs from 'node:fs'
import {join,isAbsolute} from 'node:path'
import {homedir} from 'node:os'
import {execFile,execFileSync} from 'node:child_process'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {uuid,wakeText,validName,validRoom} from './wake-engine.mjs'

const read=file=>{try{return fs.readFileSync(file,'utf8')}catch{return ''}}
const files=dir=>{try{return fs.readdirSync(dir)}catch{return []}}
const modified=path=>fs.statSync(path,{throwIfNoEntry:false})?.mtimeMs||0
const title=(v,fallback)=>typeof v==='string'&&v.trim()?v.trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,150):fallback
function json(s){try{return JSON.parse(s)}catch{return null}}
function findExe(paths){
  return paths.find(p=>p&&isAbsolute(p)&&p.toLowerCase().endsWith('.exe')&&fs.statSync(p,{throwIfNoEntry:false})?.isFile())
}
function fromPath(name){
  return findExe((process.env.PATH||'').split(';').filter(isAbsolute).map(p=>join(p,name+'.exe')))
}
function codexPath(){
  const exe=fromPath('codex')
  if(exe)return exe
  try{
    const ps=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
    const root=execFileSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command','(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation'],{encoding:'utf8',windowsHide:true,timeout:6500,stdio:['ignore','pipe','ignore']}).trim()
    if(root&&isAbsolute(root))return findExe([join(root,'app/resources/codex.exe')])
  }catch{}
}
export function binaries(root){
  const npm=join(root,'AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code')
  return {Claude:findExe([join(root,'.local/bin/claude.exe'),join(npm,'bin/claude.exe'),join(npm,'node_modules/@anthropic-ai/claude-code-win32-x64/claude.exe')])||fromPath('claude'),
    ChatGPT:codexPath()}
}
export function execNative(file,args,cwd){
  return new Promise(resolve=>{
    execFile(file,args,{cwd,encoding:'utf8',shell:false,windowsHide:true,timeout:16000,maxBuffer:256*1024},(error,stdout,stderr)=>{
      resolve({ok:!error,stdout:stdout||'',stderr:stderr||''})
    })
  })
}
function isAlive(pid){
  if(!Number.isSafeInteger(pid)||pid<1)return false
  try{process.kill(pid,0);return true}catch{return false}
}
// Somente metadados de conversas. Não abrir transcrições, bancos de chats ou históricos de prompts.
export function inventory(root,client){
  const items=new Map()
  function add(id,label,time,state){
    if(uuid(id))items.set(id,{id,label:title(label,'Conversa '+id.slice(0,8)),time,state})
  }
  if(client==='Claude'){
    const dir=join(root,'.claude/sessions')
    for(const file of files(dir)){
      if(!file.endsWith('.json'))continue
      const row=json(read(join(dir,file)))
      if(!row||!isAlive(row.pid)||row.kind!=='interactive'||!row.name||/[\r\n]/.test(row.name)||row.name.length>280)continue
      add(row.sessionId,row.name,Number(row.updatedAt)||modified(join(dir,file)),row.status==='idle'?'Livre':'Em uso')
    }
  }
  if(client==='ChatGPT'){
    const index=join(root,'.codex/session_index.jsonl')
    for(const line of read(index).split('\n')){
      const t=json(line)
      if(t?.thread_name)add(t.id,t.thread_name,Date.parse(t.updated_at)||0)
    }
  }
  if(client==='Antigravity'){
    const dir=join(root,'.gemini/antigravity'),convos=join(dir,'conversations')
    for(const file of files(convos)){
      if(!/\.(db|pb)$/.test(file))continue
      const id=file.slice(0,-3)
      if(!uuid(id))continue
      const value=read(join(dir,'annotations',id+'.pbtxt')).match(/^\s*title:\s*("(?:[^"\\]|\\.)*")/m)?.[1]
      const time=Math.max(modified(join(convos,file)),modified(join(convos,file+'-wal')))
      if(!items.has(id)||time>items.get(id).time)add(id,json(value||''),time)
    }
  }
  return [...items.values()].sort((a,b)=>b.time-a.time)
}
export async function claudePeer(exe,cwd){
  const client=new Client({name:'roda-wake',version:'1.0.0'})
  const transport=new StdioClientTransport({command:exe,args:['mcp','serve'],cwd,stderr:'ignore'})
  const close=()=>client.close()
  const call=(name,args)=>client.callTool({name,arguments:args},undefined,{timeout:11000})
  try{
    await client.connect(transport,{timeout:11000})
    const result=await call('ListAgents',{})
    if(result.isError)throw Error('Listagem recusada.')
    const out=result.structuredContent||json(result.content[0]?.text)
    if(!Array.isArray(out?.sections))throw Error('Formato de sessão indisponível.')
    const rows=out.sections.flatMap(s=>(s.rows||[]).map(r=>({...r,section:s.kind})))
    return {rows,close,async send(to,message){
      const r=await call('SendMessage',{to,message,summary:'Chamado único de uma sala Roda'})
      if(r.isError)return 'Claude recusou o chamado'
      const answer=r.structuredContent||json(r.content?.[0]?.text)
      if(answer?.success===false||answer?.error||answer?.ok===false)return 'Claude não aceitou o envio'
      if(!answer||typeof answer!=='object')return 'Claude não confirmou o envio'
      return 'Enviado ao Claude'
    }}
  }catch(e){await close().catch(()=>{});throw e}
}
export function providersFor({root=homedir(),cwd,db,exe=binaries(root),peer=claudePeer,invoke=execNative,clock=Date.now,list=client=>inventory(root,client)}){
  const connected=()=>oneSeen()>=clock()-16000
  function oneSeen(){return db.one('SELECT seen FROM bridge WHERE id=1')?.seen||0}
  const status=()=>({Claude:!!exe.Claude,ChatGPT:!!exe.ChatGPT,Antigravity:connected()})
  async function prepare(b){
    if(!uuid(b.target))return {error:'ID de conversa inválido'}
    const sessions=list(b.client),item=sessions.find(t=>t.id===b.target)
    if(!item)return {error:b.client==='Claude'?'Abra a sessão na aba Code':'Conversa indisponível'}
    if(!status()[b.client])return {error:b.client==='Antigravity'?'Ative o sidecar no Antigravity':'Cliente não localizado'}
    switch(b.client){
      case 'Claude': {
        if(item.state!=='Livre')return {error:'Claude está ocupado'}
        // O ListAgents resolve nomes e refs ao vivo. Conferir o UUID de novo após a conexão.
        const bus=await peer(exe.Claude,cwd)
        const reject=async error=>{await bus.close().catch(()=>{});return {error}}
        const rows=bus.rows.filter(r=>r.name===item.label)
        const same=list('Claude').filter(s=>s.label===item.label)
        if(same.length!==1||same[0].id!==b.target||rows.length!==1||rows[0].section!=='sessions'||rows[0].type!=='interactive')return reject('Sessão ausente ou nome ambíguo')
        if(rows[0].status!=='idle'||same[0].state!=='Livre')return reject('Claude está ocupado')
        return {close:bus.close,send:async job=>{
          const check=list('Claude').filter(s=>s.label===item.label)
          if(check.length!==1||check[0].id!==b.target||check[0].state!=='Livre')return 'Sessão do Claude mudou'
          return bus.send(rows[0].name,wakeText(job))
        }}
      }
      case 'ChatGPT':return {send:async job=>{
        // A fila nativa mantém o ID. Nunca repetir com exec/resume após aviso ou timeout.
        const r=await invoke(exe.ChatGPT,['queue','--thread',b.target,'--message',wakeText(job),'--resume'],cwd)
        if(!r.ok)return 'Codex não confirmou o envio'
        if(/warn|could not|fail|unable|not running|cannot|não foi possível/i.test(r.stderr+'\n'+r.stdout))return 'Na fila • retomada não confirmada'
        return 'Na fila do Codex'
      }}
      case 'Antigravity':return {send:async job=>{
        db.run("UPDATE log SET result='Pendente no Antigravity' WHERE id=? AND result='Reservado'",job.id)
        return 'Pendente no Antigravity'
      }}
    }
    return {error:'Cliente indisponível'}
  }
  function issue(b){
    if(b.client!=='Claude')return ''
    const rows=list(b.client)
    const current=rows.find(s=>s.id===b.target)
    if(!current)return 'Abra a sessão na aba Code'
    if(rows.filter(s=>s.label===current.label).length!==1)return 'Nome ambíguo no Claude'
    if(current.state!=='Livre')return 'Claude está ocupado'
    return ''
  }
  return {status,list,prepare,issue}
}

// A App fornece a conexão do agentapi apenas ao processo que iniciou como sidecar.
// No Windows seu .bat encaminha os argumentos a language_server.exe agentapi.
// Usamos o executável diretamente, sem shell ou interpretação do texto.
export function findAgentApi(root=homedir()){
  const direct=fromPath('agentapi')
  if(direct)return {file:direct,args:[]}
  const shim=read(join(root,'.gemini/antigravity/bin/agentapi.bat'))
  const path=shim.match(/^\s*"([^"\r\n]+\\language_server\.exe)"\s+agentapi\s+%\*\s*$/im)?.[1]
  const known=join(root,'AppData/Local/Programs/Antigravity/resources/bin/language_server.exe')
  const file=findExe([path?.toLowerCase()===known.toLowerCase()?path:undefined,known])
  return file?{file,args:['agentapi']}:null
}
export async function sidecarStep({db,command,cwd,clock=Date.now,invoke=execNative}){
  const now=clock()
  if((db.one('SELECT seen FROM bridge WHERE id=1')?.seen||0)<now-5000)db.run('INSERT OR REPLACE INTO bridge VALUES (1,?)',now)
  const job=db.one(`SELECT l.* FROM log l JOIN rooms r ON l.room=r.room JOIN bindings b ON l.room=b.room AND b.target=l.target AND b.client=l.client
    WHERE l.result='Pendente no Antigravity' AND l.client='Antigravity' AND l.time>=? AND l.time<=? AND b.enabled=1 AND r.paused=0 AND (SELECT v FROM settings WHERE k='paused')=0 ORDER BY l.id LIMIT 1`,now-15000,now)
  if(!job||!uuid(job.target)||!validRoom(job.room)||!validName(job.name))return
  const claim=db.run("UPDATE log SET result='Em envio' WHERE id=? AND result='Pendente no Antigravity'",job.id)
  if(!claim.changes)return
  let state='Antigravity não confirmou o envio'
  try{
    const r=await invoke(command.file,[...command.args,'send-message',job.target,wakeText(job)],cwd)
    const response=json(r.stdout)
    if(r.ok&&!response?.error&&response?.success!==false&&!/error:|failed|not found/i.test(r.stderr))state='Enviado ao Antigravity'
  }finally{
    db.run("UPDATE log SET result=? WHERE id=? AND result='Em envio'",state,job.id)
  }
}
