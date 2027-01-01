export function installCleanup({$,room,state,h,bytes,modal,call,close,refresh,toast,date}){
  const total=list=>list.reduce((sum,f)=>sum+f.tamanho,0)
  const count=n=>n+(n===1?' arquivo':' arquivos')
  const name=f=>h([f.pasta,f.nome].filter(Boolean).join('/'))
  const links=ids=>ids.length?`<small class="cleanup-links">Kanban · ${h(ids.join(', '))}</small>`:''
  const allowed=()=>state()?.permiteExcluirItens===true
  async function review(tipo,ids){
    if(!allowed())return
    const sala=room(),dialog=$('#modal'),prior=dialog.open?dialog.firstElementChild:null
    const plan=await call('preparar_limpeza',{tipo,ids},sala)
    if(sala!==room()||prior!==(dialog.open?dialog.firstElementChild:null))return
    let title,body,confirm
    if(tipo==='arquivo'){
      title=ids.length===1?'Excluir arquivo?':'Excluir arquivos?'
      confirm='Excluir '+count(ids.length)
      body=`<h3>${count(ids.length)} · ${bytes(plan.tamanho)}</h3>
        <div class="cleanup-list">${plan.arquivos.map(f=>`<div><span>${name(f)}${links(f.cartoes)}</span><small>${bytes(f.tamanho)}</small></div>`).join('')}</div>
        <p>Os arquivos serão excluídos do Drive e dos anexos do chat${plan.afetados.length?' e desvinculados de '+plan.afetados.length+(plan.afetados.length===1?' cartão':' cartões'):''}. O texto das mensagens, os cartões e as pastas permanecem.</p>`
    }else if(tipo==='documento'){
      title='Excluir documento?'
      confirm='Excluir documento'
      body=`<p><b>${h(plan.nome)}</b></p><p>Isso exclui o documento e todo o histórico (${plan.versao} ${plan.versao===1?'versão':'versões'}).</p>`
    }else{
      title='Excluir cartão?'
      confirm='Excluir cartão'
      body=`<p><b>${h(ids[0])} · ${h(plan.nome)}</b></p>
        <p>O cartão sairá do quadro, com sua atividade e seus vínculos. Os arquivos do Drive e as mensagens do chat permanecem.${sala.startsWith('CF-')?'':' As versões anteriores do quadro serão preservadas.'}</p>
        ${plan.afetados.length?'<p>Os cartões '+h(plan.afetados.join(', '))+' perderão o vínculo com este cartão.</p>':''}
        ${plan.bloqueia.length?'<p>Deixará de ser pré-requisito de '+h(plan.bloqueia.join(', '))+'.</p>':''}`
    }
    // Keep the original form and listeners intact if the manager backs out.
    let completed=false
    if(prior){
      const {className,onsubmit,onchange,scrollTop}=dialog
      prior.remove()
      dialog.addEventListener('close',()=>{
        if((completed&&!(tipo==='arquivo'&&className==='task-dialog'))||dialog.open||room()!==sala)return
        dialog.replaceChildren(prior)
        Object.assign(dialog,{className,onsubmit,onchange})
        dialog.showModal()
        dialog.scrollTop=scrollTop
      },{once:true})
    }
    modal(title,body+`<div class="warning">Exclusão definitiva para todos da sala <b>${h(state().sala.nome)}</b>.</div>`+
      (ids.length>1?'<label class="cleanup-check"><input type="checkbox" required> Conferi a seleção e quero excluir os arquivos</label>':''),async()=>{
      if(sala!==room())throw Error('A sala mudou. Confira os itens novamente.')
      completed=true
      try{await call('excluir_itens',{tipo,ids,token:plan.token,confirmacao:true},sala)}
      catch(e){completed=false;throw e}
      if(sala!==room())return
      close()
      toast(tipo==='arquivo'?count(ids.length)+(ids.length===1?' excluído':' excluídos')+' · '+bytes(plan.tamanho):tipo==='cartao'?'Cartão excluído':'Documento excluído')
      await refresh()
    },confirm,'confirm-cleanup')
    $('#modal [data-do=close]').focus()
  }
  async function cleanDrive(){
    const sala=room()
    const refs=await call('vinculos_drive',{},sala)
    if(sala!==room())return
    const linked=new Map()
    for(const r of refs){
      if(!linked.has(r.arquivo))linked.set(r.arquivo,[])
      linked.get(r.arquivo).push(r.cartao)
    }
    const files=[...state().arquivos].sort((a,b)=>b.tamanho-a.tamanho)
    modal('Limpar Drive',`<p>Todas as pastas · ${count(files.length)} · ${bytes(total(files))}. Os maiores arquivos aparecem primeiro.</p>
      <div class="cleanup-filters"><label>Data de envio<select id="cleanupAge"><option value="0">Qualquer data</option>${[7,30,90,180].map(n=>`<option value="${n}">Há mais de ${n} dias</option>`).join('')}</select></label>
      <label>Tamanho mínimo<select id="cleanupSize"><option value="0">Qualquer tamanho</option>${[1,5,10,20].map(n=>`<option value="${n}">${n} MB</option>`).join('')}</select></label></div>
      <label class="cleanup-check"><input type="checkbox" id="cleanupFree" checked> Ocultar anexos vinculados ao Kanban</label>
      <label class="cleanup-check"><input type="checkbox" id="cleanupAll"><span id="cleanupAllText"></span></label>
      <div id="cleanupFiles" class="cleanup-list"></div>
      <b id="cleanupTotal" aria-live="polite"></b>`,()=>review('arquivo',[...chosen]),'Revisar seleção','drive-cleanup')
    const chosen=new Set(),all=$('#cleanupAll'),list=$('#cleanupFiles'),submit=$('#modal [type=submit]')
    function show(){
      chosen.clear()
      const limit=Date.now()-Number($('#cleanupAge').value)*86400000
      const visible=files.filter(f=>(!Number($('#cleanupAge').value)||f.data<limit)&&f.tamanho>=Number($('#cleanupSize').value)*1048576&&(!$('#cleanupFree').checked||!linked.has(f.id)))
      $('#cleanupAllText').textContent=visible.length>500?'Selecionar os 500 maiores de '+visible.length:'Selecionar todos ('+visible.length+')'
      list.innerHTML=visible.map(f=>`<label class="cleanup-check"><input type="checkbox" value="${h(f.id)}"><span>${name(f)}<small>${h(f.autor)} · ${date(f.data)}</small>${links(linked.get(f.id)||[])}</span><b>${bytes(f.tamanho)}</b></label>`).join('')||'<p>Nenhum arquivo com esses filtros.</p>'
      const inputs=[...list.querySelectorAll('input')]
      function sync(){
        for(const input of inputs){input.checked=chosen.has(input.value);input.disabled=!input.checked&&chosen.size>=500}
        all.disabled=!visible.length
        all.checked=!!chosen.size&&chosen.size===Math.min(500,visible.length)
        all.indeterminate=!!chosen.size&&!all.checked
        submit.disabled=!chosen.size
        $('#cleanupTotal').textContent='Seleção · '+count(chosen.size)+' · '+bytes(total(visible.filter(f=>chosen.has(f.id))))
      }
      all.onchange=()=>{chosen.clear();if(all.checked)for(const f of visible.slice(0,500))chosen.add(f.id);sync()}
      list.onchange=({target:t})=>{if(t.checked)chosen.add(t.value);else chosen.delete(t.value);sync()}
      sync()
    }
    for(const sel of ['#cleanupAge','#cleanupSize','#cleanupFree'])$(sel).onchange=show
    show()
  }
  return {review,actions:{cleanDrive,deleteFile:id=>review('arquivo',[id]),deleteDoc:id=>review('documento',[id]),deleteCard:id=>review('cartao',[id])}}
}
