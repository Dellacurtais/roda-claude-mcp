import {fresh,signal} from './web-monitor.js'

const badges={
  ready:['Monitorando','A extensão confirmou a conversa e está consultando esta sala.'],
  busy:['Aba ocupada','Monitorando. O envio aguarda a conversa ficar livre.'],
  draft:['Rascunho na aba','Monitorando. O aviso espera para não alterar o rascunho ou anexo.'],
  approval:['Aguardando OK','Há uma confirmação pendente na conversa.'],
  paused:['Pausado','Use Retomar no Roda Despertar para receber novos chamados.'],
  missing:['Verificar editor','A extensão não encontrou o editor. Confira se o site pede login.'],
  recovering:['Reconectando','A extensão está conferindo a conversa original.'],
  problem:['Conferir envio','Confira a aba. Um envio incerto não será repetido.'],
  offline:['Sem conexão','Confira a conexão, a autorização do site e o painel de origem.'],
  stale:['Sem sinal','A extensão não confirmou o monitoramento nos últimos 2 min e 30 s.'],
  off:['Sem vínculo','Abra o Roda Despertar na aba do agente e use Vincular e ativar.']
}
export function installMonitor({room,state,call,render,icon}){
  let local,requested='',pending=false
  const ask=()=>window.dispatchEvent(new Event('roda:consultar-monitor'))
  // A status update is display-only. It never emits roda:atualizar, schedules
  // a wake or changes the room's activity/typing state.
  window.addEventListener('roda:monitor',e=>{
    const data=e.detail
    if(!data||data.sala!==room()||!Array.isArray(data.list))return
    local={...data,received:Date.now()}
    render()
  })
  function select(sala){
    if(requested===sala)return
    requested=sala
    local=null
    ask()
  }
  async function sync(){
    if(document.hidden||pending||!room())return
    ask()
    const s=state(),id=room()
    if(!s?.monitores?.length||s.sala.arquivada)return
    pending=true
    try{
      const rows=await call('monitor_web',{},id)
      if(s===state()&&id===room()&&Array.isArray(rows)){s.monitores=rows;render()}
    }catch{}finally{pending=false}
  }
  setInterval(sync,60000)
  document.addEventListener('visibilitychange',sync)
  function badge(a){
    if(a.humano||!a.participante)return ''
    const server=state().monitores?.find(x=>x.participante===a.participante)
    const client=local?.sala===room()&&Date.now()-local.received<150000?local:null
    const here=client?.list.find(x=>x.participante?x.participante===a.participante:x.autor===a.autor)
    // Older local hubs do not yet report participant IDs to the extension.
    const legacy=!state().monitores&&/^(Gemini|ChatGPT|Claude)-Web$/.test(a.autor)&&a.origem===a.autor
    if(!server&&!here&&!legacy)return ''
    const m=here||server
    const status=!m?.state?client?'off':'stale':
      here&&['paused','recovering','offline'].includes(here.state)?here.state:
      !fresh(m)?here&&!m.at?'recovering':'stale':signal(m.state)
    const [label,tip]=badges[status]
    const when=m?.at&&Number.isFinite(m.at)?' Última verificação às '+new Date(m.at).toLocaleTimeString('pt-BR')+'.':''
    return '<span class="web-monitor '+status+'" title="'+tip+when+'" aria-label="Extensão · '+label+'">'+icon('BellRing',12)+label+'</span>'
  }
  return {select,badge}
}
