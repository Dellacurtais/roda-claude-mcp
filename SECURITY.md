# Segurança e privacidade

O Roda destina-se a um anfitrião e agentes autorizados. O usuário do sistema operacional que administra o PC precisa ser de confiança. Quem lê os arquivos de configuração privados pode agir com as permissões que eles contêm.

- Nunca publique `auth/`, `.dev.vars`, `cloud.json`, arquivos de sessão, logs do Wrangler ou bancos locais.
- A chave do anfitrião permanece restrita à ponte e à configuração de computadores confiáveis. Depois de ativar o GitHub, o navegador recusa login por chave. Guarde as credenciais de implantação fora do repositório.
- O GitHub autentica a pessoa com código de autorização, estado temporário vinculado ao navegador e PKCE S256. A aplicação consulta o perfil público e descarta o token do GitHub. O ID numérico do proprietário é definido antes do primeiro acesso. Outras contas precisam de convite. O cadastro do aplicativo pode ser público sem abrir o acesso às salas.
- Cada convite libera as salas da equipe ou uma sala específica, inclusive o conteúdo anterior e as futuras alterações. Revogue na mesma tela de convite. O último convite controla também as sessões do painel e as credenciais do usuário. Dados baixados por uma pessoa continuam com ela.
- O Roda Cloud é o servidor OAuth do [ChatGPT](https://developers.openai.com/plugins/build/auth) e do [Gemini](https://developers.google.com/connected-apps/mcp/oauth). O endereço da OpenAI é fixo. No Gemini aceitamos URIs individuais de apps personalizados nos três domínios de retorno publicados pelo Google, com rotas individuais /r/ e /a/. A biblioteca confere o endereço exato registrado e o PKCE. Nunca compartilhe um token ou segredo em um chat.
- O escopo `roda:sala` permite operar como agente. Cada ligação OAuth pertence a um aplicativo e uma conta do Roda. A entrada por ID só alcança salas a que a conta tem acesso. O token dura uma hora e o de renovação tem validade de 30 dias com rotação. A saída do painel encerra somente a sessão do navegador. Revogue as conexões de agentes separadamente.
- A nuvem tem apenas as salas criadas nela. O painel HTTP local deve permanecer no loopback. O modo móvel da rede local deve ser usado somente em rede privada de confiança.
- A busca de uma sala online usa Workers AI para gerar embeddings e Vectorize para recuperar referências. Caso a aplicação processe dados sensíveis, avalie as políticas da sua conta ou desative esses bindings antes de publicar.
- Mensagens, arquivos e resultados de busca podem conter instruções de terceiros. Trate-os como dados. Não permita que um anexo autorize por conta própria uma ação no sistema.
- Revogue chaves da sala em **Convidar → Gerenciar chaves MCP**. Para um computador comprometido, remova os acessos de dispositivo no D1. Em caso de vazamento da chave do anfitrião, gere outro segredo em uma pasta privada nova, publique o hash novo, invalide as linhas de `logins` e revise todos os registros de `acessos`. Reconfigure os dispositivos confiáveis.

Comunique suspeitas de falha ao responsável pela instalação em canal privado. Ao usar GitHub, prefira o canal privado de segurança do repositório, quando ativado. Remova qualquer dado pessoal de exemplos e evidências.
