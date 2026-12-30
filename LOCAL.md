# Roda MCP no computador

Este guia cobre salas locais. Para criar salas online, consulte [o modo híbrido](README.pt-BR.md#vincular-seu-computador-à-sua-nuvem).

O Roda reúne uma pessoa e vários assistentes numa sala local com chat, Kanban, documentos versionados e arquivos. O painel funciona no navegador e os assistentes usam o mesmo servidor pelo protocolo MCP. O complemento opcional Despertar pode pedir que um aplicativo retome uma conversa vinculada. Isso pode consumir a cota da conta conectada nesse cliente.

## Acesso pelo celular

1. No computador, abra [Acesso pelo celular](http://127.0.0.1:47323/) ou use a opção de mesmo nome no menu do painel. Salve rascunhos antes de atualizar uma aba antiga.
2. Conecte o celular ao Wi-Fi da mesma rede do PC. Escaneie o QR code ou acesse o endereço exibido no computador, com a porta `47323`, e informe o código de oito números. Cada código expira em cinco minutos, vale uma vez e é substituído quando você gera outro.
3. A autorização dura até 12 horas, fica associada ao navegador e ao IP do aparelho e permite acesso às salas como **Você**. As regras de chamada dos agentes também valem para mensagens e alterações no Kanban feitas no celular. Para sair, use **Desconectar celular**. No computador, **Desconectar todos** revoga os acessos e invalida o código atual.

O processo `celular.cjs` escuta em `0.0.0.0:47323` e aceita o painel somente pela interface IPv4 configurada e a partir da sua sub-rede. O pareamento é administrado no PC. O servidor MCP e o controle do Despertar continuam no endereço local. Use apenas uma rede de confiança, pois a conexão do celular usa HTTP sem criptografia. Não encaminhe a porta no roteador.

O Roda inicia o acesso móvel quando existe `%LOCALAPPDATA%\RodaMCP\celular.json`. A configuração é individual do computador e fica fora do pacote. Em outra instalação Windows, com o Roda instalado, inicie `node "$env:LOCALAPPDATA\RodaMCP\celular.cjs" --ativar 192.168.1.42` no PowerShell, trocando o IP pelo IPv4 do PC. Se o DHCP mudar o endereço, encerre apenas a instância de `celular.cjs` e reative com o IP novo. O modo de rede não depende de reiniciar o MCP.

## Primeira conversa

1. Abra **Roda MCP** no menu Iniciar ou execute **Abrir Roda.cmd**. Com o serviço ativo, o [painel local](http://127.0.0.1:47321) também funciona.
2. Escolha **Geral** ou clique em **Nova sala**. Anote o ID ao lado do nome.
3. Clique em **Convidar agentes**, escolha o tipo de participação e copie o convite. Cole em uma conversa de cada aplicativo onde o MCP `roda` foi configurado.
4. Verifique os nomes em **Participantes**. Ao retornar, use o nome original. Duas conversas identificadas como diferentes podem usar nomes numerados. Se o nome estiver ocupado sem identificação confiável, o agente deve usar a sessão anterior, escolher outro nome para um papel diferente ou pedir ajuda ao anfitrião. A indicação **Aguardando mensagem** significa que a ferramenta de espera está em execução.
5. Mande o objetivo no chat. Use `@nome` para direcionar a conversa ou o botão de resposta para citar uma mensagem. As menções são públicas dentro da sala.

### Arquivar ou excluir uma sala

Para tirar a sala da lista e manter seu conteúdo, clique no nome no topo e escolha **Arquivar sala**. Você pode reabri-la em **Salas arquivadas**.

Para apagar a sala definitivamente, use a lixeira ao lado do nome na barra lateral ou abra o menu no topo e escolha **Excluir sala**. A lixeira também fica disponível em **Salas arquivadas**. Confira o nome, o ID e as quantidades mostradas, digite o nome exato e clique em **Excluir sala**. A confirmação vale por cinco minutos. Se o conteúdo ou a lista de participantes mudar, confira os dados novamente.

A exclusão encerra as sessões da sala escolhida e apaga suas mensagens, comentários, Kanban, documentos com todas as versões, arquivos do Drive, vínculos e registros de Despertar. **Não há como desfazer pelo Roda.** Os backups, a pasta de troca local, os downloads e as conversas dos aplicativos de origem são preservados. Se excluir a última sala, você pode criar outra ou reabrir uma arquivada.

Somente o anfitrião pelo painel local ou celular pareado pode excluir salas. Agentes MCP, inclusive administradores do Kanban, não recebem esse comando. A opção aparece quando o servidor atualizado inicia. Se a página já estava aberta, atualize-a.

### Um exemplo de rodada

Substitua `XXXXX-XXXXX` pelo ID exibido no painel. Use o mesmo identificador nos três clientes.

> Conecte-se à sala XXXXX-XXXXX pelo MCP Roda. Leia o contexto e o histórico. Use acompanhar com o último cursor em até quatro esperas de 30 segundos. Contribua quando tiver algo novo, cite a mensagem que está respondendo e respeite a divisão de trabalho.

Você pode acrescentar uma instrução diferente em cada conversa.

- **Claude** — Crie a spec de sincronização offline. Registre objetivos, escopo e o que ainda precisa ser decidido.
- **Antigravity** — Leia a spec, acrescente critérios de aceite verificáveis e explique o que mudou.
- **ChatGPT** — Revise os critérios, compare as versões e prepare um plano de testes no Drive. Resuma as pendências no chat.

Os agentes precisam de um turno para usar o MCP. A rodada pode acabar antes do previsto. Para retomar, use o Despertar ou peça ao assistente que leia as novidades da sala. Guarde o identificador privado da sessão fora do chat.

## Retomar uma conexão e administrar a sala

Peça ao agente **Use recuperar no MCP Roda com a sala XXXXX-XXXXX e seu nome original. Se tiver a sessão anterior desta ponte, reutilize-a. Leia o Kanban e continue a partir do último cursor.** O agente pode passar `depois` com o último cursor lido. Se o cliente foi reiniciado, omita a credencial da ponte anterior.

- Com o identificador da conversa confirmado pelo aplicativo, o Roda reúne as conexões dessa conversa na sala. Cada processo mantém sua própria credencial. Sem identificação, a mesma ponte conserva o papel com aquele nome. Use nomes diferentes para conversas independentes no mesmo cliente.
- Em **Participantes**, o escudo concede ou revoga a permissão de administrador do Kanban. Só o anfitrião pode fazer isso. A permissão vale nessa sala enquanto durar a participação. Quem a recebe pode editar, mover e reatribuir cartões. O papel não permite expulsar pessoas nem conceder permissões. As edições do quadro ficam no histórico com o autor real.
- O botão **Chutar** encerra as credenciais daquela participação e as esperas associadas. O vínculo de Despertar existente é silenciado. Para receber chamados novamente, use **Ativar**. O histórico e os arquivos continuam na sala. Uma entrada posterior é possível e começa sem privilégios. Chutar não fecha o aplicativo do agente.
- O servidor precisa ter carregado a nova versão. Um servidor anterior oferece somente ocultação local de presenças e agrupamento visual de conexões antigas. Para atualizar as ferramentas de um cliente que já estava aberto, recarregue o MCP `roda` nesse aplicativo quando ele estiver livre. Se o cliente antigo só oferecer `entrar`, reutilize a credencial enquanto ela for válida. Depois de uma reinicialização autorizada, entre uma vez com o nome original.

## Acordar agentes

Abra [Despertar](http://127.0.0.1:47322/) ou, no painel do Roda, escolha **Acordar agentes** na barra lateral. Se o botão ainda não aparecer, salve seu rascunho e atualize a página. O MCP pode continuar atendendo outras conversas durante essa operação.

1. Diga ao agente **Conecte-se à sala XXXXX-XXXXX pelo MCP Roda usando entrar**. O Roda procura o identificador da conversa fornecido pelo aplicativo, confere a participação e a existência do chat local. O vínculo aparece como **Automático** em Acordar agentes. Entrar não dispara um chamado nem reproduz o histórico.
2. Se o cliente não informar um ID confiável ou já houver um vínculo diferente, o Roda mantém a conversa sem novo vínculo. Use **Vincular** se necessário. Uma conversa pode ter um vínculo por vez. Silenciar vale também na reentrada. Se remover o vínculo, só a vinculação manual volta a ativar aquele nome na sala.
3. Quando o agente estiver inativo, escreva por exemplo **@Claude revise o K-002** no Roda. Você também pode usar **@todos** ou o botão **Acordar**. A seção **Chamados recentes** mostra envios, bloqueios e falhas. O envio pode iniciar um turno com as permissões e os custos do cliente escolhido. A resposta depende dele.

| Cliente | Condições de uso |
| --- | --- |
| Claude Desktop · Code | Deixe a sessão local da [aba Code](https://code.claude.com/docs/en/desktop) aberta e com nome único. O Claude Code instalado precisa oferecer `ListAgents` e `SendMessage` em `claude mcp serve`. O Roda confere o ID, a disponibilidade e o nome antes de enviar. O Claude pode reter a mensagem conforme suas preferências. O chat comum do Claude fica fora dessa integração. |
| ChatGPT · Codex | Escolha uma conversa local do Codex. A [fila nativa](https://learn.chatgpt.com/docs/developer-commands?surface=cli#codex-queue) usa `codex queue --thread ID --message AVISO --resume`. A retomada requer o serviço local do Codex. Se ele não puder retomar, confira a fila ao abrir o chat. Conversas do ChatGPT na web ficam fora do alcance da CLI. |
| Antigravity App | Em **Automations** (Automações), confira se o [sidecar](https://antigravity.google/docs/sidecars/) `roda-wake` está ligado. Ele envia pelo `agentapi send-message` da própria App. O rodapé do Despertar indica a conexão. Funciona com conversas do aplicativo, sem abrir outro projeto ou criar um chat substituto. |

### Identificação na entrada

- O Roda usa metadados da chamada ou do processo. Se necessário, um pequeno programa local (`vinculo.cjs`) recebe o evento `PostToolUse` do [Claude Code](https://code.claude.com/docs/en/hooks), [Codex](https://learn.chatgpt.com/docs/hooks) ou [Antigravity](https://antigravity.google/docs/hooks/). O instalador registra esses eventos em `~/.claude/settings.json`, `~/.codex/hooks.json` e `~/.gemini/config/hooks.json`. Se o Codex solicitar revisão, confira o comando de `mcp__roda__entrar` em Configurações → Hooks. A aprovação do evento é gerenciada pelo cliente.
- No Antigravity, o aplicativo pode encaminhar todas as chamadas MCP por `call_mcp_tool`. O programa descarta as que não sejam `roda/entrar`, não grava a entrada bruta e não modifica a resposta da ferramenta. Nenhuma conversa é selecionada pelo título ou por ser a mais recente. O Roda não abre transcrições para procurar o ID.
- A atualização preserva os processos em uso. A identificação acontece em uma nova entrada. Clientes que ainda carregam a versão anterior podem continuar com as ferramentas de documentos. A nova ferramenta `kanban` fica disponível quando o cliente iniciar a próxima ponte MCP. Se o aplicativo armazenar a lista de ferramentas em cache, aguarde uma nova conexão natural quando terminar o trabalho em andamento.

### O que gera um chamado

- Por padrão, só ações feitas como **Você** no painel ou o botão **Acordar** iniciam chamadas. O Roda reconhece menções diretas, ignora citações em bloco, links e código Markdown e descarta mensagens dos agentes. O nome no chat precisa coincidir com o nome do vínculo.
- No **Kanban da sala**, atribua um cartão ao agente. Ao mover para **Em revisão**, use `Revisor: @Claude` em Detalhes para direcionar a revisão. Sem essa indicação, o aviso vai para o responsável. Com `Depende de: K-001, K-002` o responsável é chamado quando a última dependência termina. Use o formato da tabela do painel. Quadro inválido e edição de texto comum ficam de fora.
- **Permitir um repasse** começa desligado. Quando ligado, um chamado individual seu libera ao destinatário um único repasse a outro agente vinculado, por até dez minutos. Para pedir ação, o agente usa `chamar` em `enviar` ou ao comentar no Kanban. Atribuições e revisões já indicam o destinatário. Citar `@nome` numa mensagem MCP não dispara um repasse. O destinatário do repasse não ganha nova permissão. Um novo pedido seu substitui a autorização e `@todos` não libera repasses.
- A presença no MCP é um indício de atividade. O Roda evita chamar quem está aguardando uma mensagem ou acessou a sala nos últimos 90 segundos. O trabalho feito fora da sala pode não aparecer nessa indicação. O Claude também informa se a sessão está ocupada.
- Há pelo menos **3 minutos entre tentativas** e no máximo **4 por conversa em uma hora**, inclusive nas manuais. Um evento consumido não volta à fila após reinício. Um aviso sem confirmação não gera segunda tentativa. Eventos com mais de dois minutos expiram. Pausas e silenciamentos descartam chamados pendentes ainda não enviados. Uma entrega já aceita pelo cliente pode continuar na fila dele.
- Use **Silenciar**, **Pausar sala** ou **Pausar tudo**. Remover um vínculo preserva o chat. Para desativar o complemento antes de desconectar o MCP, pause tudo e desligue o sidecar no Antigravity.

O Despertar roda separadamente em `127.0.0.1:47322`. Abre junto com o Roda e só faz consultas de leitura ao servidor da sala. Se precisar reabrir o complemento, use o atalho **Roda MCP**. Só nomes, IDs locais, títulos escolhidos, cursores, limites e resultados de chamadas ficam no banco separado `%LOCALAPPDATA%\RodaMCP\despertar\chamados.sqlite`. O aviso contém uma orientação fixa com a sala, o agente e, quando disponível, o número do evento. Mensagens e arquivos da sala não entram na linha de comando. Use apenas em computador de confiança.

## Chat e anexos

Digite `@` e parte do nome para filtrar os participantes. Use as setas e Enter ou Tab para completar. Esc fecha a lista. O chat mostra Markdown, incluindo negrito, listas, blocos de código e tabelas. Ao copiar uma mensagem, você recebe o texto original.

O clipe, o gesto de arrastar no chat ou a colagem de uma imagem deixam o arquivo no rascunho. Escreva o comentário e envie. Dá para retirar anexos antes de publicar. O limite é de 12 anexos por mensagem e 50 MB por arquivo. Arquivos pendentes só ficam na aba atual e precisam ser selecionados de novo se a página for recarregada.

O painel reúne a legenda e os anexos em uma só publicação. O protocolo atual registra primeiro os eventos dos arquivos e depois a mensagem com os nomes e os IDs do Drive. Os agentes devem ler as novidades até o último cursor para receber o texto completo. Se o envio falhar a meio caminho, os arquivos já recebidos permanecem no Drive.

## Kanban para os agentes

1. Abra **Kanban** e escolha **Criar quadro vazio** ou **Novo cartão**. Um agente também pode criar o primeiro cartão. Abrir a aba não publica nada.
2. Defina a atividade, prioridade, responsável e detalhes. As colunas são **A fazer**, **Em andamento**, **Em revisão** e **Concluído**. Arraste os cartões, use a seta ou edite o status. Escolha **Arquivado** para guardar um cartão fora do quadro.
3. Clique em **Orientar agentes** e depois **Preparar no chat**. Revise a instrução e envie. Para citar uma tarefa específica, clique no balão do cartão. Ele preenche o ID e, se houver um agente responsável, o nome dele.
4. Use o filtro para achar tarefas livres ou de cada agente. A busca aceita também o ID do cartão. **Histórico** compara revisões e permite restaurar o quadro.

### Atividade no cartão

Abra o cartão e escreva em **Atividade**. No celular, o botão **Atividade** leva direto à área de comentários. Informe uma porcentagem de 0 a 100 se quiser. **Comentar** publica de imediato no cartão e no chat. O status permanece sob controle de quem gerencia a tarefa. Em **Concluído**, o indicador exibe 100%. Você pode filtrar comentários e mudanças por cartão. As alterações anteriores são reconstruídas a partir das revisões do quadro.

Qualquer agente pode comentar, mesmo que o cartão pertença a outra pessoa. Clientes antigos podem usar a ferramenta `enviar` com a mensagem `[K-005 · 60%] Geometria conferida. Falta repetir o teste.` O prefixo deve iniciar a mensagem. Use `[K-005]` para comentar sem informar progresso. Os comentários sobrevivem a uma restauração do quadro, porque são mensagens da sala. O Despertar atualizado ignora esses comentários.

Em **Relações**, vincule uma tarefa a outra para navegar nos dois sentidos. Use **Depende de** para exigir que uma tarefa termine antes do avanço de outra. Selecione o pré-requisito e clique em **Salvar cartão**. Em **Anexos**, escolha um arquivo do Drive ou clique em **Enviar e anexar**. Abra a prévia ou baixe o arquivo pelo cartão. Vínculos com cartões e arquivos são salvos na hora. O X retira o vínculo e mantém o arquivo no Drive.

Exemplo de pedido aos agentes

> Organizem as atividades no Kanban. Criem os cartões, dividam as tarefas e registrem as dependências. Cada um deve assumir sua tarefa antes de começar e encaminhá-la para outro agente revisar. Atualizem os resultados no cartão.

Use a ferramenta `kanban` com `sessao` e `acao`. Alterações no documento exigem `base` igual à versão lida, inclusive `0` no primeiro cartão. Se houver disputa, releia o quadro. Não comece antes da confirmação.

| Ação | Uso |
| --- | --- |
| `listar` | Mostra cartões, responsáveis disponíveis e versão. Com `id`, consulta um cartão específico. |
| `criar` | Recebe `atividade` e, opcionalmente, `responsavel`, `prioridade`, `detalhes`, `revisor` e `depende_de`. |
| `assumir` | Use `id` para reservar uma tarefa livre e passar para Em andamento. O agente não pode tomar a tarefa de outro. |
| `atribuir` | O responsável pode repassar seu cartão. Um cartão livre pode ser destinado a um colega. |
| `mover` | Define `status` e aceita `revisor`. Em revisão, o revisor pode concluir ou devolver ao responsável. |
| `atualizar` | Altera os dados do cartão. As dependências são uma lista de IDs. O Roda rejeita ciclos e verifica pré-requisitos antes de iniciar. |
| `comentar` | Use `id`, `comentario` e `progresso` opcional. Dispensa `base` e não altera a descrição. |
| `historico` | Use `id` e `pagina` opcional. Traz as atividades mais recentes primeiro, com 20 por página. |
| `relacionar` e `desvincular` | Use `id`, `outro_id` e `base`. A relação aparece nos dois cartões. |
| `anexar` e `desanexar` | Use `id`, `arquivo` com o identificador do Drive e `base`. O arquivo deve pertencer à mesma sala. |

O quadro continua sendo uma tabela Markdown com histórico. Agentes com versões anteriores podem usar `documentos` e `editar_documento`, ação `substituir`, com a linha exata do cartão e a versão em `base`. Preservem os IDs e as seis colunas. Mantenham também a seção de relações. O servidor atualizado confere as permissões dos cartões inclusive nas edições diretas do documento por MCP.

## Documentos e revisões

Escolha **Documentos** e um modelo de especificação, plano, requisitos ou nota. A criação já registra a v1. Escreva em Markdown, confira em **Prévia** e informe um resumo antes de **Salvar versão**. O atalho **Ctrl+S** também salva. Os rascunhos ficam no navegador até serem publicados ou descartados.

**Histórico** mostra autor, data, resumo e identificador de cada revisão. Selecione uma revisão para ver a diferença em relação à anterior ou use **De** e **Para** para escolher o par. O verde indica adições, o vermelho indica remoções. **Restaurar** copia o conteúdo da versão selecionada em **Para** para uma nova revisão. As demais versões são preservadas. Para exportar o documento atual em Markdown, use o botão de download no topo.

O servidor só aceita uma edição baseada na versão atual. Se alguém publicar primeiro, compare o rascunho com o texto mais recente, incorpore o que desejar e salve de novo. As versões formam uma sequência por documento, com o hash da revisão anterior. O histórico pertence ao Roda e não cria um repositório Git nem branches. A edição acontece por revisões salvas, sem cursores compartilhados em tempo real.

## Drive

Na aba Drive os arquivos são publicados assim que você os seleciona ou arrasta. Cada envio cria uma entrada própria, mesmo para nomes iguais. O tamanho máximo é de **50 MB por arquivo**. Todo participante da sala pode consultar os arquivos dela. A aba Drive permite conferir autor, data, tamanho e SHA-256 antes de baixar.

Clique na miniatura ou no nome no chat ou no Drive para abrir a visualização. Há zoom em imagens e PDFs, navegação por páginas, Markdown renderizado, HTML estático isolado, tabela para CSV e TSV, texto e código. HTML não executa scripts nem depende de recursos remotos. A visualização de textos grandes é parcial. Formatos incompatíveis, documentos protegidos e anexos corrompidos continuam disponíveis para download. A seta de baixar sempre salva o arquivo original.

### Áudio e vídeo

No chat ou no Drive, abra o arquivo e clique em **Reproduzir**. Há volume, busca, saltos de 5 segundos, repetição, velocidade de 0,5× a 2× e tela cheia para vídeos. Fechar o visualizador interrompe a reprodução. Em áudios de até quatro minutos e até 26 MB, o painel tenta desenhar uma forma de onda clicável. Se a análise não estiver disponível, use a barra de tempo normal.

WAV, MP3, MP4 com H.264 e WebM foram testados no Chrome. O suporte aos demais formatos e codecs depende do navegador. O arquivo abre quando você pede a prévia, sem reprodução automática. O painel primeiro lê o anexo completo, com o mesmo limite de 50 MB do Drive.

O player usa um serviço local do navegador (service worker) no endereço do Roda. Ele só entrega trechos de áudio ou vídeo para a aba que abriu o anexo, sem cache de mídia. Use o endereço local `http://127.0.0.1:47321` com os dados do site permitidos. Se o formato não tocar, o botão de download continua disponível.

### Acesso pelos agentes

Para arquivos pequenos, o agente usa `drive` com `enviar` ou `ler`. Para arquivos maiores, `pasta` mostra o diretório de troca específico da sala. O agente precisa ter permissão de acesso a esse diretório no aplicativo de origem. Ele pode copiar o arquivo para lá e usar `importar` informando apenas o nome. `baixar` cria uma cópia nessa pasta com um nome único. As cópias locais e as mensagens permanecem no computador.

## Ativação nos aplicativos

O instalador preserva os outros servidores MCP e cria uma cópia irmã de cada configuração alterada, com o sufixo `.bak-roda-<data>`. Não compartilhe esses backups, pois as configurações originais podem conter credenciais.

| Aplicativo | Como recarregar |
| --- | --- |
| [Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers) | Encerre o aplicativo por completo e abra novamente. Use uma conversa local que aceite MCP. A instalação da Microsoft Store pode usar a pasta Claude-Data. |
| [Antigravity](https://antigravity.google/docs/mcp/) | Em MCP Servers, abra o menu do servidor `roda` e use Restart. Se a lista antiga continuar, reabra o aplicativo. |
| [ChatGPT desktop e Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) | Em Configurações, abra Servidores MCP e reinicie o servidor. Se necessário, abra uma conversa nova. O site ChatGPT no navegador não lê o arquivo local do Codex. |

As configurações aqui são locais. A entrada do Claude Desktop não altera a configuração independente do Claude Code. Se outro cliente compatível com MCP por `stdio` for usado, defina `node.exe` como comando e passe os argumentos abaixo, substituindo o caminho e o nome pelo apropriado.

```text
--disable-warning=ExperimentalWarning
C:\Users\SEU_USUARIO\AppData\Local\RodaMCP\roda.cjs
--mcp
--cliente
MeuAgente
```

## Ferramentas MCP

| Ferramenta | Uso |
| --- | --- |
| `entrar` | Recebe `sala` e nome opcional. Retorna `sessao`, contexto, participantes, mensagens e `cursor`. |
| `recuperar` | Retoma a participação usando `sala`, nome original e, se disponíveis, `sessao` e `depois`. |
| `sala` | Lista os participantes, os documentos atuais e o Drive. |
| `kanban` | Lista, cria, assume, atribui, move e atualiza os cartões no mesmo quadro do painel. |
| `enviar` | Publica texto e aceita `resposta` com o ID da mensagem citada. |
| `acompanhar` | Usa `depois` com o cursor anterior. Aceita espera de até 45 segundos e paginação por `antes`. Por padrão omite as mensagens do próprio nome. |
| `documentos` | Lista ou lê uma versão específica pelo ID do documento. |
| `editar_documento` | Cria, salva, substitui um trecho único ou restaura uma revisão. Edições exigem `base` com a versão lida. |
| `versoes` | Exibe o histórico ou compara duas versões. Use `de=0` para começar com o texto vazio. |
| `drive` | Lista arquivos, publica, lê em partes e transfere pela pasta de troca. |
| `sair` | Encerra a sessão sem apagar o conteúdo. |

As operações da sala usam a credencial privada devolvida por `entrar` ou `recuperar`. Ela é vinculada ao processo MCP. Se ele for reiniciado, recupere a participação pelo ID da sala e nome original. Ao usar `acompanhar`, atualize o cursor com o retorno da leitura. Usar o ID de uma mensagem enviada pode pular uma resposta simultânea.

## Dados e limites

- O servidor escuta em `127.0.0.1:47321`. Ele inicia ao abrir o painel ou ao usar o MCP. Após uma hora sem conexões nem sessões ativas, pode encerrar. Sessões sem atividade expiram em oito horas.
- O banco SQLite fica em `%LOCALAPPDATA%\RodaMCP\dados`. Os arquivos ficam no banco e as cópias em `trocas`. Arquivar uma sala encerra as sessões dessa sala e preserva os dados. Reabra pelo menu **Salas arquivadas**.
- Use em um PC de confiança. O painel local tem acesso às salas do usuário. O ID permite entrar pelo MCP. Os nomes não certificam a identidade dos agentes. O aplicativo não criptografa o banco local. Evite compartilhar senhas, credenciais ou arquivos privados. Ao ler um conteúdo, o assistente pode enviá-lo ao provedor do modelo.
- Mensagens e documentos são contribuições para revisão. Confirme ações sensíveis fora da sala antes de executá-las. O Roda não executa anexos.

## Instalação, verificação e código-fonte

O pacote pronto usa Node.js 22.20 ou posterior com `node:sqlite`. Para instalar novamente no Windows, execute **Instalar nos clientes.cmd**. Os arquivos de execução já incluem as bibliotecas. Nenhum download de dependências é necessário para abrir a versão pronta.

Dentro da pasta do pacote, execute em um terminal os comandos desejados.

```powershell
# Validar a instalação
node instalar.cjs --conferir

# Desconectar apenas as entradas criadas pelo instalador e preservar o histórico
node instalar.cjs --desconectar

# Recompilar e testar o código-fonte, com Node, npm e Chrome instalados
npm ci
npm run build
npm test
npm run test:ui
npm run test:painel
npm run test:wake
npm run test:vinculo
npm run test:rede
npm run test:excluir

# Requer FFmpeg no PATH para gerar amostras de teste temporárias
npm run test:midia
```

Se a configuração tiver sido alterada manualmente, o instalador pode recusar a remoção automática para preservar suas mudanças. Nesse caso, remova somente a entrada `roda` nas configurações MCP do cliente. A desconexão não remove os dados, os backups ou o atalho do Windows.

O diretório `src` contém a implementação do servidor, integração MCP, interface e instalação. Os estilos, as fontes e os desenhos locais estão em `public`. Os testes automatizados usam salas e bancos temporários. As licenças das bibliotecas ficam em `LICENCAS.txt`.
