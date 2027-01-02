import {conversation,localPanel} from './common.js'
import {invite} from './invite.js'
import {bounded,checkpoint,pendingRecovery,probe,recover,restorePanel} from './recovery.js'
import {signal} from '../src/web-monitor.js'

const panel=PANEL_ORIGIN
const ui=chrome.runtime.getURL('popup.html')
const note={
  recovering:'Reconectando à mesma conversa',
  ready:'Aguardando seu chamado', busy:'Aguardando a conversa ficar livre',draft:'Há texto ou anexo no editor',
  approval:'Há uma confirmação pendente na conversa.',
  missing:'Não encontrei um único editor de mensagem nesta aba.',
  buttonMissing:'Não encontrei um botão de envio disponível no editor.',
  insertFailed:'O editor não aceitou o aviso.',
  changed:'Conversa alterada. Vincule novamente.',
  clicked:'Envio acionado', uncertain:'Confira o envio. Não vou repetir.', expired:'Envio cancelado por segurança',
  encerrado:'Acesso encerrado. Vincule novamente.',intervalo:'Aguardando o intervalo de 3 min',
  limite:'Limite de 4 chamados por hora',agrupando:'Agrupando seus chamados',paused:'Pausado',
  panel:'Abra o painel do Roda e entre na sua conta',offline:'Confira a conexão com o Roda'
}
const links=async()=>(await chrome.storage.session.get('links')).links||[]
async function save(list,pending){
  pending??=(await chrome.storage.session.get('pending')).pending||[]
  await chrome.storage.session.set({links:list,pending})
  // A storage failure must never disable the active session's alarm.
  await checkpoint(list,pending).catch(()=>chrome.storage.local.remove('receipts').catch(()=>{}))
  const active=list.filter(b=>!b.paused)
  const problem=active.some(b=>['offline','problem','recovering','missing'].includes(signal(b.state)))
  await chrome.action.setBadgeBackgroundColor({color:problem?'#b45309':'#6149eb'})
  await chrome.action.setBadgeText({text:problem?'!':active.length?String(active.length):''})
  if(!active.length&&!pending.length)await chrome.alarms.clear('roda')
  else if(!await chrome.alarms.get('roda'))await chrome.alarms.create('roda',{periodInMinutes:1})
  if(pending.length)later(15000)
  publish().catch(()=>{})
}
const pattern=origin=>new URL(origin).protocol+'//'+new URL(origin).hostname+'/*'
async function publish(){
  for(const origin of [localPanel,panel]){
    const tabs=await chrome.tabs.query({url:pattern(origin)})
    for(const tab of tabs)if(!tab.incognito&&!tab.discarded&&!tab.frozen&&panelURL(tab.url,origin))
      chrome.tabs.sendMessage(tab.id,{type:'status'},{frameId:0}).catch(()=>{})
  }
}
function panelURL(url,origin=panel){
  try{const u=new URL(url);return [panel,localPanel].includes(origin)&&u.origin===origin&&u.pathname==='/'}catch{return false}
}
async function source(origin=panel,tabId,restore=false){
  const panels=await chrome.tabs.query({url:pattern(origin)})
  const valid=panels.filter(t=>(!tabId||t.id===tabId)&&panelURL(t.url,origin)&&!t.incognito&&!t.pendingUrl)
  const tab=valid.find(t=>!t.discarded&&!t.frozen)
  if(!tab){
    if(restore)await restorePanel(valid.find(t=>t.discarded),origin)
    throw Error('panel')
  }
  const send=payload=>bounded(chrome.tabs.sendMessage(tab.id,{type:'read',payload},{frameId:0}))
  return async payload=>{
    // Existing tabs can predate installation of the extension. Only retry a
    // read-only discovery, never a reservation with unknown outcome.
    let response
    try{response=await send(payload)}catch{
      if(payload.reservar)throw Error('offline')
      await bounded(chrome.scripting.executeScript({target:{tabId:tab.id},files:['panel.js']}))
      response=await send(payload)
    }
    if(response?.error&&payload.op==='convite_web')throw Error(response.error)
    if(response?.status===401||response?.status===403)throw Error('panel')
    if(!response?.data)throw Error('offline')
    return response.data
  }
}
async function options(app){
  const [cloud,local]=await Promise.all([panel,localPanel].map(async origin=>{
    try{return await (await source(origin))({op:'salas_web',app})}catch{return null}
  }))
  if(!cloud&&!local)throw Error('panel')
  return {login:cloud?.login||local.login,salas:[...(cloud?.salas||[]),...(local?.salas||[]).map(r=>({...r,origin:localPanel}))]}
}
const chat=(b,type,evento)=>bounded(chrome.tabs.sendMessage(b.tabId,
  {type,path:b.path,sala:b.sala,evento,until:Date.now()+5000},{documentId:b.doc}),type==='probe'?4000:6500)
  .then(r=>r?.state||(type==='probe'?'detached':'uncertain')).catch(()=>type==='probe'?'detached':'uncertain')
async function current(){
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true})
  const info=tab&&!tab.incognito&&conversation(tab.url)
  return info?{...info,tabId:tab.id}:null
}
let serial=Promise.resolve()
function enqueue(fn){
  const result=serial.then(fn)
  serial=result.catch(()=>{})
  return result
}
let ticking=false,dirty=false,nextTime=Infinity,nextTimer
function later(ms){
  const when=Date.now()+ms
  if(when>=nextTime)return
  clearTimeout(nextTimer)
  nextTime=when
  nextTimer=setTimeout(()=>{nextTime=Infinity;tick()},ms)
}
const stopping=new Set()
const checkData=b=>({op:'despertar_web',sala:b.sala,app:b.app,depois:b.cursor,vinculo:b.vinculo})
async function report(b,state){
  try{await (await source(b.origin))({...checkData(b),monitor:state})}catch{}
}
async function review(b,request){
  const state=await probe(b,chat)
  if(['changed','encerrado'].includes(state)){
    b.paused=true
    await report(b,'off')
    return state
  }
  const data=checkData(b)
  const result=await request({...data,monitor:signal(state)})
  if(result.estado==='encerrado'){b.paused=true;return 'encerrado'}
  b.at=Date.now()
  if(result.estado==='vazio'){
    b.cursor=Math.max(b.cursor,result.cursor)
    if(state!=='ready')return state
    return ['clicked','expired','uncertain','buttonMissing','insertFailed'].includes(b.state)?b.state:'ready'
  }
  if(state!=='ready'||stopping.has(b.id)){
    if(['busy','draft','approval','missing'].includes(state))later(15000)
    return state
  }
  if(result.estado!=='pronto'){
    if(result.espera>0&&result.espera<20000)later(result.espera+100)
    return result.estado
  }
  // The tab may have navigated or acquired a draft during the network call.
  // Only re-check the exact document. Never retry a reservation or delivery.
  const final=await chat(b,'probe')
  if(final!=='ready'||stopping.has(b.id))return final==='detached'?'recovering':final
  const out=await request({...data,reservar:result.evento})
  if(out.estado!=='reservado'||out.evento!==result.evento)return 'ready'
  b.cursor=out.cursor
  if(stopping.has(b.id))return 'expired'
  b.when=Date.now()
  return chat(b,'deliver',out.evento)
}
async function poll(){
  const list=await links(),pending=await pendingRecovery()
  const waiting=await recover(pending,list,origin=>source(origin,null,true))
  const active=list.filter(b=>!b.paused)
  if(!active.length&&!pending.length)return
  const requests=new Map()
  await Promise.all(active.map(async b=>{
    const origin=b.origin||panel
    if(!requests.has(origin))requests.set(origin,source(origin,null,true).catch(()=>null))
    const request=await requests.get(origin)
    try{b.state=request?await review(b,request):'panel'}
    catch(e){b.state=e.message==='panel'?'panel':'offline'}
  }))
  await save(list.filter(b=>b.state!=='changed'),waiting)
}
function tick(){
  if(ticking){dirty=true;return}
  ticking=true
  enqueue(poll).catch(()=>{}).finally(()=>{
    ticking=false
    if(dirty){dirty=false;later(1200)}
  })
}
async function control(msg){
  const list=await links()
  if(msg.type==='view'){
    const tab=await current()
    let choices,warning
    if(tab&&!list.some(b=>b.tabId===tab.tabId&&b.path===tab.path)){
      try{choices=await options(tab.app)}
      catch(e){warning=note[e.message]||note.offline}
    }
    return {tab,choices,warning,panel,list:list.map(b=>({...b,status:note[b.state]||note.offline}))}
  }
  if(msg.type==='bind'){
    const tab=await current()
    if(!tab||tab.tabId!==msg.tabId||tab.path!==msg.path)throw Error('A aba mudou. Abra a extensão novamente.')
    if(list.some(b=>b.path===tab.path||b.tabId===tab.tabId||b.app===tab.app&&b.sala===msg.sala))
      throw Error('Já há um vínculo para esta conversa ou agente nesta sala. Remova-o primeiro.')
    if(list.length>=12)throw Error('Limite de 12 conversas vinculadas.')
    const [{documentId}]=await chrome.scripting.executeScript({target:{tabId:tab.tabId},files:['chat.js']})
    const agent=(await options(tab.app)).salas.find(r=>r.sala===msg.sala&&r.vinculo===msg.vinculo)
    if(!agent||!documentId)throw Error('A sessão mudou. Abra a extensão novamente.')
    const b={...tab,...agent,doc:documentId,id:crypto.randomUUID(),paused:false}
    b.state=await chat(b,'probe')
    if(!['ready','busy','draft','approval'].includes(b.state))throw Error(note[b.state]||note.missing)
    await save([...list,b])
    later(100)
    return {}
  }
  const b=list.find(b=>b.id===msg.id)
  if(!b)throw Error('Vínculo encerrado.')
  if(msg.type==='remove'){
    await save(list.filter(row=>row!==b))
    await report(b,'off')
  }
  else if(msg.type==='pause'){
    b.paused=true
    b.state='paused'
    await save(list)
    await report(b,'paused')
  }else if(msg.type==='resume'){
    const room=b.convite?(await (await source(b.origin))({op:'convite_web',app:b.app,sala:b.sala,convite:b.convite})).agente:
      (await options(b.app)).salas.find(r=>r.vinculo===b.vinculo&&r.sala===b.sala)
    if(!room||room.vinculo!==b.vinculo||!['ready','busy','draft','approval'].includes(await probe(b,chat)))throw Error('A aba ou o acesso mudou. Confira a conversa e a permissão do site.')
    b.cursor=room.cursor
    b.paused=false
    b.state='ready'
    await save(list)
    later(100)
  }
  return {}
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return
  if(sender.tab&&sender.frameId===0&&sender.url&&panelURL(sender.url,new URL(sender.url).origin)){
    if(msg.type==='tick'){tick();return}
    if(msg.type==='monitor'){
      // Only return display data for this panel and room, never the chat
      // URL, invitation, cursor or binding. A status read must not tick.
      const origin=new URL(sender.url).origin
      links().then(list=>reply(list.filter(b=>(b.origin||panel)===origin&&b.sala===msg.sala)
        .map(b=>({autor:b.autor,participante:b.participante,state:signal(b.state),at:b.at||0}))))
      return true
    }
    if(msg.type==='invite'){
      invite(msg,sender,{enqueue,links,save,note,source}).then(text=>{later(100);reply({text})}).catch(e=>reply({error:note[e.message]||e.message}))
      return true
    }
  }
  if(sender.url!==ui)return
  if(['pause','remove'].includes(msg.type))stopping.add(msg.id)
  enqueue(()=>control(msg)).then(data=>reply({data})).catch(e=>reply({error:note[e.message]||e.message}))
    .finally(()=>stopping.delete(msg.id))
  return true
})
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='roda')tick()})
async function update(tabId,change){
  const list=await links()
  const b=list.find(row=>row.tabId===tabId)
  if(!b)return
  if(!change||change.url&&conversation(change.url)?.path!==b.path){
    await save(list.filter(row=>row!==b))
    await report(b,'off')
    return
  }
  if(change.status==='loading'||change.discarded||change.frozen){
    b.doc=null
    if(!b.paused)b.state='recovering'
    await save(list)
  }
  if(!b.paused)later(change.status==='complete'?250:1200)
}
chrome.tabs.onRemoved.addListener(id=>enqueue(()=>update(id)))
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(change.status||change.url||'discarded' in change||'frozen' in change)enqueue(()=>update(id,change))
})
chrome.runtime.onStartup.addListener(tick)
chrome.runtime.onInstalled.addListener(tick)
enqueue(async()=>{
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
  const pending=await pendingRecovery(),list=await links()
  if(pending.length||list.some(b=>!b.paused)&&!await chrome.alarms.get('roda'))tick()
})
