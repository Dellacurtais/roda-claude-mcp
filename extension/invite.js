import {names,urls,blankChat,conversation,validRoom} from './common.js'
import {bounded} from './recovery.js'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const claimed=new Set()
const safely=async fn=>{try{return await fn()}catch{return null}}

// The incident that initiates a chat is always a trusted click in the panel.
// Poll for the editor and the receipt, never retry the initial send.
export async function invite(msg,sender,{enqueue,links,save,note,source}){
  const {app,sala}=msg,url=urls[app]
  if(!Object.hasOwn(urls,app)||!validRoom(sala)||sender.tab.incognito)throw Error('Convite inválido.')
  const origin=new URL(sender.url).origin
  const read=await source(origin,sender.tab.id)
  const scope={origins:[new URL(url).origin+'/*']}
  if(!await chrome.permissions.contains(scope))throw Error('Na extensão Roda Despertar, abra “Novo chat pelo painel” e clique em “Permitir '+names[app]+'”. Depois tente de novo.')
  const key=app+':'+sala
  if(claimed.has(key))throw Error('Já existe um convite em andamento. Confira a aba aberta.')
  claimed.add(key)
  const progress=text=>chrome.tabs.sendMessage(sender.tab.id,{type:'progress',sala,app,text},{documentId:sender.documentId}).catch(()=>{})
  let opened=false
  try{
    const check=list=>{
      if(list.some(b=>b.app===app&&b.sala===sala))throw Error('Já existe um vínculo com este agente nesta sala. Confira a extensão.')
      if(list.length>=12)throw Error('Limite de 12 conversas vinculadas.')
    }
    check(await links())
    const convite=crypto.randomUUID().replaceAll('-','').slice(0,24)
    const request={op:'convite_web',app,sala,convite}
    const ok=await read(request)
    if(!ok.disponivel)throw Error('A conexão MCP não está disponível.')
    const tab=await chrome.tabs.create({url,active:true,windowId:sender.tab.windowId})
    opened=true
    const tabId=tab.id
    const inject=async()=>(await bounded(chrome.scripting.executeScript({target:{tabId},files:['chat.js']})))[0].documentId
    const send=(doc,m)=>bounded(chrome.tabs.sendMessage(tabId,m,{documentId:doc}))
    const until=Date.now()+120000
    let doc,sent=false,original
    await progress('Aba aberta. Se o site pedir login, entre nesta aba.')
    while(Date.now()<until){
      await delay(sent?1500:550)
      const current=await safely(()=>chrome.tabs.get(tabId))
      if(!current)throw Error('A aba foi fechada.')
      if(!sent){
        const blank=await safely(()=>blankChat(current.url))
        if(blank?.app!==app||current.status!=='complete')continue
        doc=await safely(inject)
        if(!doc)continue
        const probe=await safely(()=>send(doc,{type:'blank',path:blank.path}))
        if(!probe||['busy','missing','approval'].includes(probe.state))continue
        if(probe.state!=='ready')throw Error(note[probe.state]||'Confira o editor da nova aba.')
        sent=true
        const result=await safely(()=>send(doc,{type:'join',path:blank.path,sala,convite,until:Date.now()+5000}))
        if(result&&!['clicked','uncertain'].includes(result.state))throw Error(note[result.state]||'Confira o envio na aba.')
        await progress('Pedido de entrada enviado. Aguardando confirmação do MCP. Confira se o site pede autorização.')
        continue
      }
      const c=conversation(current.url)
      if(!c)continue
      original??=c.path
      if(c.app!==app||c.path!==original)throw Error(note.changed)
      const {agente}=await read(request)
      if(!agente||agente.sala!==sala||!agente.vinculo)continue
      // Only bind the original document after its SPA changed from new to
      // a conversation. A replaced tab or manual navigation fails closed.
      const probe=await safely(()=>send(doc,{type:'probe',path:c.path}))
      if(!probe||probe.state==='changed')throw Error('A aba recarregou. Vincule a conversa manualmente pela extensão.')
      await enqueue(async()=>{
        const list=await links()
        check(list)
        if(list.some(b=>b.tabId===tabId||b.path===c.path))throw Error('A conversa já foi vinculada.')
        if(conversation((await chrome.tabs.get(tabId)).url)?.path!==c.path)throw Error(note.changed)
        await save([...list,{...agente,app,tabId,path:c.path,doc,origin,convite,id:crypto.randomUUID(),paused:false,state:'ready'}])
      })
      return names[app]+' conectado à sala e vinculado à nova aba.'
    }
    throw Error(sent?'Entrada não confirmada. Confira a aba e a ferramenta entrar do MCP. Não vou reenviar.':'Não encontrei um editor livre. Confira o login e o site.')
  }finally{
    if(opened)setTimeout(()=>claimed.delete(key),5000)
    else claimed.delete(key)
  }
}
