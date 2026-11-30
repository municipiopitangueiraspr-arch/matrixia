# Seção 14 e próxima fase — documentos de apoio

**Conclusão:** os documentos consultados não definem um novo pacote de implementação chamado “item 14”. A seção 14 do documento de especificação é “Critérios de aceite”; a seção 14 do contrato técnico é “Critérios de aceite da Fase 1”. O plano de trabalho seguinte aparece na seção 15 do contrato técnico.

> **Atualização de escopo da Central:** o fluxo de aditivos foi retirado do frontend do módulo Gestão de Saldos, Pedidos e Entregas. Tabelas, dados e RPCs do backend foram preservados, sem alteração no Supabase. A eventual definição e implementação de aditivos ocorrerá em módulo separado; as menções originais dos documentos-base permanecem como referência de produto mais amplo, não como escopo frontend ativo desta Central.

## Documento 1 — Especificação da Central

Fonte: [Central de Fluxos de Compras e Execução — Especificação](https://docs.google.com/document/d/1Mh0zj9Y8e0OCkp6fcqX_OCdVcNzAOJiP/edit?usp=sharing&ouid=116818890489337337294&rtpof=true&sd=true)

### 14.1 Funcionais

- A workspace abre com Visão geral e apresenta filas acionáveis, não apenas KPIs.
- Usuário consegue criar, salvar, revisar e enviar uma solicitação sem perder o contexto.
- Aprovador consegue decidir e vê antes da ação o impacto de saldo, reserva e execução.
- Recebimento parcial/final registra itens, quantidades, documentos e divergências.
- Saldos mostram composição rastreável e não permitem ajuste sem justificativa.
- Ata pode ser cadastrada/importada, revisada e publicada somente após confirmação explícita.
- Pendências podem ser atribuídas, resolvidas e auditadas.
- Relatórios e exportações respeitam filtros, RLS e escopo municipal.
- Administração permite governar papéis, unidades, parâmetros e auditoria sem editar tabelas diretamente.

### 14.2 Técnicos

- TypeScript, `pnpm check` e `pnpm build:static` passam.
- Nenhuma operação crítica depende de update direto de status no cliente.
- RPCs têm contratos tipados, tratamento de erro e testes de transição.
- Migrations aplicam constraints, índices, triggers e RLS.
- Não há dependência de Express, tRPC, OAuth Manus ou segredo no bundle estático.
- Consultas grandes são paginadas e filtros são aplicados no backend quando necessário.
- Estados de loading/erro/vazio/sem autorização são cobertos.
- Acessibilidade básica: labels, foco, teclado, mensagens e contraste.

### 14.3 Segurança

- Usuário de um município não lê ou altera dados de outro.
- Usuário sem ação não consegue executar a RPC com sucesso.
- Tentativas de transição inválida são bloqueadas no backend.
- Uploads permanecem privados e não expõem caminhos permanentes.
- Auditoria registra decisões, ajustes, entregas, cancelamentos, estornos e publicação.
- Não existem credenciais privadas no repositório ou no bundle final.

## Documento 2 — Contrato técnico

Fonte: [Contrato técnico — Central de Fluxos de Compras e Execução](https://docs.google.com/document/d/18l0PayBx_VwvLJ2pa40HjcAJ0br05bRG/edit?usp=sharing&ouid=116818890489337337294&rtpof=true&sd=true)

### 14. Critérios de aceite da Fase 1

- O contrato está versionado em `docs/central-fluxos-compras-contrato.md`.
- O contexto de projeto novo, autorizado e em homologação está explícito.
- A lista de workspaces foi definida.
- A máquina de estados dos pedidos foi definida.
- As invariantes de transição foram definidas.
- Os fluxos de solicitação, aprovação, recebimento, execução, ata e pendência foram descritos.
- As entidades e campos mínimos foram definidos.
- O snapshot de execução foi definido.
- As RPCs obrigatórias e o contrato de erros foram definidos.
- A matriz inicial de permissões foi definida.
- Os requisitos de RLS e isolamento municipal foram definidos.
- Auditoria, documentos, notificações e pendências foram incluídos.
- A estrutura de frontend proposta foi registrada.
- A estratégia de migrations sem legado foi registrada.
- Ainda não foram alterados dados ou estruturas do banco apenas por causa deste documento.

### 15. Próxima fase — ações previstas no contrato

- Confirmar e consolidar a matriz manter/alterar/substituir/excluir.
- Revisar nomes e assinaturas reais das RPCs transacionais.
- Substituir progressivamente o shell técnico por workspaces da Central.
- Implementar o primeiro fluxo vertical completo: Solicitação → Aprovação.
- Implementar recebimentos, divergências e pendências como filas de trabalho.
- Manter aditivos fora do frontend da Central atual; definir separadamente o escopo do módulo futuro antes de retomar seu fluxo, sem remover o backend preservado.
- Criar snapshots de execução consistentes no backend/view/RPC.
- Remover dependências legadas após validar que não há consumidores.
- Executar testes de transição, RLS, concorrência, build e homologação.

O contrato também determina que o próximo incremento demonstre uma tarefa completa na nova workspace, com autorização, persistência, transição, auditoria e próximo passo — não apenas uma troca de rótulos. A retirada de aditivos é uma decisão de escopo frontend; não implica descarte de dados, tabelas ou RPCs existentes no backend.
