import {localPanel,validRoom,urls} from './common.js'
// No page event can supply a prompt or a URL. Only a real click on an invite
// button authorizes a tab, and only in the two configured panels.
if([PANEL_ORIGIN,localPanel].includes(location.origin)&&location.pathname==='/'&&!globalThis.rodaPanel){
  globalThis.rodaPanel=true
  const pc=location.origin===localPanel
  document.documentElement.dataset.rodaDespertar='1.3'
  async function showStatus(){
    const sala=document.getElementById('members')?.dataset.sala
    if(!validRoom(sala))return
    try{
      const list=await chrome.runtime.sendMessage({type:'monitor',sala})
      if(Array.isArray(list))window.dispatchEvent(new CustomEvent('roda:monitor',{detail:{sala,list}}))
    }catch{}
  }
  window.addEventListener('roda:consultar-monitor',showStatus)
  const status=(sala,app,text)=>{
    const el=document.querySelector('#modal[open] #webStatus')
    if(el&&el.dataset.sala===sala&&el.dataset.app===app)el.textContent=text
  }
  document.addEventListener('click',async e=>{
    if(!e.isTrusted||location.pathname!=='/'||window!==window.top)return
    const button=e.target.closest('#modal[open] #webInvites button[data-do=webChat]')
    if(!button||button.disabled)return
    const app=button.dataset.key,el=document.querySelector('#webStatus'),sala=el?.dataset.sala
    if(!Object.hasOwn(urls,app)||!validRoom(sala)||el.dataset.cloud!==PANEL_ORIGIN)return
    e.stopImmediatePropagation()
    el.dataset.app=app
    button.disabled=true
    status(sala,app,'Conferindo a permissão do agente…')
    try{
      const reply=await chrome.runtime.sendMessage({type:'invite',app,sala})
      status(sala,app,reply.error||reply.text)
    }catch{status(sala,app,'Confira a nova aba e o vínculo na extensão antes de repetir.')}
    finally{button.disabled=false}
  },true)
  let timer
  function changed(){
    if(timer)return
    timer=setTimeout(()=>{
      timer=null
      chrome.runtime.sendMessage({type:'tick'}).catch(()=>{})
    },850)
  }
  window.addEventListener('roda:atualizar',changed)
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||location.pathname!=='/')return
    if(message.type==='status'){showStatus();return}
    if(message.type==='progress'){status(message.sala,message.app,message.text);return}
    if(message.type!=='read')return
    const {op,app,sala,vinculo,depois,reservar,convite,monitor}=message.payload
    if(!['salas_web','despertar_web','convite_web'].includes(op))return
    const local=op==='salas_web'&&pc||validRoom(sala)&&!sala.startsWith('CF-')
    if(local&&!pc)return
    fetch(local?'/web':'/api',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{'content-type':'application/json','x-roda-ui':'1'},
      body:JSON.stringify({op,app,sala,vinculo,depois,reservar,convite,monitor}),signal:AbortSignal.timeout(7000)
    }).then(async r=>reply(r.ok?{data:await r.json()}:{status:r.status,error:(await r.json()).erro})).catch(()=>reply({status:0}))
    return true
  })
  changed()
  showStatus()
}
