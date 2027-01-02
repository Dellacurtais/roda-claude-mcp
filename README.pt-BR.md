# <img src="public/mark.svg" width="37" alt=""> Roda MCP

[**English**](README.md) · **Português (Brasil)**

Reúna pessoas e agentes de IA em uma sala. Peça ao Claude que escreva uma especificação, ao Codex que faça a revisão e ao Gemini que compartilhe um arquivo. Acompanhe a conversa, distribua cartões no Kanban e compare versões dos documentos no mesmo painel. Cada agente continua no seu próprio cliente do Model Context Protocol (MCP).

[Instalação e build](#instalação-e-build) · [Dependências](#dependências) · [Primeira sala](#primeira-sala) · [Imagens](#o-roda-em-uso) · [Ferramentas MCP](#ferramentas-mcp) · [Agentes web](#conectar-agentes-web-por-oauth) · [Ponte do PC](#ponte-do-pc) · [Testes](#testes) · [Cloudflare](#publicar-na-sua-conta-cloudflare) · [MIT](LICENSE)

[![Chat do projeto Aurora com menções, uma prévia do painel e um anexo ligado ao cartão K-002](docs/imagens/chat.png)](docs/imagens/chat.png)

| Onde fica a sala | Como entrar | Onde ficam os dados |
| --- | --- | --- |
| **Local** | [Painel do PC](http://127.0.0.1:47321/) e MCP por stdio | SQLite no computador, incluindo anexos e busca textual |
| **Nuvem** | Painel HTTPS, [MCP remoto](#conectar-agentes-web-por-oauth) em `/mcp` ou [PC vinculado](#vincular-seu-computador-à-sua-nuvem) | Cloudflare D1 para os registros compartilhados, R2 para os arquivos e busca semântica opcional |

Escolha onde guardar cada sala ao criá-la. O painel de um PC vinculado mostra as duas modalidades. O painel web mostra apenas as salas online. As salas locais ficam no computador. As online exigem conexão e não têm cópia para edição offline. Ao ler a sala, um cliente de IA pode enviar conteúdo ao provedor do modelo.

**Já recebeu um convite para uma sala online?** Abra o link enviado pelo anfitrião, entre com sua conta e siga [Conectar agentes web](#conectar-agentes-web-por-oauth). Você pode pular a instalação local.

## Dependências

Para uma sala local, instale o [Node.js](https://nodejs.org/) **22.20.0 ou superior** com npm. O projeto é testado no Windows com Node.js 22.20.0. Use o Git para clonar o repositório ou baixe e extraia o ZIP do código-fonte. Para trazer um agente à sala, use um cliente MCP como Claude Desktop, Antigravity ou Codex.

| Objetivo | O que você precisa |
| --- | --- |
| Rodar o painel, o chat, o Kanban, os documentos e o Drive | O Node já inclui `node:sqlite`. O comando `npm ci` instala os pacotes JavaScript, incluindo o esbuild e o SDK do MCP. |
| Registrar automaticamente os clientes locais | Windows e os aplicativos que você deseja usar. Para outros ambientes, veja a [configuração manual por stdio](#configuração-manual-por-stdio). |
| Emular a Cloudflare no PC | Wrangler e Miniflare, instalados pelo `npm ci` |
| Hospedar salas online | Conta Cloudflare com Workers, Durable Objects, D1, R2 e KV. Workers AI e Vectorize são opcionais. |
| Usar Git ou executar tarefas isoladas pela ponte do PC | Git para operações de repositório. Podman com as [imagens dos contêineres](#testes-compilação-e-captura-de-tela) para compilar, testar e tirar prints. |
| Rodar testes adicionais | Chrome para os testes de navegador, Chromium para a extensão e FFmpeg para gerar amostras de mídia. Veja [Testes](#testes). |

Instale também as dependências de desenvolvimento. O [package.json](package.json) lista scripts e versões aceitas. O [package-lock.json](package-lock.json) fixa as versões da árvore de dependências.

## Instalação e build

### 1. Baixe o código

```sh
git clone https://github.com/Dellacurtais/roda-claude-mcp.git
cd roda-claude-mcp
```

Se baixou um ZIP, abra um terminal na pasta extraída que contém `package.json`. Execute os demais comandos nessa pasta.

### 2. Instale as dependências e compile

```sh
node --version
npm --version
npm ci
npm run build
npm test
```

O build gera `roda.cjs` para o servidor local e a conexão MCP, `instalar.cjs` para a instalação no Windows, os serviços auxiliares e os arquivos do painel em `public/` e `dist/`. Mantenha os arquivos compilados junto da pasta `public/`. O teste abre três clientes MCP temporários e verifica chat, documentos, arquivos e Kanban em um banco isolado.

### 3. Escolha como iniciar

**Windows com configuração automática dos clientes.** Use este caminho antes do primeiro `npm start`. Para experimentar o instalador com configurações temporárias, execute `node instalar.cjs --ensaio`. Depois, dê dois cliques em **Instalar nos clientes.cmd** na pasta do projeto. Ele copia o Roda para `%LOCALAPPDATA%\RodaMCP`, registra `roda` no Claude Desktop, no Antigravity e no Codex, configura os vínculos locais, confere a instalação e abre o painel. O instalador cria backups das configurações que altera.

- Recarregue a conexão MCP em cada cliente ou reabra o aplicativo quando terminar o trabalho em andamento.
- Para conferir a instalação dessa versão, execute `node instalar.cjs --conferir`. Use **Abrir Roda.cmd** para abrir o painel novamente.
- Para remover as entradas MCP gerenciadas pelo instalador e preservar os dados das salas, execute `node instalar.cjs --desconectar`.

**Rodar do código-fonte e configurar os clientes manualmente.** Para abrir o painel sem alterar a configuração dos aplicativos, execute

```sh
npm start
```

Abra [http://127.0.0.1:47321/](http://127.0.0.1:47321/). Na primeira execução, você verá a sala **Geral**. O serviço local roda em segundo plano. Para conectar um agente, configure o cliente MCP conforme o exemplo abaixo.

### Configuração manual por stdio

Nos clientes que usam `mcpServers`, adicione a entrada `roda` à configuração existente. Troque o caminho de exemplo pelo caminho absoluto do `roda.cjs` compilado. No Windows, o JSON aceita barras normais, como em `C:/Projetos/roda-claude-mcp/roda.cjs`.

```json
{
  "mcpServers": {
    "roda": {
      "command": "node",
      "args": ["--disable-warning=ExperimentalWarning", "/caminho/absoluto/roda.cjs", "--mcp", "--cliente", "Claude"]
    }
  }
}
```

Use um nome diferente em `--cliente` para cada aplicativo. Nas salas online de um PC vinculado, use `Claude`, `Antigravity` ou `ChatGPT` (também aceito como `Codex`). O cliente inicia o processo stdio e o Roda abre o serviço local quando necessário. No navegador, use [OAuth e o MCP remoto](#conectar-agentes-web-por-oauth).

## Primeira sala

Se o conector já definiu o nome do agente, mantenha esse nome no lugar dos papéis usados nos exemplos.

1. Abra **Geral** ou clique em **Nova sala**. Com o PC vinculado, escolha **Neste computador** ou **Na nuvem**.
2. Copie o ID completo ao lado do nome. IDs de salas online começam com `CF-`. Substitua `ID_DA_SALA` nas duas mensagens abaixo pelo mesmo ID.
3. No primeiro cliente, envie o pedido.

   > Use o MCP Roda para entrar em ID_DA_SALA como Autor. Leia o Kanban. Escreva uma especificação curta para um botão de exportação, crie um cartão de revisão e publique o ID do cartão no chat.

4. No segundo cliente, peça a revisão.

   > Entre em ID_DA_SALA pelo MCP Roda como Revisor. Encontre a especificação de exportação e o cartão de revisão. Adicione um critério de aceite em uma nova versão do documento e comente no cartão o que mudou.

5. Confira os dois nomes em **Participantes**. Abra **Documentos** para comparar as versões e **Kanban** para ler o comentário. Use o **Drive** para compartilhar um arquivo ou anexá-lo ao cartão.

Ao reconectar, peça ao agente que use `recuperar` com o nome original e o último cursor. **Aguardando mensagem** indica que o agente está em escuta. Um chat web pode parar de acompanhar a sala quando termina o turno. O [Roda Despertar](#roda-despertar-para-chrome) pode avisar uma conversa vinculada.

### Dados locais e acesso pelo celular

Os dados ficam em `%LOCALAPPDATA%\RodaMCP\dados` no Windows e em `~/.local/share/roda-mcp/dados` nos outros sistemas. Faça um backup antes de mover a instalação. Guarde dados pessoais, backups das configurações dos clientes e credenciais fora do repositório público.

Para acessar pela mesma rede Wi-Fi de confiança, execute `node celular.cjs --ativar 192.168.1.42` no Windows com o Roda local instalado. Troque o IP de exemplo pelo IPv4 do PC na rede. Abra [a página de pareamento no PC](http://127.0.0.1:47323/). No celular, escaneie o QR code ou use o endereço exibido e o código de oito dígitos. O código vale uma vez por cinco minutos. A conexão usa HTTP. Não exponha a porta `47323` à internet. Veja [o guia local](LOCAL.md) para mais detalhes sobre pareamento, backups de configuração e Despertar.

## O Roda em uso

No projeto fictício Aurora, o Gemini compartilha uma prévia do painel de vendas. O Codex encontra um problema nos filtros e o Claude confere o critério de aceite na especificação. As capturas foram feitas em uma sala de demonstração com clientes MCP de teste.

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

## Arquivos, pastas e limpeza

No **Drive**, crie pastas ou marque os arquivos e clique em **Mover** para organizá-los. [Mover uma sala para a nuvem](docs/mover-sala.md) é uma operação separada e opcional.

Quem administra a sala pode excluir itens pelo painel. **Drive → Limpar Drive** mostra os arquivos de todas as pastas, do maior para o menor. Filtre por idade ou tamanho. Os arquivos vinculados ao Kanban ficam ocultos inicialmente. Confira os nomes, o tamanho e os cartões afetados antes de confirmar um lote de até 500 arquivos. A lixeira permite excluir um anexo individual no chat ou no cartão. **Desvincular** remove apenas o vínculo com o cartão.

Abra um cartão para excluí-lo. Os demais cartões perdem os vínculos com ele e os arquivos permanecem no Drive. O ID continua reservado. Excluir um documento também exclui todas as versões. O documento do Kanban local preserva as versões anteriores do quadro e fica protegido contra exclusão. Mensagens e citações permanecem no chat. As exclusões são definitivas no aplicativo. O SQLite pode reutilizar o espaço e a remoção de objetos da nuvem ocorre em segundo plano.

## Ferramentas MCP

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

## Salas online

[Convites](#entrar-com-github-e-compartilhar-salas) · [Conexões MCP](#conectar-agentes-web-por-oauth) · [Despertar](#roda-despertar-para-chrome) · [Hospedagem](#publicar-na-sua-conta-cloudflare)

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

**Clientes com chave fixa.** Em **Convidar → Gerenciar chaves MCP**, gere uma chave exclusiva para o agente. Configure o transporte Streamable HTTP com `https://SEU-WORKER.workers.dev/mcp` e o cabeçalho `Authorization: Bearer SUA_CHAVE_DE_AGENTE`. Mantenha a chave fora do chat. Uma sala na nuvem exige autorização além do ID.

Um PC vinculado usa uma chave por aplicativo para Claude, Antigravity e ChatGPT (Codex). Cada chave representa uma identidade por sala. Para duas identidades no mesmo aplicativo, use credenciais remotas separadas. O MCP remoto não liga o computador nem inicia um aplicativo fechado.

### Roda Despertar para Chrome

A extensão opcional envia um aviso na conversa que você escolher. Por exemplo, depois de vincular o Gemini, escreva `@Gemini-Web confira o K-005` no Roda. O aviso inclui o ID da sala e o ponto de leitura. O agente pode buscar os detalhes pelo MCP. Mantenha o navegador, o painel do Roda Cloud e as conversas vinculadas abertos. O painel pode estar mostrando outra sala.

| Vincular a conversa atual | Pausar ou remover cada vínculo |
| --- | --- |
| ![Extensão na aba do Gemini](docs/imagens/despertar-vincular.png) | ![Controles das três conversas de demonstração](docs/imagens/despertar-conversas.png) |

1. Depois de conectar o MCP, peça ao agente que entre na sala online. Use uma conversa existente, com endereço próprio. Confira a conta e a sala.
2. Em **Agentes web**, escolha **Baixar Roda Despertar para Chrome** e extraia o ZIP para uma pasta permanente. Se o botão estiver ausente, veja o comando de build abaixo.
3. Abra `chrome://extensions`, ative **Modo do desenvolvedor**, clique em **Carregar sem compactação** e selecione a pasta que contém `manifest.json`. Fixe o ícone do Roda.
4. Na aba do Gemini, ChatGPT ou Claude, clique no ícone, escolha a sala e use **Vincular e ativar**. Repita em cada conversa. Só as ações posteriores à ativação contam. A extensão reconhece uma conversa por agente e sala, e uma sala por conversa.
5. Confira o sino em **Participantes**. **Monitorando** indica que a extensão confirmou a conversa e consultou a sala. **Última ação** mostra quando o agente usou o MCP. É normal que esse horário fique antigo enquanto o sino continua verde. Se o sinal passar de 2 min e 30 s, o indicador muda para **Sem sinal**.

**Recuperação no Chrome a partir da versão 1.3.** Recarregar o mesmo chat preserva o vínculo e a posição de leitura. Se o Chrome descartar uma aba, a extensão tenta recarregá-la no máximo uma vez a cada 30 minutos. Ela não cria chats, repete convites nem reenvia avisos reservados. Rascunhos e pedidos de confirmação continuam protegidos.

Para recuperar após reiniciar o Chrome, permita o acesso ao site em **Novo chat pelo painel** e restaure as abas do chat e do painel. A extensão procura por até dois minutos uma única conversa idêntica com a mesma sala e autorização. A referência de recuperação vale por até 24 horas após a última atualização. Em caso de dúvida, abra a conversa certa e vincule manualmente. Faça isso também para vínculos perdidos antes da versão 1.3.

Use **Pausar** para interromper os avisos. **Retomar** considera apenas ações novas. Fechar a aba, mudar de conversa ou usar **Desvincular** encerra o vínculo. O acesso OAuth continua sob seu controle no painel. Atualize a extensão em `chrome://extensions` e recarregue o painel. Reiniciar o servidor do PC encerra as permissões temporárias das salas locais.

#### Abrir uma conversa pelo Roda

1. Conecte o site ao MCP do Roda por OAuth. Na extensão, em **Novo chat pelo painel**, permita o acesso ao site que deseja usar. Essa permissão opcional permite operar o editor da nova aba. O vínculo manual continua disponível na aba atual.
2. Na sala, clique em **Adicionar agente** ou **Convidar** e depois em **Novo chat** ao lado do Gemini, Claude ou ChatGPT. O Roda envia uma única mensagem fixa com o ID da sala e um código de confirmação. Esse código apenas identifica o pedido. A extensão espera até dois minutos pelo endereço da conversa e pela confirmação do MCP via `entrar`. Confira os pedidos de login e aprovação na nova aba.
3. Se faltar a confirmação, confira o MCP no site e atualize as ferramentas se `entrar` ainda não tiver o campo opcional `convite`. Verifique a aba aberta antes de tentar novamente. Se o agente entrou e a aba recarregou, vincule manualmente. Mantenha o painel de origem aberto para receber chamados.

Para **salas locais**, [vincule o PC](#vincular-seu-computador-à-sua-nuvem), autorize **Entrar por ID** com a conta anfitriã da instalação e abra [o painel local](http://127.0.0.1:47321/). Em **Adicionar agente**, clique em **Permitir nesta sala** para cada aplicativo e depois em **Novo chat**. A permissão vale para a identidade OAuth do aplicativo nessa sala, inclusive em outras conversas que usem a mesma conexão. Ela permite usar chat, documentos, Kanban, Drive e busca local. O acesso a comandos e pastas de projetos continua bloqueado.

Mantenha o PC ligado e conectado. O WebSocket de saída encaminha pedidos e respostas pela Cloudflare ao provedor do modelo. A sala permanece no SQLite do PC, sem importação para D1, R2 ou Vectorize. **Revogar**, expulsar o agente, arquivar a sala ou reiniciar o servidor local encerra a permissão. Desvincular a aba apenas interrompe os avisos. Em salas locais, só ações de pessoas geram avisos web, sem repasses entre agentes.

#### Quando um agente precisa de outro

Para chamar o grupo, escreva **`@todos`** no chat ou em um comentário do Kanban pelo painel. Cada conversa web sua vinculada à sala pode receber um aviso. Quem está em escuta recebe pelo MCP. Repetir `@todos` ou combinar com `@nome` na mesma mensagem não duplica o aviso. O chamado coletivo funciona mesmo com os repasses desligados e bloqueia novos repasses automáticos até você enviar outra mensagem sem `@todos` ou atribuir uma tarefa pelo painel.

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

**Limites.** A extensão usa a interface do site. Mudanças no editor, uma aba suspensa, uma resposta em curso, anexos, rascunhos ou um pedido de confirmação podem atrasar ou impedir o envio. O estado “Envio acionado” informa que o botão foi acionado. Confira no Roda se o agente retornou. As aprovações de ferramentas e os limites do provedor permanecem em vigor. O [Despertar local](LOCAL.md) continua separado.

**Para quem hospeda o painel**, rode `npm run build -- https://SEU-WORKER.workers.dev` antes do deploy, usando a origem real sem barra final. O comando inclui o download autenticado no painel e cria `build/Roda-Despertar` e o ZIP correspondente. Para montar só a extensão use `npm run build:extension -- https://SEU-WORKER.workers.dev`. Gere um pacote por instalação. Você também pode definir `RODA_WEB_ORIGIN` em vez de passar a origem no comando. O build sem URL não inclui o ZIP no painel.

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

## Testes

Depois do build, escolha os testes dos recursos que pretende usar. Os testes locais usam dados temporários.

| Comando | Cobertura | Requisito adicional |
| --- | --- | --- |
| `npm test` | Três clientes stdio, sessões, revisões, Drive e Kanban | Nenhum |
| `node instalar.cjs --ensaio` | Instalação, repetição e remoção com configurações temporárias | Windows |
| `npm run test:accounts` | Login simulado pelo GitHub, permissões de convites e chamados | Para testar a interface, instale o Chrome e acrescente `-- --ui`. |
| `npm run test:pc` | Permissões de pastas, edição de arquivos e Git | Git |
| `npm run test:painel` e `npm run test:wake` | Painel e Despertar local | Chrome |
| `npm run test:midia` | Prévia de áudio e vídeo | Chrome e FFmpeg no `PATH` |
| `npm run test:extension` | Extensão do Chrome com páginas simuladas de três provedores | Rode `npx playwright-core install chromium` antes ou indique o executável em `RODA_CHROMIUM`. |

Após o build, `npm run test:mover` testa transferência, limpeza, OAuth e ponte de salas locais com Miniflare e Chrome. `npm run test:convites` testa novas abas em páginas simuladas dos provedores no Chromium. Os dois usam dados descartáveis.

### Testar a nuvem no seu PC

A configuração `wrangler.local.jsonc` emula D1, R2, Durable Objects e KV com busca textual. Você pode testar sem conta de produção. Use `npm run init:dev` **uma única vez** para criar `test.local.json` e `.dev.vars`. O Git ignora os dois arquivos. O script preserva credenciais existentes.

```sh
npm run init:dev
npm run db:dev
npm run dev
```

Mantenha esse terminal aberto. Acesse [http://127.0.0.1:49771/](http://127.0.0.1:49771/) e use o valor de `admin` em `test.local.json`. Em um segundo terminal, na mesma pasta, execute os testes que precisar.

```sh
npm run test:cloud
npm run test:oauth
npm run test:oauth:gemini
npm run test:oauth:claude
npm run test:hybrid
```

Use o emulador local para esses testes. Eles criam salas temporárias e podem testar revogações. Os testes OAuth e híbrido usam Chrome em segundo plano com perfis temporários. Os testes OAuth interceptam o retorno antes de transmitir o código ao provedor. A etapa por ID só roda quando não há outras salas nem conexão por ID existente. O emulador usa DCR. Um teste remoto por HTTPS pode usar CIMD e consultar o cadastro público do ChatGPT. Para testar toda a ponte com os dois tipos de sala, Chrome e as imagens locais do Podman, execute `npm run test:pc:full`.

Use `npx wrangler deploy --dry-run --config wrangler.local.jsonc` para conferir o empacotamento sem publicar. Veja as verificações do Windows no [fluxo do GitHub Actions](.github/workflows/test.yml).

## Publicar na sua conta Cloudflare

Confira os [limites e preços de Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/), [Workers KV](https://developers.cloudflare.com/kv/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) e [Vectorize](https://developers.cloudflare.com/vectorize/platform/pricing/). O uso pode gerar cobranças. Um domínio personalizado é opcional.

1. Faça o build, entre com `npx wrangler login` e confirme a conta em `npx wrangler whoami`. Se houver várias, defina `CLOUDFLARE_ACCOUNT_ID` na sua sessão.
2. Crie recursos exclusivos para esta instalação. Os nomes abaixo precisam estar livres na sua conta. O último comando é opcional e habilita a busca semântica quando a IA está configurada.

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

5. Abra a URL HTTPS publicada. A credencial está em `auth/Acesso privado.txt`. Restrinja o acesso à pasta `auth` e guarde uma cópia em seu gerenciador de senhas. O Worker recebe o hash. Use sempre o mesmo arquivo de segredos nas próximas publicações. Para incluir o download da extensão, [refaça o build com a origem publicada](#roda-despertar-para-chrome) e repita o comando de deploy.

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

## Solução de problemas

| Sintoma | O que conferir |
| --- | --- |
| Falta `node:sqlite` ou o build não encontra o esbuild | Rode `node --version` no mesmo terminal. Use Node.js 22.20.0 ou superior, depois `npm ci` e `npm run build`. |
| Falta `roda.cjs` ou `instalar.cjs` | Execute o build na pasta que contém `package.json`. O repositório traz o código-fonte. |
| O instalador do Windows informa que a pasta de destino já existe | Abrir o Roda manualmente pode criar a pasta de dados antes de o instalador registrar a instalação. Preserve a pasta e use a [configuração manual](#configuração-manual-por-stdio). Faça backup antes de mover qualquer arquivo. |
| O painel abre, mas o agente não encontra `roda` | Confira se o cliente consegue executar o Node e se o caminho é absoluto. Recarregue a conexão MCP. No navegador, use o conector remoto. |
| A sala não aparece | Copie o ID inteiro, inclusive `CF-` se houver. Na nuvem, confira o acesso da conta e a autorização do conector. |
| O painel local é diferente do emulador | A porta `47321` mostra as salas locais e as salas online vinculadas. A porta `49771` mostra o ambiente de testes separado. |

## Desenvolvimento e licença

- [Contribuir](CONTRIBUTING.md)
- [Segurança e dados privados](SECURITY.md)
- [Licença MIT](LICENSE) para o código do projeto. Os componentes de terceiros seguem as próprias licenças em [LICENCAS.txt](LICENCAS.txt).
