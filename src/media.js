const types={
  wav:'audio/wav',wave:'audio/wav',mp3:'audio/mpeg',mp2:'audio/mpeg',m4a:'audio/mp4',m4b:'audio/mp4',
  aac:'audio/aac',flac:'audio/flac',ogg:'audio/ogg',oga:'audio/ogg',opus:'audio/ogg',weba:'audio/webm',
  aif:'audio/aiff',aiff:'audio/aiff',wma:'audio/x-ms-wma',amr:'audio/amr',caf:'audio/x-caf',
  mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',ogv:'video/ogg',mov:'video/quicktime',
  mkv:'video/x-matroska',avi:'video/x-msvideo',mpeg:'video/mpeg',mpg:'video/mpeg',
  '3gp':'video/3gpp',wmv:'video/x-ms-wmv',flv:'video/x-flv'
}
export const mediaType=ext=>Object.hasOwn(types,ext)?types[ext]:''
const workerPath='/app.js?worker=roda-media-v1'
const workerUrl=new URL(workerPath,location.origin).href
const time=s=>{
  const n=Math.max(0,Math.floor(s||0))
  return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n/60)%60).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
}
async function connect(signal){
  const sw=navigator.serviceWorker
  if(!sw||!isSecureContext)throw Error('Para reproduzir, abra o painel em 127.0.0.1 no Chrome ou Edge e permita os dados deste site.')
  const owned=()=>sw.controller?.scriptURL===workerUrl
  if(owned())return sw
  const current=await sw.getRegistration('/')
  const registered=current?.active||current?.installing||current?.waiting
  if(registered&&registered.scriptURL!==workerUrl)throw Error('Este endereço já tem outro serviço local de navegador. O download continua disponível.')
  if(signal.aborted)return
  await sw.register(workerPath,{scope:'/',updateViaCache:'none'})
  if(!owned()&&!signal.aborted){
    await new Promise((resolve,reject)=>{
      const finish=(problem=false)=>{
        clearTimeout(timeout)
        sw.removeEventListener('controllerchange',change)
        signal.removeEventListener('abort',cancel)
        if(problem)reject(Error('O player não iniciou. Recarregue a página e tente novamente.'))
        else resolve()
      }
      const change=()=>{if(owned())finish()}
      const cancel=()=>finish()
      const timeout=setTimeout(()=>finish(true),9000)
      sw.addEventListener('controllerchange',change)
      signal.addEventListener('abort',cancel,{once:true})
      change()
    })
  }
  return sw
}

// Peaks are derived from the opened file only. Playback never depends on
// extracting them. Longer media stay with the native browser decoder.
async function waveform(blob,player,canvas,signal){
  if(blob.size>26*1024*1024||player.duration>240||!Number.isFinite(player.duration))return
  const ctx=new OfflineAudioContext(1,1,12000)
  const decoded=await ctx.decodeAudioData(await blob.arrayBuffer())
  if(signal.aborted)return
  const channels=Array.from({length:Math.min(2,decoded.numberOfChannels)},(_,i)=>decoded.getChannelData(i))
  const bins=144,step=Math.max(1,Math.floor(decoded.length/bins)),peaks=[]
  for(let i=0;i<bins;i++){
    let peak=0
    for(const channel of channels)for(let j=i*step,end=Math.min(channel.length,(i+1)*step);j<end;j++)peak=Math.max(peak,Math.abs(channel[j]))
    peaks.push(peak)
  }
  const max=Math.max(.001,...peaks),g=canvas.getContext('2d')
  const draw=()=>{
    if(signal.aborted)return
    g.clearRect(0,0,canvas.width,canvas.height)
    const progress=player.currentTime/player.duration
    for(let i=0;i<bins;i++){
      g.fillStyle=i/bins<progress?'#6547e8':'#b9adee'
      const height=Math.max(5,Math.sqrt(peaks[i]/max)*140)
      g.beginPath()
      g.roundRect(2+i*9,(160-height)/2,5,height,2.5)
      g.fill()
    }
  }
  draw()
  canvas.hidden=false
  player.addEventListener('timeupdate',draw,{signal})
  canvas.addEventListener('click',e=>{
    const bounds=canvas.getBoundingClientRect()
    player.currentTime=Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width))*player.duration
  },{signal})
}

export async function showMedia({stage,file,blob,signal,icon,h,valid,fail}){
  const ext=file.nome.toLowerCase().split('.').pop(),mime=mediaType(ext),k=mime.split('/')[0]
  const isVideo=k==='video',description=isVideo?'Vídeo':'Áudio'
  const direct=document.querySelector('meta[name="roda-rede"]')?.content==='painel'
  const sw=direct?null:await connect(signal)
  if(!valid()||!direct&&!sw)return
  const key=direct?'':crypto.randomUUID(),clip=blob.slice(0,blob.size,mime)
  const local=direct?URL.createObjectURL(clip):null
  const onRequest=e=>{
    if(e.source?.scriptURL===workerUrl&&e.data?.op==='roda.media.v1'&&e.data.key===key&&e.ports[0]&&valid())e.ports[0].postMessage(clip)
  }
  sw?.addEventListener('message',onRequest,{signal})
  stage.className='view-media view-'+k
  stage.innerHTML=`<div class="media-block">
    ${isVideo?'':`<div class="audio-identity"><span>${icon('AudioLines',30)}</span><div><small>Áudio · ${h(ext.toUpperCase())}</small><h3>${h(file.nome)}</h3></div></div>
      <canvas class="sound-wave" hidden width="1296" height="160" aria-label="Forma de onda" title="Clique para avançar ou voltar"></canvas>`}
    <${k} controls playsinline preload="auto" aria-label="${description} · ${h(file.nome)}"></${k}>
    <div class="play-tools">
      <button class="icon" data-jump="-5" title="Voltar 5 segundos" aria-label="Voltar 5 segundos">${icon('RotateCcw',16)}<span>5s</span></button>
      <button class="icon" data-jump="5" title="Avançar 5 segundos" aria-label="Avançar 5 segundos"><span>5s</span>${icon('RotateCw',16)}</button>
      <span class="spacer"></span>
      <button type="button" class="loop-tool" aria-label="Repetir" title="Repetir" aria-pressed="false">${icon('Repeat',16)}<span>Repetir</span></button>
      <select aria-label="Velocidade de reprodução" title="Velocidade de reprodução">${[.5,.75,1,1.25,1.5,2].map(r=>`<option value="${r}" ${r===1?'selected':''}>${String(r).replace('.',',')}×</option>`).join('')}</select>
    </div>
  </div>`
  const player=stage.querySelector(k),loop=stage.querySelector('.loop-tool')
  const destroy=()=>{
    player.pause()
    player.removeAttribute('src')
    player.load()
    sw?.removeEventListener('message',onRequest)
    if(local)URL.revokeObjectURL(local)
  }
  signal.addEventListener('abort',destroy,{once:true})
  player.addEventListener('error',()=>{
    if(!valid())return
    const code=player.error?.code
    destroy()
    stage.className=''
    fail(code===2?'Falha ao carregar a mídia. Abra o arquivo novamente.':'Seu navegador não conseguiu reproduzir este formato ou codec.')
  },{signal,once:true})
  player.addEventListener('loadedmetadata',()=>{
    if(!valid())return
    if(!isVideo)waveform(clip,player,stage.querySelector('.sound-wave'),signal).catch(()=>{})
    if(Number.isFinite(player.duration))stage.querySelector('.play-tools .spacer').textContent=time(player.duration)
  },{signal,once:true})
  for(const el of stage.querySelectorAll('[data-jump]'))el.onclick=()=>{
    if(Number.isFinite(player.duration))player.currentTime=Math.max(0,Math.min(player.duration,player.currentTime+Number(el.dataset.jump)))
  }
  loop.onclick=()=>{player.loop=!player.loop;loop.setAttribute('aria-pressed',String(player.loop))}
  stage.querySelector('select').onchange=e=>{player.playbackRate=Number(e.target.value)}
  player.src=local||'/roda-local-media/'+key
}
