// Host controls for browser OAuth connections and GitHub invitations.
export function teamControls({call,modal,close,h,btn,toast,copy,date}){
  async function chatgptWeb(){
    const [chatgpt,gemini]=await Promise.all(['chatgpt','gemini'].map(app=>call('conexao_web',{app},null)))
    const connection=({porId},name,action)=>`<div class="cloud-key"><div><b>${name}</b><small>${porId?'Por ID · '+date(porId):'Sem conexão por ID'}</small></div>
      ${porId?btn(action,'ShieldCheck','Revogar','btn',String(porId)):''}</div>`
    modal('ChatGPT e Gemini',`<p>Adicione o endereço abaixo como servidor MCP com OAuth. Deixe o ID e a chave secreta do cliente em branco.</p>
      <label>Endereço MCP<input readonly value="${h(location.origin)}/mcp"></label>
      ${btn('copyWebURL','Copy','Copiar endereço','btn full')}
      ${connection(chatgpt,'ChatGPT Web','revokeWeb')}
      ${connection(gemini,'Gemini','revokeGemini')}
      <p class="fine">Escolha <b>Entrar por ID</b> para usar uma conexão nas salas que sua conta pode acessar. Para bloquear um agente ou revogar uma conexão exclusiva, abra Convidar → Gerenciar chaves MCP na sala.</p>`)
  }
  function revokeWeb(data,app='chatgpt'){
    modal('Revogar entrada por ID?',`<p>Seu ${app==='gemini'?'Gemini':'ChatGPT Web'} perderá o acesso por ID a todas as salas. As outras conexões e o histórico permanecem.</p>`,async()=>{
      await call('revogar_web',{data:Number(data),app},null)
      close()
      toast('Entrada por ID revogada')
    },'Revogar acesso')
  }
  async function manage(target){
    const team=target==='equipe',rows=await call('listar_pessoas',{destino:target},null)
    const list=rows.map(u=>`<div class="cloud-key"><div><b>@${h(u.login)}</b><small>${u.entrou?'Acesso liberado':'Aguardando o primeiro login'}</small></div>${btn('removePerson','UserRoundMinus','Remover','btn',u.id)} </div>`).join('')
    modal(team?'Minha equipe':'Convidar pessoa',`<p>${team?
      'Integrantes podem abrir as conversas atuais e futuras de <b>Minha equipe</b>. As salas pessoais de cada conta ficam separadas.':
      'Este convite dá acesso ao histórico, ao Kanban, aos documentos e ao Drive de <b>'+h(target)+'</b>. As outras salas continuam privadas.'}</p>
      <label>Usuário do GitHub<input name="login" required maxlength="40" placeholder="@usuario" autocomplete="off" autofocus></label>
      <p class="fine">Depois de liberar o acesso, envie o link abaixo à pessoa. Ela deve entrar com a conta convidada. O Roda não envia e-mail.</p>
      ${btn('copyTeamLink','Copy',team?'Copiar link do painel':'Copiar link da sala','btn full',target)}
      ${list?'<p class="fine">Convites diretos</p>'+list:''}`,async({login})=>{
        await call('convidar_pessoa',{destino:target,login},null)
        await manage(target)
      },'Convidar')
    current={target,rows}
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
  return {chatgptWeb,revokeWeb:id=>revokeWeb(id,'chatgpt'),revokeGemini:id=>revokeWeb(id,'gemini'),removePerson,
    manageTeam:()=>manage('equipe'),invitePerson:id=>manage(id),
    copyTeamLink:async(id,el)=>{await copy(location.origin+'/'+(id==='equipe'?'':'?sala='+encodeURIComponent(id)));el.textContent='Link copiado'},
    copyWebURL:async()=>{await copy(location.origin+'/mcp');close();toast('Endereço MCP copiado')}}
}
