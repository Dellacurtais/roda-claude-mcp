export function installDrive({$,room,state,h,btn,buttonIcon,icon,box,bytes,date,viewer,modal,call,close,refresh,toast,cleanup}){
  let path='',query='',current='',selected=new Set()
  const folder=()=>current===room()?path:''
  const enabled=()=>Array.isArray(state().pastas)
  const folders=()=>state().pastas||[]
  const pathName=p=>p||'Raiz'
  const child=name=>[path,name].filter(Boolean).join('/')
  const apply=async(acao,args)=>{
    const id=room()
    const result=await call('drive',{acao,...args},id)
    close()
    if(room()!==id)return
    selected.clear()
    if(result.novas){path=result.pasta;query=''}
    if(result.excluir)path=path.split('/').slice(0,-1).join('/')
    await refresh()
    if(result.ids)toast('Arquivos movidos para '+pathName(result.pasta))
  }
  function render(){
    if(current!==room()){current=room();path='';query='';selected.clear()}
    if(path&&!folders().includes(path))path=''
    const files=state().arquivos
    $('#drive').innerHTML=`<div class="inner">
      <div class="heading"><div><h2>Drive da sala</h2><p>${files.length} ${files.length===1?'arquivo':'arquivos'} · ${bytes(files.reduce((n,f)=>n+f.tamanho,0))}</p></div>
        <div class="drive-actions">${state().permiteExcluirItens&&files.length?btn('cleanDrive','Trash2','Limpar Drive'):''}${enabled()?btn('newFolder','FolderPlus','Nova pasta'):''}${btn('upload','Upload','Enviar arquivos','btn main')}</div></div>
      <div class="drive-tools"><nav aria-label="Caminho do Drive">${btn('folder','HardDrive','Raiz','crumb')}
        ${path?path.split('/').map((part,i,parts)=>icon('ChevronRight',14)+btn('folder','',h(part),'crumb',parts.slice(0,i+1).join('/'))).join(''):''}</nav>
      <label>${icon('Search',16)}<input type="search" id="driveFind" value="${h(query)}" aria-label="Buscar em todo o Drive" placeholder="Buscar arquivo ou autor"></label></div>
      <button class="drop" data-do="upload">${box('FolderOpen','amber')}<span><b>Arraste os arquivos para cá</b><small>${h(pathName(path))} · Até 50 MB por arquivo</small></span></button>
      <div id="driveResults"></div></div>`
    $('#driveFind').oninput=e=>{query=e.target.value;selected.clear();results()}
    results()
  }
  function results(){
    const files=state().arquivos,q=query.trim().toLowerCase()
    const sub=folders().filter(p=>q?p.toLowerCase().includes(q):p.split('/').slice(0,-1).join('/')===path)
    const shown=files.filter(f=>q?[f.nome,f.autor,f.pasta].some(x=>x?.toLowerCase().includes(q)):(f.pasta||'')===path)
    const parent=state().sala.gerenciar!==false
    const editable=f=>enabled()&&(parent||f.autor===state().eu?.autor)
    const choices=shown.filter(editable)
    $('#driveResults').innerHTML=`<div class="drive-summary">${choices.length?'<input type="checkbox" id="pickAll" aria-label="Selecionar arquivos visíveis">':''}
      <span class="spacer">${q?'Em todo o Drive · ':''}${shown.length} ${shown.length===1?'arquivo':'arquivos'}</span>
      <button id="moveSelected" data-do="moveFiles" class="btn" hidden></button>
      <button id="cleanSelected" data-do="cleanSelected" class="btn" hidden></button></div>
      <div class="items">${sub.map(p=>{
        const count=files.filter(f=>f.pasta===p||f.pasta?.startsWith(p+'/')).length
        const empty=!count&&!folders().some(x=>x.startsWith(p+'/'))
        return `<div class="row"><button class="entry" data-do="folder" data-key="${h(p)}">${box('Folder','amber')}<span class="spacer"><b>${h(q?p:p.split('/').at(-1))}</b><small>${count} ${count===1?'arquivo':'arquivos'}</small></span>${icon('ChevronRight',17)}</button>${parent&&empty?buttonIcon('delFolder','Trash2','Excluir pasta vazia',p):''}</div>`
      }).join('')}${shown.map(f=>`<div class="row">
        ${editable(f)?`<input type="checkbox" class="pick-file" aria-label="Selecionar ${h(f.nome)}" value="${h(f.id)}">`:''}
        <button class="entry drive-file" data-do="viewFile" data-key="${h(f.id)}" title="Visualizar ${h(f.nome)}">${viewer.thumbnail(f)}<span class="spacer"><b>${h(f.nome)}</b><small>${q?h(pathName(f.pasta))+' · ':''}${h(f.autor)} · ${date(f.data)} · ${bytes(f.tamanho)}</small></span></button>
        ${editable(f)?buttonIcon('moveFiles','FolderInput','Mover para pasta',f.id):''}
        ${buttonIcon('viewFile','Eye','Visualizar',f.id)}${buttonIcon('fileInfo','Info','Detalhes',f.id)}${buttonIcon('download','Download','Baixar',f.id)}${state().permiteExcluirItens?buttonIcon('deleteFile','Trash2','Excluir arquivo',f.id):''}</div>`).join('')}</div>
        ${sub.length||shown.length?'':'<p class="muted">'+(q?'Nenhum resultado.':'Nenhum arquivo aqui ainda.')+'</p>'}`
    const all=$('#pickAll'),move=$('#moveSelected')
    const inputs=[...$('#driveResults').querySelectorAll('.pick-file')]
    const update=()=>{
      move.hidden=!selected.size
      move.innerHTML=icon('FolderInput',16)+'Mover ('+selected.size+')'
      const clean=$('#cleanSelected')
      clean.hidden=!selected.size||!state().permiteExcluirItens
      clean.innerHTML=icon('Trash2',16)+'Excluir · '+bytes(choices.reduce((n,f)=>n+(selected.has(f.id)?f.tamanho:0),0))
      if(all){all.checked=selected.size===inputs.length;all.indeterminate=!!selected.size&&!all.checked}
      for(const input of inputs)input.checked=selected.has(input.value)
    }
    if(all)all.onchange=()=>{
      if(all.checked&&choices.length>500)toast('Selecione até 500 arquivos por vez.',true)
      selected=new Set(all.checked?choices.slice(0,500).map(f=>f.id):[])
      update()
    }
    for(const input of inputs)input.onchange=()=>{
      if(input.checked&&selected.size>=500)toast('Selecione até 500 arquivos por vez.',true)
      else if(input.checked)selected.add(input.value)
      else selected.delete(input.value)
      update()
    }
    selected=new Set(choices.filter(f=>selected.has(f.id)).map(f=>f.id))
    update()
    viewer.watch()
  }
  function newFolder(){
    modal('Nova pasta',`<p>Dentro de <b>${h(pathName(path))}</b></p><label>Nome da pasta<input name="nome" autofocus required maxlength="64" pattern="[^/]+" placeholder="Ex. Referências"></label>`,
      data=>apply('criar_pasta',{pasta:child(data.nome.trim())}),'Criar pasta')
  }
  function moveFiles(id){
    const ids=id?[id]:[...selected]
    const paths=['',...folders()].filter(p=>state().arquivos.some(f=>ids.includes(f.id)&&(f.pasta||'')!==p))
    modal('Mover para pasta',`<p>${ids.length===1?h(state().arquivos.find(f=>f.id===ids[0]).nome):ids.length+' arquivos'}</p>
      <label>Destino<select name="destino">${paths.map(p=>`<option value="${h(p)}">${h(pathName(p))}</option>`).join('')}<option value="/">+ Nova pasta na raiz</option></select></label>
      <label id="newDestination" hidden>Nome da nova pasta<input name="nome" maxlength="64" placeholder="Ex. Referências"></label>
      <p>Os links do chat e do Kanban continuam funcionando.</p>`,async data=>{
        let pasta=data.destino
        if(pasta==='/')pasta=(await call('drive',{acao:'criar_pasta',pasta:data.nome.trim()})).pasta
        return apply('mover',{ids,pasta})
      },'Mover')
    const change=()=>{
      const create=$('#modal select').value==='/'
      $('#newDestination').hidden=!create
      $('#newDestination input').required=create
    }
    $('#modal select').onchange=change
    change()
  }
  return {render,folder,actions:{newFolder,moveFiles,
    cleanSelected:()=>cleanup.review('arquivo',[...selected]),
    folder:p=>{path=p;query='';selected.clear();render();$('#drive').scrollTop=0},
    delFolder:p=>modal('Excluir pasta vazia?',`<p>Excluir <b>${h(p)}</b> do Drive desta sala?</p>`,()=>apply('excluir_pasta',{pasta:p}),'Excluir pasta')
  }}
}
