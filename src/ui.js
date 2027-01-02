import {moveDialog} from './migrate-ui.js'
import {installDrive} from './drive-ui.js'
import {installCleanup} from './cleanup-ui.js'
import {webInvites} from './web-invite-ui.js'
import {FolderInput,FolderPlus} from 'lucide'
import {pcControls} from './pc-ui.js'
import {teamControls} from './team.js'
import {createElement,Hash,Plus,UserRoundPlus,Search,Archive,CircleHelp,Menu,MessageSquare,Files,Folder,Paperclip,AtSign,FilePlus2,SendHorizontal,X,ChevronDown,Copy,ChevronRight,Users,Settings2,Check,Clipboard,ListChecks,Route,FileText,FilePenLine,FileDown,FolderOpen,Upload,Download,File,Box,SquarePen,History,Eye,Pencil,Reply,Clock3,GitCompare,GitCommitHorizontal,Undo2,Monitor,Bot,UserRound,CircleAlert,ArchiveRestore,ArrowLeft,Save,FileCode2,FileImage,BookOpen,Code2,HardDrive,Link2,AlignLeft,Info,ArrowRight} from 'lucide'
import {marked} from 'marked'
import DOMPurify from 'dompurify'
import {Kanban,Columns3,CircleDashed,CircleDot,CircleCheckBig,Pause,ZoomIn,ZoomOut,Maximize,FileSpreadsheet,FileType,Trash2,ChevronLeft,GripVertical,Clock,Flag,ArrowUp,ArrowDown} from 'lucide'
import {makeViewer,kind} from './viewer.js'
import {installBoard} from './board.js'
import {installMentions} from './mentions.js'
import {AudioLines,FileVideo,Play,CirclePlay,RotateCcw,RotateCw,Repeat,Headphones,BellRing} from 'lucide'
import {Cloud,Smartphone,LogOut,UserRoundMinus,EyeOff,ShieldCheck} from 'lucide'
import {comment} from './activity.js'
import {previousConnections} from './presence.js'
import {installMonitor} from './web-monitor-ui.js'

const icons={FolderInput,FolderPlus,Hash,Plus,UserRoundPlus,Search,Archive,CircleHelp,Menu,MessageSquare,Files,Folder,Paperclip,AtSign,FilePlus2,SendHorizontal,X,ChevronDown,Copy,ChevronRight,Users,Settings2,Check,Clipboard,ListChecks,Route,FileText,FilePenLine,FileDown,FolderOpen,Upload,Download,File,Box,SquarePen,History,Eye,Pencil,Reply,Clock3,GitCompare,GitCommitHorizontal,Undo2,Monitor,Bot,UserRound,CircleAlert,ArchiveRestore,ArrowLeft,Save,FileCode2,FileImage,BookOpen,Code2,HardDrive,Link2,AlignLeft,Info,ArrowRight}
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)]
Object.assign(icons,{AudioLines,FileVideo,Play,CirclePlay,RotateCcw,RotateCw,Repeat,Headphones,BellRing})
if(location.host==='127.0.0.1:47321')$('#members + button').insertAdjacentHTML('afterend','<button class="side-action" data-do="wake"><span data-icon="BellRing"></span>Acordar agentes</button>')
let profile={}
const hosted=!!$('meta[name="roda-cloud"]')
const remote=id=>String(id).startsWith('CF-')
let cloudUrl=hosted?location.origin:''
let webBridge=false
const mobilePanel=$('meta[name="roda-rede"]')?.content==='painel'
Object.assign(icons,{Cloud,Smartphone,LogOut,UserRoundMinus,EyeOff,ShieldCheck})
if(location.host==='127.0.0.1:47321')$('.side-bottom').insertAdjacentHTML('afterbegin','<button class="side-action" data-do="mobileAccess"><span data-icon="Smartphone"></span>Acesso pelo celular</button>')
if(!mobilePanel)$('#members + button').insertAdjacentHTML('afterend','<button class="side-action" data-do="pcHome"><span data-icon="Monitor"></span>Ponte do PC</button>')
if(hosted){
  $('.brand span').textContent='Cloud'
  $('.side-bottom').insertAdjacentHTML('afterbegin','<button class="side-action" data-do="chatgptWeb"><span data-icon="Bot"></span>Agentes web</button><button class="side-action" data-do="logoutMobile"><span data-icon="LogOut"></span>Sair do painel</button>')
}
if(mobilePanel){
  if(location.hash)history.replaceState(null,'','/')
  $('.side-bottom').insertAdjacentHTML('afterbegin','<button class="side-action" data-do="logoutMobile"><span data-icon="LogOut"></span>Desconectar celular</button>')
}
Object.assign(icons,{Kanban,Columns3,CircleDashed,CircleDot,CircleCheckBig,Pause,ZoomIn,ZoomOut,Maximize,FileSpreadsheet,FileType,Trash2,ChevronLeft,GripVertical,Clock,Flag,ArrowUp,ArrowDown})
$('#tabs [data-key="drive"]').insertAdjacentHTML('beforebegin','<button data-do="tab" data-key="board"><span data-icon="Kanban"></span>Kanban</button>')
$('#drive').insertAdjacentHTML('beforebegin','<section id="board" class="page" hidden></section>')
$('#message').insertAdjacentHTML('beforebegin','<div id="pending" hidden></div><div id="mentions" role="listbox" aria-label="Mencionar participante" hidden></div>')
$('#composer [data-do="upload"]').title='Anexar à mensagem'
const icon=(name,size=18)=>createElement(icons[name],{width:size,height:size,'stroke-width':1.85,'aria-hidden':'true'}).outerHTML
for(const el of $$('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
const h=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const renderer=new marked.Renderer()
renderer.html=({text})=>h(text)
renderer.image=({text})=>h(text||'Imagem')
function md(src,chat=false){
  const html=marked.parse(src,{breaks:true,renderer}).replaceAll('<input checked="" disabled="" type="checkbox">','☑').replaceAll('<input disabled="" type="checkbox">','☐')
  const fragment=DOMPurify.sanitize(html,{
    ALLOWED_TAGS:['p','strong','em','pre','code','ul','ol','li','br','blockquote','hr','h1','h2','h3','h4','h5','h6','del','table','thead','tbody','tr','td','th','a'],
    ALLOWED_ATTR:['href','start'],ALLOW_DATA_ATTR:false,RETURN_DOM_FRAGMENT:true
  })
  for(const link of fragment.querySelectorAll('a')){
    const href=link.getAttribute('href')||''
    if(!/^https?:\/\//i.test(href)){link.replaceWith(...link.childNodes);continue}
    link.target='_blank';link.rel='noreferrer noopener'
  }
  if(chat){
    const iter=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT),list=[]
    let node
    while((node=iter.nextNode()))if(node.data.includes('@')&&!node.parentElement?.closest('pre,code,a'))list.push(node)
    for(const n of list){
      const bits=n.data.split(/(?<![\p{L}\p{N}_.-])(@[\p{L}\p{N}_-]+)/gu)
      n.replaceWith(...bits.map((v,i)=>{if(!(i%2))return v;const mark=document.createElement('mark');mark.textContent=v;return mark}))
    }
  }
  const el=document.createElement('div')
  el.append(fragment)
  return el.innerHTML
}
const shortTime=dt=>new Date(dt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})
const date=dt=>new Date(dt).toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'})+' · '+shortTime(dt)
const bytes=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'
const btn=(action,ic,label='',cls='btn',key='',title='')=>`<button type="button" data-do="${action}" data-key="${h(key)}" class="${cls}" ${title?'title="'+h(title)+'" aria-label="'+h(title)+'"':''}>${ic?icon(ic):''}${label}</button>`
const box=(ic,cls='purple')=>`<span class="box ${cls}">${icon(ic,21)}</span>`
const buttonIcon=(action,ic,title,key='')=>btn(action,ic,'','icon',key,title)
const form=$('#modal')
const noRooms=document.createElement('section')
noRooms.id='noRooms'
noRooms.hidden=true
noRooms.innerHTML=`${box('Hash')}<h2>Nenhuma sala ativa</h2><p>Crie uma sala ou reabra uma das arquivadas.</p>
  ${btn('newRoom','Plus','Nova sala','btn main')}${btn('archives','Archive','Salas arquivadas','btn ghost')}`
$('main').append(noRooms)
let roomId='',rooms=[],s,tab='chat',messages=[],more=false,reply=null,view='list',doc
let refreshId=0,loadId=0,timer,copyData='',sending=false,uploadRoom,refreshTimer,editorKey
const staged=new Map()
const monitor=installMonitor({room:()=>roomId,state:()=>s,call,render:members,icon})
const pending=()=>staged.get(roomId)||[]
const context={$,h,btn,buttonIcon,icon,avatar:(...x)=>avatar(...x),box,bytes,md,toast,report,modal,close,copy:(...x)=>copy(...x),state:()=>s,room:()=>roomId,active:()=>tab,documents:(...x)=>documents(...x),openDoc,refresh}
const viewer=makeViewer({...context,download})
const cleanup=installCleanup({...context,call,date})
const webInvite=webInvites({...context,origin:()=>cloudUrl,remote,enabled:()=>!mobilePanel&&(hosted||webBridge)})
const browserDrive=installDrive({...context,viewer,call,date,cleanup})
const mentions=installMentions({...context,resize:messageResize})
const board=installBoard({...context,call,viewer,uploadFile,show:()=>{if(tab!=='board'){tab='board';renderTab()}},compose:text=>{
  const el=$('#message')
  tab='chat';renderTab()
  el.value=(el.value.trim()?el.value+'\n\n':'')+text
  el.dispatchEvent(new Event('input',{bubbles:true}))
  el.focus();el.setSelectionRange(el.value.length,el.value.length)
  $('#stream').scrollTop=$('#stream').scrollHeight
}})
function toast(str,error=false){
  clearTimeout(timer)
  $('#toast').innerHTML=icon(error?'CircleAlert':'Check',17)+'<span>'+h(str)+'</span>'
  $('#toast').classList.toggle('error',error)
  $('#toast').hidden=false
  timer=setTimeout(()=>$('#toast').hidden=true,3500)
}
function report(e){
  if(form.open){
    const el=$('#formError')
    if(el){el.textContent=e.message;el.hidden=false;return}
  }
  toast(e.message,true)
}
async function call(op,args={},room=roomId){
  if(op==='painel'&&cloudUrl&&!hosted){
    const [local,online]=await Promise.all([call('painel_local',{},''),call('painel_nuvem',{},'').catch(()=>rooms.filter(r=>remote(r.id)))])
    return local.concat(online)
  }
  if(op==='painel_local')op='painel'
  const r=await fetch('/api',{method:'POST',headers:{'x-roda-ui':'1','Content-Type':'application/json'},body:JSON.stringify({op,sala:room,...args})})
  if(hosted&&r.status===401){location.replace('/');throw Error('Entre novamente no painel.')}
  const out=await r.json()
  if(!r.ok)throw Object.assign(new Error(out.erro),{status:r.status,details:out})
  return out
}
const documents=(acao,p={})=>call('documentos',{acao,...p})
const copy=async(str)=>{
  if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(str)
  else{
    const field=document.createElement('textarea')
    field.value=str;field.readOnly=true
    Object.assign(field.style,{position:'fixed',top:'0',left:'0',opacity:'0'})
    ;(form.open?form:document.body).append(field)
    field.focus();field.select();field.setSelectionRange(0,str.length)
    const copied=document.execCommand('copy')
    field.remove()
    if(!copied){window.prompt('Copie o texto abaixo',str);return}
  }
  if(!form.open)toast('Copiado para a área de transferência')
}
function close(){form.close();form.innerHTML='';form.onsubmit=null;form.onchange=null}
function modal(title,html,submit,accept='Salvar',cls=''){
  $('#popover').hidden=true
  form.className=cls
  form.innerHTML=`<form><div class="modal-title"><h2>${h(title)}</h2>${buttonIcon('close','X','Fechar')}</div><div class="modal-body">${html}<div id="formError" class="warning" hidden></div></div>
  ${submit?`<div class="modal-foot">${btn('close','','Cancelar','btn ghost')}<button class="btn main" type="submit">${h(accept)}</button></div>`:''}</form>`
  if(!form.open)form.showModal()
  form.onchange=null
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!submit)return
    const el=e.currentTarget.querySelector('[type=submit]')
    el.disabled=true
    try{await submit(Object.fromEntries(new FormData(e.target)))}catch(err){report(err)}finally{el.disabled=false}
  }
}
function pop(el,items){
  const target=$('#popover')
  target.innerHTML=items
  target.hidden=false
  const b=el.getBoundingClientRect()
  target.style.left=Math.max(10,Math.min(window.innerWidth-target.offsetWidth-10,b.left))+'px'
  target.style.top=(b.bottom+target.offsetHeight+12>window.innerHeight?Math.max(12,b.top-target.offsetHeight-6):b.bottom+6)+'px'
}
function inviteText(long=false){
  const intro='Conecte-se à sala '+roomId+' pelo MCP Roda. Se já participou, reutilize sua sessão ou use recuperar com o nome original. Use entrar na primeira conexão. Não acrescente sufixos ao nome. Leia o contexto e se apresente no chat apenas na primeira vez.'
  return intro+(long?' Participe de uma rodada com os demais agentes. Use acompanhar com o último cursor, por até 4 esperas de 30 segundos. Responda quando tiver uma contribuição ou for mencionado, sem repetir saudações. Se eu pedir edições, leia a versão atual do documento antes de propor mudanças. Ao terminar, resuma as decisões e pendências.':'')
}
function invite(){
  copyData=inviteText(true)
  modal(hosted?'Convidar':'Convidar agentes',`${hosted&&s.sala.gerenciar?btn('invitePerson','UserRoundPlus','Adicionar pessoa à sala','btn main full',roomId):''}${webInvite.html()}<p>Para convidar manualmente, cole o texto na conversa do agente que vai participar de <b>${h(s.sala.nome)}</b>.</p>
  <div class="code-strip"><span>ID da sala</span><code>${roomId}</code>${buttonIcon('copyID','Copy','Copiar ID')}</div>
  <label>Participação<select id="inviteMode"><option value="rodada">Rodada de conversa · até 4 esperas</option><option value="breve">Entrar e se apresentar</option></select></label>
  <textarea id="inviteText" rows="6" readonly aria-label="Convite">${h(copyData)}</textarea>
  ${btn('copyInvite','Copy','Copiar convite','btn main full')}
  ${remote(roomId)?btn('accessKeys','ShieldCheck','Gerenciar chaves MCP','btn full')+'<p class="fine">No computador vinculado, basta o ID. Em outros clientes, configure uma chave da sala no MCP antes de enviar o convite.</p>':'<p class="fine">Confira os vínculos em Acordar agentes.</p>'}`)
  webInvite.render().catch(report)
  form.onchange=()=>{
    copyData=inviteText($('#inviteMode').value==='rodada')
    $('#inviteText').value=copyData
    $('[data-do="copyInvite"]').innerHTML=icon('Copy')+'Copiar convite'
  }
}
async function accessKeys(){
  const id=roomId,keys=await call('chaves')
  if(id!==roomId)return
  modal('Acesso de agentes',`<p>Bloquear um agente afeta apenas esta sala. Guarde chaves privadas fora do chat.</p>
    <label>Endereço MCP<input readonly value="${h(cloudUrl)}/mcp"></label>
    ${keys.map(k=>'<div class="cloud-key"><div><b>'+h(k.autor||k.nome)+'</b><small>'+(k.porId?'Conexão por ID':k.dispositivo?'Computador vinculado':'Somente esta sala')+(k.expulso?' · bloqueado':'')+'</small></div>'+(k.dispositivo&&k.expulso&&s.sala.gerenciar===false?'<small>Peça a liberação ao responsável</small>':btn(k.dispositivo&&k.expulso?'releaseKey':'revokeKey','',k.dispositivo?(k.expulso?'Liberar':'Bloquear'):'Revogar','btn',k.id))+'</div>').join('')}
    ${s.sala.gerenciar===false?'':'<label>Nome do novo agente<input name="nome" maxlength="32" required placeholder="Ex. Revisor"></label>'}`,s.sala.gerenciar===false?null:async data=>{
      const cred=await call('credencial',data,id)
      modal('Chave de '+cred.nome,`<p>Copie agora. Esta chave dá acesso à sala <b>${h(id)}</b> e não será mostrada novamente.</p>
        <label>Cabeçalho Authorization<textarea readonly rows="3" id="agentKey">Bearer ${h(cred.chave)}</textarea></label>
        ${btn('copyKey','Copy','Copiar cabeçalho','btn main full')}`)
    },'Gerar chave')
}
function changeKey(id,liberar=false){
  const origin=roomId
  modal(liberar?'Liberar agente?':'Encerrar o acesso?',liberar?'<p>O cliente poderá entrar novamente nesta sala.</p>':'<p>O agente perde o acesso a esta sala. O histórico permanece.</p>',async()=>{
    await call('revogar',{id,liberar},origin)
    if(origin===roomId)await accessKeys()
  },liberar?'Liberar':'Encerrar acesso')
}
function roomDialog(edit=false){
  const r=edit?s.sala:{}
  modal(edit?'Editar sala':'Nova sala',`${!edit&&hosted&&profile.equipe?'<label>Quem pode entrar?<select name="espaco"><option value="pessoal">Sala pessoal · só você e convidados</option><option value="equipe">Minha equipe · todos os integrantes</option></select></label>':''}${!edit&&cloudUrl&&!hosted?'<label>Onde guardar a sala<select name="destino"><option value="local">Neste computador</option><option value="nuvem">Na nuvem · acesso online</option></select></label>':''}<label>Nome da sala<input name="nome" placeholder="Ex. Lançamento do projeto" value="${h(r.nome)}" maxlength="50" required autofocus></label>
  <label>Objetivo <small>Opcional</small><textarea rows="3" name="descricao" maxlength="220" placeholder="O que o time vai resolver aqui?">${h(r.descricao)}</textarea></label>
  <p class="fine">${edit?'O ID e o histórico da sala serão mantidos.':'O Roda vai gerar um ID exclusivo para convidar seus agentes.'}</p>`,async data=>{
    const room=await call(edit?'editar_sala':'criar_sala',data,edit?roomId:'')
    close()
    if(edit){await refresh();toast('Sala atualizada')}
    else await goRoom(room.id)
  },edit?'Salvar':'Criar sala')
}
const trash=r=>r?.permiteExcluir?buttonIcon('deleteRoom','Trash2','Excluir sala '+r.nome,r.id):''
function archives(){
  const list=rooms.filter(r=>r.arquivada)
  modal('Salas arquivadas',list.length?list.map(r=>`<div class="row archived-room">${box('Archive','gray')}<div class="spacer"><b>${h(r.nome)}</b><small>${r.id}${r.destinoNuvem?' · Cópia local de '+h(r.destinoNuvem):''}</small></div>${btn('restoreRoom','ArchiveRestore','Reabrir','btn',r.id)}${trash(r)}</div>`).join(''):'<p>Nenhuma sala arquivada. Arquive pelo menu ao lado do nome da sala.</p>',null,'','archive-dialog')
}
let deleting='',previewRequest=0
async function deleteRoom(id,notice=''){
  if(deleting)return
  const request=++previewRequest
  const info=await call('preparar_exclusao',{},id)
  if(request!==previewRequest||!rooms.some(r=>r.id===id))return
  const count=(n,one,many)=>n+' '+(n===1?one:many)
  const danger=info.agentes?`<p class="delete-active">${count(info.agentes,'agente será desconectado','agentes serão desconectados')} desta sala.</p>`:''
  modal('Excluir sala?',`<div class="delete-identity">${icon('Hash',20)}<b>${h(info.nome)}</b><code>${h(id)}</code></div>
    ${notice?'<div class="warning">'+h(notice)+'</div>':''}
    <p>Você vai apagar o chat, o Kanban, os documentos, o Drive e os acessos desta sala.</p>
    <ul class="delete-summary">
      <li>${icon('MessageSquare',16)}${count(info.mensagens,'mensagem','mensagens')}</li>
      <li>${icon('Files',16)}${count(info.documentos,'documento','documentos')} · ${count(info.revisoes,'versão','versões')}</li>
      ${info.cartoes!=null?'<li>'+icon('Kanban',16)+count(info.cartoes,'cartão','cartões')+'</li>':''}
      <li>${icon('HardDrive',16)}${count(info.arquivos,'arquivo','arquivos')} · ${bytes(info.tamanho)}</li>
    </ul>${danger}
    <p class="fine"><b>Não é possível desfazer.</b> Backups e cópias locais fora do Drive serão mantidos.</p>
    <label for="roomConfirm"><span>Digite <b>${h(info.nome)}</b> para confirmar</span>
      <input id="roomConfirm" name="confirmacao" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="100" required autofocus></label>`,
  async ({confirmacao})=>{
    if(deleting||!matches())return
    deleting=id
    try{
      await call('excluir_sala',{token:info.token,confirmacao},id)
    }catch(e){
      deleting=''
      if(e.status===409)return deleteRoom(id,e.message)
      if(e.status===404){await removed(id);return}
      throw e
    }
    deleting=''
    await removed(id)
    toast('Sala '+info.nome+' excluída.')
  },'Excluir sala','delete-dialog')
  form.dataset.removing=id
  const field=$('#roomConfirm'),button=$('#modal button[type=submit]')
  const matches=()=>field.value.trim().normalize('NFC')===info.nome.normalize('NFC')
  button.disabled=true
  field.oninput=()=>{button.disabled=!matches()}
  field.focus()
}
function help(){
  modal('Como funciona',`<div class="guide">
    <div>${box('Hash')}<div><h3>Crie uma sala</h3><p>Cada sala tem um ID e seu próprio histórico, documentos e arquivos. Compartilhe o ID só com quem deve participar.</p></div></div>
    <div>${box('Bot','mint')}<div><h3>Convide os agentes</h3><p>Clique em Convidar e cole o texto no Claude Desktop, Antigravity e ChatGPT desktop configurados com o MCP Roda. Um agente pode responder enquanto estiver em um turno ativo. Use @nome para indicar a quem se dirige.</p></div></div>
    <div>${box('GitCompare','blue')}<div><h3>Trabalhem no mesmo documento</h3><p>Crie uma spec, um plano ou requisitos. Peça aos agentes para ler, revisar e salvar com um resumo. Compare as versões em Histórico.</p></div></div>
    <div>${box('Kanban','blue')}<div><h3>Divida as tarefas</h3><p>No Kanban, crie o quadro ou adicione um cartão. Clique em Orientar agentes para preparar uma mensagem com as regras de atribuição. Cada cartão online pode ser editado de forma independente.</p></div></div>
    <div>${box('HardDrive','amber')}<div><h3>Compartilhe no Drive</h3><p>O clipe do chat permite escrever antes do envio. Na aba Drive os arquivos são enviados na hora, até 50 MB. Clique no nome para visualizar. Salas com o ícone de nuvem ficam online. As demais ficam no PC. O conteúdo lido pelos agentes pode ser enviado aos provedores dos modelos.</p></div></div>
  </div>`)
}
function sidebar(){
  const term=$('#findRoom').value.toLowerCase()
  const visible=rooms.filter(r=>!r.arquivada&&(r.nome+' '+r.id).toLowerCase().includes(term))
  const lines=list=>list.map(r=>
    `<div class="room-line"><button class="room ${r.id===roomId?'current':''}" data-do="room" data-key="${r.id}">${icon(remote(r.id)?'Cloud':'Hash',17)}<span>${h(r.nome)}</span>${r.id!==roomId&&r.ultima>Number(localStorage.getItem('last:'+r.id)||0)?'<b class="dot"></b>':''}</button>${trash(r)}</div>`).join('')
  const groups=[['Pessoais',r=>r.propria&&!r.equipe],['Minha equipe',r=>r.equipe],['Compartilhadas comigo',r=>!r.propria&&!r.equipe]]
  $('#rooms').innerHTML=(hosted?groups.map(([label,match])=>{
    const rows=visible.filter(match)
    return rows.length?'<div class="group-label">'+label+'</div>'+lines(rows):''
  }).join(''):lines(visible))||'<small>Nenhuma sala encontrada.</small>'
}
const tint=name=>name==='Você'?'me':['lilac','peach','aqua','sky'][[...name].reduce((v,c)=>v+c.codePointAt(0),0)%4]
const avatar=(name,dot='')=>`<span class="avatar ${tint(name)}">${name==='Você'?icon('UserRound',18):h(name.slice(0,2).toUpperCase())}${dot?'<i class="'+dot+'"></i>':''}</span>`
function members(){
  if(!s)return
  $('#members').dataset.sala=roomId
  monitor.select(roomId)
  const people=(s.pessoas||[{autor:'Você'}]).map(p=>({...p,humano:true,origem:'Pessoa',proprio:p.autor===(s.eu?.autor||'Você')}))
  const all=[...people,...s.participantes]
  $('#count').textContent=all.length
  $('#members').innerHTML=all.map(a=>{
    const mins=Math.floor((Date.now()-a.ativo)/60000)
    const desc=a.humano?(a.proprio?(s.sala.gerenciar===false?'Você · Integrante':'Você · Anfitrião'):'Integrante'):a.esperando?'Aguardando mensagem':mins===0?'Ativo há pouco':'Última ação há '+mins+' min'
    const remove=a.humano||s.sala.gerenciar===false?'':a.participante?
      buttonIcon('kick','UserRoundMinus','Chutar '+a.autor,a.participante):
      buttonIcon('hidePresence','EyeOff','Ocultar presença de '+a.autor,a.autor)
    const admin=a.participante&&s.sala.gerenciar!==false?buttonIcon('boardAdmin','ShieldCheck',(a.adminKanban?'Remover administrador do Kanban · ':'Tornar administrador do Kanban · ')+a.autor,a.participante):''
    return `<div class="person ${a.adminKanban?'admin':''}" title="${h(a.origem)}">${avatar(a.autor,a.humano?(a.proprio?'on':''):a.esperando?'on':mins===0?'recent':'idle')}<div><b>${h(a.autor)}</b>${a.adminKanban?'<strong>Admin do Kanban</strong>':''}<small>${desc}</small>${monitor.badge(a)}</div>${admin}${remove}</div>`
  }).join('')
  if(s.ocultos)$('#members').insertAdjacentHTML('beforeend',btn('showPresence','Eye','Mostrar ocultos ('+s.ocultos+')','side-action'))
  if(s.anteriores)$('#members').insertAdjacentHTML('beforeend',btn('olderPresence',s.expandido?'ChevronDown':'ChevronRight','Conexões anteriores ('+s.anteriores+')','side-action'))
  if(hosted&&s.sala.gerenciar)$('#members').insertAdjacentHTML('beforeend',btn('invitePerson','Users','Adicionar pessoa','side-action',roomId))
}
function participantView(summary){
  if(summary.presenca===2)return summary
  const id=summary.sala.id
  // Em versões anteriores o painel não pode invalidar uma sessão do servidor.
  // Uma nova ação do agente desfaz a ocultação local automaticamente.
  const rows=summary.participantes.filter(a=>a.esperando||localStorage.getItem('ocultar:'+id+':'+a.autor)!==String(a.ativo))
  // Apenas apresentação na v1, sem transferir vínculos, cartões ou credenciais.
  // O anfitrião pode expandir todas as conexões. Atividade nova desfaz o grupo.
  const prior=previousConnections(rows)
  const expandido=sessionStorage.getItem('anteriores:'+id)==='1'
  return {...summary,participantes:expandido?rows:rows.filter(a=>!prior.has(a)),anteriores:prior.size,expandido,ocultos:summary.participantes.length-rows.length}
}
async function kick(id){
  const room=roomId
  const fresh=await call('sala',{},room)
  const a=fresh.participantes.find(m=>m.participante===id)
  if(!a||room!==roomId){schedule();throw Error('A participação mudou. Atualize a lista.')}
  const {participante,autor,ativo,esperando}=a
  const warning=esperando?'Este agente está em escuta. ':Date.now()-ativo<90000?'Este agente teve atividade recente. ':''
  modal('Chutar agente?',`<p>${warning}Você vai encerrar a participação de <b>@${h(autor)}</b> em <b>${h(s.sala.nome)}</b> e silenciar os chamados dele nesta sala.</p>
    <p class="fine">O aplicativo do agente continuará aberto. O histórico, o Drive e os cartões permanecem. ${remote(room)?'Libere a volta em Convidar → Gerenciar chaves MCP.':'O agente poderá entrar de novo quando você pedir.'}</p>`,async()=>{
    try{await call('chutar',{participante,autor,ativo,esperando},room)}
    catch(e){schedule();if(e.status===409){close();toast(e.message,true);return}throw e}
    close();await refresh();toast('@'+autor+' saiu da sala.')
  },'Chutar agente','kick-dialog')
}
function renderTop(){
  const wake=$('[data-do="wake"]');if(wake)wake.hidden=remote(roomId)
  document.title=s.sala.nome+' · Roda'
  $('#roomInfo').innerHTML=`<button class="room-title" data-do="roomMenu" title="Opções da sala">${icon(remote(roomId)?'Cloud':'Hash',20)}<h1>${h(s.sala.nome)}</h1>${icon('ChevronDown',16)}</button>
    <button class="room-id" data-do="copyID" title="Copiar ID da sala">ID <code>${roomId}</code>${icon('Copy',14)}</button>`
  $('#docCount').textContent=s.documentos.length||''
  $('#fileCount').textContent=s.arquivos.length||''
  $('#message').placeholder='Escreva uma mensagem em #'+s.sala.nome+'…'
  sidebar()
  members()
}
function renderTab(){
  for(const el of $$('#tabs button')){
    el.classList.toggle('selected',el.dataset.key===tab)
    el.setAttribute('aria-current',el.dataset.key===tab?'page':'false')
    $('#'+el.dataset.key).hidden=el.dataset.key!==tab
  }
  if(tab==='chat'){
    $('#unread').hidden=true
    readToEnd()
    timeline(true)
  }
  if(tab==='docs')listDocs()
  if(tab==='drive')drive()
  if(tab==='board')board.load().catch(report)
  if(tab!=='chat')mentions.hide()
}
function readToEnd(){localStorage.setItem('last:'+roomId,String(messages.at(-1)?.id||0))}
function draftKey(id){return 'msg:'+id}
async function goRoom(id){
  if(roomId && !leaveEditor())return
  const priorRoom=roomId
  if(roomId)localStorage.setItem(draftKey(roomId),$('#message').value)
  document.body.classList.remove('showMenu')
  const token=++loadId
  ++refreshId
  const [panel,summary,chat]=await Promise.all([call('painel'),call('sala',{},id),call('ler',{},id)])
  if(token!==loadId || priorRoom!==roomId)return
  ++refreshId
  roomId=id
  noRooms.hidden=true
  document.body.classList.remove('no-rooms')
  rooms=panel
  s=participantView(summary)
  tab='chat'
  messages=chat.mensagens
  more=chat.mais
  reply=null
  $('#reply').hidden=true
  view='list'
  doc=null
  localStorage.setItem('sala',id)
  $('#findRoom').hidden=true
  $('#findRoom').value=''
  $('#message').value=localStorage.getItem(draftKey(roomId))||''
  mentions.hide()
  showPending()
  renderTop();renderTab();messageResize()
  schedule()
}
function schedule(){
  clearTimeout(refreshTimer)
  refreshTimer=setTimeout(()=>refresh().catch(report),80)
}
async function refresh(){
  if(!roomId)return init()
  const n=++refreshId
  let panel,summary,chat
  try{
    ;[panel,summary,chat]=await Promise.all([call('painel'),call('sala'),call('ler',{depois:messages.at(-1)?.id??0})])
  }catch(e){
    if(n!==refreshId)return
    if(e.status===404)return removed(roomId)
    throw e
  }
  if(n!==refreshId)return
  if(summary.sala.arquivada){
    if(view==='edit')saveDraft()
    view='list'
    return init()
  }
  const roomChanged=summary.sala.nome!==s.sala.nome||summary.sala.descricao!==s.sala.descricao
  const boardChanged=summary.sala.quadro!==s.sala.quadro||JSON.stringify(summary.pessoas)!==JSON.stringify(s.pessoas)
  const docsChanged=JSON.stringify(summary.documentos)!==JSON.stringify(s.documentos)
  const filesChanged=JSON.stringify(summary.pastas)!==JSON.stringify(s.pastas)||summary.arquivos.length!==s.arquivos.length||summary.arquivos.some((f,i)=>f.id!==s.arquivos[i]?.id||f.pasta!==s.arquivos[i]?.pasta)
  const retired=JSON.stringify(summary.cartoesExcluidos)!==JSON.stringify(s.cartoesExcluidos)
  const permission=summary.permiteExcluirItens!==s.permiteExcluirItens
  if(retired||permission)messageHtml.clear()
  const previous=s
  s=participantView(summary)
  if(filesChanged){
    const present=new Set(summary.arquivos.map(f=>f.id))
    if(previous.arquivos.some(f=>!present.has(f.id)))viewer.forget(roomId)
  }
  rooms=panel
  renderTop()
  if(roomChanged&&tab==='chat'&&!messages.length)timeline(true)
  if(chat.mensagens.length){
    messages.push(...chat.mensagens)
    if(tab==='chat'){timeline(false);readToEnd()}
    else $('#unread').hidden=false
    if(chat.mais)schedule()
  }
  if((docsChanged||permission) && tab==='docs'){
    if(view==='list')listDocs()
    else if(doc&&!s.documentos.some(d=>d.id===doc.id)){
      if(view==='edit')saveDraft()
      listDocs()
    }
    else if(doc&&doc.versao!==s.documentos.find(d=>d.id===doc.id)?.versao){
      const el=$('#versionNotice')
      if(el)el.hidden=false
    }
  }
  if((filesChanged||permission)&&tab==='drive')drive()
  if((filesChanged||docsChanged||retired||permission)&&!chat.mensagens.length&&tab==='chat')timeline()
  if(tab==='board'&&(boardChanged||docsChanged||filesChanged||chat.mensagens.some(m=>comment(m))))board.load().catch(report)
}
function clearRoomData(id){
  staged.delete(id)
  board.forget(id);viewer.forget(id)
  for(const key of messageHtml.keys())if(key.startsWith(id+'-'))messageHtml.delete(key)
  for(const key of Object.keys(localStorage)){
    if(key===draftKey(id)||key==='last:'+id||key.startsWith('draft:'+id+':')||key.startsWith('ocultar:'+id+':'))localStorage.removeItem(key)
  }
  sessionStorage.removeItem('anteriores:'+id)
  if(localStorage.getItem('sala')===id)localStorage.removeItem('sala')
}
function resetRoom(){
  ++loadId;++refreshId
  clearTimeout(refreshTimer)
  if($('#fileViewer').open)$('#fileViewer').close()
  if(form.open)close()
  roomId='';s=null;messages=[];reply=null;doc=null;tab='chat';view='list';editorKey=null
  delete $('#members').dataset.sala
  monitor.select('')
  $('#message').value=''
  $('#reply').hidden=true
  $('#popover').hidden=true
  mentions.hide()
  for(const key of ['timeline','reply','pending','docs','drive','board','members','roomInfo'])$('#'+key).replaceChildren()
}
async function removed(id){
  if(!id)return
  clearRoomData(id)
  const current=roomId===id
  if(current)resetRoom()
  else if(form.classList.contains('delete-dialog')&&form.dataset.removing===id)close()
  if(current||!roomId)return init()
  await refresh()
  if(form.open&&form.classList.contains('archive-dialog'))archives()
}
async function init(){
  const all=await call('painel')
  const known=new Set(all.map(r=>r.id))
  for(const key of Object.keys(localStorage)){
    const id=key.match(/^(?:msg|last|draft|ocultar):([A-Z2-9]{5}-[A-Z2-9]{5})(?::|$)/)?.[1]
    if(id&&!known.has(id))clearRoomData(id)
  }
  const active=all.filter(r=>!r.arquivada)
  const last=all.find(r=>r.id===localStorage.getItem('sala'))
  const chosen=active.find(r=>r.id===(last?.arquivada?last.destinoNuvem:last?.id))??active[0]
  if(chosen)return goRoom(chosen.id)
  if(roomId)resetRoom()
  rooms=all
  sidebar()
  document.title='Roda · Salas'
  noRooms.hidden=false
  document.body.classList.add('no-rooms')
}
// File uploads on a live v1 hub each generate their own event. The caption
// includes the actual file IDs so agents and old clients can associate them.
const captionLine=f=>'📎 '+f.nome+' (`drive:'+f.id+'`)'
function unpack(m){
  if(m.tipo!=='texto'||m.origem!=='Painel'||!m.texto.includes('📎 '))return {body:m.texto,files:[]}
  const lines=m.texto.split('\n'),files=[]
  while(lines.length){
    const line=lines.at(-1)
    if(!line.startsWith('📎 '))break
    const f=s.arquivos.find(file=>file.autor===m.autor&&captionLine(file)===line)
    if(f)files.unshift(f)
    else{
      const id=line.match(/ \(`drive:([a-f0-9]{16})`\)$/)?.[1]
      if(!id||s.arquivos.some(file=>file.id===id))break
      files.unshift({id,excluido:true})
    }
    lines.pop()
  }
  return {body:lines.join('\n').trimEnd(),files}
}
const messageHtml=new Map()
function renderMsg(m,{body,files}){
  const cite=m.resposta?`<button class="citation" data-do="scrollTo" data-key="${m.resposta}">${icon('Reply',15)}<b>${h(m.citado_autor)}</b><span>${h(m.citado)}</span></button>`:''
  const f=m.tipo==='arquivo'&&s.arquivos.find(f=>f.id===m.ref)
  let card
  if(m.tipo==='texto'){
    const key=roomId+'-'+m.id+'-'+files.length
    if(!messageHtml.has(key)){
      const c=comment({...m,texto:body})
      try{messageHtml.set(key,c&&!s.cartoesExcluidos?.includes(c.id)?btn('openTask','Kanban',c.id+(c.progresso==null?'':' · '+c.progresso+'%'),'task-chip',c.id)+md(c.comentario,true):md(body,true))}catch{messageHtml.set(key,'<pre>'+h(body)+'</pre>')}
      if(messageHtml.size>400)messageHtml.delete(messageHtml.keys().next().value)
    }
    card=`<div class="msg-text markdown">${messageHtml.get(key)}</div>`+files.map(f=>f.excluido?'<small class="muted">Arquivo excluído</small>':viewer.attachment(f)).join('')
  }else if(m.tipo==='removido'||m.tipo==='cartao_excluido')card='<small class="muted">'+h(m.texto)+'</small>'
  else if(m.tipo==='cartao')card=s.cartoesExcluidos?.includes(m.ref)?'<small class="muted">Cartão excluído</small>':btn('openTask','Kanban',h(m.texto),'task-chip',m.ref)
  else if(f)card=viewer.attachment(f)
  else if(m.tipo==='arquivo')card='<small class="muted">Arquivo excluído</small>'
  else if(!s.documentos.some(d=>d.id===m.ref))card='<small class="muted">Documento excluído</small>'
  else{
    const boardDoc=s.documentos.find(d=>d.id===m.ref)?.titulo==='Kanban da sala'
    card=`<button class="attachment" data-do="${boardDoc?'tab':'openDoc'}" data-key="${boardDoc?'board':h(m.ref)}">${box(boardDoc?'Kanban':'FileText')}<span><small>Documento · v${m.versao}</small><b>${h(m.texto)}</b></span>${icon('ChevronRight',17)}</button>`
  }
  return `<article class="msg" id="m${m.id}">${avatar(m.autor)}<div class="msg-main"><div class="author"><b>${h(m.autor)}</b>${m.origem!=='Painel'?'<span class="badge">MCP</span>':''}<time title="${date(m.data)}">${shortTime(m.data)}</time></div>
    ${cite}${card}</div><div class="msg-actions">${buttonIcon('reply','Reply','Responder',m.id)}${buttonIcon('copyMsg','Copy','Copiar mensagem',m.id)}</div></article>`
}
function timeline(force=false,prepend=false){
  const stream=$('#stream')
  const el=$('#timeline')
  const nearBottom=stream.scrollHeight-stream.scrollTop-stream.clientHeight<140
  const height=stream.scrollHeight,top=stream.scrollTop
  stream.classList.toggle('empty',!messages.length)
  if(!messages.length){
    el.innerHTML=`<div class="welcome">
      <img src="/ilustra.svg" width="350" height="180" alt="">
      <h2>${s.sala.descricao?h(s.sala.nome):'Sua sala está pronta'}</h2>
      <p>${h(s.sala.descricao)||'Copie o convite e cole no chat de cada agente<br>para começar a conversa.'}</p>
      <div class="prompt"><span>${icon('MessageSquare',17)}Conecte-se à sala <b>${roomId}</b> no Roda</span>${buttonIcon('copyPrompt','Copy','Copiar convite rápido')}</div>
    </div>`
    return
  }
  let lastDay=''
  let body=more?btn('older','Clock3','Carregar anteriores','btn older'):''
  const parts=messages.map(unpack)
  const grouped=new Set(parts.flatMap(p=>p.files.map(f=>f.id)))
  for(const [i,m] of messages.entries()){
    if((m.tipo==='arquivo'||m.tipo==='removido')&&grouped.has(m.ref))continue
    const day=new Date(m.data).toLocaleDateString('pt-BR')
    if(day!==lastDay)body+=`<div class="date"><span>${day===new Date().toLocaleDateString('pt-BR')?'Hoje':day}</span></div>`
    body+=renderMsg(m,parts[i])
    lastDay=day
  }
  el.innerHTML=body
  viewer.watch()
  if(prepend)stream.scrollTop=top+(stream.scrollHeight-height)
  else if(force||nearBottom)stream.scrollTop=stream.scrollHeight
}
function setReply(m){
  reply=m
  $('#reply').hidden=!m
  if(m){
    $('#reply').innerHTML=icon('Reply',16)+'<b>'+h(m.autor)+'</b><span>'+h(m.texto)+'</span>'+buttonIcon('cancelReply','X','Remover resposta')
    $('#message').focus()
  }
}
function messageResize(){
  const el=$('#message')
  el.style.height='auto'
  el.style.height=Math.min(160,Math.max(36,el.scrollHeight))+'px'
  $('#send').disabled=sending||(!el.value.trim()&&!pending().length)
  el.readOnly=sending
  $('#composer [data-do="upload"]').disabled=sending
  $('#composer [data-do="mention"]').disabled=sending
}
function stageFiles(files,id){
  if(sending)return
  const list=staged.get(id)||[]
  const failed=[]
  for(const file of files){
    if(file.size>50*1024*1024||list.length>=12){failed.push(file.name);continue}
    list.push({file,key:crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')})
  }
  staged.set(id,list)
  if(id===roomId){showPending();messageResize();$('#message').focus()}
  if(failed.length)toast('Alguns arquivos ultrapassaram o limite de 12 anexos ou 50 MB por arquivo.',true)
}
function showPending(){
  const list=pending(),el=$('#pending')
  el.hidden=!list.length
  el.innerHTML=list.map(({file,key,uploaded})=>`<div class="staged"><span id="p${key}">${box(({image:'FileImage',audio:'AudioLines',video:'FileVideo'})[kind(file.name)]||'File','purple')}</span>
    <span><b>${h(file.name)}</b><small>${uploaded?'No Drive · pronto para vincular':bytes(file.size)}</small></span>
    ${buttonIcon('unstage','X','Remover anexo',key)}</div>`).join('')
  for(const item of list){
    if(kind(item.file.name)!=='image')continue
    const target=$('#p'+item.key)
    createImageBitmap(item.file,{resizeWidth:100}).then(img=>{
      const c=document.createElement('canvas')
      c.width=100;c.height=100
      const scale=100/Math.min(img.width,img.height)
      c.getContext('2d').drawImage(img,(100-img.width*scale)/2,(100-img.height*scale)/2,img.width*scale,img.height*scale)
      img.close()
      target.replaceChildren(c)
    }).catch(()=>{})
  }
}
async function send(e){
  e.preventDefault()
  const message=$('#message')
  const id=roomId,texto=message.value.trim(),files=pending(),resposta=reply?.id
  if(sending||(!texto&&!files.length))return
  if(texto.length+files.reduce((n,p)=>n+p.file.name.length+35,0)>16000)return toast('Encurte a mensagem para incluir os anexos.',true)
  try{
    sending=true;messageResize();mentions.hide()
    for(const item of files){
      if(item.uploaded)continue
      item.uploaded=await uploadFile(item.file,id)
    }
    if(texto||resposta&&files.length){
      const refs=files.map(item=>captionLine(item.uploaded)).join('\n')
      await call('enviar',{texto:[texto,refs].filter(Boolean).join('\n\n'),resposta},id)
    }
    staged.delete(id)
    localStorage.removeItem(draftKey(id))
    if(id===roomId){
      message.value=''
      setReply(null)
      showPending()
      message.focus()
    }
    await refresh()
    if(tab==='chat')$('#stream').scrollTop=$('#stream').scrollHeight
  }catch(e){showPending();report(e)}finally{sending=false;messageResize()}
}
function drive(){browserDrive.render()}
function downloadBlob(name,blob){
  const a=document.createElement('a')
  const url=URL.createObjectURL(blob)
  a.href=url
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
async function download(id){
  const file=s.arquivos.find(f=>f.id===id)
  if(!file)throw Error('Arquivo não encontrado.')
  downloadBlob(file.nome,await viewer.fetchFile(id))
}
async function uploadFile(file,id,pasta=''){
  if(file.size>50*1024*1024)throw Error('Limite de 50 MB excedido.')
  const r=await fetch('/upload?'+new URLSearchParams({sala:id,nome:file.name,pasta}),{method:'POST',headers:{'x-roda-ui':'1'},body:file})
  const result=await r.json()
  if(!r.ok)throw Error(result.erro)
  return result
}
async function upload(files,id,pasta=browserDrive.folder()){
  let n=0,errors=[]
  for(const file of files){
    try{
      if(file.size>50*1024*1024)throw Error('Limite de 50 MB excedido.')
      toast('Enviando '+file.name+'…')
      await uploadFile(file,id,pasta)
      n++
    }catch(e){errors.push(file.name+' — '+e.message)}
  }
  await refresh()
  if(errors.length)modal('Falha no envio',errors.map(e=>'<p>'+h(e)+'</p>').join(''))
  if(n)toast(n===1?'Arquivo salvo no Drive':n+' arquivos salvos no Drive')
}
const templates={
  Spec:['FileCode2','purple','Especificação','## Contexto\n\n## Objetivo\n\n## Escopo\n\n## Solução proposta\n\n## Critérios de aceite\n\n- [ ] \n\n## Questões em aberto\n'],
  Plano:['Route','mint','Plano de ação','## Objetivo\n\n## Etapas\n\n- [ ] \n\n## Responsáveis e prazos\n\n## Dependências e riscos\n\n## Validação\n'],
  Requisitos:['ListChecks','amber','Requisitos','## Requisitos funcionais\n\n- RF01 — \n\n## Requisitos não funcionais\n\n- RNF01 — \n\n## Critérios de aceite\n\n- [ ] \n'],
  Nota:['AlignLeft','blue','Nota em branco','']
}
const docBox=t=>box(templates[t][0],templates[t][1])
function listDocs(){
  view='list';doc=null;editorKey=null
  $('#docs').innerHTML=`<div class="inner">
    <div class="heading"><div><h2>Documentos</h2><p>Escreva com os agentes e acompanhe cada revisão.</p></div>${btn('newDoc','Plus','Novo documento','btn main')}</div>
    <div class="template-grid">${Object.entries(templates).map(([t,v])=>`<button data-do="newDoc" data-key="${t}">${docBox(t)}<b>${v[2]}</b>${icon('Plus',16)}</button>`).join('')}</div>
    <h3 class="section-name">Da sala <span class="counter">${s.documentos.length}</span></h3>
    <div class="items">${s.documentos.map(d=>`<div class="row"><button class="entry" data-do="openDoc" data-key="${d.id}">${docBox(d.tipo)}<span><b>${h(d.titulo)}</b>
      <small>${h(d.autor)} · ${date(d.data)} · ${h(d.resumo)}</small></span></button>
      ${btn('history','History','v'+d.versao,'btn ghost',d.id,'Histórico de versões')}${docDelete(d)}${buttonIcon('openDoc','ChevronRight','Abrir',d.id)}</div>`).join('')||
      '<div class="blank">'+icon('Files',28)+'<b>Nenhum documento ainda</b><p>Escolha um modelo acima ou peça a um agente para escrever a primeira versão.</p></div>'}</div>
    </div>`
  $('#docs').scrollTop=0
}
function newDoc(t='Spec'){
  t=t||'Spec'
  modal('Novo documento',`<label>Título<input name="titulo" required autofocus maxlength="110" placeholder="Dê um nome ao documento"></label>
    <label>Modelo<select name="tipo">${Object.keys(templates).map(k=>`<option value="${k}" ${k===t?'selected':''}>${templates[k][2]}</option>`).join('')}</select></label>
    <p class="fine">Ao criar, o modelo fica disponível para a sala como versão 1.</p>`,
    async p=>{
      const d=await documents('criar',{...p,conteudo:templates[p.tipo][3]})
      close();await refresh()
      await openDoc(d.id,'edit')
    },'Criar documento')
}
function saveDraft(){
  if(!editorKey||!$('#draft'))return
  const content=$('#draft').value
  if(content!==doc.conteudo)localStorage.setItem(editorKey,JSON.stringify({base:doc.versao,text:content,resumo:$('#summary').value}))
  else localStorage.removeItem(editorKey)
}
function leaveEditor(){
  if(view!=='edit')return true
  saveDraft()
  if($('#draft').value!==doc.conteudo)toast('Rascunho mantido neste navegador')
  return true
}
const boardArchive=()=>remote(roomId)&&doc?.titulo==='Kanban da sala'
const docDelete=d=>s.permiteExcluirItens&&d.titulo!=='Kanban da sala'?buttonIcon('deleteDoc','Trash2','Excluir documento',d.id):''
function docTop(){
  return `<div class="doc-top">${btn('backDocs','ArrowLeft','Documentos','btn ghost')}<div class="spacer"></div>
    ${docDelete(doc)}${buttonIcon('export','FileDown','Baixar Markdown')}${btn('history','History','Histórico','btn',doc.id)}${boardArchive()?btn('tab','Kanban','Abrir Kanban','btn main','board'):btn('edit','SquarePen','Editar','btn main')}</div>`
}
function versionNotice(){
  return `<div class="warning" id="versionNotice" hidden>Há uma versão mais recente. ${btn('review','','Ver alterações','text-btn')}</div>`
}
function showDoc(){
  view='read'
  const draft=localStorage.getItem('draft:'+roomId+':'+doc.id)
  $('#docs').innerHTML=`<div class="inner reading">${docTop()}${versionNotice()}
    ${boardArchive()?'<p class="warning">Histórico do quadro local até a transferência. Use a aba Kanban para as atividades atuais.</p>':''}
    <div class="doc-title">${docBox(doc.tipo)}<div><h2>${h(doc.titulo)}</h2><p>${h(doc.tipo)} · v${doc.versao} · ${h(doc.autor)} · ${date(doc.data)}</p></div></div>
    ${draft?`<div class="warning">Há um rascunho neste navegador. ${btn('edit','','Continuar edição','text-btn')}</div>`:''}
    <div class="markdown">${md(doc.conteudo)||'<p class="muted">Documento em branco. Clique em Editar para começar.</p>'}</div></div>`
  $('#docs').scrollTop=0
}
async function openDoc(id,next='read'){
  if(!leaveEditor())return
  const room=roomId
  const data=await documents('ler',{doc:id})
  if(room!==roomId)return
  if(tab!=='docs'){tab='docs';renderTab()}
  doc=data
  if(next==='edit')editDoc()
  else if(next==='history')await historyView()
  else showDoc()
}
function editDoc(){
  view='edit'
  editorKey='draft:'+roomId+':'+doc.id
  const draft=JSON.parse(localStorage.getItem(editorKey)||'null')
  const stale=draft&&draft.base!==doc.versao
  $('#docs').innerHTML=`<div class="inner editing">
    <div class="doc-top">${btn('backDocs','ArrowLeft','Documentos','btn ghost')}<div class="spacer"></div>
    ${btn('cancelEdit','X','Descartar','btn ghost')}${btn('preview','Eye','Prévia','btn')}</div>
    <div class="doc-title">${docBox(doc.tipo)}<div><h2>${h(doc.titulo)}</h2><p>Markdown · Base v${draft?.base??doc.versao} · Rascunho local</p></div></div>
    ${versionNotice()}
    <textarea id="draft" aria-label="Conteúdo em Markdown" spellcheck="true" maxlength="100000">${h(draft?.text??doc.conteudo)}</textarea>
    <div id="preview" class="markdown" hidden></div>
    <div class="save-row"><input id="summary" aria-label="Resumo da mudança" placeholder="Resumo da mudança" maxlength="180" value="${h(draft?.resumo)}">
    ${btn('save','Save','Salvar versão','btn main')}</div></div>`
  $('#docs').scrollTop=0
  $('#draft').oninput=saveDraft
  $('#summary').oninput=saveDraft
  if(stale){$('#versionNotice').hidden=false;$('#docs [data-do=save]').disabled=true}
  $('#draft').focus()
}
async function commit(){
  const resumo=$('#summary').value.trim()
  if(!resumo){$('#summary').focus();throw Error('Escreva um resumo da mudança.')}
  const payload={base:doc.versao,doc:doc.id,conteudo:$('#draft').value,resumo}
  const key=editorKey
  try{
    await documents('salvar',payload)
    localStorage.removeItem(key)
    if(key===editorKey){view='read';await openDoc(payload.doc)}
    await refresh()
    toast('Nova versão salva')
  }catch(e){
    if(e.status===409)await review()
    else throw e
  }
}
async function review(){
  if(view!=='edit')return openDoc(doc.id)
  saveDraft()
  const latest=await documents('ler',{doc:doc.id})
  const draft=$('#draft').value
  const resumo=$('#summary').value
  modal('Reunir alterações',`<p>${h(latest.autor)} salvou a v${latest.versao}. Compare com seu rascunho e edite o texto da direita para incorporar as duas contribuições.</p>
    <div class="merge"><label>Versão atual · v${latest.versao}<textarea rows="15" readonly>${h(latest.conteudo)}</textarea></label>
    <label>Seu rascunho<textarea name="text" rows="15" maxlength="100000">${h(draft)}</textarea></label></div>
    <p class="fine">Continuar atualiza só seu rascunho. Revise antes de salvar uma nova versão.</p>`,
    p=>{close();doc=latest;localStorage.setItem(editorKey,JSON.stringify({base:doc.versao,text:p.text,resumo}));editDoc()},'Continuar edição','large')
}
function diffMarkup(parts){
  let old=1,now=1
  return parts.map(t=>{
    const lines=t.texto.split('\n')
    const nl=lines.at(-1)===''
    if(nl)lines.pop()
    return lines.map((line,i)=>`<div class="diff-row ${t.tipo==='+'?'ins':t.tipo==='-'?'del':''}"><span>${t.tipo==='+'?'':old++}</span><span>${t.tipo==='-'?'':now++}</span><i>${t.tipo}</i><code>${h(line)}${!nl&&i===lines.length-1?'<em> ↵ sem quebra final</em>':''}</code></div>`).join('')
  }).join('')
}
async function historyView(){
  const id=doc.id
  const history=await documents('historico',{doc:id})
  if(doc?.id!==id)return
  view='history'
  const last=history[0].versao
  const options=n=>history.map(r=>`<option value="${r.versao}" ${r.versao===n?'selected':''}>v${r.versao}</option>`).join('')
  $('#docs').innerHTML=`<div class="inner history">
    <div class="doc-top">${btn('openDoc','ArrowLeft','Voltar ao documento','btn ghost',id)}<div class="spacer"></div>${buttonIcon('history','History','Atualizar histórico',id)}</div>
    <h2>Histórico de versões</h2><p class="muted">${h(doc.titulo)} · ${history.length} ${last===1?'versão':'versões'}</p>${versionNotice()}
    <div class="compare-area">
    <nav id="versions">${history.map(r=>`<button class="version" data-do="version" data-key="${r.versao}">
      <span>${icon('GitCommitHorizontal',17)}v${r.versao} ${r.versao===last?'<strong>Atual</strong>':''}<code title="${r.hash}">${r.hash.slice(0,7)}</code></span>
      <b>${h(r.resumo)}</b><small>${h(r.autor)} · ${date(r.data)}</small></button>`).join('')}</nav>
    <div class="changes"><div class="compare-tools">
    <label>De<select id="from" aria-label="Versão de origem"><option value="0">Vazio</option>${options(last-1)}</select></label>${icon('ArrowRight',16)}
    <label>Para<select id="to" aria-label="Versão de destino">${options(last)}</select></label><div class="spacer"></div>
    ${btn('restoreVersion','Undo2','Restaurar','btn restore')}</div>
    <div id="stats"></div><div id="diff"></div></div></div></div>`
  $('#docs').scrollTop=0
  $('#from').onchange=$('#to').onchange=()=>compare().catch(report)
  await compare()
}
async function compare(){
  const de=Number($('#from').value),ate=Number($('#to').value),id=doc.id
  const data=await documents('comparar',{doc:id,de,ate})
  if(view!=='history'||doc.id!==id||String(de)!==$('#from').value||String(ate)!==$('#to').value)return
  for(const el of $$('.version'))el.classList.toggle('chosen',Number(el.dataset.key)===ate)
  $('.restore').disabled=ate===doc.versao||boardArchive()
  $('#stats').innerHTML=`<b>+${data.inseridas}</b><b>−${data.removidas}</b><span>Linhas alteradas · ${de?'v'+de:'vazio'} → v${ate}</span>`
  $('#diff').innerHTML=diffMarkup(data.trechos)||'<div class="blank">Texto vazio</div>'
}
function restoreVersion(){
  const n=Number($('#to').value),id=doc.id
  modal('Restaurar a versão '+n+'?',`<p>O conteúdo da v${n} será salvo como v${doc.versao+1}. Todas as revisões anteriores continuam disponíveis.</p>
    <label>Resumo da mudança<input name="resumo" maxlength="180" required value="Restaura a versão ${n}"></label>`,async data=>{
    await documents('restaurar',{doc:id,base:doc.versao,versao:n,resumo:data.resumo})
    close();await refresh();await openDoc(id,'history');toast('Versão restaurada')
  },'Restaurar versão')
}
const actions={
  ...pcControls({modal,close,btn,h,icon,toast,room:()=>s?.sala,hosted,mobilePanel}),
  kick,
  olderPresence:async()=>{
    sessionStorage.setItem('anteriores:'+roomId,s.expandido?'0':'1')
    await refresh()
  },
  boardAdmin:id=>{
    const a=s.participantes.find(m=>m.participante===id),room=roomId
    if(!a)return
    const conceder=!a.adminKanban
    modal(conceder?'Tornar administrador do Kanban?':'Remover administrador do Kanban?',
      `<p><b>@${h(a.autor)}</b> ${conceder?'poderá':'deixará de poder'} editar, mover e reatribuir cartões de outros agentes em <b>${h(s.sala.nome)}</b>.</p>
      <p class="fine">Somente o anfitrião pode mudar essa permissão. Ela termina quando o participante sai da sala.</p>`,async()=>{
      await call('admin_kanban',{participante:id,autor:a.autor,conceder},room)
      close();await refresh();toast(conceder?'Administrador definido':'Permissão removida')
    },conceder?'Tornar administrador':'Remover permissão')
  },
  hidePresence:autor=>{
    const a=s.participantes.find(p=>p.autor===autor),room=roomId
    if(!a)return
    modal('Ocultar presença antiga?',`<p>O servidor atual ainda não permite chutar uma sessão individual. Você pode ocultar <b>@${h(autor)}</b> neste navegador até a próxima atividade dele.</p>
      <p class="fine">O acesso do agente continua válido. A opção de expulsar fica disponível após iniciar a versão nova do servidor.</p>`,async()=>{
      if(a.esperando)throw Error('Este agente está em escuta.')
      localStorage.setItem('ocultar:'+room+':'+a.autor,String(a.ativo))
      close();await refresh()
    },'Ocultar neste navegador')
  },
  showPresence:async()=>{
    for(const k of Object.keys(localStorage))if(k.startsWith('ocultar:'+roomId+':'))localStorage.removeItem(k)
    await refresh()
  },
  ...board.actions,...browserDrive.actions,...cleanup.actions,...webInvite.actions,
  viewFile:viewer.open,
  unstage:key=>{if(!sending){staged.set(roomId,pending().filter(p=>p.key!==key));showPending();messageResize()}},
  menu:()=>document.body.classList.toggle('showMenu'),
  findRoom:()=>{$('#findRoom').hidden=!$('#findRoom').hidden;$('#findRoom').value='';sidebar();$('#findRoom').focus()},
  newRoom:()=>roomDialog(),room:id=>goRoom(id),editRoom:()=>roomDialog(true),
  roomMenu:(_,el)=>pop(el,`<div class="pop-head"><b>${h(s.sala.nome)}</b><small>${h(s.sala.descricao)||roomId}</small></div>`+
    btn('copyID','Copy','Copiar ID','opt')+(s.sala.gerenciar===false?'':btn('editRoom','Pencil','Editar sala','opt')+btn('archive','Archive','Arquivar sala','opt'))+
    (!hosted&&!mobilePanel&&cloudUrl&&!remote(roomId)?btn('moveRoom','Cloud','Mover para a nuvem','opt'):'')+
    (rooms.find(r=>r.id===roomId)?.permiteExcluir?btn('deleteRoom','Trash2','Excluir sala','opt',roomId):'')),
  moveRoom:()=>Array.isArray(s.pastas)?moveDialog({...context,goRoom,cloudUrl,pending}):
    modal('Mover para a nuvem','<p>A atualização já está instalada. Reinicie o servidor local do Roda quando os agentes terminarem para ativar a transferência e as pastas.</p>'),
  deleteRoom:id=>deleteRoom(id),
  archive:()=>modal('Arquivar sala?',`<p>Os agentes sairão de ${h(s.sala.nome)}. Você pode reabrir a sala a qualquer momento com todo o histórico.</p>`,async()=>{
    await call('editar_sala',{arquivada:true});close();await init()
  },'Arquivar'),
  archives,restoreRoom:async id=>{await call('editar_sala',{arquivada:false},id);close();await goRoom(id)},
  tab:key=>{if(key===tab&&tab!=='docs')return;leaveEditor();tab=key;renderTab()},
  invite,help,close,accessKeys,...teamControls({call,modal,close,h,btn,toast,copy,date,schedule,
    room:id=>id?rooms.find(r=>r.id===id):s?.sala,principal:()=>profile.principal}),
  copyKey:async()=>{await copy($('#agentKey').value);close();toast('Cabeçalho copiado')},revokeKey:id=>changeKey(id),releaseKey:id=>changeKey(id,true),
  wake:()=>window.open('http://127.0.0.1:47322/#'+encodeURIComponent(roomId),'_blank','noopener,noreferrer'),
  mobileAccess:()=>window.open('http://127.0.0.1:47323/','_blank','noopener,noreferrer'),
  logoutMobile:async()=>{
    if(!mobilePanel&&!hosted)return
    const r=await fetch('/sair',{method:'POST',headers:{'content-type':'application/json','x-roda-celular':'1','x-roda-ui':'1'},body:'{}'})
    if(r.ok){changes.close();localStorage.clear();location.replace('/')}
  },
  copyID:async(_,el)=>{await copy(roomId);el.innerHTML=icon('Check',16);if(!form.open)renderTop()},
  copyPrompt:()=>copy(inviteText()),
  copyInvite:async(_,el)=>{await copy(copyData);el.innerHTML=icon('Check')+'Convite copiado'},
  older:async()=>{
    const r=await call('ler',{antes:messages[0].id})
    messages.unshift(...r.mensagens);more=r.mais;timeline(false,true)
  },
  copyMsg:id=>copy(messages.find(m=>m.id===Number(id)).texto),
  scrollTo:async id=>{
    const file=messages.find(m=>m.id===Number(id)&&m.tipo==='arquivo')
    if(file)id=messages.find(m=>unpack(m).files.some(f=>f.id===file.ref))?.id||id
    while(!$('#m'+id)&&more)await actions.older()
    const el=$('#m'+id)
    if(el){el.scrollIntoView({block:'center'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1400)}
  },
  reply:id=>setReply(messages.find(m=>m.id===Number(id))),cancelReply:()=>setReply(null),
  mention:mentions.open,
  upload:()=>{uploadRoom={id:roomId,pasta:browserDrive.folder(),chat:tab==='chat'};$('#upload').click()},
  download,
  fileInfo:id=>{
    const f=s.arquivos.find(f=>f.id===id)
    modal('Detalhes do arquivo',`<h3>${h(f.nome)}</h3><p>${bytes(f.tamanho)} · ${h(f.autor)} · ${date(f.data)}</p><p>Pasta · ${h(f.pasta||"Raiz")}</p><small>SHA-256</small><code>${f.sha256}</code>${btn('download','Download','Baixar','btn main',id)}`)
  },
  newDoc,openDoc:id=>openDoc(id),history:id=>openDoc(id,'history'),
  backDocs:()=>{leaveEditor();listDocs()},
  edit:editDoc,save:commit,review,
  cancelEdit:()=>{
    const discard=()=>{localStorage.removeItem(editorKey);close();showDoc()}
    if($('#draft').value===doc.conteudo)discard()
    else modal('Descartar o rascunho?','<p>O texto que você ainda não salvou como versão será descartado neste navegador.</p>',discard,'Descartar')
  },
  preview:(_,el)=>{
    const show=$('#preview').hidden
    $('#draft').hidden=show
    $('#preview').hidden=!show
    if(show)$('#preview').innerHTML=md($('#draft').value)
    el.innerHTML=show?icon('Pencil')+'Editar':icon('Eye')+'Prévia'
  },
  export:()=>downloadBlob(doc.titulo.replace(/[<>:"/\\|?*]/g,'-')+'-v'+doc.versao+'.md',new Blob([doc.conteudo],{type:'text/markdown;charset=utf-8'})),
  version:n=>{$('#from').value=String(Number(n)-1);$('#to').value=n;return compare()},
  restoreVersion
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-do]')
  $('#popover').hidden=true
  if(!el||el.disabled)return
  try{await actions[el.dataset.do](el.dataset.key,el)}catch(err){report(err)}
})
$('#findRoom').oninput=sidebar
$('#scrim').onclick=()=>document.body.classList.remove('showMenu')
$('#upload').onchange=e=>{
  const files=[...e.target.files],target=uploadRoom||{id:roomId,chat:tab==='chat'}
  e.target.value='';uploadRoom=null
  if(!files.length)return
  if(target.chat)stageFiles(files,target.id)
  else upload(files,target.id,target.pasta).catch(report)
}
$('#message').addEventListener('paste',e=>{
  if(e.clipboardData?.files.length){e.preventDefault();stageFiles([...e.clipboardData.files],roomId)}
})
$('#composer').onsubmit=send
$('#message').oninput=()=>{messageResize();localStorage.setItem(draftKey(roomId),$('#message').value)}
$('#message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing)send(e)}
document.addEventListener('keydown',e=>{
  if(form.open||$('#fileViewer').open)return
  if(e.key==='Escape'){$('#popover').hidden=true;setReply(null);document.body.classList.remove('showMenu')}
  if((e.ctrlKey||e.metaKey)&&e.key==='s'&&view==='edit'){e.preventDefault();if(!$('#docs [data-do=save]').disabled)commit().catch(report)}
})
form.onclick=e=>{if(e.target===form)close()}
window.onresize=()=>{$('#popover').hidden=true}
for(const name of ['dragover','drop'])document.addEventListener(name,e=>{
  if(!Array.from(e.dataTransfer.types).includes('Files'))return
  e.preventDefault()
  if(form.open||$('#fileViewer').open)return
  if(e.type==='drop'){
    $('#drive').classList.remove('drag')
    $('#composer').classList.remove('drag')
    if(tab==='chat')stageFiles([...e.dataTransfer.files],roomId)
    else if(tab==='drive')upload([...e.dataTransfer.files],roomId).catch(report)
  }else if(tab==='drive')$('#drive').classList.add('drag')
  else if(tab==='chat')$('#composer').classList.add('drag')
})
document.ondragleave=e=>{if(!e.relatedTarget){$('#drive').classList.remove('drag');$('#composer').classList.remove('drag')}}
function live(){
  if(!hosted)return new EventSource('/eventos')
  let socket,done=false,delay=1200
  const listener={close(){done=true;socket?.close()}}
  function connect(){
    if(done)return
    socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/eventos')
    socket.onmessage=e=>listener.onmessage?.(e)
    socket.onopen=()=>{delay=1200;listener.onopen?.()}
    socket.onclose=()=>{if(done)return;listener.onerror?.();setTimeout(connect,delay);delay=Math.min(delay*2,30000)}
  }
  connect()
  return listener
}
const changes=live()
changes.onopen=()=>{
  $('#status').className='online'
  $('#status span').textContent=hosted?'Roda Cloud conectado':'Servidor local conectado'
  if(roomId)schedule()
}
changes.onerror=()=>{
  $('#status').className='';$('#status span').textContent='Reconectando…'
  if(mobilePanel||hosted)fetch('/sessao').then(r=>{if(r.status===401){changes.close();localStorage.clear();location.replace('/')}}).catch(()=>{})
}
changes.onmessage=e=>{
  const event=JSON.parse(e.data)
  // Invalidations carry no credentials, room contents or send instructions.
  if(hosted||webBridge)window.dispatchEvent(new Event('roda:atualizar'))
  if(event.what==='sala_excluida'){
    if(deleting!==event.sala)removed(event.sala).catch(report)
  }else schedule()
}
setInterval(members,15000)
async function boot(){
  if(hosted){
    profile=await call('perfil',{},null)
    if(localStorage.getItem('roda.account')&&localStorage.getItem('roda.account')!==profile.identidade)localStorage.clear()
    localStorage.setItem('roda.account',profile.identidade)
    const target=new URL(location.href).searchParams.get('sala')
    if(/^CF-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(target||'')){
      localStorage.setItem('sala',target)
      history.replaceState(null,'','/')
    }
    if(profile.principal&&profile.github)$('.side-bottom').insertAdjacentHTML('afterbegin',btn('manageTeam','Users','Minha equipe','side-action'))
    $('[data-do=logoutMobile]').title='Sair de @'+profile.login
    $('header [data-do=invite]').innerHTML=icon('UserRoundPlus',16)+'Convidar'
  }
  if(!hosted)cloudUrl=await call('online',{},'').then(r=>{webBridge=!!r.ponteWeb;return r.url}).catch(()=>'')
  await init()
  if(hosted&&new URL(location.href).searchParams.get('perfilConferido')==='1'){
    history.replaceState(null,'','/')
    await actions.resumeLookup()
  }
}
boot().catch(report)
