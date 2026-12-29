// Runs only in the isolated world of the configured Roda panel.
// The page can signal an invalidation. It cannot supply a prompt or a target.
if(location.origin===PANEL_ORIGIN&&location.pathname==='/'&&!globalThis.rodaPanel){
  globalThis.rodaPanel=true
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
    if(sender.id!==chrome.runtime.id||message.type!=='read'||location.pathname!=='/')return
    const {op,app,sala,vinculo,depois,reservar}=message.payload
    if(!['salas_web','despertar_web'].includes(op))return
    fetch('/api',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{'content-type':'application/json','x-roda-ui':'1'},
      body:JSON.stringify({op,app,sala,vinculo,depois,reservar}),signal:AbortSignal.timeout(7000)
    }).then(async r=>reply(r.ok?{data:await r.json()}:{status:r.status})).catch(()=>reply({status:0}))
    return true
  })
  changed()
}
