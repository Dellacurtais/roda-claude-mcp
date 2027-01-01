import {githubButton} from './github.js'
export const authorizePage=(app,github)=>`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f7f7fb">
<title>Conectar o ${app.title} · Roda</title>
<link rel="icon" href="/mark.svg">
<link rel="stylesheet" href="/style.css">
<script defer src="/oauth-client.js"></script>
<style>
  body.login{display:block;height:auto;min-height:100dvh;padding:clamp(14px,3vh,38px) 14px}
  .login .consent{max-width:492px;margin:auto;background:white;border:1px solid #dfe2ef;border-radius:20px;padding:clamp(20px,5vw,32px);box-shadow:0 15px 44px #302c640c}
  .login .consent form{width:auto;max-width:none;background:none;border:0;padding:0;box-shadow:none;display:block}
  .login .consent [hidden]{display:none!important}
  .login .consent .brand{margin:0 0 25px}
  .login .consent .brand span{font-size:11px}
  .login .consent h1{font-size:clamp(20px,5vw,25px)}
  .login .consent p{margin:10px 0 16px;font-size:14px;color:#555e79}
  .login .consent label{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;margin:16px 0 9px}
  .consent fieldset{padding:0;min-width:0;margin:0;border:0}
  .consent legend{font-size:13px;font-weight:650;padding:0}
  .login .consent label.mode{grid-template-columns:auto minmax(0,1fr);align-items:start;gap:10px;cursor:pointer;padding:12px;margin:9px 0 0;border:1px solid #dddfee;border-radius:11px}
  .consent .mode:has(:checked){background:#f5f3ff;border-color:var(--violet);box-shadow:0 0 0 1px var(--violet)}
  .consent .mode:has(:focus-visible){outline:2px solid #4232ce;outline-offset:3px}
  .login .consent .mode input{accent-color:var(--violet);margin:1px 0 0;width:16px;height:16px;padding:0}
  .consent .mode b{font-size:14px;font-weight:650}
  .consent .mode small{display:block;font-size:12.5px;font-weight:450;line-height:1.5;color:#525e79;margin-top:3px}
  .login .consent select{width:100%;min-width:0;text-overflow:ellipsis;font-size:14px;padding:10px;border:1px solid #d9dbee;border-radius:9px;background:white;color:#181b38}
  .login .consent .small{font-size:12.5px;line-height:1.5}
  .consent .scope{margin:20px 0 12px;background:#f6f6fd;padding:12px 16px;border-radius:11px;color:#3b4263;font-size:13px;line-height:1.55}
  .consent ul{padding:0 0 0 17px;margin:8px 0 0}
  .consent li{margin:4px 0}
  .consent ul li::marker{color:#6854dc}
  .consent a{font-weight:600;color:#5340cc}
  .consent .buttons{display:grid;grid-template-columns:36% 1fr;gap:10px;margin-top:20px}
  .login .consent .buttons .btn{padding:0 5px;min-width:0;white-space:normal}
  @media(max-width:350px){.consent .buttons{grid-template-columns:1fr}}
  .login .consent #problem,.login .consent #replaceNotice{color:#a43b21;background:#fff4ed;padding:10px 12px;border-radius:8px}
  .login .consent #domain{margin:15px 0 0;text-align:center;font-size:12px;overflow-wrap:anywhere}
  .login .consent #client{overflow-wrap:anywhere}
</style>
</head>
<body class="login">
<section class="consent">
  <div class="brand"><img src="/mark.svg" alt="">Roda <span>Cloud</span></div>
  <h1>Conectar o ${app.title}</h1>
  <p id="busy" role="status">Verificando sua conexão…</p>
  <form id="signin" action="/login" method="post" hidden>
    ${github?`<p>Entre com a conta do GitHub que recebeu o convite para o Roda.</p>${githubButton}`:`<p>Use a mesma chave do painel Roda Cloud. Você pode entrar mesmo com o PC desligado.</p>
    <input type="hidden" autocomplete="username" value="Anfitrião">
    <label>Chave do anfitrião<input name="senha" type="password" required maxlength="160" autocomplete="current-password" placeholder="Cole a chave do painel"></label>
    <p class="small">A chave é fixa. Guarde-a no gerenciador de senhas e nunca a cole em uma conversa.</p>
    <button class="btn main">Continuar</button>`}
  </form>
  <form id="consent" method="post" action="/oauth/authorize" hidden>
    <input type="hidden" name="handle"><input type="hidden" name="replace">
    <p id="client"></p>
    <fieldset>
      <legend>Como o ${app.title} poderá entrar?</legend>
      <label class="mode"><input type="radio" name="mode" value="id" required>
        <span><b>Entrar por ID</b><small>Autorize uma vez para as salas atuais e futuras que sua conta pode acessar e cujo ID o agente conheça. Ele não recebe a lista das salas. Salas locais exigem ainda permissão específica no PC para este aplicativo.</small></span>
      </label>
      <label class="mode"><input type="radio" name="mode" value="room">
        <span><b>Só uma sala</b><small>Limite esta conexão a uma sala específica.</small></span>
      </label>
    </fieldset>
    <label id="choose" hidden>Qual sala deseja compartilhar?
      <select required name="room" aria-label="Sala online"></select>
    </label>
    <div id="empty" hidden>
      <p>Você ainda não tem uma sala online aberta. Crie uma no painel e volte aqui para selecioná-la.</p>
      <a href="/" target="_blank" rel="noopener noreferrer">Abrir painel do Roda ↗</a>
      <button type="button" class="btn" id="reload">Atualizar salas</button>
    </div>
    <div class="scope">
      <b>Permissões do agente <span id="agent">${app.name}</span></b>
      <ul>
        <li>Ler, buscar e enviar mensagens.</li>
        <li>Comentar e editar tarefas e documentos.</li>
        <li>Ler e enviar arquivos no Drive da sala.</li>
        <li>Usar a ponte do PC somente se você liberar ações à parte no painel local.</li>
      </ul>
    </div>
    <p id="replaceNotice" hidden class="small" role="status"></p>
    <p class="small" id="permissionNote"></p>
    <div class="buttons">
      <button class="btn" name="decision" value="deny" formnovalidate>Cancelar</button>
      <button class="btn main" name="decision" value="approve" disabled>Autorizar acesso</button>
    </div>
    <p id="domain"></p>
  </form>
  <p id="problem" role="alert" hidden></p>
</section>
</body></html>`
