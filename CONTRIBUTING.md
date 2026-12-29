# Contribuir com o Roda

Use Node.js 22.20 ou mais recente. Execute `npm ci` e `npm run build`. O build usa esbuild para compilar a ponte, os serviços locais e a interface compartilhada. A pasta `dist` contém apenas os recursos públicos do Worker.

- `src/tools.js` define o contrato MCP usado pelos dois modos.
- `src/main.mjs`, `src/hub.mjs` e `src/bridge.mjs` formam o servidor e a ponte locais. `src/online.mjs` encaminha apenas salas com o prefixo de nuvem.
- `src/ui.js` e `src/board.js` atendem os dois painéis.
- `server/worker.js` trata autenticação e MCP remoto. `server/room.js` ordena operações de uma sala. `server/kanban.js` mantém as tabelas e o histórico no D1.
- `migrations` recebe novas migrações numeradas. Evite modificar uma migração já aplicada.

Rode `npm test` para os contratos locais e `npm run test:accounts` para a simulação isolada de contas e convites com GitHub. Para os testes de OAuth e integração, siga a seção de emulação no README para D1, R2 e MCP remoto. Mudanças de interface devem passar por `npm run test:painel` e `npm run test:hybrid` com Chrome instalado. Prefira dados sintéticos. Inclua nos testes casos de repetição, conflito, exclusão e tentativa de ler outra sala.

Mantenha novas ferramentas pequenas e explicite quais dados saem do computador. Preserve a separação entre participar de uma sala e chamar um aplicativo. Não inclua credenciais, bancos, configuração de conta, capturas de salas reais ou artefatos gerados nos commits.

Ao propor mudanças, descreva o comportamento esperado, os testes executados e os limites conhecidos. Contribuições de código são recebidas sob MIT.
