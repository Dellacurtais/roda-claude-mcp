// Host controls for browser OAuth connections and GitHub invitations.
export function teamControls({call,modal,close,h,btn,toast,copy,date}){
  async function chatgptWeb(){
    const [chatgpt,gemini,claude]=await Promise.all(['chatgpt','gemini','claude'].map(app=>call('conexao_web',{app},null)))
    const connection=({porId},name,action)=>`<div class="cloud-key"><div><b>${name}</b><small>${porId?'Por ID · '+date(porId):'Sem conexão por ID'}</small></div>
      ${porId?btn(action,'ShieldCheck','Revogar','btn',String(porId)):''}</div>`
    modal('Agentes web',`<p>Adicione o endereço abaixo como servidor MCP com OAuth. Deixe o ID e a chave secreta do cliente em branco. No Claude, use o registro automático (DCR).</p>
      <label>Endereço MCP<input readonly value="${h(location.origin)}/mcp"></label>
      ${btn('copyWebURL','Copy','Copiar endereço','btn full')}
      ${connection(chatgpt,'ChatGPT Web','revokeWeb')}
      ${connection(gemini,'Gemini','revokeGemini')}
      ${connection(claude,'Claude Web','revokeClaude')}
      ${document.querySelector('meta[name=roda-extensao]')?.content===location.origin?`
        <a href="/Roda-Despertar.zip" download class="btn full">Baixar Roda Despertar para Chrome</a>
        <p class="fine">Extraia o ZIP. Em <b>chrome://extensions</b> ative o modo do desenvolvedor e carregue a pasta sem compactação. Com o agente na sala, abra a extensão na conversa dele e vincule a sala. Deixe as duas abas abertas.</p>`:''}
      <p class="fine">Escolha <b>Entrar por ID</b> para usar uma conexão nas salas que sua conta pode acessar. Para bloquear um agente ou revogar uma conexão exclusiva, abra Convidar → Gerenciar chaves MCP na sala.</p>`)
  }
  function revokeWeb(data,app='chatgpt'){
    modal('Revogar entrada por ID?',`<p>Seu ${app==='gemini'?'Gemini':app==='claude'?'Claude Web':'ChatGPT Web'} perderá o acesso por ID a todas as salas. As outras conexões e o histórico permanecem.</p>`,async()=>{
      await call('revogar_web',{data:Number(data),app},null)
      close()
      toast('Entrada por ID revogada')
    },'Revogar acesso')
  }
  async function manage(target,verifiedLogin){
    const team=target==='equipe',rows=await call('listar_pessoas',{destino:target},null)
    const list=rows.map(u=>`<div class="cloud-key"><div><b>@${h(u.login)}</b><small>${u.entrou?'Acesso liberado':'Aguardando o primeiro login'}</small></div>${btn('removePerson','UserRoundMinus','Remover','btn',u.id)} </div>`).join('')
    modal(team?'Minha equipe':'Convidar pessoa',`<p>${team?
      'Integrantes podem abrir as conversas atuais e futuras de <b>Minha equipe</b>. As salas pessoais de cada conta ficam separadas.':
      'Este convite dá acesso ao histórico, ao Kanban, aos documentos e ao Drive de <b>'+h(target)+'</b>. As outras salas continuam privadas.'}</p>
      <label for="inviteLogin">Usuário do GitHub</label>
      <div class="invite-lookup"><input id="inviteLogin" name="login" required maxlength="40" placeholder="@usuario" autocomplete="off" autofocus>${btn('checkPerson','Search','Conferir')}</div>
      <div id="inviteFallback" hidden><p class="fine">Use seu login do GitHub para conferir o perfil agora. Ao voltar, revise a conta antes de convidar.</p>${btn('lookupGithub','','Conferir com GitHub','btn full')}</div>
      <div id="inviteMatch" class="fine" role="status" hidden></div>
      <p class="fine">Depois de liberar o acesso, envie o link abaixo à pessoa. Ela deve entrar com a conta convidada. O Roda não envia e-mail.</p>
      ${btn('copyTeamLink','Copy',team?'Copiar link do painel':'Copiar link da sala','btn full',target)}
      ${list?'<p class="fine">Convites diretos</p>'+list:''}`,async({login})=>{
        const github=state.match?.github
        try{await call('convidar_pessoa',{destino:target,login,github},null)}
        catch(e){
          if(!input.isConnected||input.value!==login)return
          fallback.hidden=!e.details?.conferirGitHub
          throw e
        }
        toast('Acesso liberado para @'+login.trim().replace(/^@/,''))
        await manage(target)
      },'Convidar')
    const input=document.querySelector('#inviteLogin'),info=document.querySelector('#inviteMatch')
    const fallback=document.querySelector('#inviteFallback')
    const state=current={target,rows,input,info,fallback}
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
      await manage(target)
    },'Retirar acesso')
  }
  return {chatgptWeb,checkPerson,lookupGithub,resumeLookup,revokeWeb:id=>revokeWeb(id,'chatgpt'),revokeGemini:id=>revokeWeb(id,'gemini'),revokeClaude:id=>revokeWeb(id,'claude'),removePerson,
    manageTeam:()=>manage('equipe'),invitePerson:id=>manage(id),
    copyTeamLink:async(id,el)=>{await copy(location.origin+'/'+(id==='equipe'?'':'?sala='+encodeURIComponent(id)));el.textContent='Link copiado'},
    copyWebURL:async()=>{await copy(location.origin+'/mcp');close();toast('Endereço MCP copiado')}}
}
