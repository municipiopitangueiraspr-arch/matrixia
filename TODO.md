# Entrega integral — Gestão de Atas, Saldos, Pedidos e Entregas

## Escopo atual da Central

- [x] Catálogo de Administração e Finanças abre um único módulo chamado Gestão de Saldos, Pedidos e Entregas, com retorno correto entre catálogo, módulo e detalhe. Aditivos não aparecem neste frontend; tabelas, dados e RPCs permanecem preservados no backend para eventual módulo separado.
- [x] Consulta de Atas com cards, favoritos por usuário, favoritas padrão, alternância favoritas/todas, busca, filtros, alertas de vencimento e visualização existente.
- [x] Detalhe dedicado com itens/saldos, consumo, consumidores, pedidos/reservas/entregas, timeline, documentos e histórico, sem painel lateral na consulta.
- [x] Cadastro de Ata com listagem, novo cadastro, edição transacional, dados completos, itens, cálculos, importação assistida, validação, revisão, publicação com confirmação de conflitos e auditoria no Supabase.
- [x] Saúde das Atas com indicadores, vigência, saldos críticos, consumo, divergências, filtros, drill-down, alertas, reconciliação e correções autorizadas por RPC com justificativa e auditoria.
- [x] Gestão de Saldos e Consumo com consulta canônica por ata/item/órgão/período; saldos oficiais, consumo no recorte, divergências, reconciliação global e ajustes autorizados via RPC com justificativa, auditoria e validação de invariantes.
- [x] Meu Carrinho com itens de várias atas, quantidades, saldos, órgão/unidade, entrega, revisão, remoção, cálculo e finalização transacional por RPC única, sem reserva antes da aprovação.
- [x] Pedidos e Aprovações com próprios/pendentes, filtros, itens, reservas, envio, aprovação, rejeição, devolução, ajustes, entregas, estorno, encerramento, timeline e justificativas.
- [x] Recebimentos, divergências e pendências como filas de trabalho: recebimento atualiza estado canônico no backend; ocorrências persistem severidade, bloqueio e resolução; a fila permite abrir e resolver pendências por RPC, com auditoria e isolamento municipal.
- [x] Consumo conciliado por pedido/entrega: lançamentos vinculam pedido, item e entrega; reservas são marcadas como consumidas somente após a conciliação; encerramento exige entrega integral, consumo integral e ausência de pendência bloqueante.
- [x] Relatórios com índice/favoritos, vencimentos, execução, projeção, saldos, consumos, riscos, pedidos, aprovações, fornecedores, histórico, divergências, auditoria e exportação CSV/PDF. Relatórios de aditivos não integram o escopo funcional da Central atual.

## Arquitetura e segurança concluídas

- [x] Item 12 — shell `CentralFluxosComprasModule` separado em cabeçalho, sidebar, layout, alertas e painel de pendências; páginas existentes preservadas como workspaces/adaptadores e abertura conectada ao Home.
- [x] Item 12 — workspaces explícitos para visão geral, solicitações, aprovações, recebimentos, atas, execução, pendências, relatórios e administração, conectados às filas e páginas operacionais existentes sem duplicar regras de negócio.
- [x] Item 12 — fluxos `RequestFlow`, `ApprovalFlow` e `ReceiptFlow` separados sob `flows/`, com contratos próprios e filas transacionais preservadas sem duplicação das RPCs.
- [x] Item 12 — fluxos `MinuteRegistrationFlow` e `IssueResolutionFlow` separados sob `flows/`, conectados ao cadastro/importação de atas e à fila de resolução de pendências.
- [x] Item 13 — matriz técnica consolidada versionada em `docs/central-compras-matriz-tecnica-item-13.md`, cobrindo tabelas, RPCs/funções, views, triggers, policies/RLS, bucket, imports e referências do frontend; inventário inicial somente leitura.
- [x] Item 13 — primeira tranche: `20261129193000_compras_item13_importacoes_rls.sql` restringiu as policies de `compras_atas_importacoes` a `authenticated`, preservando escopo municipal e papéis autorizados.
- [x] Item 13 — tranche de auditoria/documentos: `20261129203000_compras_item13_auditoria_documentos.sql` escolheu `auditoria_eventos` como trilha canônica, adicionou auditoria a `compras_documentos_modulo`, tornou as trilhas append-only para DML direto e endureceu MIME, path, tamanho e vínculo municipal da RPC `compras_registrar_documento`; históricos e tabelas foram preservados.
- [x] Item 13 — ACL da staging endurecida em `20261129231903_compras_item13_importacoes_acl.sql`: revogados privilégios diretos de `anon` e de escrita/truncamento de `authenticated`; mantido somente `SELECT` autenticado sob RLS municipal, com mutações via RPC.
- [x] Item 13 — migration forward `20261129234617_compras_item13_auditoria_unificada_reconcile.sql` aplicada no Supabase; histórico remoto registra a versão `20261129234617` e a inspeção confirmou os 22 triggers canônicos habilitados. Não é cópia do SQL remoto ausente.
- [x] Item 1 das pendências — upload documental seguro nos pontos da Central; migration `20261130011030_compras_documentos_upload_seguro.sql` aplicada no Supabase de testes (versão `20261130011030`). Pré-registro, upload imutável, finalização, compensação, validação de vínculo/município para ATA/PEDIDO/ENTREGA/OCORRENCIA/ESTORNO e policies Storage associadas a metadados; bucket privado limitado a 25 MiB. Backend de ADITIVO preservado.
- [x] Item 2 das pendências — auditoria de conteúdo da staging e idempotência: mudanças reais em `compras_atas_importacoes` emitem evento canônico; mudanças somente de status ficam em `atas_historico`; mudança mista não duplica. Seis operações transacionais usam wrappers idempotentes por chave/payload. Migration `20261130093116_compras_item2_auditoria_idempotencia.sql` aplicada e registrada no projeto de testes como `20261130093116`; wrappers, grants, funções-base e ledger foram verificados no catálogo.

## Decisões do item 13 fechadas em 30/11/2026

- [x] Manter `estado_fluxo` como estado canônico da Central e preservar `status`/`status_aprovacao` e a sincronização legada; não redesenhar nem remover transições/campos antes da validação final.
- [x] Manter ocorrências como eventos operacionais de pedidos/entregas, distintas de tarefas e obrigações vinculadas a processos/contratos; sem consolidação ou conversão automática.
- [x] Manter devolução como retorno administrativo para ajuste e estorno como fluxo separado. O estorno aprovado pode recompor saldo/valor da ata nos casos aceitos pela RPC; não presumir efeito em estoque físico ou contabilidade.
- [x] Preservar `entregas_fracionadas` como programação prevista, separada de `pedidos_entregas`/itens, que representam recebimentos realizados.
- [x] Manter classificações e configurações no escopo municipal, conforme `municipio_id` no modelo remoto.
- [x] Preservar as relações existentes ata-processo-contrato sem impor novas cardinalidades nem tornar processo/contrato pré-requisito dos fluxos atuais, que seguem centrados em atas.
- [x] Manter `compras_documentos_modulo` e os adaptadores/rotas legados enquanto consumidores atuais não forem migrados e comprovados; não substituir nem excluir tabelas, rotas ou histórico por suposição.
- [x] Manter `compras_documentos_modulo` e o bucket privado `compras-documentos` como destino operacional da Central; não migrar nem fazer backfill para `compras_documentos`/`compras_documento_versoes` até existir mapa de equivalência, dependências e plano aprovado.
- [x] Exigir registro de metadados das exportações CSV/PDF em `auditoria_exportacoes`; a leitura dos registros permanece restrita a ADMIN, sem persistir arquivos, linhas ou valores exportados. Destino documental operacional confirmado: `compras_documentos_modulo` + bucket privado `compras-documentos`, sem migração/backfill para o par `compras_documentos`/versões nesta etapa.

## Implementação ainda pendente antes da rodada final de homologação

- [x] Item 13 — implementar frontend e migration forward de auditoria CSV/PDF: RPCs próprias de início/finalização, escopo equivalente a `compras_relatorio`, usuário/município derivados no servidor, allowlists, `request_id` idempotente, estados `INICIADA`/`CONCLUIDA`/`FALHOU` e bloqueio de download se o registro inicial falhar. Persiste somente metadados; a RPC administrativa existente foi preservada. Migration aplicada no Supabase de testes e registrada remotamente como versão `20261130114827`.
- [x] Item 13 — frontend publicado no GitHub Pages pelo commit `b0f8e96`; workflow `46413011799` concluiu com sucesso (build e deploy). H13-08 com autenticação fica para a rodada final; H13-01 a H13-13 permanecem pendentes.
- [x] Item 13 — revisão estática e ajuste de compatibilidade de `EM_ANALISE` concluídos: manter esse valor apenas em `estado_fluxo`; sincronizar os legados como `status=PEDIDO_REALIZADO` e `status_aprovacao=AGUARDANDO_APROVACAO`. A migration forward `20261130121500_compras_em_analise_compatibilidade.sql` foi aplicada ao Supabase de testes e registrada como versão remota `20261130122122`; não cria uma nova transição/RPC nem altera guards/permissões. O frontend foi publicado pelo commit `894078a`; o workflow GitHub Pages `46418180427` concluiu com sucesso. A entrada real nesse estado continua sem homologação e H13-09 permanece pendente.
- [x] FAQ/manual operacional concluído na Central e em `docs/central-compras-faq-manual-operacional.md`, com procedimentos, diferenças entre comportamento observado e autorização não confirmada, limites e cenários ainda reservados à homologação. Não incluir aditivos como fluxo ativo da Central.

> **Preservado/adiado:** reconciliação do SQL original remoto ausente; eventual migração documental para `compras_documentos`/versões; remoção do adaptador/rotas legadas; e ampliação futura do domínio de processos/contratos ficam condicionadas a fonte autoritativa, mapa completo de dependências e escopo próprio. Não bloqueiam a decisão atual nem autorizam DDL destrutiva.

## Homologação — executar somente após fechar a implementação acima

- [ ] Executar e registrar H13-01 a H13-13 em `docs/central-compras-homologacao-item-13.md`: autorização e isolamento por papel/município; escrita/RPCs de importação; documentos/Storage; auditoria; estados de pedido/ocorrência; saldos; concorrência; retries e timeout pós-commit. O preflight encontrou apenas 1 usuário autenticado, 1 município e pedidos em 1 município; é necessário disponibilizar identidades de menor privilégio e escopos/fixtures antes dos testes autenticados. Nenhum H13 foi aprovado.
- [x] FAQ/manual: `pnpm check`, 40 testes, `pnpm build:static` e `git diff --check` aprovados. O build mantém o aviso de chunk acima de 500 kB; nenhuma homologação autenticada foi executada.
- [x] Auditoria de exportações: `pnpm check`, 42 testes em 7 arquivos, `pnpm build:static`, `git diff --check` e migration aplicada/remotamente registrada. Catálogo confirmou colunas, constraints, índice, grants das RPCs e policy ADMIN-only; nenhuma RPC nova foi chamada com sessão autenticada, portanto H13-08 segue pendente.
- [x] Validações locais da publicação do item 2: `pnpm check`, 40 testes, `pnpm build:static` e `git diff --check` aprovados. O build ainda informa um chunk acima de 500 kB.
- [x] Frontend publicado no GitHub Pages pelo workflow do commit `1a66c4a`; URL: https://municipiopitangueiraspr-arch.github.io/matrixia/ .
- [x] Revisão `EM_ANALISE`: migration remota `20261130122122`, frontend publicado pelo commit `894078a`, workflow `46418180427` concluído com sucesso. A publicação não representa homologação funcional; H13-01 a H13-13 continuam pendentes.
