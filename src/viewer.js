import DOMPurify from 'dompurify'
import {mediaType,showMedia} from './media.js'

export function kind(name=''){
  const ext=name.toLowerCase().split('.').pop()
  const media=mediaType(ext)
  if(media)return media.split('/')[0]
  if(/^(jpe?g|jfif|png|gif|webp|avif|bmp|ico)$/.test(ext))return 'image'
  if(ext==='pdf')return 'pdf'
  if(/^(htm|html|xhtml)$/.test(ext))return 'html'
  if(/^(md|markdown|mdown|mdx)$/.test(ext))return 'md'
  if(/^(csv|tsv)$/.test(ext))return 'csv'
  if(/^(txt|log|jsonl?|xml|yaml|yml|ini|toml|cfg|conf|properties|srt|vtt|diff|patch|sql|lua|js|jsx|mjs|cjs|ts|tsx|vue|svelte|css|sass|scss|less|cs|py|go|rs|c|cc|cpp|hpp|h|java|kt|rb|swift|sh|cmd|ps1|bat|r|php|svg|shader|hlsl|uxml|uss|rst|tex|graphql|gitignore|env|readme|license|dockerfile)$/.test(ext))return 'text'
  return 'unknown'
}
const fileIcon={image:'FileImage',pdf:'FileText',md:'FileText',html:'FileCode2',csv:'FileSpreadsheet',text:'FileType',unknown:'File',audio:'AudioLines',video:'FileVideo'}
const canvas=(w,h)=>{
  const c=document.createElement('canvas')
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h))
  return c
}
const rawLimit=1024*1024
async function decode(blob){
  const bytes=new Uint8Array(await blob.slice(0,rawLimit).arrayBuffer())
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes)
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(bytes)
  if(bytes.slice(0,4096).includes(0))throw Error('Formato binário sem prévia.')
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:blob.size>rawLimit})}
  catch{return new TextDecoder('windows-1252').decode(bytes)}
}
function previewHtml(source){
  // Parse in an inert template before removing active elements. The second
  // boundary is an opaque-origin sandbox with no network, script or navigation.
  const root=document.createElement('template')
  root.innerHTML=source
  const safe=DOMPurify.sanitize(root.innerHTML,{
    ALLOWED_TAGS:'div article aside main section header footer nav figure figcaption span p h1 h2 h3 h4 h5 h6 hr br formattable b strong i em u sup sub small bdi bdo ins del s mark abbr address time blockquote pre code kbd samp ul ol li dd dl dt table thead tbody tfoot th tr td colgroup col caption details summary style'.split(' '),
    ALLOWED_ATTR:'class id style dir lang colspan rowspan open align width height start'.split(' '),
    ALLOW_DATA_ATTR:false,FORCE_BODY:true
  })
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
    <style>body{font:16px/1.55 system-ui;color:#252535;margin:24px;overflow-wrap:anywhere}pre{white-space:pre-wrap}table{border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px 10px}</style></head><body>${safe}</body></html>`
}
function csv(source,tab,h){
  const first=source.split(/\r?\n/,1)[0].replace(/"[^"]*"/g,'')
  const delim=tab?'\t': [',',';','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0]
  let q=false,cell='',row=[],rows=[],limited=false
  for(let i=0;i<=source.length;i++){
    const c=source[i]
    if(c==='"'){
      if(q&&source[i+1]==='"'){cell+='"';i++}
      else q=!q
    }else if(!c||(!q&&(c===delim||c==='\n'||c==='\r'))){
      if(row.length<80)row.push(cell)
      else limited=true
      cell=''
      if(c!==delim){
        if(c==='\r'&&source[i+1]==='\n')i++
        if(row.length>1||row[0])rows.push(row)
        row=[]
        if(rows.length===500){limited=i<source.length-1||limited;break}
      }
    }else cell+=c
  }
  return (limited?'<p class="clip-hint">Amostra de até 500 linhas e 80 colunas. Baixe para ver todos os dados.</p>':'')+'<table><tbody>'+rows.map((r,i)=>{
    const tag=i?'td':'th'
    return '<tr>'+r.map(v=>'<'+tag+'>'+h(v)+'</'+tag+'>').join('')+'</tr>'
  }).join('')+'</tbody></table>'
}
async function pdfTask(blob){
  const pdf=await import('pdfjs-dist/build/pdf.mjs')
  pdf.GlobalWorkerOptions.workerSrc='/app.js?worker=pdf'
  return pdf.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,useWasm:false,
    disableWorkerRendering:true,enableXfa:false,useWorkerFetch:false,enableWebGPU:false,verbosity:0,maxImageSize:32*1024*1024})
}
async function pdfPage(doc,num,width,thumb=false){
  const p=await doc.getPage(num)
  const v=p.getViewport({scale:1})
  const scale=Math.min(width/v.width,Math.sqrt((thumb?180000:12000000)/(v.width*v.height)),7200/Math.max(v.width,v.height))
  const viewport=p.getViewport({scale})
  const c=canvas(viewport.width,viewport.height)
  await p.render({canvas:c,canvasContext:c.getContext('2d'),viewport,annotationMode:0}).promise
  p.cleanup()
  return c
}
async function imageCanvas(blob,thumb=false){
  const bitmap=await createImageBitmap(blob)
  try{
    const w=bitmap.width,h=bitmap.height
    const k=thumb?Math.min(1,540/w,320/h):Math.min(1,8192/Math.max(w,h),Math.sqrt(20000000/(w*h)))
    const c=canvas(w*k,h*k)
    c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height)
    return c
  }finally{bitmap.close()}
}

export function makeViewer({$,h,icon,btn,buttonIcon,box,bytes,md,room,state,download,report}){
  const thumbs=new Map(),tasks=new Map(),queue=new Set()
  let busy=0,viewerId=0
  const dlg=document.createElement('dialog')
  dlg.id='fileViewer'
  dlg.setAttribute('aria-label','Visualizar arquivo')
  document.body.append(dlg)
  const getFile=id=>state()?.arquivos.find(f=>f.id===id)
  async function fetchFile(id,sala=room(),signal){
    const r=await fetch('/download?'+new URLSearchParams({sala,id}),{method:'POST',headers:{'x-roda-ui':'1'},signal})
    if(!r.ok)throw Error((await r.json()).erro)
    return r.blob()
  }
  function thumbnail(f){
    const k=kind(f.nome)
    if(k==='audio'||k==='video')return `<span class="thumb thumb-${k}" title="Abrir ${k==='audio'?'áudio':'vídeo'}">${icon(fileIcon[k],23)}${icon('CirclePlay',15)}</span>`
    return `<span class="thumb thumb-${k}" ${['image','pdf'].includes(k)?'data-thumb="'+h(f.id)+'"':''}>${box(fileIcon[k],({image:'blue',pdf:'red',md:'purple',csv:'mint'})[k]||'amber')}</span>`
  }
  async function makeThumb(f,sala){
    const blob=await fetchFile(f.id,sala)
    if(kind(f.nome)==='image')return imageCanvas(blob,true)
    const task=await pdfTask(blob)
    try{return await pdfPage(await task.promise,1,336,true)}finally{await task.destroy()}
  }
  async function paint(el){
    const f=getFile(el.dataset.thumb)
    if(!f||!el.isConnected)return
    const sala=room(),key=sala+'_'+f.id
    if(!thumbs.has(key)&&!tasks.has(key)){
      tasks.set(key,makeThumb(f,sala).then(c=>{
        if(tasks.has(key))thumbs.set(key,c)
        if(thumbs.size>42)thumbs.delete(thumbs.keys().next().value)
        return c
      }).finally(()=>tasks.delete(key)))
    }
    const src=thumbs.get(key)||await tasks.get(key)
    if(!el.isConnected||sala!==room())return
    const c=canvas(src.width,src.height)
    c.getContext('2d').drawImage(src,0,0)
    el.replaceChildren(c)
  }
  function run(){
    while(busy<2&&queue.size){
      const el=queue.values().next().value
      queue.delete(el)
      if(!el.isConnected||!el.getClientRects().length)continue
      busy++
      paint(el).catch(()=>{el.title='Clique para abrir o arquivo'}).finally(()=>{busy--;run()})
    }
  }
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries){
      if(e.isIntersecting){observer.unobserve(e.target);queue.add(e.target)}
      else queue.delete(e.target)
    }
    run()
  },{rootMargin:'220px 0px'})
  function watch(){
    observer.disconnect()
    queue.clear()
    for(const el of document.querySelectorAll('[data-thumb]'))if(!el.querySelector('canvas'))observer.observe(el)
  }
  function attachment(f){
    const k=kind(f.nome)
    const label=k==='audio'?'Áudio':k==='video'?'Vídeo':'Drive'
    return `<div class="file-card kind-${kind(f.nome)}">
      <button class="attachment file-open" data-do="viewFile" data-key="${h(f.id)}" title="Visualizar ${h(f.nome)}">
       ${thumbnail(f)}<span class="file-details"><b>${h(f.nome)}</b><small>${bytes(f.tamanho)} · ${label}</small></span>
      </button>${buttonIcon('download','Download','Baixar '+f.nome,f.id)}${state().permiteExcluirItens?buttonIcon('deleteFile','Trash2','Excluir arquivo do Drive',f.id):''}</div>`
  }
  const control=(act,ic,title)=>`<button type="button" class="icon" data-control="${act}" title="${title}" aria-label="${title}">${icon(ic)}</button>`
  let release=()=>{}
  dlg.addEventListener('close',()=>{if(!dlg.open){release();dlg.innerHTML=''}})
  async function open(id){
    const f=getFile(id)
    if(!f)throw Error('Este arquivo não está disponível nesta sala.')
    dlg.dataset.file=id
    release()
    let k=kind(f.nome),zoom=1,page=1,pdf,task,pic,src,raw=false,renderId=0
    const token=++viewerId,controller=new AbortController(),sala=room()
    const valid=()=>token===viewerId&&dlg.open&&room()===sala&&!controller.signal.aborted
    release=()=>{controller.abort();task?.destroy().catch(()=>{});pic=null;pdf=null;dlg.onclick=null;dlg.onkeydown=null}
    dlg.className=(k==='audio'||k==='video')?'player-dialog player-'+k:''
    dlg.innerHTML=`<div class="viewer-top">${box(fileIcon[k])}<div class="spacer"><b>${h(f.nome)}</b><small>${bytes(f.tamanho)} · ${h(f.autor)}</small></div>
      <button type="button" class="btn" data-control="download" title="Baixar arquivo">${icon('Download')}<span>Baixar</span></button>
      ${control('close','X','Fechar visualização')}</div>
      <div class="viewer-toolbar" hidden>
        <span id="pdfNav" hidden>${control('prev','ChevronLeft','Página anterior')}<span id="pageLabel"></span>${control('next','ChevronRight','Próxima página')}</span>
        <span id="rawMode" hidden><button class="btn ghost" data-control="source">Ver código</button></span>
        <span class="spacer"></span><span id="scaleNav">${control('minus','ZoomOut','Diminuir')}<b id="zoomLabel"></b>${control('plus','ZoomIn','Ampliar')}${control('fit','Maximize','Ajustar à tela')}</span>
      </div>
      <div id="fileStage" tabindex="0"><div class="blank">Preparando visualização…</div></div>`
    const stage=$('#fileStage'), toolbar=dlg.querySelector('.viewer-toolbar')
    const button=name=>dlg.querySelector('[data-control="'+name+'"]')
    const error=msg=>{
      if(!valid())return
      toolbar.hidden=true
      stage.className=''
      stage.innerHTML='<div class="blank">'+icon('File',32)+'<b>'+h(msg)+'</b><p>O arquivo original continua disponível para baixar.</p></div>'
    }
    function fitImage(){
      const w=stage.clientWidth-40,hh=stage.clientHeight-40
      const scale=Math.min(1,w/pic.width,hh/pic.height)
      pic.style.width=Math.max(8,Math.round(pic.width*scale*zoom))+'px'
      pic.style.cursor=zoom>=2?'zoom-out':'zoom-in'
    }
    async function draw(){
      if(!valid())return
      const run=++renderId
      toolbar.hidden=false
      $('#pdfNav').hidden=!pdf
      $('#rawMode').hidden=!['html','md','csv'].includes(k)
      $('#scaleNav').hidden=k==='html'&&!raw
      $('#zoomLabel').textContent=Math.round(zoom*100)+'%'
      button('source').textContent=raw?'Ver prévia':k==='html'?'Ver código':'Ver texto'
      button('minus').disabled=zoom<=.5
      button('plus').disabled=zoom>=4
      stage.className='view-'+(raw?'text':k)
      if(pdf){
        $('#pageLabel').textContent=page+' / '+pdf.numPages
        button('prev').disabled=page===1
        button('next').disabled=page===pdf.numPages
        const width=Math.max(100,Math.min(1000,stage.clientWidth-44)*zoom)
        const c=await pdfPage(pdf,page,width*Math.min(2,window.devicePixelRatio||1))
        if(!valid()||run!==renderId)return
        c.style.width=width+'px'
        stage.replaceChildren(c)
      }else if(pic){
        fitImage()
        if(pic.parentNode!==stage)stage.replaceChildren(pic)
      }else {
        const limit=(k==='md'||k==='html')&&!raw?240000:rawLimit
        const hint=(src.length>limit||f.tamanho>rawLimit)?'<p class="clip-hint">Prévia parcial. Baixe o arquivo para ler o conteúdo completo.</p>':''
        const str=src.slice(0,limit)
        if(k==='html'&&!raw){
          stage.innerHTML=hint
          const frame=document.createElement('iframe')
          frame.title='HTML estático'
          frame.setAttribute('sandbox','')
          frame.referrerPolicy='no-referrer'
          frame.srcdoc=previewHtml(str)
          stage.append(frame)
        }else{
          const content=raw||k==='text'?'<pre>'+h(str)+'</pre>':k==='csv'?csv(str,/\.tsv$/i.test(f.nome),h):md(str)
          stage.innerHTML=hint+'<div class="file-content '+(k==='md'&&!raw?'markdown':'')+'">'+content+'</div>'
          stage.querySelector('.file-content').style.fontSize=(zoom*15)+'px'
        }
      }
    }
    function rescale(n){
      const x=(stage.scrollLeft+stage.clientWidth/2)/stage.scrollWidth,y=(stage.scrollTop+stage.clientHeight/2)/stage.scrollHeight
      zoom=Math.max(.5,Math.min(4,n))
      draw().then(()=>{
        if(valid()){stage.scrollLeft=stage.scrollWidth*x-stage.clientWidth/2;stage.scrollTop=stage.scrollHeight*y-stage.clientHeight/2}
      }).catch(()=>error('Não foi possível ajustar a visualização.'))
    }
    dlg.onclick=e=>{
      const action=e.target.closest('[data-control]')?.dataset.control
      if(e.target===dlg||action==='close'){dlg.close();return}
      if(action==='download'){download(id).catch(e=>error(e.message));return}
      if(e.target===pic){rescale(zoom>=2?1:zoom*2);return}
      if(action==='source'){raw=!raw;zoom=1}
      else if(action==='prev'||action==='next')page+=action==='prev'?-1:1
      else if(action==='fit'||action==='plus'||action==='minus'){rescale(action==='fit'?1:zoom+(action==='plus'?.25:-.25));return}
      else return
      stage.scrollTop=0
      draw().catch(()=>error('Não foi possível exibir esta página.'))
    }
    dlg.onkeydown=e=>{
      if(pdf&&e.key==='ArrowRight')button('next').click()
      if(pdf&&e.key==='ArrowLeft')button('prev').click()
      if(!toolbar.hidden&&!$('#scaleNav').hidden&&['+','=','-','0'].includes(e.key)&&!e.ctrlKey)button(e.key==='0'?'fit':e.key==='-'?'minus':'plus').click()
    }
    dlg.showModal()
    button('close').focus()
    try{
      if(k==='unknown'&&f.tamanho>rawLimit)return error('Formato sem prévia disponível.')
      const blob=await fetchFile(id,sala,controller.signal)
      if(!valid())return
      if(k==='audio'||k==='video'){
        if(!blob.size)return error('O arquivo está vazio.')
        try{await showMedia({stage,file:f,blob,signal:controller.signal,icon,h,valid,fail:error})}
        catch(e){error(e.name==='Error'?e.message:'Não foi possível iniciar a reprodução local. Confira as permissões deste site.')}
        return
      }
      if(k==='pdf'){
        task=await pdfTask(blob)
        if(!valid()){await task.destroy();return}
        pdf=await task.promise
      }else if(k==='image')pic=await imageCanvas(blob)
      else{
        if(k==='unknown')k='text'
        src=await decode(blob)
      }
      await draw()
    }catch(e){
      if(valid())error(e.name==='PasswordException'?'PDF protegido por senha.':'Não foi possível visualizar este arquivo.')
    }
  }
  function forget(id){
    for(const map of [thumbs,tasks])for(const key of map.keys())if(key.startsWith(id+'_'))map.delete(key)
    if(id===room()){
      observer.disconnect();queue.clear()
      if(dlg.open&&!getFile(dlg.dataset.file))dlg.close()
    }
  }
  return {watch,open,thumbnail,attachment,fetchFile,forget}
}
