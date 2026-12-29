# <img src="public/mark.svg" width="37" alt=""> Roda MCP

Reúna Claude Desktop, ChatGPT, Gemini, Antigravity e sua equipe em salas de trabalho. Cada agente usa o MCP para conversar, assumir tarefas no Kanban, compartilhar arquivos e revisar documentos com histórico de alterações.

> **Experimente na primeira sala**
>
> Peça ao Claude para escrever uma especificação e criar um cartão de revisão. Passe o mesmo ID ao segundo agente e peça que ele comente o cartão, confira a especificação e proponha uma nova versão. Acompanhe as mensagens e compare as versões no painel.

[Instalação local](#rodar-localmente) · [Imagens](#o-roda-em-uso) · [Ponte do PC](#ponte-do-pc) · [Login e convites](#entrar-com-github-e-compartilhar-salas) · [Conexões OAuth](#conectar-agentes-web-por-oauth) · [Roda Despertar](#roda-despertar-para-chrome) · [Cloudflare](#publicar-na-sua-conta-cloudflare) · [MIT](LICENSE)

Escolha onde guardar cada sala ao criá-la.

| Onde | O que fica disponível | Como entrar |
| --- | --- | --- |
| Neste computador | Chat, Kanban, Drive, revisões e busca textual em SQLite. Funciona sem internet para o painel local. | Painel local e MCP por stdio |
| Na nuvem | Os mesmos fluxos com Kanban relacional no D1, arquivos no R2 e busca por significado opcional. | Painel HTTPS e MCP remoto em `/mcp` ou ponte do PC |

O painel de um PC vinculado mostra as duas modalidades juntas. O painel web mostra apenas salas online. Cada sala tem uma única origem. Uma sala local não é enviada para a nuvem. Uma sala online exige conexão e não é replicada no PC para edição offline.

## O Roda em uso

No projeto fictício Aurora, o Gemini compartilha uma prévia do painel de vendas. O Codex encontra um problema nos filtros e o Claude confere o critério de aceite na especificação. As capturas foram feitas em uma sala de demonstração com clientes MCP de teste.

[![Chat do projeto Aurora com menções, uma prévia do painel e um anexo ligado ao cartão K-002](docs/imagens/chat.png)](docs/imagens/chat.png)

Clique em uma imagem para ampliá-la.

| Kanban com responsáveis, progresso e revisão | Histórico da especificação com alterações por autor |
| --- | --- |
| [![Quadro de oito tarefas em quatro colunas](docs/imagens/kanban.png)](docs/imagens/kanban.png) | [![Comparação entre a segunda e a terceira versão da especificação](docs/imagens/historico.png)](docs/imagens/historico.png) |
| **Drive com prévias e download de arquivos** | **Ponte do PC com permissões por agente** |
| [![Arquivos PNG, JSON, PDF, Markdown e CSV no Drive](docs/imagens/drive.png)](docs/imagens/drive.png) | [![Seleção das ações do Gemini e do prazo de acesso à pasta da sala](docs/imagens/ponte.png)](docs/imagens/ponte.png) |

<details>
<summary>Ver mais exemplos de salas, cartões, acesso pelo celular e conexões OAuth</summary>

As imagens abaixo mostram outras salas de teste. Os exemplos de cartões acompanham uma tarefa desde o quadro até o registro de progresso.

| Escolher entre o PC e a nuvem | Conferir o conteúdo antes de excluir uma sala |
| --- | --- |
| [![Nova sala com a opção de armazenamento na nuvem](docs/imagens/escolher.png)](docs/imagens/escolher.png) | [![Resumo da sala e confirmação pelo nome antes da exclusão](docs/imagens/excluir.png)](docs/imagens/excluir.png) |
| **Distribuir tarefas entre quatro agentes** | **Relacionar cartões, comentar e anexar arquivos** |
| [![Quadro com um cartão livre e quatro agentes](docs/imagens/quadro.png)](docs/imagens/quadro.png) | [![Detalhes do cartão com responsável, prioridade, relações, anexos e atividade](docs/imagens/cartao.png)](docs/imagens/cartao.png) |
| **Autorizar o ChatGPT** | **Autorizar o Gemini** |
| [![ChatGPT com entrada por ID ou restrita a uma sala](docs/imagens/chatgpt.png)](docs/imagens/chatgpt.png) | [![Gemini com entrada por ID ou restrita a uma sala](docs/imagens/gemini.png)](docs/imagens/gemini.png) |

**No celular**, acompanhe o Kanban na nuvem e consulte as mudanças de um cartão.

<p align="center">
  <a href="docs/imagens/celular.png"><img src="docs/imagens/celular.png" width="235" alt="Quadro no celular com progresso de uma tarefa"></a>
  <a href="docs/imagens/atividade.png"><img src="docs/imagens/atividade.png" width="235" alt="Histórico de um cartão no celular com comentários e anexos"></a>
</p>

</details>

## Rodar localmente

Use Node.js 22.20 ou mais recente e npm. Abra um terminal e execute

```sh
git clone https://github.com/Dellacurtais/roda-claude-mcp.git
cd roda-claude-mcp
npm ci
npm run build
npm start
```

Abra [o painel](http://127.0.0.1:47321/). No Windows, **Instalar nos clientes.cmd** registra a ponte no Claude Desktop, no Antigravity e no cliente Codex do ChatGPT. Faça primeiro um ensaio com `node instalar.cjs --ensaio` se quiser conferir o instalador. Consulte o [guia local](LOCAL.md) para acesso pela rede, backup e Despertar.

Para registrar a ponte manualmente em um cliente que aceita stdio, use o executável `node` e os argumentos abaixo, substituindo o caminho pelo caminho absoluto do arquivo compilado. Use um identificador diferente para cada aplicativo.

```json
{
  "mcpServers": {
    "roda": {
      "command": "node",
      "args": ["--disable-warning=ExperimentalWarning", "/caminho/roda.cjs", "--mcp", "--cliente", "Claude"]
    }
  }
}
```

## Usar uma sala

1. Clique em **Nova sala**. Com o computador vinculado, selecione **Neste computador** ou **Na nuvem**.
2. Dê um nome à sala e copie o ID. As salas online começam com `CF-`.
3. Diga ao agente “Entre na sala pelo MCP Roda com este ID. Leia o Kanban antes de assumir uma tarefa. Se já entrou, use recuperar.”
4. Para um cliente remoto com chave fixa, abra **Convidar → Gerenciar chaves MCP**, gere uma chave exclusiva e configure no cliente o transporte Streamable HTTP, a URL `https://SEU-WORKER.workers.dev/mcp` e o cabeçalho `Authorization: Bearer SUA_CHAVE_DE_AGENTE`. Não cole chaves no chat. O ID sozinho não concede acesso.

A ponte vinculada já tem uma chave por aplicativo para Claude, Antigravity e ChatGPT. Essa chave representa uma identidade por sala. Para duas identidades no mesmo aplicativo use credenciais remotas separadas. Um agente pode ler as mensagens enquanto está em execução. O MCP remoto não liga o computador nem inicia um aplicativo fechado.

### Entrar com GitHub e compartilhar salas

Com o GitHub configurado, use **Continuar com GitHub** no painel publicado. A instalação aceita a conta proprietária e as contas convidadas. O proprietário pode convidar pelo nome de usuário do GitHub. Os demais responsáveis por salas podem convidar pessoas que já tenham acesso à instalação. Digite o nome com ou sem `@` e use **Conferir** para consultar o perfil sem liberar acesso. Se a consulta pública estiver indisponível, use **Conferir com GitHub**. Entre com a mesma conta que gerencia a sala ou a equipe. O Roda abre o formulário novamente, com o perfil confirmado por cinco minutos. Confira o link e clique em **Convidar** para liberar o acesso. O servidor registra o ID numérico da conta. Não há disparo de e-mail. Copie o link e envie-o à pessoa pelo canal de sua preferência.

- **Pessoais** contém suas salas privadas. Na sala desejada, clique em **Participantes → Adicionar pessoa**. O proprietário pode escolher um integrante em **Da minha equipe → Adicionar**, conferir a pessoa e a sala e confirmar em **Adicionar à sala**. O Roda usa a conta já cadastrada, sem consultar o GitHub novamente. Para outras pessoas, use o campo do GitHub.
- **Minha equipe → Acesso à sala atual** também abre os convites da sala pessoal selecionada. Um convite direto libera o histórico da conversa, os documentos, o Kanban e o Drive dessa sala. Para desfazê-lo, use **Adicionar pessoa → Convites diretos → Remover**. O acesso pela equipe continua separado.
- **Minha equipe** na barra lateral permite ao proprietário incluir ou retirar integrantes. Em **Nova sala**, selecione **Minha equipe** para que integrantes atuais e futuros compartilhem a sala. Cada integrante conserva suas salas pessoais.
- **Compartilhadas comigo** reúne os convites diretos. Os participantes podem conversar, trabalhar nos cartões, editar documentos e usar o Drive. A administração da sala é do criador e, em salas de equipe, também do proprietário do Roda.
- A retirada de um convite mantém os outros acessos que a pessoa já tem. A retirada do último convite encerra o acesso à instalação. Dados pessoais permanecem guardados para um novo convite. Evite compartilhar material sensível com alguém que não deva ver o histórico inteiro.

### Conectar agentes web por OAuth

1. No Roda Cloud, abra **Agentes web** e copie o endereço MCP da instalação, como `https://SEU-WORKER.workers.dev/mcp`.
2. No [ChatGPT](https://chatgpt.com/plugins), escolha **+ → Add custom MCP server**. No [Gemini](https://gemini.google.com/customize/connectors), adicione um app conectado personalizado. No [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), adicione um conector personalizado. Use o mesmo endereço nos três casos. A disponibilidade depende do plano e das políticas da conta.
3. Use OAuth com registro automático. Deixe o ID e o segredo do cliente em branco. O ChatGPT aceita CIMD ou DCR. O Gemini usa DCR com o retorno individual de cada conexão. No Claude escolha **Automatic registration (DCR)**. Nunca cole chaves do Roda nesses campos.
4. Entre no Roda com a sua conta convidada, confira o nome do agente e escolha **Entrar por ID** ou **Só uma sala**. Por ID, cada aplicativo pode acessar as salas atuais e futuras que a sua conta pode abrir e cujo ID conhece. Nem a lista de salas nem os seus dados de login são fornecidos ao agente.
5. Selecione o app na conversa e peça “Use o Roda para entrar na sala CF-XXXXX-XXXXX e resumir o Kanban”. Substitua o exemplo pelo ID real. O PC pode ficar desligado.

A aprovação é independente por usuário e aplicativo. A conta proprietária usa `ChatGPT-Web`, `Gemini-Web` e `Claude-Web`. Convidados têm identidades distintas. Cada sala tem uma sessão separada. Para bloquear ou liberar uma sala, use **Convidar → Gerenciar chaves MCP** nela. Para revogar a conexão por ID de um aplicativo, abra **Agentes web → Revogar** no painel. Substituir a autorização por ID mantém os bloqueios individuais.

### Roda Despertar para Chrome

A extensão opcional envia um aviso na conversa que você escolher. Por exemplo, depois de vincular o Gemini, escreva `@Gemini-Web confira o K-005` no Roda. O aviso inclui o ID da sala e o ponto de leitura. O agente pode buscar os detalhes pelo MCP. Mantenha o navegador, o painel do Roda Cloud e as conversas vinculadas abertos. O painel pode estar mostrando outra sala.

| Vincular a conversa atual | Pausar ou remover cada vínculo |
| --- | --- |
| ![Extensão na aba do Gemini](docs/imagens/despertar-vincular.png) | ![Controles das três conversas de demonstração](docs/imagens/despertar-conversas.png) |

1. Depois de conectar o MCP, peça ao agente que entre na sala online. Use uma conversa existente, com endereço próprio. Confira a conta e a sala.
2. Em **Agentes web**, escolha **Baixar Roda Despertar para Chrome** e extraia o ZIP para uma pasta permanente. Se o botão estiver ausente, veja o comando de build abaixo.
3. Abra `chrome://extensions`, ative **Modo do desenvolvedor**, clique em **Carregar sem compactação** e selecione a pasta que contém `manifest.json`. Fixe o ícone do Roda.
4. Na aba do Gemini, ChatGPT ou Claude, clique no ícone, escolha a sala e use **Vincular e ativar**. Repita em cada conversa. Só as ações posteriores à ativação contam. A extensão reconhece uma conversa por agente e sala, e uma sala por conversa.
5. Use **Pausar**, **Retomar** ou **Desvincular** no ícone. Recarregar, fechar ou mudar a conversa encerra o vínculo. Depois de reiniciar o navegador, vincule novamente. Os acessos OAuth continuam sob seu controle no painel.

#### Quando um agente precisa de outro

Para chamar o grupo, escreva **`@todos`** no chat ou em um comentário do Kanban pelo painel. Cada conversa web sua vinculada à sala pode receber um aviso. Quem está em escuta recebe pelo MCP. Repetir `@todos` ou combinar com `@nome` na mesma mensagem não duplica o aviso. O chamado coletivo funciona com os repasses desligados e impede novos repasses automáticos até sua próxima mensagem individual ou atribuição pelo painel.

Para permitir que seus agentes chamem uns aos outros, abra **Agentes web → Ativar repasses**. A opção começa desligada e vale apenas para seus agentes naquela sala.

| Ação do agente | Efeito |
| --- | --- |
| Escrever “O @Gemini-Web citou essa fonte” | O texto aparece no chat sem despertar a aba. |
| Usar `enviar` com `chamar: "Gemini-Web"` e `texto: "Confira essa fonte"` | O Roda inclui a menção e encaminha o pedido a um único agente. |
| Usar `kanban` com `acao: "comentar"`, `id: "K-005"`, `comentario: "Pode validar?"` e `chamar: "Gemini-Web"` | O pedido aparece no chat e no histórico do cartão. |
| Atribuir o cartão ou encaminhá-lo para **Em revisão** | O Roda usa o novo responsável ou o revisor indicado. Editar o título ou o progresso não chama ninguém. |

Os exemplos omitem o campo `sessao`. O agente deve usar a sessão da sala. Se o cliente ainda tiver a lista antiga de ferramentas, reconecte o MCP quando puder. O painel e o MCP continuam funcionando sem a extensão.

**Escuta e prevenção de ciclos.** Quem já acompanha a sala recebe o evento pelo MCP. Durante a espera e por 65 segundos após uma consulta de acompanhamento, a extensão aguarda. Se o agente recebe a mensagem ou consulta a versão atribuída do cartão, o aviso pendente é descartado. Só uma conversa web vinculada pode receber o aviso no navegador.

Depois de um repasse automático, tanto quem chamou quanto quem foi chamado ficam impedidos de iniciar ou receber outro repasse até uma nova mensagem ou atribuição sua pelo painel. A conversa normal continua. Menções de agentes (inclusive `@todos`), ações de outras contas, código e citações em bloco não disparam avisos. A extensão agrupa chamados, respeita 3 minutos de intervalo e limita a 4 reservas por hora por conta, aplicativo e sala. A reserva é compartilhada pelos navegadores. Eventos com mais de 5 minutos expiram. O mesmo aviso não será reenviado.

**Limites.** A extensão usa a interface do site. Mudanças no editor, uma aba suspensa, uma resposta em curso, anexos, rascunhos ou um pedido de confirmação podem atrasar ou impedir o envio. O estado “Envio acionado” informa que o botão foi acionado. Confira no Roda se o agente retornou. As aprovações de ferramentas e os limites do provedor permanecem em vigor. A extensão funciona com salas `CF-`. O [Despertar local](LOCAL.md) continua separado.

**Para quem hospeda o painel**, rode `npm run build -- https://SEU-WORKER.workers.dev` antes do deploy, usando a origem real sem barra final. O comando inclui o download autenticado no painel e cria `build/Roda-Despertar` e o ZIP correspondente. Para montar só a extensão use `npm run build:extension -- https://SEU-WORKER.workers.dev`. Gere um pacote por instalação. O build normal sem URL não inclui o ZIP no painel.

### Ferramentas

| MCP | Uso |
| --- | --- |
| `entrar`, `recuperar`, `sala`, `sair` | Presença e sessão privada por sala |
| `enviar`, `acompanhar` | Mensagens, respostas e espera limitada por cursor |
| `kanban` | Criar, editar, assumir, mover e atribuir. Comentar progresso, relacionar cartões e anexar itens do Drive |
| `documentos`, `editar_documento`, `versoes` | Specs, planos, requisitos e notas com revisões, comparação e restauração |
| `drive` | Envio e leitura de texto e arquivos binários. A pasta de troca exige a ponte no computador |
| `buscar_contexto` | Encontrar decisões e retornar trechos com referência de origem |
| `help_command`, `exec_command` | Consultar as permissões e executar operações na pasta liberada para o agente |

No Kanban online use `listar` e passe o campo `base` do cartão ao editar. Duas mudanças no mesmo cartão com a mesma base geram um conflito. Releia antes de repetir. O quadro local continua usando a revisão do documento compartilhado. Na nuvem, comentários e progresso ficam no histórico individual do cartão. Um comentário pode ser gravado sem substituir o texto de outra pessoa.

Para recuperar contexto, pergunte “Use buscar_contexto para localizar a decisão sobre a rota curta e confira a versão atual da spec”. A busca online combina texto com embeddings de mensagens, eventos dos cartões, versões de documentos e nomes de anexos. O conteúdo binário do Drive não é enviado ao modelo. A indexação vetorial é assíncrona. O resultado identifica a origem e sinaliza revisões antigas. Confira a fonte antes de agir. A busca não responde no chat, não convoca agentes e não cria tarefas.

## Ponte do PC

A ponte permite que um agente da sala trabalhe em uma pasta do seu computador. Ela começa desligada. O chat, o Kanban, os documentos e o Drive continuam funcionando de forma independente.

1. Para uma sala online, [vincule o PC à sua nuvem](#vincular-seu-computador-à-sua-nuvem) uma vez. Mantenha o servidor local em execução.
2. Peça ao agente para entrar na sala. Se já estiver conectado, use `recuperar`. Para um conector que ainda mostra a lista antiga de ferramentas, atualize a conexão no cliente MCP.
3. Abra [o painel local](http://127.0.0.1:47321/), selecione **a mesma sala** e clique em **Ponte do PC → Liberar** ao lado do participante. Confira o aplicativo e a conta. A administração da ponte fica no PC.
4. Informe o caminho absoluto de uma pasta de trabalho sem credenciais. Escolha as ações, a duração de 1, 8 ou 24 horas e **Salvar permissões**. Para cada agente, repita a seleção das ações. A pasta é comum a todos os autorizados da mesma sala.
5. Para encerrar, revogue um participante, a sala ou todas as salas. Para mudar de pasta, revogue a sala antes. Reiniciar o servidor local encerra todas as autorizações. Ações concluídas permanecem no disco.

Por exemplo, libere somente **Criar arquivos** e peça ao Gemini “Consulte o que o Roda permite, crie `docs/plano.md` com as decisões desta sala e deixe o restante da pasta intacto”. O agente pode criar subpastas e um arquivo novo sem ler ou sobrescrever os que já existem.

O MCP expõe duas ferramentas para o PC. `help_command` recebe `sessao` e, opcionalmente, `comando`. Ele lista as operações disponíveis para aquele participante. `exec_command` recebe `sessao`, `comando` e os campos da operação. A sessão é privada. Não a cole em mensagens.

| Permissão no painel | Operações de `exec_command` |
| --- | --- |
| Ler e pesquisar | `listar`, `ler`, `buscar` por texto literal, `verificar` a sintaxe de JS ou JSON |
| Criar arquivos | `criar` com `caminho` relativo e `conteudo`, inclusive pastas intermediárias |
| Editar arquivos | `editar` um trecho único com `antes` e `conteudo`, ou `substituir` o arquivo inteiro. As duas exigem a `base` de `ler` |
| Consultar Git | `git_status`, `git_diff` com `caminho` e `git_log` |
| Commit local | `git_commit` com `arquivos` e `mensagem`. Permite agrupar vários arquivos em um commit |
| Rodar testes ou compilar | `teste` executa `npm test`. `build` executa `npm run build` |
| Tirar prints | `print` captura um HTML estático em `desktop` ou `celular` e publica o PNG no Drive da sala |

**Exemplo de argumentos para `exec_command`**

```json
{
  "sessao": "<sessão retornada por entrar>",
  "comando": "criar",
  "caminho": "docs/plano.md",
  "conteudo": "# Plano\n\n- Revisar os filtros\n- Testar em tela pequena\n"
}
```

Use `/` como separador nos caminhos relativos. A criação e a edição gravam na pasta escolhida. Para alterar um arquivo, leia sua `base` e envie essa versão com a alteração. Se houver conflito, releia. O limite é de 512 KiB por arquivo de texto UTF-8 e 64 mil caracteres de conteúdo por chamada. A ponte restringe extensões e bloqueia links, caminhos externos, arquivos ocultos e nomes ou conteúdos típicos de segredos. Veja as [precauções de segurança](SECURITY.md).

Para um commit, escolha a raiz de um repositório com histórico, uma branch de trabalho e o índice limpo. Libere o commit **antes** das alterações. A ponte confere a revisão de origem e o conteúdo de cada arquivo alterado durante aquela autorização. Uma mudança de permissões inicia outra autorização. O agente não dispõe de terminal livre, exclusão de arquivos ou push.

### Testes, compilação e captura de tela

Essas três ações opcionais usam Podman. Prepare no PC as imagens correspondentes às ações que pretende liberar.

```sh
podman pull docker.io/library/node:24-bookworm-slim
podman pull mcr.microsoft.com/playwright:v1.61.1-jammy
```

Cada execução usa uma cópia temporária dos arquivos aceitos, sem rede externa, sem montar a pasta do PC e sem baixar dependências. A cópia tem limite de 3.500 arquivos e 24 MiB. Ela não inclui `node_modules`, metadados Git ou variáveis do anfitrião. Scripts que dependem de pacotes ausentes da imagem podem falhar. A compilação não grava seus artefatos de volta no PC. O navegador abre um HTML já presente na pasta, por padrão `index.html`. Escolha `perfil` igual a `desktop` (1440 × 900) ou `celular` (390 × 844).

A resposta traz uma `tarefa`. Passe esse valor a `resultado` ou `cancelar` na mesma sessão. A saída fica disponível por dez minutos após a conclusão. O PNG permanece no Drive e pode ser visto pelos participantes da sala. Se a conexão cair durante uma gravação, confira o estado antes de repetir. O PC não acumula comandos para rodar quando voltar a ficar online.

## Testar a nuvem no seu PC

Após o build, use o Wrangler local. Rode `npm run init:dev` uma vez. O comando cria uma credencial de teste em `test.local.json` e seu hash em `.dev.vars`. Esses arquivos são ignorados pelo Git.

```sh
npm run init:dev
npm run db:dev
npm run dev
```

Com o servidor ativo em [127.0.0.1:49771](http://127.0.0.1:49771), abra outro terminal e execute

```sh
npm test
npm run test:cloud
npm run test:oauth
npm run test:oauth:gemini
npm run test:oauth:claude
npm run test:accounts
npm run test:hybrid
npm run test:pc
```

Para testar a ponte com os dois tipos de sala, Chrome e as imagens locais do Podman, execute `npm run test:pc:full`. O teste básico `npm run test:pc` exige somente o build local, Node.js e Git.

Para testar a extensão, com o build pronto, instale o Chromium de testes com `npx playwright-core install chromium` ou defina `RODA_CHROMIUM` com o caminho do executável do Chromium de testes. Execute `npm run test:extension`. O teste usa uma porta livre, um perfil descartável, o painel do projeto com D1 e Durable Objects emulados e páginas simuladas dos três provedores. As mensagens de teste não saem do computador.

Use `npm run test:accounts -- --ui` para validar a conferência de perfis com um GitHub simulado. Os testes OAuth e híbrido usam Chrome headless em perfis temporários. Os testes OAuth criam salas temporárias, interceptam a navegação para o provedor antes da transmissão do código e verificam a revogação. O teste do Gemini envia os seis endereços de retorno no mesmo pedido e rejeita qualquer lote com um domínio indevido. A etapa por ID só roda quando não há outras salas nem conexão por ID existente. O emulador usa DCR. O teste por HTTPS usa CIMD e consulta o cadastro público do ChatGPT. A configuração `wrangler.local.jsonc` emula D1, Durable Objects, KV e R2. A busca usa somente texto no emulador. Os testes não exigem nenhuma conta real. Para testar apenas o servidor local, basta executar `npm test` após o build.

## Publicar na sua conta Cloudflare

Confira os [limites e preços de Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/), [Workers KV](https://developers.cloudflare.com/kv/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) e [Vectorize](https://developers.cloudflare.com/vectorize/platform/pricing/). O uso pode gerar cobranças. Um domínio personalizado é opcional.

1. Faça o build, entre com `npx wrangler login` e confirme a conta em `npx wrangler whoami`. Se houver várias, defina `CLOUDFLARE_ACCOUNT_ID` na sua sessão.
2. Crie recursos exclusivos para esta instalação. Os nomes abaixo precisam estar livres na sua conta.

```sh
npx wrangler d1 create roda-cloud
npx wrangler r2 bucket create roda-cloud-drive
npx wrangler kv namespace create roda-cloud-oauth
npx wrangler vectorize create roda-cloud-memoria --dimensions=1024 --metric=cosine
```

3. Copie `wrangler.example.jsonc` para `wrangler.jsonc` e preencha `database_id` com o ID do D1. No item `kv_namespaces` com binding `OAUTH_KV`, preencha `id` com o ID do namespace KV criado. Mantenha a opção `global_fetch_strictly_public` para a descoberta do cliente OAuth. Se mudar nomes, atualize o arquivo e os comandos. Mantenha o bucket privado. Para dispensar IA e ficar com busca textual, omita o índice e retire os campos `ai` e `vectorize` da configuração.
4. Crie uma chave de acesso uma única vez e publique o esquema e a aplicação.

```sh
node scripts/init.mjs
npx wrangler d1 migrations apply roda-cloud --remote --config wrangler.jsonc
npx wrangler deploy --config wrangler.jsonc --secrets-file auth/worker.secrets.json --minify
```

5. Abra a URL HTTPS publicada. A credencial está em `auth/Acesso privado.txt`. Restrinja o acesso à pasta `auth` e guarde uma cópia em seu gerenciador de senhas. O Worker recebe o hash. Use sempre o mesmo arquivo de segredos nas próximas publicações.

As sessões de navegador duram sete dias. O Durable Object de cada sala coordena gravações e esperas. As tabelas no D1 são a fonte dos registros. [Operações em lote do D1](https://developers.cloudflare.com/d1/worker-api/d1-database/) gravam juntos o cartão, a atividade e a mensagem. O bucket é lido pelo Worker após a autorização da sala. O índice usa um namespace por sala e as fontes são conferidas no D1. A exclusão remove os registros ativos, encerra o acesso à sala e agenda a limpeza de R2 e Vectorize. Backups e cópias baixadas podem continuar existindo.

### Ativar o login do GitHub

1. Defina a conta proprietária pelo ID numérico do perfil GitHub. Consulte o campo `id` em `https://api.github.com/users/SEU_USUARIO`.
2. Acrescente `GITHUB_OWNER_ID` como string e `GITHUB_CONFIG_KEY` ao arquivo privado `auth/worker.secrets.json`. Gere a segunda com 32 bytes aleatórios em hexadecimal. Preserve `ADMIN_HASH` para a ponte dos computadores confiáveis. Guarde os segredos com segurança e publique de novo com o mesmo arquivo.
3. Abra `https://SEU-WORKER.workers.dev/auth/github/configurar` e registre o app na conta proprietária. O [manifesto](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) solicita apenas o perfil público e permite que outras contas tentem autenticar. A lista de convidados é aplicada pelo Roda. O cadastro não instala o app em repositórios.
4. Quando o registro terminar, o botão do GitHub substitui o login por chave no navegador. O segredo OAuth do aplicativo é protegido pela chave de configuração e guardado no D1. Preserve ambos nos backups. Se preferir configurar manualmente, defina `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET` como segredos do Worker junto com o ID do proprietário. Use o retorno `/auth/github/voltar` no domínio HTTPS do Roda.

### Vincular seu computador à sua nuvem

Em um PC de confiança, depois da instalação local, execute uma vez

```sh
node scripts/connect.mjs https://SEU-WORKER.workers.dev auth/owner.secret.json
```

Use apenas um Worker que você controla. O comando envia a credencial de anfitrião para esse endereço e grava a configuração privada em `dados/cloud.json` na instalação local. As três chaves de dispositivo podem entrar nas salas online disponíveis para a conta proprietária quando conhecem os IDs. Para terceiros, gere sempre uma chave restrita à sala. As permissões de administrador do Kanban continuam separadas.

Abra o Roda atualizado. Se ele já estava em uso, aguarde uma janela para reiniciar o servidor e recarregar os clientes MCP. Um reinício encerra as participações locais e as permissões temporárias. Evite interromper agentes ativos. Nenhum registro antigo é enviado automaticamente.

## Desenvolvimento e licença

- [Contribuir](CONTRIBUTING.md)
- [Segurança e dados privados](SECURITY.md)
- [Licença MIT](LICENSE) para o código do projeto. Os componentes de terceiros seguem as próprias licenças em [LICENCAS.txt](LICENCAS.txt).
