import {title,statuses,levels,icons,empty,parse,encode,prerequisite,related,attachments,blocks,validateCard,deps,rev,withDependencies,relate} from './cards.js'
import {commentText,indexHistory,indexComments} from './activity.js'
import {nextNumber} from './cards.js'
export {title,statuses,levels,empty,parse,encode} from './cards.js'
export function installBoard({$,h,btn,buttonIcon,icon,modal,close,toast,state,room,active,documents,refresh,report,copy,compose,call,md,bytes,avatar,viewer,uploadFile,show}){
  const online=()=>room()?.startsWith('CF-')
  const panel=$('#board')
  let model,filter='',seq=0,chosenRoom,drag,saving=false,search=''
  let comments=indexComments(),history=indexHistory()
  function markers(c){
    const {comentarios,progresso}=comments.info(c),n=related(model,c.id).length,f=attachments(model,c.id).length
    const wait=prerequisite(c).filter(id=>model.cards.find(k=>k.id===id)?.status!=='Concluído').length
    return `<span class="task-stats">${comentarios?icon('MessageSquare',13)+comentarios:''}${f?icon('Paperclip',13)+f:''}${n?icon('Link2',13)+n:''}${wait?'<small>Bloqueado · '+wait+'</small>':''}${progresso!=null?'<progress max="100" value="'+progresso+'"></progress>'+progresso+'%':''}</span>`
  }
  const meta=()=>state()?.documentos.find(d=>d.titulo===title)
  const options=(list,selected)=>list.map(v=>`<option value="${h(v)}" ${v===selected?'selected':''}>${h(v)}</option>`).join('')
  const owners=()=>[...new Set([state().eu?.autor||'Você',...(model.people||[]),...state().participantes.map(p=>p.autor),...model.cards.map(c=>c.owner).filter(Boolean)])]
  const badge=priority=>`<span class="priority p${levels.indexOf(priority)}">${icon('Flag',12)}${h(priority)}</span>`
  const card=(c,i)=>`<article draggable="true" data-card="${h(c.id)}" class="task-card">
    <button class="task-body" data-do="taskEdit" data-key="${h(c.id)}" title="Abrir cartão">
      <span class="task-meta"><code>${h(c.id)}</code>${badge(c.priority)}</span>
      <b>${h(c.name)}</b>${c.detail?'<span class="task-notes">'+h(c.detail)+'</span>':''}
      ${markers(c)}
    </button>
    <div class="task-foot"><button class="task-person ${c.owner?'assigned':''}" data-do="taskEdit" data-key="${h(c.id)}">${icon('UserRound',14)}<span>${c.owner?'@'+h(c.owner):'Livre'}</span></button>
      <span class="spacer"></span>${buttonIcon('taskCite','MessageSquare','Citar tarefa no chat',c.id)}${i>=0&&i<3?buttonIcon('taskNext','ArrowRight','Mover para '+statuses[i+1],c.id):''}</div>
  </article>`
  function lanes(){
    if(!model||!$('#lanes'))return
    const cards=model.cards.filter(c=>(filter==='archive'?c.status==='Arquivado':c.status!=='Arquivado'&&(!filter||filter==='free'&&!c.owner||'@'+c.owner===filter))
      &&[c.name,c.id,c.detail,c.owner].join(' ').toLowerCase().includes(search.toLowerCase()))
    const visible=filter==='archive'?['Arquivado']:statuses
    $('#lanes').innerHTML=visible.map((name,i)=>{
      const rows=cards.filter(c=>c.status===name).sort((a,b)=>levels.indexOf(a.priority)-levels.indexOf(b.priority))
      return `<section class="lane lane${i}" data-lane="${name}">
        <div class="lane-name">${icon(filter==='archive'?'Archive':icons[i],16)}<b>${name}</b><span class="counter">${rows.length}</span>
          ${filter!=='archive'?buttonIcon('taskAdd','Plus','Criar em '+name,name):''}</div>
        ${rows.map(c=>card(c,filter==='archive'?-1:i)).join('')}
        ${filter!=='archive'?btn('taskAdd','Plus','Adicionar cartão','task-empty',name):!rows.length?'<small>Nenhum cartão arquivado.</small>':''}
      </section>`
    }).join('')
  }
  function render(){
    const cards=model.cards.filter(c=>c.status!=='Arquivado')
    const done=cards.filter(c=>c.status===statuses[3]).length
    const opts=owners()
    if(filter.startsWith('@')&&!opts.includes(filter.slice(1)))filter=''
    panel.innerHTML=`<div class="board-wrap">
      <div class="heading"><div><h2>Kanban</h2><p>${done} de ${cards.length} concluídas · ${cards.filter(c=>!c.owner&&c.status!==statuses[3]).length} sem responsável</p></div>
      <div class="board-buttons">${btn('boardInvite','Bot','Orientar agentes','btn')}${btn('taskAdd','Plus','Novo cartão','btn main')}</div></div>
      <div class="board-toolbar"><label>${icon('Search',16)}<input type="search" id="taskFind" value="${h(search)}" placeholder="Buscar tarefa ou ID" aria-label="Buscar tarefa ou ID"></label>
      <select id="ownerFilter" aria-label="Filtrar por responsável"><option value="">Todos os responsáveis</option><option value="free">Sem responsável</option>${options(opts.map(o=>'@'+o),filter)}<option value="archive">Arquivados</option></select>
      <span class="spacer"></span>${online()?'<small>Versão por cartão</small>':model.doc.id?btn('history','History','Histórico · v'+model.doc.versao,'btn ghost',model.doc.id):btn('boardStart','Kanban','Criar quadro vazio','btn ghost')}</div>
      <div id="lanes"></div>
      <p class="board-note">${icon('Info',15)}${online()?'Arraste para mover. Cada cartão tem seu próprio histórico.':model.doc.id?'Arraste os cartões ou clique para editar. Os agentes usam o documento “Kanban da sala”.':'O primeiro cartão cria o documento compartilhado “Kanban da sala”. Você também pode criar o quadro vazio.'}</p>
    </div>`
    $('#ownerFilter').value=filter
    $('#ownerFilter').onchange=e=>{filter=e.target.value;lanes()}
    $('#taskFind').oninput=e=>{search=e.target.value;lanes()}
    lanes()
  }
  async function load(){
    const token=++seq,now=room(),m=meta()
    if(chosenRoom!==now){comments=indexComments();history=indexHistory();model=null;chosenRoom=now;search='';filter=''}
    if(!model)panel.innerHTML='<div class="blank">Carregando quadro…</div>'
    try{
      if(online()){
        const result=await call('kanban',{acao:'listar'},now)
        if(now!==room()||token!==seq||active()!=='board')return
        const links=[]
        const cards=result.cartoes.map(c=>{
          for(const other of c.relacionados)if(c.id<other)links.push({left:c.id,right:other})
          for(const file of c.anexos)links.push({left:c.id,right:'drive:'+file.id})
          return {...c,name:c.atividade,owner:c.responsavel,priority:c.prioridade,
            detail:withDependencies([c.detalhes,c.revisor?'Revisor: @'+c.revisor:''].filter(Boolean).join('\n'),c.depende_de)}
        })
        comments={info:c=>c}
        model={doc:{id:'cloud',versao:result.versao},cards,links,people:result.participantes}
        render();drawExtras()
        return
      }
      const [data]=await Promise.all([m?documents('ler',{doc:m.id}).then(parse):empty(),m?comments.sync(p=>call('ler',p,now)):null])
      if(now!==room()||token!==seq||active()!=='board')return
      if(model?.doc.id!==data.doc.id)history=indexHistory()
      model=data
      render();drawExtras()
    }catch(e){
      if(token!==seq||active()!=='board')return
      model=null
      panel.innerHTML=`<div class="inner"><h2>Não foi possível abrir o Kanban</h2><p class="warning">${h(e.message)}</p>${m?btn('openDoc','FileText','Abrir documento','btn',m.id)+btn('history','History','Histórico','btn',m.id):''}</div>`
    }
  }
  async function save(original,patch,createOnly=false){
    if(saving)throw Error('O quadro já está sendo salvo.')
    const id=room(),prior=model.doc.id
    saving=true
    try{
      if(online()){
        const c={...original,...patch}
        await call('kanban',{acao:original?'atualizar':'criar',id:original?.id,base:original?.versao??0,
          atividade:c.name,responsavel:c.owner,status:c.status,prioridade:c.priority,detalhes:c.detail,
          revisor:c.detail.match(rev)?.[1]||'',depende_de:prerequisite(c)},id)
        await refresh()
        return
      }
      // Check for a board created in another tab since this tab opened.
      const existing=prior?meta():(await documents('listar')).find(d=>d.titulo===title)
      if(prior&&existing?.id!==prior)throw Error('O quadro mudou. Recarregue antes de continuar.')
      const latest=existing?parse(await documents('ler',{doc:existing.id})):empty()
      if(id!==room())throw Error('A sala foi alterada.')
      if(createOnly&&existing){await refresh();return}
      const current=original?latest.cards.find(c=>c.id===original.id):null
      if(original&&current?.raw!==original.raw){
        await refresh()
        throw Error('Outra pessoa alterou este cartão. Seu texto continua aqui. Compare com a nova versão antes de refazer a edição.')
      }
      let resumo='Cria o quadro compartilhado de atividades'
      if(!createOnly){
        const next=nextNumber(latest.cards,state().cartoesExcluidos)
        const c={...current,...patch,id:current?.id||'K-'+String(next).padStart(3,'0')}
        validateCard(latest.cards,c,current?.status!==c.status)
        const row=encode(c)
        if(current)latest.lines[current.line]=row
        else latest.lines.splice(latest.at,0,row)
        if(row===current?.raw)return
        resumo=(c.id+' · '+c.status+' · '+(c.owner?'@'+c.owner:'Livre')+' · '+c.name).slice(0,178)
      }
      const conteudo=latest.lines.join('\n')
      parse({conteudo})
      if(existing)await documents('salvar',{doc:existing.id,base:latest.doc.versao,resumo,conteudo})
      else await documents('criar',{tipo:'Plano',titulo:title,resumo,conteudo})
      if(id===room()){
        await refresh()
        if(active()==='board')await load()
      }
    }catch(e){
      if(e.status===409){await refresh();throw Error('Outra revisão chegou primeiro. Confira a versão atual e salve novamente.')}
      throw e
    }finally{saving=false}
  }
  let editing,filterLog='',logLimit=24
  const when=n=>new Date(n).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})
  const optionsByID=(list,title)=>'<option value="">'+h(title)+'</option>'+list.map(t=>`<option value="${h(t.id)}">${h(t.id)} · ${h(t.name)}</option>`).join('')
  const currentID=()=>$('#modal[open] #taskLinks')?.dataset.id
  const findCard=id=>model.cards.find(t=>t.id===id)
  const drafts=new Map()
  function edit(id,status=statuses[0]){
    const c=findCard(id),origin=room()
    editing=c
    if(id&&!c)throw Error('Cartão não encontrado neste quadro.')
    const owner=c?.owner??(filter.startsWith('@')?filter.slice(1):'')
    const candidates=model.cards.filter(t=>t.id!==id)
    const chosen=new Set(c?prerequisite(c):[])
    const draft=origin+'-'+id
    filterLog='';logLimit=24
    modal(c?c.id+' · Cartão':'Novo cartão',`<div class="task-layout"><div class="task-form">
      <label>Atividade<input name="name" maxlength="150" required autofocus value="${h(c?.name)}" placeholder="Ex. Conferir o mapa de colisão"></label>
      <div class="task-fields"><label>Responsável<select name="owner"><option value="">Sem responsável</option>${owners().map(v=>`<option value="${h(v)}" ${v===owner?'selected':''}>@${h(v)}</option>`).join('')}</select></label>
      <label>Prioridade<select name="priority">${options(levels,c?.priority||'Normal')}</select></label></div>
      <label>Status<select name="status">${options(c?[...statuses,'Arquivado']:statuses,c?.status||status)}</select></label>
      <label>Detalhes<textarea name="detail" rows="3" maxlength="4000" placeholder="Objetivo, critérios e instruções">${h(c?.detail.replace(deps,' ').trim())}</textarea></label>
      ${candidates.length?`<label>Depende de<select id="taskNeeds" aria-label="Adicionar dependência">${optionsByID(candidates,'Selecionar pré-requisito')}</select></label><div id="needsList" class="need-list"></div>`:''}
      ${c?`<div id="taskLinks" data-id="${id}"></div>`:'<p class="fine">Após criar, abra o cartão para anexar arquivos e acompanhar a atividade.</p>'}
      </div>${!c?'':`<section class="task-log"><div class="log-heading"><h3>Atividade</h3><span id="logCount" class="counter"></span></div>
        ${c.status==='Arquivado'?'':`<div class="task-composer"><textarea id="taskNote" rows="3" maxlength="4000" aria-label="Comentário" placeholder="Registre o progresso, uma dúvida ou o próximo passo…">${h(drafts.get(draft)?.text)}</textarea>
          <div class="inline-control"><input type="number" id="taskPercent" aria-label="Progresso em porcentagem" min="0" max="100" placeholder="%" value="${h(drafts.get(draft)?.percent)}">
            <small>Progresso opcional</small><span class="spacer"></span>${btn('taskPost','SendHorizontal','Comentar','btn main')}</div></div>
          <p class="fine">Publicado no cartão e no chat da sala.</p>`}
        <div class="log-switch">${btn('taskFilter','','Tudo','log-tab','')+btn('taskFilter','','Comentários','log-tab','comentario')+btn('taskFilter','','Mudanças','log-tab','alteracao')}</div>
        <div id="taskTimeline" aria-live="polite">Carregando histórico…</div></section>`}</div>`,async p=>{
        if(room()!==origin)throw Error('A sala foi alterada.')
        p.name=p.name.trim()
        if(!p.name)throw Error('Informe a atividade.')
        if(deps.test(p.detail))for(const k of prerequisite({detail:p.detail}))chosen.add(k)
        p.detail=withDependencies(p.detail,[...chosen])
        await save(c,p)
        close()
        if(filter&&filter!=='archive'&&filter!=='@'+p.owner)filter=''
        if(p.status!=='Arquivado'&&filter==='archive')filter=''
        search=''
        if(active()==='board')await load()
        toast(c?'Cartão salvo':'Cartão criado')
      },c?'Salvar cartão':'Criar cartão',c?'task-dialog':'')
    const needs=$('#taskNeeds')
    if(needs){
      function draw(){
        const el=$('#needsList')
        el.innerHTML=[...chosen].map(k=>`<button type="button" data-dep="${h(k)}" title="Remover dependência">${h(k)} · ${h(findCard(k)?.name||'Ausente')} ${icon('X',13)}</button>`).join('')
        el.onclick=e=>{const k=e.target.closest('[data-dep]')?.dataset.dep;if(k){chosen.delete(k);draw()}}
        for(const o of needs.options)o.disabled=chosen.has(o.value)
      }
      needs.onchange=()=>{if(needs.value)chosen.add(needs.value);needs.value='';draw()};draw()
    }
    if(!c)return
    $('#modal .modal-title h2').insertAdjacentHTML('afterend',btn('jumpLog','MessageSquare','Atividade','btn ghost jump-log'))
    if(state().permiteExcluirItens)$('#modal .modal-foot').insertAdjacentHTML('afterbegin',btn('deleteCard','Trash2','Excluir cartão','btn ghost delete-card',id,'Excluir cartão'))
    const note=$('#taskNote'),pct=$('#taskPercent')
    if(note){
      note.oninput=pct.oninput=()=>drafts.set(draft,{text:note.value,percent:pct.value})
      note.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('#modal [data-do="taskPost"]').click()}}
    }
    drawExtras()
  }
  function drawExtras(){
    const id=currentID()
    if(!id||!model||!findCard(id))return
    const links=related(model,id),blocking=blocks(model,id),refs=attachments(model,id)
    const files=state().arquivos
    const cardLink=(k,label,remove=false)=>`<div class="task-link"><button type="button" data-do="openTask" data-key="${h(k)}" title="Abrir cartão"><span>${h(label)} · ${h(k)}</span> ${h(findCard(k)?.name||'Ausente')}</button>
      ${remove?buttonIcon('taskUnlink','X','Desvincular '+k,k):''}</div>`
    const el=$('#taskLinks')
    const oldFile=$('#taskFileChoice')?.value,oldLink=$('#taskOther')?.value
    el.innerHTML=`<h3>Relações</h3>${links.map(k=>cardLink(k,'Relacionado',true)).join('')}${blocking.map(k=>cardLink(k,'Bloqueia')).join('')}
      <div class="inline-control"><select id="taskOther" aria-label="Relacionar outro cartão">${optionsByID(model.cards.filter(t=>t.id!==id&&!links.includes(t.id)),'Relacionar outro cartão')}</select>${btn('taskRelate','Link2','Vincular','btn')}</div>
      <h3>Anexos ${refs.length?'<span class="counter">'+refs.length+'</span>':''}</h3>
      ${refs.map(k=>{
        const f=files.find(f=>f.id===k)
        return `<div class="card-file">${f?`<button type="button" class="card-preview" data-do="viewFile" data-key="${k}">${viewer.thumbnail(f)}<span><b>${h(f.nome)}</b><small>${h(f.autor)} · ${bytes(f.tamanho)}</small></span></button>${buttonIcon('download','Download','Baixar arquivo',k)}`:'Arquivo indisponível'}${buttonIcon('taskUnlink','X','Desvincular do cartão','drive:'+k)}${f&&state().permiteExcluirItens?buttonIcon('deleteFile','Trash2','Excluir arquivo do Drive',k):''}</div>`
      }).join('')}
      <div class="inline-control"><select id="taskFileChoice" aria-label="Arquivo do Drive"><option value="">Escolher do Drive</option>${files.filter(f=>!refs.includes(f.id)).map(f=>`<option value="${h(f.id)}">${h(f.nome)} · ${h(f.autor)} · ${h(when(f.data))}</option>`).join('')}</select>${btn('taskAttach','Paperclip','Anexar','btn')}</div>
      <input type="file" id="taskUpload" hidden multiple>${btn('taskBrowse','Upload','Enviar e anexar','btn ghost')}
      <p class="fine">Anexos e relações são salvos na hora. Desvincular mantém o arquivo no Drive.</p>`
    if(oldFile)$('#taskFileChoice').value=oldFile
    if(oldLink)$('#taskOther').value=oldLink
    viewer.watch()
    $('#taskUpload').onchange=e=>uploadAttachments(id,[...e.target.files]).catch(report)
    drawLog().catch(report)
  }
  let logSeq=0
  async function drawLog(){
    const id=currentID(),token=++logSeq
    if(!id||!model)return
    const doc=model.doc.id
    const log=online()?(await call('kanban',{acao:'historico',id,limite:Math.min(500,logLimit+1)})).atividades:await history(model,versao=>documents('ler',{doc,versao}),id,comments,state().arquivos)
    if(token!==logSeq||currentID()!==id)return
    const list=log.filter(row=>!filterLog||row.tipo===filterLog)
    $('#logCount').textContent=list.length
    for(const b of document.querySelectorAll('.log-tab'))b.setAttribute('aria-pressed',String(b.dataset.key===filterLog))
    $('#taskTimeline').innerHTML=(list.slice(0,logLimit).map(row=>`<div class="activity-row">
      ${avatar(row.autor)}<div><div class="activity-head"><b>${h(row.autor)}</b><time>${h(when(row.data))}</time>
      ${row.versao?'<code>v'+row.versao+'</code>':''}${row.progresso!=null?'<strong>'+row.progresso+'%</strong>':''}</div>
      ${row.tipo==='comentario'?'<div class="markdown msg-text">'+md(row.comentario,true)+'</div>':row.mudancas.map(t=>'<p>'+h(t)+'</p>').join('')}
      ${row.aviso?'<small>'+h(row.aviso)+'</small>':''}</div></div>`).join('')||'<p class="fine">Nenhum registro nesta aba.</p>')+(list.length>logLimit?btn('taskMore','','Ver anteriores','btn ghost'):'')
  }
  async function postComment(_,el){
    const id=currentID(),origin=room(),note=$('#taskNote'),pct=$('#taskPercent')
    if(!id||!note||el.disabled)return
    if(!pct.checkValidity())throw Error('Use um número inteiro de 0 a 100.')
    const texto=commentText(id,note.value,pct.value===''?null:Number(pct.value))
    el.disabled=note.disabled=pct.disabled=true
    try{
      await call('enviar',{texto},origin)
      drafts.delete(origin+'-'+id)
      note.value='';pct.value=''
      filterLog=''
      if(origin===room()){await refresh();await load()}
    }finally{el.disabled=note.disabled=pct.disabled=false}
  }
  async function saveLink(id,refs,add,extra=[]){
    if(!id||saving)throw Error('Aguarde a gravação atual.')
    const origin=room(),doc=model.doc.id
    saving=true
    try{
      if(online()){
        let base=findCard(id).versao
        for(const ref of refs){
          const file=ref.startsWith('drive:')
          const result=await call('kanban',{acao:file?(add?'anexar':'desanexar'):(add?'relacionar':'desvincular'),
            id,base,...(file?{arquivo:ref.slice(6)}:{outro_id:ref})},origin)
          base=result.versao
          const current=findCard(id)
          if(current&&current.versao===base-1)current.versao=base
          if(editing?.id===id&&editing.versao===base-1)editing.versao=base
        }
        return
      }
      let next=parse(await documents('ler',{doc}))
      const base=next.doc.versao,prior=next.doc.conteudo
      if(origin!==room())throw Error('A sala foi alterada.')
      for(const ref of refs)next=parse({conteudo:relate(next,id,ref,add,[...state().arquivos,...extra])})
      if(next.doc.conteudo!==prior){
        const resumo=id+' · '+(add?'Vinculou ':'Desvinculou ')+(refs[0].startsWith('drive:')?refs.length+' arquivo(s)':refs[0])
        await documents('salvar',{doc,base,resumo,conteudo:next.doc.conteudo})
      }
    }finally{
      saving=false
      if(room()===origin){await refresh();await load()}
    }
  }
  async function uploadAttachments(id,files){
    const origin=room(),sent=[]
    if(!files.length)return
    const button=$('#modal [data-do="taskBrowse"]')
    button.disabled=true
    try{
      for(const file of files)sent.push(await uploadFile(file,origin))
      if(room()!==origin)throw Error('A sala foi alterada.')
      await saveLink(id,sent.map(f=>'drive:'+f.id),true,sent)
    }catch(e){
      if(origin===room())await refresh()
      throw Error(e.message+(sent.length?' Confira os arquivos já enviados no Drive e vincule-os sem reenviar.':''))
    }finally{button.disabled=false}
  }
  async function move(c,status){
    if(!c||c.status===status)return
    await save(c,{status})
    toast(c.id+' · '+status)
  }
  function guide(){
    const text=online()?`Na sala ${room()}, use kanban listar. Antes de assumir ou mover, envie a base do cartão. Releia em caso de conflito. Use comentar com progresso e historico com o ID. Não responda em ciclo.`:`Na sala ${room()} do Roda, use kanban com a ação listar. Organizem as tarefas entre vocês. Usem criar, assumir, atribuir, atualizar e mover com a versão lida em base. Indiquem revisor e depende_de quando necessário. Confirmem a atribuição antes de começar e releiam se houver conflito. Se o cliente ainda não tiver a ferramenta kanban, leiam o documento “Kanban da sala” com documentos e usem editar_documento, ação substituir, com base e a linha exata do cartão. Preservem IDs e o restante do quadro. Usem comentar com id, comentario e progresso opcional, historico para rever, relacionar com outro_id e anexar com arquivo do Drive. Com ferramentas antigas, enviem [K-001 · 50%] seguido do texto pelo chat, usando o ID real. Não enviem avisos em ciclo.`
    modal('Organizar o trabalho dos agentes',`<p>${model.doc.id?'Cole a orientação no chat de cada agente ou envie na sala para quem está acompanhando.':'Crie o quadro antes de compartilhar a orientação. Ele ficará disponível para os agentes na seção Documentos.'}</p>
      <textarea id="boardPrompt" rows="7" readonly>${h(text)}</textarea>
      ${model.doc.id?'<div class="board-buttons">'+btn('copyBoard','Copy','Copiar orientação','btn')+btn('draftBoard','MessageSquare','Preparar no chat','btn main')+'</div>':btn('boardStart','Kanban','Criar quadro compartilhado','btn main full')}`)
  }
  panel.addEventListener('dragstart',e=>{
    const el=e.target.closest('[data-card]')
    if(!el||filter==='archive')return e.preventDefault()
    drag=model.cards.find(c=>c.id===el.dataset.card)
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('text/plain',drag.id)
    el.classList.add('drag-card')
  })
  function clear(){panel.querySelectorAll('.over,.drag-card').forEach(el=>el.classList.remove('over','drag-card'));drag=null}
  panel.addEventListener('dragover',e=>{
    const lane=e.target.closest('[data-lane]')
    if(!drag||!lane)return
    e.preventDefault()
    panel.querySelectorAll('.lane').forEach(el=>el.classList.toggle('over',el===lane))
  })
  panel.addEventListener('dragend',clear)
  panel.addEventListener('drop',e=>{
    if(!drag)return
    e.preventDefault()
    const target=e.target.closest('[data-lane]')?.dataset.lane
    if(target)move(drag,target).catch(report)
    clear()
  })
  function forget(id){
    for(const key of drafts.keys())if(key.startsWith(id+'-'))drafts.delete(key)
    if(id===chosenRoom){++seq;++logSeq;model=null;chosenRoom=null;comments=indexComments();history=indexHistory()}
  }
  return {load,forget,actions:{
    jumpLog:()=>$('.task-log')?.scrollIntoView({block:'start'}),
    openTask:async id=>{
      if(currentID()){
        const f=$('#modal form')
        if([...f.querySelectorAll('[name]')].some(el=>el.value!==(el.tagName==='SELECT'?[...el.options].find(o=>o.defaultSelected)?.value||el.options[0]?.value:el.defaultValue))&&!confirm('Descartar os campos não salvos e abrir '+id+'?'))return
      }
      if(active()!=='board'){show();await load()}
      if(!model)throw Error('Quadro indisponível.')
      edit(id)
    },
    taskFilter:key=>{filterLog=key||'';logLimit=24;return drawLog()},
    taskMore:()=>{logLimit+=24;return drawLog()},
    taskPost:postComment,
    taskRelate:()=>{const other=$('#taskOther').value;if(!other)throw Error('Selecione outro cartão.');return saveLink(currentID(),[other],true)},
    taskAttach:()=>{const k=$('#taskFileChoice').value;if(!k)throw Error('Escolha um arquivo do Drive.');return saveLink(currentID(),['drive:'+k],true)},
    taskUnlink:ref=>saveLink(currentID(),[ref],false),
    taskBrowse:()=>$('#taskUpload').click(),
    taskAdd:status=>edit(null,status||statuses[0]),
    taskCite:id=>{
      const c=model.cards.find(c=>c.id===id)
      if(c)compose((c.owner&&c.owner!=='Você'?'@'+c.owner+' ':'')+'**'+c.id+'** · '+c.name+' — ')
    },
    draftBoard:()=>{const value=$('#boardPrompt').value;close();compose('@todos '+value)},
    taskEdit:id=>edit(id),taskNext:id=>{const c=model.cards.find(c=>c.id===id);return move(c,statuses[statuses.indexOf(c.status)+1])},
    boardStart:async()=>{const show=document.querySelector('#modal').open;await save(null,null,true);if(show)guide();else toast('Quadro compartilhado criado')},
    boardInvite:guide,copyBoard:async()=>{await copy($('#boardPrompt').value);close();toast('Orientação copiada')}
  }}
}
