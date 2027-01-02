import {conversation,urls,localPanel} from './common.js'

// Only a one-way comparison can survive a browser restart. Never persist
// chat URLs, names, invitation receipts, room IDs or the live grant.
const hash=async fields=>{
  const data=new TextEncoder().encode(JSON.stringify(fields))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
}
const proof=b=>hash([b.origin||PANEL_ORIGIN,b.app,b.sala,b.vinculo])
const scope=app=>new URL(urls[app]).origin+'/*'
const allowed=app=>chrome.permissions.contains({origins:[scope(app)]})
const day=86400000
const grace=120000
const reloadGap=1800000

export async function checkpoint(list,pending){
  const now=Date.now()
  const receipts=await Promise.all(list.filter(b=>!b.paused).map(async b=>({
    app:b.app,local:b.origin===localPanel,path:await hash(b.path),grant:await proof(b),
    cursor:b.cursor,until:now-now%3600000+day,when:b.when,lastReload:b.lastReload
  })))
  const saved=[...receipts,...pending.filter(r=>r.until>now)]
  const prior=(await chrome.storage.local.get('receipts')).receipts||[]
  if(JSON.stringify(saved)===JSON.stringify(prior))return
  if(saved.length)await chrome.storage.local.set({receipts:saved})
  else await chrome.storage.local.remove('receipts')
}

export async function pendingRecovery(){
  const {pending,links}=await chrome.storage.session.get(['pending','links'])
  if(pending||links)return pending||[]
  const now=Date.now(),{receipts=[]}=await chrome.storage.local.get('receipts')
  const valid=receipts.filter(r=>r.until>now&&Object.hasOwn(urls,r.app)&&Number.isSafeInteger(r.cursor))
    .slice(0,12).map(r=>({...r,until:Math.min(now+grace,r.until)}))
  if(receipts.length&&!valid.length)await chrome.storage.local.remove('receipts')
  return valid
}

// Use an existing, unique, explicitly permitted tab and a fresh list from the
// original panel. No new chat, MCP join or automatic permission request.
export async function recover(pending,list,source){
  const waiting=[]
  for(const r of pending){
    if(r.until<=Date.now()||list.length>=12||!await allowed(r.app))continue
    const tabs=await chrome.tabs.query({url:scope(r.app)})
    const found=[]
    for(const t of tabs){
      const c=!t.incognito&&conversation(t.url)
      if(c&&c.app===r.app&&await hash(c.path)===r.path)found.push({...c,tabId:t.id})
    }
    if(!found.length){waiting.push(r);continue}
    if(found.length!==1||list.some(b=>b.path===found[0].path||b.tabId===found[0].tabId))continue
    const origin=r.local?localPanel:PANEL_ORIGIN
    let rooms
    try{rooms=(await (await source(origin))({op:'salas_web',app:r.app})).salas}
    catch{waiting.push(r);continue}
    for(const room of rooms){
      if(await proof({...room,origin,app:r.app})!==r.grant)continue
      if(list.some(b=>b.app===r.app&&b.sala===room.sala))break
      list.push({...room,...found[0],origin,id:crypto.randomUUID(),cursor:r.cursor,when:r.when,
        lastReload:r.lastReload,restored:true,paused:false,state:'recovering'})
      break
    }
  }
  return waiting
}

export async function bounded(promise,ms=8500){
  let timer
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('offline')),ms)
    })])
  }finally{clearTimeout(timer)}
}

export async function restorePanel(tab,origin){
  if(!tab?.discarded||tab.pendingUrl||tab.incognito)return
  const key='reload:'+origin
  const last=(await chrome.storage.session.get(key))[key]||0
  if(Date.now()-last<=reloadGap)return
  await chrome.storage.session.set({[key]:Date.now()})
  await chrome.tabs.reload(tab.id).catch(()=>{})
}

export async function probe(b,chat){
  const tab=await chrome.tabs.get(b.tabId).catch(()=>null)
  if(!tab||tab.incognito)return 'changed'
  if((b.convite||b.restored)&&!await allowed(b.app))return 'encerrado'
  if(tab.pendingUrl||tab.status==='loading')return 'recovering'
  if(!tab.url)return 'offline'
  if(conversation(tab.url)?.path!==b.path)return 'changed'
  if(tab.discarded){
    // A discarded tab contains no live document. Never reload a loaded
    // editor or keep fighting the browser if it discards the tab again.
    if(Date.now()-(b.lastReload||0)>reloadGap){
      b.lastReload=Date.now()
      await chrome.tabs.reload(tab.id).catch(()=>{})
    }
    return 'recovering'
  }
  if(tab.frozen)return 'recovering'
  if(b.doc){
    const state=await chat(b,'probe')
    if(state!=='detached')return state
  }
  try{
    const [{documentId}]=await bounded(chrome.scripting.executeScript({target:{tabId:tab.id},files:['chat.js']}),4500)
    if(!documentId)return 'recovering'
    b.doc=documentId
    const result=await chat(b,'probe')
    return result==='detached'?'recovering':result
  }catch{return 'recovering'}
}
