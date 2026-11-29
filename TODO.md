

# Entrega integral — Gestão de Atas, Saldos e Pedidos

- [ ] Catálogo de Administração e Finanças com um único módulo chamado Gestão de Saldos, Pedidos e Entregas; todos os fluxos de atas, saldos, consumo, carrinho, pedidos, aprovações, entregas, relatórios, aditivos e FAQ ficam dentro dele; retorno correto entre catálogo, módulo e detalhe.
- [x] Consulta de Atas com cards, favoritos por usuário, favoritas padrão, alternância favoritas/todas, busca, filtros, alertas de vencimento e visualização existente.
- [x] Detalhe dedicado com itens/saldos, consumo, consumidores, pedidos/reservas/entregas, timeline, documentos e histórico, sem painel lateral na consulta.
- [x] Cadastro de Ata com listagem, novo cadastro, edição transacional, dados completos, itens, cálculos, importação assistida, validação, revisão, publicação com confirmação de conflitos e auditoria no Supabase.
- [x] Saúde das Atas com indicadores, vigência, saldos críticos, consumo, divergências, filtros, drill-down, alertas, reconciliação e correções autorizadas por RPC com justificativa e auditoria.
- [x] Gestão de Saldos e Consumo com consulta canônica por ata/item/órgão/período; saldos oficiais, consumo no recorte, divergências, reconciliação global e ajustes autorizados via RPC com justificativa, auditoria e validação de invariantes.
- [x] Meu Carrinho com itens de várias atas, quantidades, saldos, órgão/unidade, entrega, revisão, remoção, cálculo e finalização transacional por RPC única, sem reserva antes da aprovação.
- [x] Pedidos e Aprovações com próprios/pendentes, filtros, itens, reservas, envio, aprovação, rejeição, devolução, ajustes, entregas, estorno, encerramento, timeline e justificativas.
- [x] Recebimentos, divergências e pendências como filas de trabalho: recebimento atualiza estado canônico no backend; ocorrências persistem severidade, bloqueio e resolução; a fila permite abrir e resolver pendências por RPC, com auditoria e isolamento municipal.
- [x] Consumo conciliado por pedido/entrega: lançamentos vinculam pedido, item e entrega; reservas são marcadas como consumidas somente após a conciliação; encerramento exige entrega integral, consumo integral e ausência de pendência bloqueante.
- [x] Relatórios com índice/favoritos, vencimentos, execução, projeção, saldos, consumos, riscos, pedidos, aprovações, fornecedores, aditivos, histórico, divergências, auditoria e exportação CSV/PDF.
- [x] Item 12 — shell `CentralFluxosComprasModule` separado em cabeçalho, sidebar, layout, alertas e painel de pendências; páginas existentes preservadas como workspaces/adaptadores e abertura conectada ao Home.
- [x] Item 12 — workspaces explícitos para visão geral, solicitações, aprovações, recebimentos, atas, execução, pendências, relatórios e administração, conectados às filas e páginas operacionais existentes sem duplicar regras de negócio.
- [x] Item 12 — fluxos `RequestFlow`, `ApprovalFlow` e `ReceiptFlow` separados sob `flows/`, com contratos próprios e filas transacionais preservadas sem duplicação das RPCs.
- [x] Item 12 — fluxos `MinuteRegistrationFlow` e `IssueResolutionFlow` separados sob `flows/`, conectados ao cadastro/importação de atas e à fila de resolução de pendências.
- [x] Item 13 — matriz técnica consolidada versionada em `docs/central-compras-matriz-tecnica-item-13.md`, cobrindo tabelas, RPCs/funções, views, triggers, policies/RLS, bucket, imports e referências do frontend; inventário inicial somente leitura.
- [x] Item 13 — primeira tranche implementada: `20261129193000_compras_item13_importacoes_rls.sql` restringiu as policies de `compras_atas_importacoes` a `authenticated`, preservando escopo municipal e papéis autorizados.
- [x] Item 13 — tranche de auditoria/documentos implementada: `20261129203000_compras_item13_auditoria_documentos.sql` escolheu `auditoria_eventos` como trilha canônica, adicionou auditoria a `compras_documentos_modulo`, tornou as trilhas append-only para DML direto e endureceu MIME, path, tamanho e vínculo municipal da RPC `compras_registrar_documento`; históricos e tabelas foram preservados.
- [x] Item 13 — ACL da staging endurecida em `20261129231903_compras_item13_importacoes_acl.sql`: revogados privilégios diretos de `anon` e de escrita/truncamento de `authenticated`; mantido somente `SELECT` autenticado sob RLS municipal, com mutações via RPC.
- [x] Item 13 — migration forward `20261129234617_compras_item13_auditoria_unificada_reconcile.sql` commitada/pushada (commit `8b9d019`) e aplicada no Supabase; histórico remoto registra a versão `20261129234617` e a inspeção confirmou os 22 triggers canônicos habilitados. Não é cópia do SQL remoto ausente; homologação ampla do item 13 continua pendente.
- [ ] Item 13 — revisar estruturas classificadas como `Alterar`/`Investigar`, fechar contrato final de estados, auditoria, documentos e pendências e somente então criar migrations, constraints, índices, RLS e RPCs.
- [ ] Aditivos com seleção, formulário, resumo, itens, salvar, listar, filtrar, visualizar e aplicar.
- [ ] FAQ/manual operacional com respostas dos fluxos reais e permissões.
- [x] `pnpm check`, `pnpm build`, `pnpm build:static`, testes e `git diff --check` aprovados para os fluxos publicados até o item 4.
- [ ] Validação publicada de cada tela e fluxo antes de commit/push final.
