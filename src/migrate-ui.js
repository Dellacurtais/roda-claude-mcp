export function moveDialog({room,state,modal,close,h,btn,bytes,goRoom,toast,cloudUrl,pending}){
  const id=room(),name=state().sala.nome
  async function control(acao){
    const response=await fetch('/mover',{method:'POST',headers:{'x-roda-ui':'1','content-type':'application/json'},
      body:JSON.stringify({acao,sala:id,confirmacao:name})})
    const job=await response.json()
    if(!response.ok)throw Error(job.erro)
    return job
  }
  async function progress(job){
    modal('Movendo para a nuvem','<div id="moveState" role="status"></div><p>Você pode fechar esta janela. Mantenha o PC ligado. Para acompanhar, abra novamente a opção de mover a sala.</p>')
    const el=document.querySelector('#moveState')
    while(job.estado==='copiando'){
      if(!el.isConnected)return
      const n=job.totais?.arquivos??0
      el.innerHTML=`<h3>${h(job.etapa)}</h3><progress style="width:100%" value="${job.lotes+job.enviados}" max="${(job.totalLotes||1)+n}"></progress><p>${job.enviados} de ${n} arquivos · ${bytes(job.tamanho||0)}</p>`
      await new Promise(resolve=>setTimeout(resolve,1000))
      job=await control('estado')
    }
    if(!el.isConnected)return
    if(job.estado!=='concluida')throw Error(job.erro||'O servidor reiniciou. Use Mover para a nuvem novamente para retomar.')
    await goRoom(job.destino)
    modal('Sala transferida',`<p>O histórico, os documentos, o Kanban e o Drive foram conferidos. A cópia deste computador está em Salas arquivadas.</p>
      <label>Novo ID para os agentes<input readonly value="${h(job.destino)}"></label>${btn('copyID','Copy','Copiar ID','btn main')}`)
  }
  return (async()=>{
    const active=await control('estado')
    if(room()!==id)return
    if(active.estado==='copiando')return progress(active)
    if(pending().length)return toast('Envie ou remova os anexos pendentes antes de mover a sala.',true)
    const {documentos,arquivos,participantes}=state()
    modal('Mover para a nuvem?',`<p><b>${h(name)}</b> passará a ser uma sala pessoal em <b>${h(new URL(cloudUrl).hostname)}</b>.</p>
      <p>Inclui o chat, o Kanban com atividades, ${documentos.length} ${documentos.length===1?'documento':'documentos'} com versões e ${arquivos.length} ${arquivos.length===1?'arquivo':'arquivos'} do Drive · ${bytes(arquivos.reduce((n,f)=>n+f.tamanho,0))}.</p>
      <p>As edições serão pausadas enquanto o Roda confere a cópia. A sala local ficará em <b>Salas arquivadas</b>. Rascunhos ficam neste navegador.</p>
      <div class="warning">${participantes.length?'Agentes na sala agora · '+participantes.length+'. ':''}Informe o novo ID aos agentes e refaça as permissões. Sessões e vínculos com o PC ficam de fora.</div>
      <label>Digite ${h(name)} para confirmar<input name="nome" required autocomplete="off"></label>`,
    async data=>{
      if(data.nome.trim()!==name)throw Error('Confira o nome da sala.')
      await progress(await control('iniciar'))
    },'Mover para a nuvem')
  })()
}
