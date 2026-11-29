# MatrixIA — Matriz técnica consolidada do item 13

**Domínio:** Central de Fluxos de Compras e Execução (Gestão de Saldos, Pedidos e Entregas)
**Projeto Supabase:** `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`)
**Branch/repositório:** `main` / `municipiopitangueiraspr-arch/matrixia`
**Data da inspeção:** 29/11/2026
**Status:** matriz inicial concluída; tranches de RLS de importação, auditoria/documentos e ACL de importação aplicadas. Homologação autenticada e consolidação do item 13 continuam pendentes.

## 1. Objetivo e regra de controle

Este documento atende ao item 13 dos documentos de apoio. Ele inventaria e classifica as estruturas que participam da Central antes de qualquer nova alteração estrutural no Supabase. A classificação usa somente cinco decisões:

- **Manter:** a estrutura faz parte do contrato final e pode continuar sendo usada.
- **Alterar:** a estrutura permanece, mas precisa de constraints, índices, colunas, policies, grants ou ajuste de contrato.
- **Substituir:** a estrutura atual deve ser trocada por outra, com migração controlada dos dados de homologação e remoção posterior.
- **Excluir:** a estrutura não representa necessidade do modelo final e não possui consumidor válido após a remoção das referências.
- **Investigar:** há dependência, sobreposição ou contrato insuficientemente esclarecido; não se deve remover nem alterar sem uma etapa específica de confirmação.

A matriz não autoriza, por si só, DDL, limpeza de dados ou exclusão de funções. As migrations futuras deverão referenciar esta matriz, registrar a ordem de execução e comprovar dependências no código, RPCs, policies, triggers, views e Storage.

## 2. Fontes e limitações da inspeção

Foram usados: o contrato dos documentos de apoio 1 e 2; `docs/central-compras-matriz-tecnica-fase2.md`; `TODO.md`; inspeção de `client/src`; inventário remoto de tabelas/colunas; catálogos PostgreSQL de funções, views, triggers e policies; e catálogo `storage.buckets` do projeto ativo.

A inspeção remota confirmou o projeto como `ACTIVE_HEALTHY`. O clone local contém apenas três arquivos SQL em `sql/`, enquanto diversas migrations aplicadas remotamente não estão presentes nesse diretório. Portanto, o histórico remoto de migrations é uma dependência aberta e não deve ser reconstruído por nomes presumidos. Quantidades de linhas registradas nesta matriz são fotografia de homologação, não critério para decidir exclusão.

A consulta de policies mostrou as expressões e roles vigentes no momento da inspeção; ela não substitui testes autenticados por município, unidade, papel e ação. A existência de uma policy também não prova que todos os caminhos RPC estejam corretos.

## 3. Entidades e estados de referência

O contrato final continua centrado em: ata/contrato, item da ata, órgão/unidade, pedido, item do pedido, reserva, entrega/recebimento, consumo, pendência/ocorrência, documento/versão, evento/auditoria, notificação, aditivo e relatório.

Os estados canônicos de pedido são `RASCUNHO`, `ENVIADO_PARA_ANALISE`, `EM_ANALISE`, `DEVOLVIDO`, `APROVADO`, `EM_RECEBIMENTO`, `PARCIALMENTE_RECEBIDO`, `COM_DIVERGENCIA`, `RECEBIDO`, `ENCERRADO`, `REJEITADO` e `CANCELADO`. Os campos legados de status somente podem permanecer como compatibilidade transitória até a homologação das transições canônicas.

## 4. Matriz de tabelas operacionais

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| `atas` | Tabela | `atas.ts`, detalhe de ata, cadastro, RPCs de ata, policies e triggers | Manter | Entidade oficial de fonte de fornecimento; já possui município, vigência, situação e auditoria. Revisar constraints de publicação e estado antes da fundação final. | Futura fundação/ajuste; não criada nesta etapa |
| `itens_ata` | Tabela | `atas.ts`, saldos, saúde, pedidos, consumo, RPCs de saldo | Alterar | É a origem do saldo, mas concentra campos calculados/ajustáveis e precisa de invariantes explícitos para quantidade, valor e município. | Futura migration de integridade de saldos |
| `atas_historico` | Tabela | `atas.ts`, detalhe da ata | Manter | Histórico funcional já consumido pelo frontend. Deve ser reconciliado com a auditoria canônica sem apagar histórico. | Sem nova migration definida |
| `atas_favoritas` | Tabela | consulta de atas e favoritos por usuário | Manter | Preferência por usuário/município, com RLS própria e sem impacto na transação oficial. | Sem nova migration definida |
| `atas_orgaos_consumidores` | Tabela | detalhe da ata, cadastro, policies | Manter | Relação necessária para limitar órgãos consumidores e explicar escopo de execução. | Futura revisão de FK/índices, se necessário |
| `pedidos` | Tabela | `atas.ts`, `ProcurementOrdersPage`, workspaces, RPCs e triggers | Alterar | É a unidade principal da jornada. Deve consolidar estado canônico, versão/concorrência, responsável e município; campos legados permanecem apenas até homologação. | Migrations de estado canônico já remotas; próximo ajuste ainda não criado |
| `itens_pedido` | Tabela | pedidos, carrinho, reservas, entregas, consumo e RPCs | Alterar | Deve impedir quantidades inválidas e manter escopo derivado do pedido. A gravação deve continuar passando por operações autorizadas, não por mutação de estado no frontend. | Futura migration de constraints/índices |
| `pedidos_reservas` | Tabela | pedidos, detalhe, aprovação, cancelamento, conciliação | Manter | Reserva é entidade oficial da aprovação e não deve ser criada no rascunho. RLS/grants e transações precisam ser homologados sob concorrência. | RPCs/migrations transacionais remotas; sem nova aplicação |
| `pedidos_entregas` | Tabela | recebimentos, detalhe, conciliação, ocorrências | Manter | Evidência do recebimento parcial/final. Deve manter vínculo com pedido, município e conferente. | Migrations de recebimento/conciliação já remotas |
| `pedidos_entregas_itens` | Tabela | recebimentos, consumo conciliado, detalhe | Manter | Permite conferir quantidades por item e vincular o consumo à evidência de entrega. | Migrations de recebimento/conciliação já remotas |
| `entregas_fracionadas` | Tabela | histórico/planejamento legado de entregas | Investigar | Há sobreposição conceitual com `pedidos_entregas`; não excluir enquanto o uso em dados, RPCs e telas não for fechado. | Nenhuma até decisão sobre substituição |
| `pedidos_eventos` | Tabela | timeline, detalhe, auditoria operacional | Manter | Evento imutável de pedido, útil para timeline e correlação de transições. Revisar append-only e campos de correlação. | Futura revisão de auditoria |
| `pedidos_ocorrencias` | Tabela | `IssueResolutionFlow`, fila de pendências, recebimentos | Alterar | Já representa pendência operacional, mas precisa contrato definitivo para status, responsável, prazo, instrução, evidência e bloqueio. | Futura migration de pendências |
| `pedidos_devolucoes` / `pedidos_devolucoes_itens` | Tabelas | RPCs de devolução/estorno e filas | Manter | Movimento de devolução tem estado e guards próprios. Validar nomenclatura em relação a estorno e devolução de recebimento. | Sem alteração até teste de fluxo |
| `pedidos_estornos` / `pedidos_estornos_itens` | Tabelas | `ProcurementOrdersPage`, RPCs de estorno | Manter | Necessários para pedido de estorno, decisão e itens afetados; devem permanecer separados de uma simples devolução. | Sem alteração até homologação |
| `consumos` | Tabela | saldos, saúde, detalhe, conciliação e RPCs de consumo | Alterar | É fonte histórica e oficial de consumo, mas possui registros legados sem pedido/entrega. Preservar histórico; tornar vínculos de novos lançamentos obrigatórios conforme o fluxo. | Futura migration de invariantes; conciliação remota já criada |
| `ajustes_saldo_itens` | Tabela | RPC de ajuste, auditoria e saúde | Manter | Evidencia correções manuais de saldo com justificativa; não deve ser substituída por update direto em `itens_ata`. | Sem nova migration definida |
| `compras_eventos_auditoria` | Tabela | policies administrativas, relatórios e funções de compras | Manter durante transição | Segunda trilha de auditoria preservada para leitura histórica; novas operações devem usar `auditoria_eventos`. A tabela recebeu guarda append-only e não será apagada nesta tranche. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado |
| `auditoria_eventos` | Tabela | view de relatório, timeline administrativa, exportações | Manter | Trilha canônica append-only com ator, request, origem, antes/depois e hash. Deve ser a referência para novas operações. | Migrations de segurança/auditoria remotas |
| `auditoria_exportacoes` | Tabela | exportação de auditoria e relatórios | Manter | Registra evidência de exportação, período, filtros e correlação. | Sem nova migration definida |
| `compras_documentos` | Tabela | cadastro de processos, RPC de documento e policies | Alterar | Entidade documental geral; precisa suportar associação explícita ao fluxo/entidade e download protegido. | Futura revisão de vínculo e RLS |
| `compras_documento_versoes` | Tabela | documentos, Storage, RPC de registro | Manter | Preserva versões, hash, MIME, tamanho e autor; atende ao requisito de não sobrescrever evidência. | Sem nova migration definida |
| `compras_documentos_modulo` | Tabela | `atas.ts`, detalhe da ata e Storage | Alterar progressivamente | Contrato simplificado ainda é consumidor direto do frontend e sobrepõe `compras_documentos`; permanece sem remoção, mas agora toda mutação entra na trilha canônica. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado |
| `compras_atas_importacoes` | Tabela | cadastro/importação, `MinuteRegistrationFlow`, RPCs de rascunho/revisão/publicação | Alterar | Staging não oficial é obrigatória; leitura direta fica restrita a `authenticated` e ao município via RLS; escritas só por RPC. ACL ampla, inclusive `TRUNCATE`, foi removida de `anon`/`authenticated`. Idempotência e vínculo documental continuam pendentes. | `20261129193000_compras_item13_importacoes_rls.sql` e `20261129231903_compras_item13_importacoes_acl.sql` aplicadas |
| `compras_atas_aditivos` | Tabela | cadastro, aditivos, RPCs de salvar/aplicar/cancelar | Manter | Aditivo é escopo explícito do produto e possui guards/auditoria; validar aplicação idempotente e snapshot de item. | Migrations de aditivos já remotas |
| `compras_atas_aditivos_itens` | Tabela | aplicação de aditivos e auditoria | Manter | Preserva antes/depois, delta e saldo afetado; necessário para rastreabilidade. | Sem nova migration definida |
| `compras_notificacoes` | Tabela | cabeçalho/alertas, RPCs de listar/marcar lida | Manter | Notificação in-app por usuário é requisito do fluxo. Deve continuar derivada de eventos/pendências e não bloquear a transação principal. | Sem nova migration definida |
| `compras_classificacoes` | Tabela | configurações e filtros administrativos | Manter | Catálogo parametrizável útil para tipos e classificações; revisar seed mínimo e município. | Futura seed/migration de configuração |
| `compras_configuracoes_municipais` | Tabela | administração e regras da Central | Manter | Guarda parâmetros municipais; acesso deve continuar restrito ao município atual e administradores. | Sem nova migration definida |
| `compras_processos` / `compras_processos_itens` | Tabelas | contratos, documentos, etapas, artefatos e relatórios | Investigar | Pertencem ao domínio amplo de compras e se relacionam a atas, mas a Central atual ainda usa principalmente `atas`/`pedidos`. Confirmar se serão fundação do fluxo completo ou módulo posterior. | Nenhuma antes de delimitar escopo |
| `compras_contratos` / `compras_contrato_eventos` | Tabelas | execução contratual, aditivos, documentos e relatórios | Investigar | Contrato é entidade prevista no apoio, mas há coexistência com ata. Definir relação oficial ata-contrato e evitar duplicação antes de alterar. | Nenhuma antes de contrato final |
| `compras_execucoes_contratuais` | Tabela | execução, aditivos e auditoria | Investigar | Pode ser a trilha de execução contratual futura; ainda não é a fonte usada pelo cockpit atual. | Nenhuma |
| `compras_demandas` / `compras_pca_itens` | Tabelas | planejamento e processos de compras | Investigar | São estruturas de planejamento, não necessárias para concluir os fluxos de pedido/entrega atuais. Não excluir sem confirmar escopo do módulo completo. | Nenhuma |
| `compras_tarefas` / `compras_obrigacoes` | Tabelas | atribuição, prazos, notificações e contratos | Manter | Representam trabalho e obrigação com responsável/prazo; podem sustentar a fila de pendências, mas precisam ser alinhadas a `pedidos_ocorrencias`. | Futura consolidação de pendências |
| `compras_favoritos` / `compras_acessos_recentes` | Tabelas | navegação e preferências da Central | Manter | Suportam experiência por usuário e não alteram dados oficiais. | Sem nova migration definida |
| `relatorios_favoritos` | Tabela | relatórios e favoritos por usuário | Manter | Necessária para catálogo/favoritos de relatórios. | Sem nova migration definida |
| `compras_fluxos`, `compras_fluxo_versoes`, `compras_fluxo_etapas`, `compras_fluxo_subetapas` | Tabelas | administração, processos e artefatos | Manter | Modelo de configuração de fluxos previsto no apoio; deve ser tratado como configuração versionada, não como estado do pedido. | Sem nova migration definida |
| `compras_processos_etapas` / `compras_processos_subetapas` | Tabelas | processos e fluxos configurados | Manter | Snapshot da etapa aplicada ao processo é necessário para não alterar histórico com mudanças no fluxo. | Sem nova migration definida |
| `compras_artefatos` / `compras_artefato_versoes` | Tabelas | processos, documentos, auditoria e templates | Manter | Evidências e versões de artefatos fazem parte da governança; triggers de auditoria devem ser preservados. | Sem nova migration definida |
| `compras_modelos_artefato` / `compras_modelos_artefato_versoes` | Tabelas | administração e geração de artefatos | Manter | Modelos versionados evitam alterar documentos históricos. | Sem nova migration definida |
| `compras_propostas`, `compras_recursos`, `compras_assinaturas` | Tabelas | processo de compras amplo | Investigar | Foram inventariadas, mas não têm consumidor direto no núcleo atual de saldos/pedidos/entregas. | Nenhuma |
| `compras_delegacoes` / `compras_escalonamentos` | Tabelas | administração, filas e responsáveis | Manter | Atendem delegação/escalonamento, desde que ações e auditoria sejam vinculadas a município e entidade. | Sem nova migration definida |
| `compras_integracoes` / `compras_transmissoes` | Tabelas | integrações futuras e idempotência | Investigar | Não há integração externa necessária para o próximo incremento; preservar sem ativar comportamento implícito. | Nenhuma |

## 5. Matriz de RPCs e funções

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| `compras_criar_pedido_rascunho` / `compras_criar_pedido_rascunho_com_itens` | RPCs | carrinho, `RequestFlow`, `atasOperations.ts` | Manter | São o caminho transacional para rascunho; a wrapper com itens evita duplicação de regra e não cria reserva antes da aprovação. | Remota; sem nova alteração nesta etapa |
| `compras_enviar_pedido_aprovacao` | RPC | pedidos e `RequestFlow` | Manter | Operação oficial de envio e validação de completude/estado. | Remota |
| `compras_aprovar_pedido`, `compras_rejeitar_pedido`, `compras_devolver_pedido` | RPCs | `ApprovalFlow`, pedidos e aprovações | Alterar | Contrato funcional está correto, mas deve ser homologado contra estado canônico, alçada, concorrência, reserva, motivo e notificação. | Futura revisão após matriz; migrations anteriores preservadas |
| `compras_cancelar_pedido`, `compras_responder_devolucao` | RPCs | pedidos e fluxo de exceções | Manter | Cobrem cancelamento e resposta à devolução com justificativa. | Remota |
| `compras_ajustar_itens_pedido`, `compras_substituir_itens_pedido` | RPCs | edição/devolução de pedidos | Manter | Operações de item preservam validações e evitam update direto. | Remota |
| `compras_registrar_entrega` | RPC | `ReceiptFlow`, pedidos e recebimentos | Alterar | Deve ser a única autoridade para entrega; validar quantidade autorizada, parcial/final, documento, ocorrência e transição. | Migrations de recebimento remotas; homologação pendente |
| `compras_conciliar_consumo_pedido` | RPC | `ProcurementOrdersPage`, encerramento | Manter | Vincula consumo a pedido/item/entrega e marca reservas conciliadas. | Migration remota de conciliação |
| `compras_encerrar_pedido` | RPC | pedidos, encerramento | Alterar | Deve exigir consumo integral, entrega integral e ausência de pendência bloqueante; confirmar todas as transições canônicas. | Migration remota de conciliação; ajuste futuro se teste exigir |
| `gestao_atas_consulta_saldos`, `gestao_atas_reconciliacao` | RPCs | `ProcurementBalancesPage`, relatórios | Manter | Mantêm a fórmula/snapshot no backend e impedem autorização baseada em cálculo local. | Remotas |
| `gestao_atas_ajustar_saldo` | RPC | saúde, saldos e `atasOperations.ts` | Manter | Ajuste exige justificativa, papel e auditoria. | Remota |
| `registrar_consumo_unidade` | RPC | operações legadas e consumo | Alterar | Deve exigir origem rastreável e ser alinhada ao contrato pedido/entrega; não fazer backfill automático de consumos legados. | Futura revisão de contrato |
| `compras_criar_ata_com_itens`, `compras_atualizar_ata_com_itens` | RPCs | cadastro de ata | Manter | Operações transacionais de cadastro/edição, com validação de totais e itens. | Remotas |
| `compras_criar_rascunho_ata_importacao`, `compras_salvar_rascunho_ata_importacao`, `compras_analisar_publicacao_ata_importacao`, `compras_publicar_ata_importacao` | RPCs | `MinuteRegistrationFlow`, importação | Alterar | Atendem staging/revisão/publicação; devem ser protegidas pelo ajuste da policy pública e tornar publicação idempotente. | Futura migration de segurança/contrato |
| `compras_salvar_aditivo`, `compras_previa_aditivo`, `compras_aplicar_aditivo`, `compras_cancelar_aditivo` | RPCs | cadastro/aditivos | Manter | Fluxo de aditivos já possui prévia, versão, aplicação e cancelamento. | Migrations remotas |
| `compras_registrar_entrega`, `compras_registrar_ocorrencia`, `compras_resolver_ocorrencia` | RPCs | `ReceiptFlow`, `IssueResolutionFlow` | Alterar | Devem devolver envelope de erro/resultado consistente e fechar ou reabrir a pendência somente pela operação oficial. | Futura revisão de contrato |
| `compras_registrar_documento` | RPC | documentos e importação | Alterar | Confere entidade, existência da ATA no município quando aplicável, path compatível com o bucket, MIME permitido, tamanho máximo de 25 MB e autorização antes de registrar metadados; o trigger emite auditoria canônica. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado |
| `compras_relatorios_catalogo`, `compras_alternar_relatorio_favorito`, `compras_relatorio` | RPCs | `ProcurementReportsPage` | Manter | Relatórios já foram retirados do cálculo crítico no navegador e usam catálogo/favoritos/RPC. | Migrations de relatórios remotas |
| `compras_listar_notificacoes`, `compras_marcar_notificacao_lida` | RPCs | cabeçalho e alertas | Manter | Notificações ficam no escopo do usuário/município. | Remotas |
| `compras_obter_configuracao_municipio`, `compras_salvar_configuracao_municipio` | RPCs | administração | Manter | Centralizam configuração municipal com autorização administrativa. | Remotas |
| `compras_sincronizar_estado_canonico_pedido` | Função/trigger | trigger de `pedidos`, estado canônico | Alterar | Compatibilidade transitória entre status legado e canônico; remover somente após todos os consumidores e dados de homologação estarem migrados. | Futura limpeza controlada |
| `app_private.require_pedido_action`, `guard_pedido_action_gate`, `guard_pedido_child_unit_scope` | Funções auxiliares | triggers/RLS de pedido e filhos | Manter | Guardas são parte da segurança transacional e do isolamento por unidade. | Sem alteração sem teste autenticado |
| `app_private.liberar_reserva_pedido`, `reservar_item_pedido` | Funções auxiliares/triggers | reservas e transições de pedido | Alterar | A regra de reserva deve acompanhar o estado canônico: aprovar reserva, devolver/rejeitar/cancelar liberar, conciliar consumir. | Revisão futura de triggers/RPCs |
| `app_private.rel_pedidos`, `rel_saldos`, `relatorios_catalogo` | Funções auxiliares | RPCs de relatórios | Manter | Builders server-side com escopo e limite; conservar sem expor execução anônima. | Migrations de relatórios remotas |

## 6. Views, triggers e policies

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| `public.compras_pedidos_estado` | View | documentação, auditoria e possível fila futura | Manter | Projeção canônica útil, mas não substitui `pedidos` enquanto não expuser todo o contexto necessário ao workspace. | Sem nova migration nesta etapa |
| `public.vw_matrixia_atas_saude_itens` | View | saúde/relatórios e fórmula canônica | Manter | Fonte de projeção de saúde já escolhida na Fase 2. | Sem nova migration |
| `public.vw_gestao_atas_reconciliacao_itens` | View | reconciliação | Manter | Apoia comparação de saldos e divergências. | Sem nova migration |
| `public.compras_vw_pedidos_entregas` | View | leitura operacional de pedidos/entregas | Manter | Projeção útil para filas, desde que continue respeitando RLS e não seja usada para mutação. | Sem nova migration |
| `public.auditoria_eventos_relatorio` | View | exportação/relatório de auditoria | Manter | Projeção específica para consulta autorizada da trilha append-only. | Sem nova migration |
| Triggers de estado em `atas`, `itens_ata` e `pedidos` | Triggers | transições, compatibilidade e invariantes | Alterar | Manter guards e auditoria; revisar a coexistência entre status legado, `estado_fluxo` e reservas antes da fundação final. | Futura migration de transição |
| Triggers de RLS/escopo em pedidos, itens, entregas, reservas, estornos e devoluções | Triggers | operações DML e isolamento por unidade | Manter | São barreiras de segurança e devem ser testados, não contornados por frontend ou grants amplos. | Sem alteração antes de teste |
| Triggers de auditoria canônica (`registrar_auditoria_canonica`, `audit_compras_change`) | Triggers | várias tabelas `compras_*` | Investigar | Há duas funções/trilhas aplicadas em parte das tabelas; confirmar duplicidade de eventos e definir uma política única. | Nenhuma até análise de duplicidade |
| Triggers de notificações de atribuição | Triggers | `compras_tarefas`, `compras_obrigacoes` | Manter | Derivam notificações in-app de atribuições; revisar idempotência. | Sem nova migration |
| Policies de atas, itens, consumo, pedidos e filhos | Policies/RLS | frontend autenticado e RPCs | Alterar | O desenho de município/unidade/ação está presente, mas precisa de testes matriciais e revisão dos caminhos de escrita. | Futura migration de segurança |
| Policies de `compras_atas_importacoes` | Policies/RLS | importação e publicação | Alterar | Policies agora são `TO authenticated`, com município e papel `tenant_admin`/`compras_manager`; ainda falta teste autenticado de isolamento e revisão de idempotência. | `20261129193000_compras_item13_importacoes_rls.sql` aplicado |
| Policies de documentos e versões | Policies/RLS | cadastro, Storage e download | Alterar | Leitura deve derivar do processo/demanda/entidade e nunca expor caminho permanente; o bucket segue privado. As policies Storage amplas `compras_documentos_storage_*` permanecem temporariamente porque o frontend faz upload antes do registro em `compras_documentos_modulo`; a substituição exige pré-registro/rollback. | Revisão Storage pendente; migration documental aplicada parcialmente |
| Policies de `compras_eventos_auditoria` e `auditoria_eventos` | Policies/RLS | relatórios e administração | Manter | Leitura administrativa já está restrita; preservar append-only e separar escopo municipal de administração global. | Sem nova migration antes da decisão de auditoria |

## 7. Storage, documentos e imports

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| `compras-documentos` | Bucket Storage | `compras_documentos*`, `compras_registrar_documento`, importação e detalhe | Manter | Bucket existe, é privado, aceita PDF/Office/imagens e limite de 50 MiB. O contrato efetivo da RPC continua em 25 MB. As policies vinculadas a `compras_documentos` foram preservadas; as policies amplas seguem pendentes por causa da ordem atual upload-antes-do-registro. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado parcialmente |
| `compras_documentos` + `compras_documento_versoes` | Índice documental | cadastro, processos, atas, pedidos e relatórios | Alterar | Consolidar associação a entidade/fluxo, hash e versão; impedir sobrescrita silenciosa e downloads sem verificação. | Futura migration documental |
| `compras_documentos_modulo` | Import/registro documental legado | `client/src/lib/atas.ts`, detalhe de ata | Alterar progressivamente | O frontend ainda lê diretamente esta tabela; ela não foi substituída. Nesta tranche recebeu trigger de auditoria canônica e a RPC foi endurecida. A migração para `compras_documentos`/versões continua pendente. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado |
| `compras_atas_importacoes` | Staging/import | `atas.ts`, `MinuteRegistrationFlow`, RPCs de revisão/publicação | Alterar | Deve permanecer como staging não oficial, com status, pendências, dados mapeados e revisão humana. Não publicar automaticamente. | Futura migration de segurança e idempotência |
| `compras_atas_aditivos` / `_itens` | Import/versão de aditivo | cadastro de aditivos, RPCs e auditoria | Manter | Aditivo é parte do escopo final; seus snapshots permitem revisar impacto antes de aplicar. | Migrations remotas |

## 8. Dependências do frontend e decisões de contrato

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| `client/src/lib/atas.ts` | Import/consulta frontend | todos os workspaces e páginas operacionais | Alterar | É o carregamento agregado atual; deve migrar progressivamente para contratos paginados/snapshots sem duplicar fórmula crítica. | Sem migration de banco nesta etapa |
| `client/src/lib/atasOperations.ts` | Import/wrappers frontend | fluxos e páginas | Manter | Centraliza chamadas RPC e preserva a regra de não mutar estado crítico diretamente. | Sem migration |
| `ProcurementOrdersPage.tsx` | Consumidor transacional | pedidos, aprovações, entregas, consumo e encerramento | Manter | Referência funcional atual; os novos flows devem reutilizar suas operações, não duplicá-las. | Sem migration |
| `ProcurementRegistrationPage.tsx` / `MinuteRegistrationFlow.tsx` | Consumidores de ata/importação | cadastro, revisão e publicação | Manter | Mantêm a revisão humana e o vínculo com staging. | Sem migration |
| `ProcurementIssuesPage.tsx` / `IssueResolutionFlow.tsx` | Consumidores de pendências | ocorrências, resolução e notificações | Alterar | Ajustar quando o contrato final de pendência/ocorrência estiver decidido. | Sem migration nesta etapa |
| `ProcurementBalancesPage.tsx` / `ProcurementReportsPage.tsx` | Consumidores de snapshot/RPC | saldos, reconciliação e relatórios | Manter | Já usam RPCs para saldo/relatório; eliminar gradualmente cálculos duplicados e consultas não paginadas. | Sem migration |
| `ProcurementOperationsModule.tsx` | Adaptador/shell legado | abertura do módulo antigo | Investigar | Deve continuar apenas como adaptador durante a migração; retirar após validar a Central em todas as rotas. | Nenhuma |

## 9. Histórico de migrations e lacunas

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| Histórico remoto de migrations de compras | Controle de versão | Supabase remoto e documentação Fase 2 | Investigar | Existem migrations remotas relevantes ausentes do clone local, inclusive versões com timestamps diferentes dos nomes documentados. Não reescrever nem reaplicar histórico automaticamente. | Criar inventário/espelho somente após confirmar fonte canônica |
| `docs/central-compras-matriz-tecnica-fase2.md` | Documentação | revisão da Fase 2 | Manter | Matriz parcial continua válida como histórico de decisões transacionais e segurança/relatórios. Este documento amplia seu escopo para o item 13. | Sem migration |
| `sql/` local | Fonte SQL versionada | apenas módulos institucionais atuais | Investigar | Não contém o conjunto de migrations remotas de compras; deve ser alinhado antes da próxima DDL. | Nenhuma |

## 10. Ordem obrigatória antes de qualquer DDL nova

1. Confirmar com consulta de dependências quais tabelas, funções, views, triggers e policies são realmente consumidoras das estruturas marcadas `Investigar`.
2. Fechar o contrato de estado de pedido, pendência, auditoria e relação ata/contrato.
3. Definir se `compras_documentos_modulo` será migrada para o par de documentos/versões e produzir plano de dados de homologação.
4. ~~Restringir a exposição de `compras_atas_importacoes` e bloquear mutação direta fora das RPCs.~~ Policies de leitura municipal e ACL SELECT-only autenticada aplicadas em `20261129193000_compras_item13_importacoes_rls.sql` e `20261129231903_compras_item13_importacoes_acl.sql`; falta homologação autenticada por município/papel.
5. ~~Escolher a trilha canônica entre `auditoria_eventos` e `compras_eventos_auditoria`, mantendo leitura histórica durante a transição.~~ Decidido: `auditoria_eventos` é canônica para novas operações; `compras_eventos_auditoria` permanece somente como trilha histórica/transitória e append-only.
6. Especificar constraints, índices, RLS, Storage policies e RPCs por migration, com rollback ou procedimento de reconstrução em homologação.
7. Aplicar migrations somente após revisão da matriz e executar testes de isolamento municipal, transições inválidas, concorrência, documentos privados e idempotência.

## 11. Conclusão de controle

A matriz inicial do item 13 está concluída e versionada. O resultado conservador é: manter o núcleo operacional e as RPCs transacionais existentes; alterar contratos de estado, pendências, documentos, importações, policies e invariantes; investigar sobreposições de entregas, documentos, auditoria e contrato/ata; e não excluir estruturas nesta etapa.

Foi aplicada a migration `20261129203000_compras_item13_auditoria_documentos.sql`: `compras_documentos_modulo` agora grava auditoria canônica; as duas tabelas de auditoria impedem DML direto de `anon`/`authenticated`; e `compras_registrar_documento` valida MIME, path, tamanho e vínculo municipal da ATA. Nenhuma tabela, histórico ou bucket foi excluído. A substituição das policies Storage amplas e a consolidação no par documentos/versões permanecem pendentes.

Foi aplicada `20261129231903_compras_item13_importacoes_acl.sql`: `anon` perdeu todos os privilégios sobre `compras_atas_importacoes`; `authenticated` conserva apenas `SELECT` sob RLS municipal; a policy de escrita direta foi removida. As quatro RPCs de importação continuam executáveis por `authenticated`, não por `anon`. A migration inclui assertions para esses privilégios e contratos. Nenhum registro foi alterado.

O histórico remoto também registra `20261129233154_compras_item13_auditoria_unificada`, cujo SQL original não foi encontrado no `main`, em branches ou no histórico Git disponível. O anexo posterior demonstrou que seis tabelas não vazias (`compras_classificacoes`, `compras_contratos`, `compras_modelos_artefato`, `compras_modelos_artefato_versoes`, `compras_processos_itens` e `compras_processos`) produziram um evento em `auditoria_eventos` e nenhum em `compras_eventos_auditoria`; as outras tabelas consultadas estavam vazias e não foram testadas por DML. O bloco de teste terminou com `RAISE EXCEPTION`, portanto sua execução como uma única instrução PL/pgSQL reverte as atualizações de teste.

Foi criada e aplicada, após confirmação do usuário, a migration forward `20261129234617_compras_item13_auditoria_unificada_reconcile.sql`. Ela declara explicitamente não ser uma cópia da migration ausente e codifica o estado observado para 22 tabelas; a inspeção pós-aplicação confirmou que as 22 têm `auditoria_canonica_trigger` habilitado e apontando para `app_private.registrar_auditoria_canonica()`. O Supabase registrou a versão `20261129234617` com o nome `compras_item13_auditoria_unificada_reconcile`. Não houve backfill nem alteração de linhas.

## 12. Evidências da inspeção

- Projeto remoto: `qgkjnzcqjhhqdgxmvtew`, status `ACTIVE_HEALTHY`.
- Bucket: `compras-documentos`, privado, limite de 52.428.800 bytes, MIME types de PDF, Office e imagens.
- Views encontradas: `auditoria_eventos_relatorio`, `compras_pedidos_estado`, `compras_vw_pedidos_entregas`, `vw_gestao_atas_reconciliacao_itens`, `vw_matrixia_atas_saude_itens`.
- Funções relevantes confirmadas: criação/envio/aprovação/rejeição/devolução/cancelamento de pedidos, registro de entrega, conciliação, encerramento, saldos, consumo, importação/publicação, aditivos, relatórios e notificações.
- O frontend ainda referencia diretamente `atas_historico`, `pedidos_reservas`, `pedidos_entregas`, `pedidos_entregas_itens`, `pedidos_ocorrencias`, `consumos`, `compras_documentos_modulo`, `compras_atas_importacoes` e `compras_atas_aditivos`; essas referências impedem uma exclusão imediata.
- Validações desta etapa: migrations `20261129203000_compras_item13_auditoria_documentos`, `20261129231903_compras_item13_importacoes_acl` e `20261129234617_compras_item13_auditoria_unificada_reconcile` aplicadas. Triggers documentais/append-only, privilégios efetivos da tabela, policy de leitura e EXECUTE das quatro RPCs verificados remotamente. A verificação pós-aplicação confirmou os 22 triggers canônicos ativos. Ainda faltam testes autenticados de isolamento por município/papel, upload/URL assinada, idempotência e consolidação do par documentos/versões.
- O conteúdo exato da migration remota original `20261129233154_compras_item13_auditoria_unificada` continua desconhecido; a migration forward versionada não alega ser sua cópia. O teste anexado demonstrou a emissão canônica em seis tabelas com registros; as tabelas vazias não foram funcionalmente testadas.
