import {names,urls} from './common.js'

const $=selector=>document.querySelector(selector)
const el=(tag,text,cls='')=>{
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}
const send=async message=>{
  const response=await chrome.runtime.sendMessage(message)
  if(response?.error)throw Error(response.error)
  return response.data
}
function error(e){
  $('#alert').textContent=e.message
  $('#alert').hidden=false
}
async function change(message){
  $('#alert').hidden=true
  for(const button of document.querySelectorAll('button'))button.disabled=true
  try{await send(message);await render()}
  catch(e){error(e)}
  finally{for(const button of document.querySelectorAll('button'))button.disabled=false}
}
function row(b){
  const item=el('article','','item')
  const top=el('div',''),buttons=el('div','','actions')
  top.append(el('strong','@'+b.autor),el('small',names[b.app]))
  const time=b.when?' · '+new Date(b.when).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):''
  const status=el('p',b.status+(b.state==='clicked'?time:''),b.paused?'off':['ready','clicked'].includes(b.state)?'':'hold')
  for(const [type,label] of [b.paused?['resume','Retomar']:['pause','Pausar'],['remove','Desvincular']]){
    const button=el('button',label)
    button.onclick=()=>change({type,id:b.id})
    buttons.append(button)
  }
  item.append(top,el('small',b.nome+' · '+b.sala),status,buttons)
  return item
}
async function render(){
  const {panel,tab,list,choices,warning}=await send({type:'view'})
  $('#panel').href=panel+'/'
  $('#setup').hidden=false
  $('form').hidden=true
  $('#count').textContent=list.length
  const bound=list.find(b=>b.tabId===tab?.tabId&&b.path===tab?.path)
  $('#title').textContent=tab?names[tab.app]+' nesta aba':'Vincule uma conversa'
  if(bound){
    $('#tip').textContent=(bound.paused?'Pausada em ':'Vinculada a ')+bound.nome+'. A extensão reconhece esta conversa ao recarregar a aba.'
  }else if(!tab){
    $('#tip').textContent='Abra uma conversa existente do Gemini, ChatGPT ou Claude em uma aba normal e clique no ícone do Roda. Deixe o painel conectado em outra aba.'
  }else if(warning){
    $('#tip').textContent=warning+'. Depois abra a extensão de novo nesta conversa.'
  }else if(!choices?.salas?.length){
    $('#tip').textContent='Conecte o MCP em Agentes web no painel. Peça ao '+names[tab.app]+' para entrar na sala pelo ID e reabra a extensão aqui.'
  }else{
    $('#tip').textContent='Selecione a sala em que este chat já entrou. Mantenha esta aba e o painel abertos.'
    $('form').hidden=false
    $('#user').textContent='@'+choices.login
    const select=$('#room')
    select.replaceChildren(...choices.salas.map(r=>new Option(r.nome+' · '+r.sala,r.sala)))
    if(choices.salas.length>1){
      select.prepend(new Option('Escolha uma sala',''))
      select.value=''
    }
    function show(){
      const link=choices.salas.find(r=>r.sala===select.value)
      $('.primary').disabled=!link
      $('#consent').textContent=link?'Você autoriza um aviso a @'+link.autor+' quando você marcar o agente, usar @todos ou encaminhar uma tarefa no Kanban. Para aceitar repasses dos seus agentes, use Agentes web no painel.':''
    }
    select.onchange=show
    show()
    $('form').onsubmit=e=>{
      e.preventDefault()
      const link=choices.salas.find(r=>r.sala===select.value)
      if(link)change({type:'bind',...tab,sala:link.sala,vinculo:link.vinculo})
    }
  }
  $('#list').replaceChildren(...(list.length?list.map(row):[el('p','Nenhum envio automático ativo.','empty')]))
}
render().catch(error)
for(const [app,url] of Object.entries(urls)){
  const scope={origins:[new URL(url).origin+'/*']}
  const button=el('button','')
  const show=async()=>{
    const granted=await chrome.permissions.contains(scope)
    button.textContent=(granted?'Revogar ':'Permitir ')+names[app]
    button.onclick=async()=>{
      try{
        if(granted)await chrome.permissions.remove(scope)
        else await chrome.permissions.request(scope)
        await show()
      }catch(e){error(e)}
    }
  }
  $('#sites').append(button)
  show().catch(error)
}
