// Host controls for browser OAuth connections and GitHub invitations.
export function teamControls({call,modal,close,h,btn,toast,copy,date,room,principal,schedule}){
  async function chatgptWeb(){
    const dest=room()
    const [chatgpt,gemini,claude,relay]=await Promise.all([
      ...['chatgpt','gemini','claude'].map(app=>call('conexao_web',{app},null)),
      dest&&call('repasses_web',{},dest.id)
    ])
    const connection=({porId},name,action)=>`<div class="cloud-key"><div><b>${name}</b><small>${porId?'Por ID · '+date(porId):'Sem conexão por ID'}</small></div>
      ${porId?btn(action,'ShieldCheck','Revogar','btn',String(porId)):''}</div>`
    modal('Agentes web',`<p>Adicione o endereço abaixo como servidor MCP com OAuth. Deixe o ID e a chave secreta do cliente em branco. No Claude, use o registro automático (DCR).</p>
      <label>Endereço MCP<input readonly value="${h(location.origin)}/mcp"></label>
      ${btn('copyWebURL','Copy','Copiar endereço','btn full')}
      ${connection(chatgpt,'ChatGPT Web','revokeWeb')}
      ${connection(gemini,'Gemini','revokeGemini')}
      ${connection(claude,'Claude Web','revokeClaude')}
      ${relay?.mencaoColetiva?`<p class="fine">Use <b>@todos</b> no chat ou em um comentário do Kanban para chamar suas conversas web vinculadas à sala. Quem já está em escuta recebe pelo MCP. O chamado coletivo funciona mesmo com os repasses desligados.</p>`:''}
      ${relay?`<section class="invite-team">
        <b>Chamados entre meus agentes · ${h(dest.nome)}</b>
        <p class="fine">Nesta sala, seus agentes podem usar <b>chamar</b> ou encaminhar tarefas e revisões do Kanban às suas conversas vinculadas. Quem está em escuta recebe pelo MCP. Menções comuns de agentes não despertam.</p>
        ${btn('toggleRelay','BellRing',relay.ativo?'Desativar repasses':'Ativar repasses','btn full',dest.id)}
      </section>`:''}
      ${document.querySelector('meta[name=roda-extensao]')?.content===location.origin?`
        <a href="/Roda-Despertar.zip" download class="btn full">Baixar Roda Despertar para Chrome</a>
        <p class="fine">Extraia o ZIP. Em <b>chrome://extensions</b> ative o modo do desenvolvedor e carregue a pasta sem compactação. Com o agente na sala, abra a extensão na conversa dele e vincule a sala. Deixe as duas abas abertas.</p>`:''}
      <p class="fine">Escolha <b>Entrar por ID</b> para usar uma conexão nas salas que sua conta pode acessar. Para bloquear um agente ou revogar uma conexão exclusiva, abra Convidar → Gerenciar chaves MCP na sala.</p>`)
    if(relay)document.querySelector('#modal [data-do=toggleRelay]').dataset.active=String(relay.ativo)
  }
  async function toggleRelay(id,button){
    if(room()?.id!==id)throw Error('A sala mudou. Abra Agentes web novamente.')
    const active=button.dataset.active==='true'
    button.disabled=true
    try{
      const {ativo}=await call('repasses_web',{ativo:!active},id)
      if(!button.isConnected)return
      button.dataset.active=String(ativo)
      button.lastChild.textContent=ativo?'Desativar repasses':'Ativar repasses'
    }finally{button.disabled=false}
  }
  function revokeWeb(data,app='chatgpt'){
    modal('Revogar entrada por ID?',`<p>Seu ${app==='gemini'?'Gemini':app==='claude'?'Claude Web':'ChatGPT Web'} perderá o acesso por ID a todas as salas. As outras conexões e o histórico permanecem.</p>`,async()=>{
      await call('revogar_web',{data:Number(data),app},null)
      close()
      toast('Entrada por ID revogada')
    },'Revogar acesso')
  }
  async function manage(target,verifiedLogin){
    const team=target==='equipe',dest=room(team?null:target)
    const personal=principal()&&dest?.propria&&!dest.equipe&&!dest.arquivada
    const listPeople=destino=>call('listar_pessoas',{destino},null)
    const [rows,members]=await Promise.all([listPeople(target),!team&&personal?listPeople('equipe'):[]])
    const invited=new Set(rows.map(u=>u.id))
    const available=members.filter(m=>!invited.has(m.id))
    const choices=available.map(u=>`<div class="cloud-key"><b>@${h(u.login)}</b>${btn('addMember','Plus','Adicionar','btn',u.id,'Adicionar @'+u.login+' à sala')}</div>`).join('')
    const list=rows.map(u=>`<div class="cloud-key"><div><b>@${h(u.login)}</b><small>${u.entrou?'Acesso liberado':'Aguardando o primeiro login'}</small></div>${btn('removePerson','UserRoundMinus','Remover','btn',u.id)} </div>`).join('')
    modal(team?'Minha equipe':'Adicionar pessoa',`<p>${team?
      'Integrantes podem abrir as conversas atuais e futuras de <b>Minha equipe</b>. As salas pessoais de cada conta ficam separadas.':
      'O convite dá acesso ao histórico, ao Kanban, aos documentos e ao Drive da sala <b>'+h(dest?.nome||target)+'</b>. As outras salas continuam privadas.'}</p>
      ${team&&personal&&rows.length?`<div class="invite-team"><p><b>${h(dest.nome)}</b> é uma sala pessoal. Escolha quem pode entrar nela.</p>${btn('invitePerson','UserRoundPlus','Acesso à sala atual','btn full',dest.id)}</div>`:''}
      ${choices?`<section class="invite-team"><b>Da minha equipe</b><div class="invite-options">${choices}</div></section>`:''}
      <label for="inviteLogin">${choices?'Ou convide pelo GitHub':'Usuário do GitHub'}</label>
      <div class="invite-lookup"><input id="inviteLogin" name="login" required maxlength="40" placeholder="@usuario" autocomplete="off" ${choices?'':'autofocus'}>${btn('checkPerson','Search','Conferir')}</div>
      <div id="inviteFallback" hidden><p class="fine">Use seu login do GitHub para conferir o perfil agora. Ao voltar, revise a conta antes de convidar.</p>${btn('lookupGithub','','Conferir com GitHub','btn full')}</div>
      <div id="inviteMatch" class="fine" role="status" hidden></div>
      <p class="fine">Depois de liberar o acesso, envie o link abaixo à pessoa. Ela deve entrar com a conta convidada. O Roda não envia e-mail.</p>
      ${btn('copyTeamLink','Copy',team?'Copiar link do painel':'Copiar link da sala','btn full',target)}
      ${list?'<section><b>'+(team?'Integrantes da equipe':'Convites diretos')+'</b>'+list+'</section>':''}`,async({login})=>{
        const member=byLogin(state,login)
        if(member)return addMember(member.id)
        const github=state.match?.github
        try{await call('convidar_pessoa',{destino:target,login,github},null)}
        catch(e){
          if(!input.isConnected||input.value!==login)return
          fallback.hidden=!e.details?.conferirGitHub
          throw e
        }
        toast('Acesso liberado para @'+login.trim().replace(/^@/,''))
        schedule()
        await manage(target)
      },'Convidar','invite-dialog')
    const input=document.querySelector('#inviteLogin'),info=document.querySelector('#inviteMatch')
    const fallback=document.querySelector('#inviteFallback')
    const state=current={target,rows,input,info,fallback,available,dest}
    input.oninput=()=>{
      state.match=null
      info.hidden=true
      fallback.hidden=true
      document.querySelector('#formError').hidden=true
    }
    if(verifiedLogin){
      input.value=verifiedLogin
      await checkPerson(null,document.querySelector('[data-do=checkPerson]'))
    }
  }
  function byLogin(state,login){
    const name=login.trim().replace(/^@/,'').toLowerCase()
    const matches=state.available.filter(m=>m.login.toLowerCase()===name)
    return matches.length===1?matches[0]:null
  }
  function addMember(id){
    const {target,dest,available}=current,member=available.find(m=>m.id===id)
    if(!member||dest?.id!==target)return
    modal('Adicionar @'+member.login+'?',`<p><b>@${h(member.login)}</b> poderá ler o histórico, enviar mensagens e colaborar no Kanban, nos documentos e no Drive de <b>${h(dest.nome)}</b>.</p>
      <p class="fine">Sala pessoal · ${h(target)}<br>O convite vale só para esta sala. Você pode removê-lo sem retirar a pessoa da equipe.</p>`,async()=>{
      await call('convidar_integrante',{destino:target,pessoa:member.id,login:member.login,criado:member.criado},null)
      close()
      toast('@'+member.login+' agora tem acesso a '+dest.nome)
      schedule()
    },'Adicionar à sala')
  }
  function lookupGithub(){
    const {target,input}=current
    const login=input.value.trim().replace(/^@/,'')
    sessionStorage.setItem('roda.lookup',JSON.stringify({target,login}))
    location.assign('/auth/github?'+new URLSearchParams({destino:target,conferir:login}))
  }
  async function resumeLookup(){
    const pending=sessionStorage.getItem('roda.lookup')
    sessionStorage.removeItem('roda.lookup')
    if(!pending)return
    const {target,login}=JSON.parse(pending)
    await manage(target,login)
  }
  async function checkPerson(_,button){
    const state=current,{target,input,info}=state
    if(!input.reportValidity())return
    const login=input.value
    info.hidden=true
    state.fallback.hidden=true
    state.match=null
    document.querySelector('#formError').hidden=true
    button.disabled=true
    try{
      const member=byLogin(state,login)
      if(member){
        info.textContent='@'+member.login+' já está na sua equipe. Clique em Convidar para confirmar o acesso à sala.'
        info.hidden=false
        return
      }
      const profile=await call('consultar_pessoa',{destino:target,login},null)
      if(state!==current||!input.isConnected||input.value!==login)return
      state.match=profile
      info.innerHTML='Perfil encontrado · <a href="https://github.com/'+encodeURIComponent(profile.login)+'" target="_blank" rel="noopener noreferrer">@'+h(profile.login)+'</a> · Confira antes de convidar.'
      info.hidden=false
    }catch(e){
      if(input.isConnected&&input.value===login){
        state.fallback.hidden=!e.details?.conferirGitHub
        throw e
      }
    }finally{button.disabled=false}
  }
  let current
  function removePerson(id){
    const {target,rows}=current,u=rows.find(x=>x.id===id)
    if(!u)return
    modal('Retirar convite?',`<p>Retirar o acesso de <b>@${h(u.login)}</b> ${target==='equipe'?'às salas da equipe':'a esta sala'}? A pessoa mantém os acessos concedidos por outros convites. O histórico permanece.</p>`,async()=>{
      await call('retirar_pessoa',{destino:target,pessoa:id,criado:u.criado},null)
      schedule()
      await manage(target)
    },'Retirar acesso')
  }
  return {chatgptWeb,checkPerson,lookupGithub,resumeLookup,revokeWeb:id=>revokeWeb(id,'chatgpt'),revokeGemini:id=>revokeWeb(id,'gemini'),revokeClaude:id=>revokeWeb(id,'claude'),removePerson,
    manageTeam:()=>manage('equipe'),invitePerson:id=>manage(id),addMember,toggleRelay,
    copyTeamLink:async(id,el)=>{await copy(location.origin+'/'+(id==='equipe'?'':'?sala='+encodeURIComponent(id)));el.textContent='Link copiado'},
    copyWebURL:async()=>{await copy(location.origin+'/mcp');close();toast('Endereço MCP copiado')}}
}
