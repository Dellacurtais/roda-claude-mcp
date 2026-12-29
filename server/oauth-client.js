// The password is only submitted to the Roda login endpoint. OAuth redirects
// are navigations from a server-validated, browser-bound consent transaction.
const $=s=>document.querySelector(s)
const login=$('#signin'),consent=$('#consent'),problem=$('#problem')
const tell=message=>{problem.textContent=message;problem.hidden=false}
async function start(){
  problem.hidden=true
  $('#busy').hidden=false
  consent.hidden=login.hidden=true
  try{
    const res=await fetch(location.href,{headers:{'x-roda-ui':'1'},cache:'no-store'})
    if(res.status===401){
      login.hidden=false
      const link=$('#githubLogin')
      if(link)link.href='/auth/github?voltar='+encodeURIComponent(location.pathname+location.search)
      else login.senha.focus()
      return
    }
    if(!res.ok)throw Error('Não foi possível validar o pedido. Reinicie a conexão pelo aplicativo.')
    const data=await res.json()
    if(data.redirectTo){location.replace(data.redirectTo);return}
    const {rooms,handle,client,domain,redirect,porId,app,agent}=data
    $('#agent').textContent=agent
    const list=consent.elements.room
    const approve=$('[value="approve"]')
    consent.elements.handle.value=handle
    $('#client').textContent=domain?client+' ('+domain+') pediu acesso ao Roda Cloud.':
      'O cliente “'+client+'” informou esse nome no cadastro. Continue apenas se iniciou esta conexão no '+app+'.'
    $('#domain').textContent='Ao continuar, você voltará para '+redirect+'.'
    list.replaceChildren(new Option('Selecione uma sala',''),...rooms.map(r=>new Option(r.nome+' · '+r.id,r.id)))
    consent.onchange=()=>{
      const mode=consent.elements.mode.value,byId=mode==='id',single=mode==='room'
      const item=single&&rooms.find(r=>r.id===list.value)
      const replace=byId?!!porId:!!item?.substituir
      list.disabled=!single||!rooms.length
      $('#choose').hidden=list.disabled
      $('#empty').hidden=!single||!!rooms.length
      approve.disabled=!byId&&!item
      consent.elements.replace.value=byId?String(porId):replace?'yes':'no'
      $('#replaceNotice').hidden=!replace
      $('#replaceNotice').textContent=byId?
        'Já há uma conexão por ID. Substituí-la encerra o acesso anterior em todas as salas e mantém os bloqueios individuais.':
        'Esta sala já tem uma conexão exclusiva. Substituí-la encerra o acesso anterior desta sala.'
      $('#permissionNote').textContent='A conexão pode ser renovada automaticamente. '+(byId?
        'Revogue no painel em ChatGPT e Gemini ou bloqueie por sala em Gerenciar chaves MCP.':
        single?'Revogue na sala em Convidar → Gerenciar chaves MCP.':'Você pode revogar o acesso no painel.')
      approve.textContent=replace?'Substituir acesso':byId?'Autorizar por ID':'Autorizar acesso'
    }
    for(const input of consent.elements.mode)input.checked=false
    list.value=''
    consent.onchange()
    consent.hidden=false
  }catch(e){tell(e.message)}
  finally{$('#busy').hidden=true}
}
if(login.senha)login.onsubmit=async event=>{
  event.preventDefault()
  const button=login.querySelector('button')
  button.disabled=true
  problem.hidden=true
  try{
    const res=await fetch('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({senha:login.senha.value})})
    login.reset()
    if(!res.ok){tell('Confira a chave do anfitrião do Roda.');return}
    await start()
  }catch{tell('Não foi possível acessar o Roda. Tente novamente.')}
  finally{button.disabled=false}
}
let submitting=false
consent.onsubmit=async event=>{
  event.preventDefault()
  if(submitting||!event.submitter)return
  submitting=true
  const data=new FormData(consent,event.submitter)
  const buttons=consent.querySelectorAll('button')
  for(const button of buttons)button.disabled=true
  problem.hidden=true
  $('#busy').hidden=false
  try{
    const res=await fetch(consent.action,{method:'POST',headers:{'x-roda-ui':'1'},redirect:'error',cache:'no-store',body:new URLSearchParams(data)})
    if(res.status===409)throw Error(await res.text())
    if(!res.ok)throw Error('O pedido venceu ou já foi usado. Reinicie a conexão pelo aplicativo.')
    const {redirectTo}=await res.json()
    location.replace(redirectTo)
  }catch(e){
    consent.hidden=true
    $('#busy').hidden=true
    tell(e instanceof TypeError?'Não foi possível voltar ao aplicativo. Inicie uma nova conexão.':e.message)
  }
}
$('#reload').onclick=start
start()
