# Mover uma sala do PC para a nuvem

No painel local do computador vinculado, clique na seta junto ao nome da sala e escolha **Mover para a nuvem**. Confira o domínio, digite o nome da sala e confirme. Combine a mudança com os agentes antes de iniciar.

- A cópia inclui o chat com as respostas, as versões dos documentos, o histórico do Kanban, as relações entre cartões, as pastas e os arquivos do Drive.
- Durante a transferência, as edições da sala ficam pausadas. Mantenha o PC ligado. Você pode fechar a janela de progresso e voltar ao mesmo menu.
- O Roda confere os lotes gravados no D1 e o SHA-256 de cada arquivo lido do R2. A sala só aparece na nuvem depois da validação. Se houver falha, a origem continua disponível. Inicie novamente para retomar a cópia. Se a sala tiver mudado, a nova tentativa refaz a cópia em preparação.
- O destino é uma sala pessoal com ID iniciado por `CF-`. A sala anterior fica em **Salas arquivadas** no PC. Reabri-la cria duas linhas de trabalho independentes. Não há sincronização posterior.
- Compartilhe o novo ID com os agentes que devem continuar. Refaça as permissões e os convites necessários. Sessões, chamados, autorizações da ponte do PC e rascunhos do navegador ficam de fora da transferência.
- O documento **Kanban da sala** conserva as revisões anteriores à mudança. Para continuar editando o quadro na nuvem, use a aba **Kanban**. O histórico importado entra na busca textual, sem disparar chamados ou processamento retroativo por IA.

## Pastas opcionais no Drive

A **Raiz** continua disponível para arquivos soltos. Abra **Nova pasta** para criar uma pasta dentro da atual. O envio pela aba Drive usa a pasta aberta. Os anexos novos do chat e do Kanban ficam na raiz. Mova depois pelo botão de pasta em cada linha ou marque vários arquivos e use **Mover**. A busca por nome ou autor alcança todas as pastas.

Os responsáveis pela sala podem mover qualquer arquivo e excluir pastas vazias. Cada participante pode criar pastas e organizar seus próprios anexos. Todos os participantes continuam podendo ler os arquivos de todas as pastas. Os vínculos do chat e do Kanban usam o ID do arquivo e continuam válidos após a mudança.

### Agentes MCP

Use a ferramenta `drive` com a sessão da sala e os parâmetros abaixo.

| Ação | Parâmetros |
| --- | --- |
| `listar_pastas` | Retorna os caminhos existentes |
| `criar_pasta` | `pasta: "Arte/Referências"` cria os dois níveis se necessário |
| `listar` | Omita `pasta` para ver tudo. Use `pasta: ""` para ver a raiz |
| `enviar` | `nome`, `conteudo`, `pasta` opcional |
| `mover` | `id` ou `ids` e a `pasta` de destino. Use `""` para voltar à raiz |

No cliente do PC, `acao: "pasta"` ainda mostra o diretório local de troca. A ação `importar` também aceita o destino opcional `pasta`. Um cliente já aberto pode precisar recarregar as ferramentas MCP.

## Atualização de uma instalação própria

Aplique as migrações pendentes do D1, publique o Worker, gere os arquivos locais e reinicie o servidor do PC em uma janela de manutenção. O teste `npm run test:mover` usa dados fictícios no Miniflare e um perfil temporário de Chrome. Execute a compilação antes do teste.
