import {groups} from './pc-commands.js'

export function pcControls({modal,close,btn,h,icon,toast,room,hosted,mobilePanel}){
  const request=async payload=>{
    const r=await fetch('/pc',{method:'POST',headers:{'x-roda-ui':'1','content-type':'application/json'},body:JSON.stringify(payload)})
    const data=await r.json()
    if(!r.ok)throw Error(data.erro||'Atualize o servidor local do Roda e reabra a ponte.')
    return data
  }
  let current
  const time=ms=>new Date(ms).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})
  const show=async(_id,retry=0)=>{
    const selected=room()
    if(hosted||mobilePanel){
      modal('Ponte do PC',`<p>As permissões ficam no computador que contém o projeto. Abra a mesma sala no painel local do Roda e clique em <b>Ponte do PC</b>.</p>
      <p>Entre com o agente na sala antes de liberar o acesso. Ele pode consultar <code>help_command</code> e usar <code>exec_command</code> com a sessão atual.</p>
      <p class="fine">Painel no computador · <code>http://127.0.0.1:47321</code></p>`)
      return
    }
    if(!selected?.id)throw Error('Abra uma sala primeiro.')
    const data=await request({op:'estado',sala:selected.id})
    if(selected.id!==room()?.id)return
    current={...data,nome:selected.nome}
    const {agentes,acessos,pasta,aviso,conectado,ativos,historico}=data
    const all=agentes.concat(acessos.filter(g=>!agentes.some(a=>a.id===g.id)).map(g=>({...g,offline:true})))
    const rows=all.map(a=>{
      const g=acessos.find(g=>g.id===a.id)
      const source=[a.origem,a.login?'@'+a.login:null,a.offline?'Sessão indisponível':null].filter(Boolean).map(h).join(' · ')
      return `<div class="pc-member"><div><b>${h(a.autor)}</b><small>${source}</small>
        <small>${g?g.direitos.length+' permissões · até '+time(g.ate):'Sem acesso'}</small></div>
        ${!a.offline?btn('pcEdit','',g?'Editar':'Liberar','btn',a.id):''}
        ${g?btn('pcRemove','UserRoundMinus','','icon',a.id,'Revogar acesso de '+a.autor):''}</div>`
    }).join('')
    const count=ativos.reduce((v,r)=>v+r.total,0)
    modal('Ponte do PC',`<div class="pc-top">${icon('Monitor',21)}<div><b>${h(selected.nome)}</b><small>${h(selected.id)}</small></div>
      <span class="pc-state ${conectado?'online':''}">${conectado?'Conectado':acessos.length?'Reconectando':'Desligado'}</span>${btn('pcHome','RotateCw','','icon','','Atualizar')}</div>
      ${aviso?'<div class="warning">'+h(aviso)+'</div>':''}
      ${pasta?'<div class="pc-path"><b>Pasta desta sala</b><code>'+h(pasta)+'</code></div>':'<p>Escolha um agente para liberar uma pasta e definir o que ele pode fazer. Mensagens e menções no chat não executam comandos.</p>'}
      <div class="pc-list">${rows||'<p>O agente precisa entrar na sala pelo MCP para aparecer aqui.</p>'}</div>
      ${acessos.length?btn('pcRemove','','Revogar toda a sala','btn full'):''}
      ${historico.length?'<details><summary>Atividade recente nesta sala</summary>'+historico.map(v=>'<small class="pc-log">'+time(v.hora)+' · '+h(v.autor)+' · '+h(v.op)+' · '+h(v.resultado)+'</small>').join('')+'</details>':''}
      <p class="fine">O agente consulta <code>help_command</code> para ver o que pode executar. As permissões expiram e são encerradas ao reiniciar o servidor local.</p>
      ${count?btn('pcOff','ShieldCheck','Desligar a ponte em todas as salas ('+count+')','btn full'):''}`,null,'','pc-modal')
    if(!conectado&&acessos.length&&!aviso&&retry<3){
      const marker=document.querySelector('dialog.pc-modal .pc-state')
      setTimeout(()=>{
        if(marker?.isConnected&&selected.id===room()?.id)show(null,retry+1).catch(e=>toast(e.message))
      },1500)
    }
  }
  const edit=id=>{
    const {sala,agentes,pasta,acessos,nome}=current
    const a=agentes.find(a=>a.id===id),g=acessos.find(g=>g.id===id)
    if(!a)return
    modal('Acesso de '+a.autor,`<div class="pc-top">${icon('Monitor',21)}<div><b>${h(nome)}</b><small>${h(sala)} · ${h(a.origem)} ${a.login?'· @'+h(a.login):''}</small></div></div>
      <label>Pasta do projeto neste PC<input name="pasta" required maxlength="700" autocomplete="off" placeholder="Ex. D:\\Projetos\\MeuApp" value="${h(pasta)}" ${pasta?'readonly':''}></label>
      <div class="pc-grid">${groups.map(([k,label,desc])=>`<label><input type="checkbox" name="${k}" ${g?.direitos.includes(k)?'checked':''}><span><b>${label}</b><small>${desc}</small></span></label>`).join('')}</div>
      <label>Prazo a partir de agora<select name="horas"><option value="1">1 hora</option><option value="8">8 horas</option><option value="24">24 horas</option></select></label>
      <p class="fine">Escolha uma cópia de trabalho sem segredos. A criação e a edição gravam diretamente nessa pasta. Quem usa a mesma sessão também recebe essas permissões. Testes, build e prints usam Podman sem rede.</p>`,async data=>{
        const direitos=groups.filter(([key])=>data[key]==='on').map(([key])=>key)
        await request({op:'salvar',sala,id,versao:g?.versao,pasta:data.pasta.trim(),direitos,horas:Number(data.horas)})
        toast('Permissões salvas para '+a.autor)
        await show()
      },'Salvar permissões','pc-modal')
    const form=document.querySelector('dialog.pc-modal form')
    const sync=()=>{
      const needs=['editar','git','commit','teste','build','print'].some(key=>form.elements[key].checked)
      if(needs)form.elements.ler.checked=true
      if(form.elements.commit.checked)form.elements.git.checked=true
    }
    form.addEventListener('change',sync)
  }
  const remove=async id=>{
    const {sala,acessos}=current
    const g=acessos.find(g=>g.id===id)
    if(id&&!g)return
    await request({op:'remover',sala,id,versao:g?.versao})
    toast('Acesso revogado')
    await show()
  }
  return {pcHome:()=>show(),pcEdit:edit,pcRemove:remove,pcOff:async()=>{
    await request({op:'desligar',sala:current.sala})
    close()
    toast('Ponte desligada em todas as salas')
  }}
}
