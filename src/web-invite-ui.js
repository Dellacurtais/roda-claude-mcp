const apps=[['gemini','Gemini'],['chatgpt','ChatGPT'],['claude','Claude']]
export function webInvites({$,h,btn,room,origin,remote,enabled,toast}){
  function html(){
    if(!enabled()||!origin())return ''
    const local=!remote(room())
    return `<section id="webInvites"><b>${local?'Agentes web nesta sala local':'Nova conversa na web'}</b>
      <p class="fine">${local?'Permitir libera o chat, os documentos, o Kanban e o Drive desta sala para a conexão por ID do agente da conta anfitriã. A Cloudflare encaminha os pedidos ao PC. O acesso termina ao revogar ou reiniciar o servidor.':'Use o MCP Roda já conectado ao site. A extensão abre uma nova aba, envia o convite uma vez e vincula os chamados da sala.'}</p>
      <div id="webAgents"></div>
      <p class="fine" id="webStatus" data-sala="${h(room())}" data-cloud="${h(origin())}" role="status">Mantenha o painel e a nova aba abertos. Confira as autorizações solicitadas pelo site.</p>
    </section>`
  }
  async function render(app,op='listar'){
    const el=$('#webAgents')
    if(!el)return
    const sala=room(),local=!remote(sala)
    let grants=[]
    if(local){
      for(const b of el.querySelectorAll('button'))b.disabled=true
      try{
        const r=await fetch('/web',{method:'POST',headers:{'x-roda-ui':'1','Content-Type':'application/json'},body:JSON.stringify({op,sala,app})})
        grants=await r.json()
        if(!r.ok)throw Error(grants.erro)
      }finally{for(const b of el.querySelectorAll('button'))b.disabled=false}
    }
    if(!el.isConnected||sala!==room())return
    el.innerHTML=apps.map(([app,name])=>{
      const grant=grants.find(g=>g.app===app)
      const hint=grant?.participando?'Na sala':grant?.conectado?'Permitido':grant?'Reconectando':''
      return `<div><b>${name}${hint?'<small>'+hint+'</small>':''}</b>
        ${local?btn(grant?'webRevoke':'webAllow','',grant?'Revogar':'Permitir nesta sala','btn ghost',app):''}
        ${!local||grant?.conectado?btn('webChat','Plus','Novo chat','btn',app,'Novo chat no '+name):''}</div>`
    }).join('')
    if(local&&op!=='listar')$('#webStatus').textContent=op==='revogar'?'Permissão revogada.':'Acesso liberado para esta sala. Use Novo chat para convidar o agente.'
  }
  return {html,render,actions:{
    webAllow:app=>render(app,'permitir'),webRevoke:app=>render(app,'revogar'),
    webChat:()=>{
      const status=$('#webStatus')
      const text='Ative o Roda Despertar 1.2 neste navegador e recarregue o painel. No PC, use 127.0.0.1 na porta 47321 e a extensão da mesma nuvem.'
      if(status)status.textContent=text
      else toast(text,true)
    }
  }}
}
