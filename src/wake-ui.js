import {createElement,Hash,Plus,AtSign,Kanban,Forward,ShieldCheck,RefreshCw,X,BellRing,Unlink,Pause,Play,Link2} from 'lucide'
const icons={Hash,Plus,AtSign,Kanban,Forward,ShieldCheck,RefreshCw,X,BellRing,Unlink,Pause,Play,Link2}
const icon=(key,size=17)=>createElement(icons[key],{width:size,height:size,'stroke-width':1.9,'aria-hidden':'true'}).outerHTML
const $=id=>document.getElementById(id)
for(const el of document.querySelectorAll('[data-i]'))el.innerHTML=icon(el.dataset.i)
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const labels={Claude:'Claude Desktop · Code',ChatGPT:'ChatGPT · Codex',Antigravity:'Antigravity App'}
const defaults={Claude:'Claude',ChatGPT:'Codex',Antigravity:'Antigravity'}
const token=document.querySelector('meta[name=roda]').content
let state,toastTimer,request=0,candidates=[],selected,version=0,busy=false
async function call(op,data={}){
  const r=await fetch('/api',{method:'POST',headers:{'content-type':'application/json','x-roda-wake':token},body:JSON.stringify({op,...data})})
  const out=await r.json()
  if(!r.ok)throw Error(out.erro)
  return out
}
function flash(text){
  clearTimeout(toastTimer)
  $('toast').textContent=text;$('toast').hidden=false
  toastTimer=setTimeout(()=>$('toast').hidden=true,4400)
}
function report(err){
  const area=$('dialog').open?'problem':'error'
  $(area).textContent=err.message==='Failed to fetch'?'Serviço de despertar indisponível. Abra o Roda pelo atalho.':err.message
  $(area).hidden=false
}
function update(id,html){
  if($(id)._value!==html){$(id).innerHTML=html;$(id)._value=html}
}
function render(s){
  state=s
  $('error').hidden=true
  update('room',s.rooms.map(r=>`<option value="${h(r.id)}">${h(r.nome)} · ${h(r.id)}</option>`).join(''))
  if(s.room){
    $('room').value=s.room
    history.replaceState(null,'','#'+s.room)
  }
  $('add').disabled=!s.room
  $('master').disabled=false
  $('pause').disabled=!s.room
  $('relay').disabled=!s.room
  $('relay').checked=s.relay
  $('master').innerHTML=s.master?icon('Play')+'Retomar tudo':icon('Pause')+'Pausar tudo'
  $('pause').textContent=s.paused?'Retomar sala':'Pausar sala'
  $('banner').hidden=!!s.room&&!s.master&&!s.paused
  $('banner').textContent=!s.room?'Crie uma sala no Roda.':s.master?'Despertar pausado em todas as salas. O chat continua funcionando.':'Despertar pausado nesta sala. Os chamados deste período não serão reenviados.'
  $('count').textContent=s.bindings.length
  const remaining=s.members.filter(m=>labels[m.client]&&!s.bindings.some(b=>b.alias===m.name.toLowerCase()))
  const rows=s.bindings.map((b,i)=>{
    const paused=s.master||s.paused||!b.enabled
    const info=paused?'Silenciado':!s.clients[b.client]?'Integração indisponível':b.issue||b.limit||b.state
    const ready=['Ocioso no Roda','Fora da sala'].includes(info)
    return `<article class="who"><div class="avatar ${b.client}">${h(b.name.slice(0,2).toUpperCase())}</div>
      <div class="identity"><b>@${h(b.name)}</b> <span>· ${h(labels[b.client])}${b.automatic?' · Automático':''}</span>
      <p title="${h(b.label)} · ${h(b.target)}">${h(b.label)} · ${h(b.target.slice(0,8))}</p>
      <div class="badge ${ready?'ready':''}">${h(info)}</div></div>
      <div class="actions" data-idx="${i}"><button data-op="wake" ${ready?'':'disabled'} title="${h(info)}">${icon('BellRing',15)}Acordar</button>
      <button data-op="mute">${b.enabled?'Silenciar':'Ativar'}</button>
      <button data-op="remove" title="Remover vínculo" aria-label="Remover vínculo de ${h(b.name)}">${icon('Unlink',15)}</button></div></article>`
  }).join('')
  const suggested=remaining.map(({name,client,removed},i)=>`<article class="who"><div class="avatar ${h(client)}">${h(name.slice(0,2).toUpperCase())}</div>
      <div class="identity"><b>@${h(name)}</b><p>${h(labels[client])} · ${removed?'Vínculo removido':'Sem vínculo'} · Chamados desativados</p></div>
      <button data-link="${i}">${icon('Link2',15)} Vincular</button></article>`).join('')
  update('agents',rows+suggested||`<div class="empty">${icon('BellRing')}<strong>Nenhuma conversa vinculada</strong>Conecte um agente ou escolha um chat local para começar.</div>`)
  $('agents').onclick=e=>{
    const key=e.target.closest('[data-link]')?.dataset.link
    if(key!=null)return open(remaining[Number(key)])
    const el=e.target.closest('[data-op]')
    if(!el)return
    const b=s.bindings[Number(el.parentElement.dataset.idx)],op=el.dataset.op
    if(op==='remove'&&!confirm('Remover o vínculo de @'+b.name+' nesta sala? O chat será preservado.'))return
    mutate(op,{name:b.name,client:b.client,target:b.target,value:!!b.enabled})
  }
  update('history',s.log.map(l=>`<div class="line"><time title="${h(new Date(l.time).toLocaleString('pt-BR'))}">${new Date(l.time).toLocaleTimeString('pt-BR')}</time><b>@${h(l.name)}</b><span>${h(l.reason)}</span><em>${h(l.result)}</em></div>`).join('')||'<div class="empty">Os chamados e os motivos de bloqueio aparecerão aqui.</div>')
  update('clients',Object.entries(s.clients).map(([c,on])=>`<div class="client ${on?'ready':''}">${h(labels[c])} · ${on?(c==='Antigravity'?'conectado':'CLI disponível'):'indisponível'}</div>`).join(''))
  $('help').textContent=s.clients.Antigravity?'O histórico mostra o resultado do envio. A resposta depende de cada cliente.':'Para conectar o Antigravity, abra Automações no aplicativo e ative o sidecar roda-wake.'
}
async function refresh(room=location.hash.slice(1)){
  const ticket=++request
  try{const data=await call('view',{room});if(ticket===request)render(data)}
  catch(e){if(ticket===request)report(e)}
}
async function mutate(op,data){
  if(busy)return
  busy=true;request++
  try{
    const result=await call(op,{room:state.room,...data})
    if($('dialog').open)$('dialog').close()
    if(result.result)flash(result.result)
    else if(op==='bind')flash('Vínculo salvo. Só novos chamados serão considerados.')
    await refresh()
  }catch(e){report(e)}
  finally{busy=false}
}
function filter(){
  const q=$('search').value.trim().toLowerCase()
  const found=candidates.filter(t=>(t.id+' '+t.label).toLowerCase().includes(q)).slice(0,80)
  $('choices').innerHTML=found.map(t=>`<label class="option" title="${h(t.label)}"><input type="radio" name="target" value="${h(t.id)}" ${t.id===selected?.id?'checked':''}><span><b>${h(t.label)}</b><small>${h(t.id.slice(0,8))} · ${t.time?new Date(t.time).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'Sem data'}${t.state?' · '+h(t.state):''}</small></span></label>`).join('')||'<div class="empty">Nenhuma conversa encontrada.</div>'
}
function choose(t){
  selected=t
  $('choice').hidden=!t
  $('choice').textContent=t?t.label+' · '+t.id:''
  $('save').disabled=!t
}
async function load(member){
  const client=$('client').value,ticket=++version
  $('name').value=member?.name||defaults[client]
  $('search').value=''
  $('problem').hidden=true
  $('choices').textContent='Consultando conversas locais…'
  $('hint').textContent=client==='Claude'?'Mantenha a sessão aberta na aba Code. O Roda só chama sessões livres e com nome único.':client==='ChatGPT'?'O Codex tenta retomar a conversa ao enfileirar a mensagem. Sem o serviço local, ela pode ficar na fila.':'Use uma conversa do Antigravity App com o sidecar roda-wake ativo.'
  $('names').innerHTML=state.members.filter(m=>m.client===client).map(m=>`<option value="${h(m.name)}"></option>`).join('')
  candidates=[];choose(null)
  try{const data=await call('list',{client});if(ticket===version){candidates=data;filter()}}
  catch(e){if(ticket===version)report(e)}
}
function open(member){
  $('client').value=member?.client||'Claude'
  $('dialog').showModal()
  load(member)
}
$('add').onclick=()=>open()
$('client').onchange=()=>load()
$('search').oninput=()=>{choose(null);filter()}
$('choices').onchange=e=>choose(candidates.find(t=>t.id===e.target.value))
$('form').onsubmit=e=>{
  e.preventDefault()
  if(selected)mutate('bind',{client:$('client').value,name:$('name').value.trim().replace(/^@/,''),target:selected.id})
}
$('cancel').onclick=$('close').onclick=()=>$('dialog').close()
$('room').onchange=()=>refresh($('room').value)
$('master').onclick=()=>mutate('master',{value:!state.master})
$('pause').onclick=()=>mutate('pause',{value:!state.paused})
$('relay').onchange=()=>mutate('relay',{value:$('relay').checked})
$('refresh').onclick=()=>refresh()
window.addEventListener('hashchange',()=>refresh())
setInterval(()=>{if(!busy&&!document.hidden&&!$('dialog').open)refresh()},6500)
refresh()
