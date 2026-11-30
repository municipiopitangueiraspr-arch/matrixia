# MatrixIA — Matriz técnica consolidada do item 13

**Domínio:** Central de Fluxos de Compras e Execução (Gestão de Saldos, Pedidos e Entregas)
**Projeto Supabase:** `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`)
**Branch/repositório:** `main` / `municipiopitangueiraspr-arch/matrixia`
**Data da inspeção:** 29/11/2026
**Status:** matriz inicial concluída; tranches de RLS de importação, auditoria/documentos e ACL de importação aplicadas. Homologação autenticada e consolidação do item 13 continuam pendentes.

> **Atualização de escopo:** o fluxo de aditivos foi retirado do frontend da Central de Gestão de Saldos, Pedidos e Entregas. Esta retirada é somente da Central: tabelas, dados, funções e RPCs de aditivos no Supabase foram preservados, sem alteração. Sua avaliação e eventual implementação ficam reservadas a um módulo separado, a definir em etapa própria. Referências abaixo a consumidores ou contratos de aditivos descrevem o inventário e as divergências técnicas históricas, não funcionalidades disponíveis na Central atual.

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

O escopo operacional atual da Central continua centrado em: ata/contrato, item da ata, órgão/unidade, pedido, item do pedido, reserva, entrega/recebimento, consumo, pendência/ocorrência, documento/versão, evento/auditoria, notificação e relatório. Aditivos não fazem parte do frontend desta Central; permanecem como domínio de backend preservado, para avaliação de um módulo separado.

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
| `compras_atas_importacoes` | Tabela | cadastro/importação, `MinuteRegistrationFlow`, RPCs de rascunho/revisão/publicação | Alterar | Staging não oficial; SELECT autenticado sob RLS municipal e escrita somente por RPC. INSERT e alterações reais de conteúdo/relacionamento emitem um evento canônico; status-only permanece em `atas_historico`, e mudança mista não duplica esse registro. Seis operações mutáveis usam wrappers idempotentes. Vínculo documental do escopo atual foi validado no item 1. Homologação ainda pendente. | `20261129193000`, `20261129231903`, `20261130011030` e `20261130093116_compras_item2_auditoria_idempotencia.sql` (aplicada; versão remota `20261130093116`) |
| `compras_atas_aditivos` | Tabela | backend de aditivos; fluxo retirado do frontend da Central | Manter (backend preservado) | Estrutura e dados permanecem intactos; não é consumidor funcional da Central atual. Avaliar em módulo separado antes de qualquer mudança. | Migrations remotas preservadas; nenhuma alteração nesta retirada |
| `compras_atas_aditivos_itens` | Tabela | backend de aditivos e auditoria; fora do frontend da Central | Manter (backend preservado) | Preservar snapshots, deltas e rastreabilidade; sem avaliação funcional ou alteração como parte desta retirada. | Sem nova migration definida |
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
| `compras_registrar_entrega` / `_idempotente` | RPCs | `ReceiptFlow`, pedidos e recebimentos | Alterar | A lógica transacional base permanece autoridade para entrega; authenticated chama wrapper com chave UUID, que devolve a resposta anterior para retry idêntico. Quantidade, parcial/final, documento, ocorrência e transição ainda exigem homologação. | Wrapper em `20261130093116_compras_item2_auditoria_idempotencia.sql`, aplicado; homologação pendente |
| `compras_conciliar_consumo_pedido` / `_idempotente` | RPCs | `ProcurementOrdersPage`, encerramento | Manter | Vincula consumo a pedido/item/entrega e marca reservas conciliadas; retry idêntico devolve os mesmos IDs sem novo lançamento. | Wrapper em `20261130093116_compras_item2_auditoria_idempotencia.sql`, aplicado; migration remota de conciliação |
| `compras_encerrar_pedido` / `_idempotente` | RPCs | pedidos, encerramento | Alterar | Lógica base exige consumo/entrega integrais e ausência de pendência bloqueante; wrapper devolve resultado anterior no retry idêntico. Transições canônicas seguem para homologação. | Wrapper em `20261130093116_compras_item2_auditoria_idempotencia.sql`, aplicado |
| `gestao_atas_consulta_saldos`, `gestao_atas_reconciliacao` | RPCs | `ProcurementBalancesPage`, relatórios | Manter | Mantêm a fórmula/snapshot no backend e impedem autorização baseada em cálculo local. | Remotas |
| `gestao_atas_ajustar_saldo` | RPC | saúde, saldos e `atasOperations.ts` | Manter | Ajuste exige justificativa, papel e auditoria. | Remota |
| `registrar_consumo_unidade` | RPC | operações legadas e consumo | Alterar | Deve exigir origem rastreável e ser alinhada ao contrato pedido/entrega; não fazer backfill automático de consumos legados. | Futura revisão de contrato |
| `compras_criar_ata_com_itens`, `compras_atualizar_ata_com_itens` | RPCs | cadastro de ata | Manter | Operações transacionais de cadastro/edição, com validação de totais e itens. | Remotas |
| `compras_criar_rascunho_ata_importacao`, `compras_salvar_rascunho_ata_importacao`, `compras_publicar_ata_importacao` / versões `_idempotente`; `compras_analisar_publicacao_ata_importacao` | RPCs | `MinuteRegistrationFlow`, importação | Alterar | Criação, revisão e publicação só são executáveis por authenticated pelos wrappers; mesma chave/payload devolve a resposta original e payload diferente é recusado. Análise permanece leitura/transação sem efeito. | `20261129193000`, `20261129231903` e `20261130093116_compras_item2_auditoria_idempotencia.sql` (aplicada; versão remota `20261130093116`) |
| `compras_salvar_aditivo`, `compras_previa_aditivo`, `compras_aplicar_aditivo`, `compras_cancelar_aditivo` | RPCs | backend do domínio de aditivos; sem consumidor na Central atual | Manter (backend preservado) | RPCs não foram removidas nem alteradas. Revisar contratos, autorização e homologação quando o módulo separado for definido. | Migrations remotas; nenhuma alteração nesta retirada |
| `compras_registrar_entrega`, `compras_registrar_ocorrencia`, `compras_resolver_ocorrencia` | RPCs | `ReceiptFlow`, `IssueResolutionFlow` | Alterar | Devem devolver envelope de erro/resultado consistente e fechar ou reabrir a pendência somente pela operação oficial. | Futura revisão de contrato |
| `compras_registrar_documento` | RPC | documentos e importação | Alterar | Confere entidade, existência da ATA no município quando aplicável, path compatível com o bucket, MIME permitido, tamanho máximo de 25 MB e autorização antes de registrar metadados; o trigger emite auditoria canônica. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado |
| `compras_relatorios_catalogo`, `compras_alternar_relatorio_favorito`, `compras_relatorio` | RPCs | `ProcurementReportsPage` | Manter | Relatórios já foram retirados do cálculo crítico no navegador e usam catálogo/favoritos/RPC. | Migrations de relatórios remotas |
| `compras_listar_notificacoes`, `compras_marcar_notificacao_lida` | RPCs | cabeçalho e alertas | Manter | Notificações ficam no escopo do usuário/município. | Remotas |
| `compras_obter_configuracao_municipio`, `compras_salvar_configuracao_municipio` | RPCs | administração | Manter | Centralizam configuração municipal com autorização administrativa. | Remotas |
| `compras_sincronizar_estado_canonico_pedido` | Função/trigger | trigger de `pedidos`, estado canônico | Alterar | Compatibilidade transitória entre status legado e canônico; em `EM_ANALISE`, preservar os legados `PEDIDO_REALIZADO`/`AGUARDANDO_APROVACAO`, sem alterar guards ou criar nova transição. | `20261130121500_compras_em_analise_compatibilidade.sql` aplicada; versão remota `20261130122122` |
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
| Policies de `compras_atas_importacoes` | Policies/RLS | importação e publicação | Alterar | SELECT é `TO authenticated` com escopo municipal; escritas diretas são vedadas e mutações passam pelas RPCs/wrappers autorizados. Ainda falta teste autenticado de isolamento e grants em sessões reais. | `20261129193000` e `20261129231903` aplicadas; wrappers no item 2 |
| Policies de documentos e versões | Policies/RLS | cadastro, Storage e download | Alterar | Leitura deve derivar do processo/demanda/entidade e nunca expor caminho permanente; o bucket segue privado. As policies Storage amplas `compras_documentos_storage_*` permanecem temporariamente porque o frontend faz upload antes do registro em `compras_documentos_modulo`; a substituição exige pré-registro/rollback. | Revisão Storage pendente; migration documental aplicada parcialmente |
| Policies de `compras_eventos_auditoria` e `auditoria_eventos` | Policies/RLS | relatórios e administração | Manter | Leitura administrativa já está restrita; preservar append-only e separar escopo municipal de administração global. | Sem nova migration antes da decisão de auditoria |

## 7. Storage, documentos e imports

| Estrutura | Tipo | Referenciada por | Decisão | Motivo | Migration |
|---|---|---|---|---|---|
| `compras-documentos` | Bucket Storage | `compras_documentos*`, `compras_registrar_documento`, importação e detalhe | Manter | Bucket existe, é privado, aceita PDF/Office/imagens e limite de 50 MiB. O contrato efetivo da RPC continua em 25 MB. As policies vinculadas a `compras_documentos` foram preservadas; as policies amplas seguem pendentes por causa da ordem atual upload-antes-do-registro. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado parcialmente |
| `compras_documentos` + `compras_documento_versoes` | Índice documental | cadastro, processos, atas, pedidos e relatórios | Alterar | Consolidar associação a entidade/fluxo, hash e versão; impedir sobrescrita silenciosa e downloads sem verificação. | Futura migration documental |
| `compras_documentos_modulo` | Import/registro documental legado | `client/src/lib/atas.ts`, detalhe de ata | Alterar progressivamente | O frontend ainda lê diretamente esta tabela; ela não foi substituída. Nesta tranche recebeu trigger de auditoria canônica e a RPC foi endurecida. A migração para `compras_documentos`/versões continua pendente. | `20261129203000_compras_item13_auditoria_documentos.sql` aplicado |
| `compras_atas_importacoes` | Staging/import | `atas.ts`, `MinuteRegistrationFlow`, RPCs de revisão/publicação | Alterar | Continua como staging não oficial com revisão humana. Auditoria canônica registra INSERT e mudanças reais em conteúdo/relacionamento; status-only continua em `atas_historico`, e mudança mista evita duplicação. Retry das seis mutações é idempotente por chave/payload. | `20261130093116_compras_item2_auditoria_idempotencia.sql`, aplicada (versão remota `20261130093116`) |
| `compras_atas_aditivos` / `_itens` | Estruturas do backend de aditivos | Domínio de aditivos preservado; fluxo removido da Central frontend | Manter (backend preservado) | Snapshots e histórico são mantidos. Escopo funcional, contratos e consumidor frontend serão decididos em módulo separado. | Migrations remotas; sem mudança nesta retirada |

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
- Funções relevantes confirmadas: criação/envio/aprovação/rejeição/devolução/cancelamento de pedidos, registro de entrega, conciliação, encerramento, saldos, consumo, importação/publicação, relatórios e notificações. Também existem RPCs de aditivos no backend, preservadas e fora do frontend desta Central.
- No inventário anterior à retirada, o frontend referenciava diretamente `compras_atas_aditivos`. Essa dependência foi removida do frontend da Central; as demais referências aqui listadas permanecem. A tabela e o backend de aditivos foram preservados, sem exclusão ou alteração no Supabase.
- Validações desta etapa: migrations `20261129203000_compras_item13_auditoria_documentos`, `20261129231903_compras_item13_importacoes_acl` e `20261129234617_compras_item13_auditoria_unificada_reconcile` aplicadas. Triggers documentais/append-only, privilégios efetivos da tabela, policy de leitura e EXECUTE das quatro RPCs verificados remotamente. A verificação pós-aplicação confirmou os 22 triggers canônicos ativos. Ainda faltam testes autenticados de isolamento por município/papel, upload/URL assinada, idempotência e consolidação do par documentos/versões.
- O conteúdo exato da migration remota original `20261129233154_compras_item13_auditoria_unificada` continua desconhecido; a migration forward versionada não alega ser sua cópia. O teste anexado demonstrou a emissão canônica em seis tabelas com registros; as tabelas vazias não foram funcionalmente testadas.
## 13. Consolidação dos seis domínios

Esta consolidação agrega as revisões estruturadas e não substitui inventário remoto nem homologação. As cinco decisões permanecem disponíveis; não há evidência nesta rodada para **SUBSTITUIR** ou **EXCLUIR** qualquer objeto. Riscos descritos são estáticos/potenciais, salvo quando explicitamente indicados como pendência de validação; não se afirma execução de DDL, testes funcionais, commit ou push.

| Família/objeto | Decisão | Motivo | Próxima ação |
|---|---|---|---|
| Atas, `itens_ata`, pedidos/itens, reservas, entregas/itens, consumos, ocorrências, ajustes e RPCs operacionais | **ALTERAR** (entidades transacionais centrais permanecem) | Núcleo ativo de fornecimento, saldo e execução. Há dívida de invariantes, escopo, estado canônico, retry e concorrência; riscos ainda não foram reproduzidos funcionalmente. | Fechar contratos/constraints e testar transições, quantidades, município, retry e concorrência com identidades/fixtures antes de mudança estrutural. |
| `atas_orgaos_consumidores`, `atas_favoritas`, `pedidos_eventos`, `pedidos_reservas`, entregas/itens, `ajustes_saldo_itens` | **MANTER** | Consumidores e funções operacionais identificados; preservar escopo, preferências e rastreabilidade. | Homologar RLS/isolamento e imutabilidade/cobertura conforme aplicável. |
| `entregas_fracionadas`; devoluções/itens; estornos/itens | **INVESTIGAR** (devoluções versus estorno permanecem conceitos distintos) | Sobreposição ou consumidores/dados remotos não confirmados; ausência de referência local não prova ausência. | Inspecionar schema, dados, RPCs, constraints e dependências; separar devolução física de estorno financeiro antes de decidir. |
| Importação de atas: `compras_atas_importacoes` e RPCs de rascunho, revisão, análise e publicação | **ALTERAR** | Staging/revisão humana e publicação explícita permanecem. Item 2 implementa auditoria canônica do conteúdo e resposta idempotente de criação/revisão/publicação; item 1 valida vínculo documental no escopo atual. | Homologar isolamento, conflito, publicação/retry, auditoria e edição concorrente; verificar sessão autenticada e eventos em fixtures descartáveis. |
| Classificações e configurações municipais | **INVESTIGAR** | Conteúdo e menções não bastam para comprovar semântica, consumidores, escopo global/municipal ou segurança. | Obter definições autoritativas e mapear dados, RLS, grants, RPCs e consumidores antes de classificar definitivamente. |
| Aditivos (`compras_atas_aditivos` e `_itens`) e RPCs | **MANTER** no backend; **INVESTIGAR** contratos e itens em etapa futura | O fluxo foi retirado do frontend da Central; tabelas, dados e RPCs foram preservados. A revisão histórica identificou divergência de overload/contrato, JSON de itens versus tabela relacional, retry e efeito sobre valor/saldo. | Definir o módulo separado e seu escopo; então reconciliar assinaturas, persistência, autorização, aplicação, concorrência e cancelamento. Não alterar o backend como parte desta retirada. |
| Documentos: `compras_documentos_modulo`, `compras_documentos`, `compras_documento_versoes`, Storage e `compras_registrar_documento` | **ALTERAR** (migração progressiva); manter bucket privado e versões | A tabela legada é lida pelo cliente e vinculada à importação; o par novo não tem migração/consumidor comprovado. Policies permissivas combinadas e ordem upload→registro são dependências críticas; 50 MiB do bucket diverge de 25 MiB na UI/RPC. | Definir pré-registro/compensação e dual-read/write ou migração documentada; alinhar limite/MIME; só então restringir policies e homologar upload, autorização, objeto e URL assinada. |
| `auditoria_eventos`, triggers/funções canônicas; `compras_eventos_auditoria`; `atas_historico` e `pedidos_eventos` | **MANTER** as trilhas com finalidades distintas; **INVESTIGAR** convivência de outros triggers legados | Item 2 cobre staging na trilha canônica e conserva `atas_historico` para transições isoladas de status; alteração conjunta fica apenas no evento canônico. Cobertura de outras entidades e emissão efetiva ainda requer homologação. | Contar eventos em cenários sintéticos e testar append-only, ator/tenant/correlação; avaliar `audit_compras_change` fora do escopo do item 2. |
| `auditoria_exportacoes` e relatório administrativo de auditoria | **INVESTIGAR** / **ALTERAR** alinhamento do relatório | Writers/leitores e escopo não confirmados; relatório operacional agrega eventos de domínio enquanto a trilha canônica administrativa tem finalidade distinta. | Definir finalidade, fonte, filtros, permissões e deduplicação; consultar definições autoritativas e homologar escopos. |
| Processos, contratos/eventos, execuções, demandas/PCA, propostas/recursos/assinaturas | **INVESTIGAR** | Escopo futuro versus Central operacional não fechado; há evidência documental de dados em algumas tabelas, mas consumidores/dependências e relação ata-contrato não estão esclarecidos. | Mapear dados, FKs, funções, jobs, políticas e retenção; decidir escopo e modelo ata-contrato antes de alterar/remover. |
| Tarefas/obrigações; delegações/escalonamentos; fluxos/versões/etapas e snapshots; artefatos/versões | **ALTERAR** alinhamento de tarefas/obrigações; **INVESTIGAR** os demais contratos sem uso comprovado | Sobreposição possível com ocorrências e dependências conceituais sem consumidor/schema local confirmado; snapshots e histórico podem ser relevantes. | Mapear relações e consumidores; fechar fronteira obrigação/tarefa/ocorrência e validar versionamento, atribuição e auditoria antes de mudanças. |
| Modelos de artefato/versões; notificações; favoritos/acessos recentes; `relatorios_favoritos`; RPCs/builders de relatórios | **MANTER** | Requisitos de preferência/notificação/relatório; há consumidores concretos de relatórios/favoritos e evidência de dados/auditoria para modelos. | Preservar contratos e homologar isolamento por usuário/município, deduplicação de notificações e filtros/RLS dos relatórios. |
| Integrações/transmissões; shell/adaptador frontend | **INVESTIGAR** integrações; **ALTERAR** migração do adaptador | Integração externa não é requisito do próximo incremento; wrapper legado ainda pode ter rotas consumidoras. | Manter comportamento externo desativado e inventariar dependências; rastrear imports/rotas e retirar adaptador só após provar cobertura do shell novo. |

### Decisões transversais

- Preservar dados, históricos, versões e trilhas. Ausência em busca local, clone incompleto ou ausência de teste não prova ausência de consumidores/dependências; não há base para EXCLUIR nem destino comprovado para SUBSTITUIR.
- Distinguir estado de pedido legado e canônico; definir transições, concorrência e idempotência antes de alterar RPCs. Ocorrência operacional não deve ser confundida automaticamente com obrigação/tarefa.
- Manter separados evento de domínio, histórico funcional e auditoria técnica; definir fonte por finalidade e evitar backfill/duplicação sem regra de identidade e reconciliação.
- Storage depende da sequência upload→metadados→rascunho: endurecimento de policy isolado pode quebrar o fluxo. Documentos e importações têm dependências cruzadas com IDs e auditoria. O backend de aditivos também conserva dependências próprias, mas seu fluxo está fora da Central e deve ser avaliado no módulo separado.
- A inspeção foi limitada às evidências fornecidas; catálogo remoto, dados e dependências não foram novamente consultados. Testes locais/estáticos relatados não equivalem a homologação autenticada, RLS ou concorrência.

### Ordem segura de trabalho

1. Obter fonte autoritativa de migrations e inventariar schema, dados, FKs, funções, views, triggers, policies, grants, Storage e consumidores para todos os INVESTIGAR; não inferir ausência pelo clone.
2. Fechar contratos funcionais interdependentes: estado/transições e versão de pedido; ocorrência versus tarefa/obrigação; devolução versus estorno; relação ata-contrato; importação/publicação; fonte/escopo dos relatórios de auditoria. Aditivos ficam para definição própria do módulo separado, sem bloquear o escopo atual da Central.
3. Definir estratégia de compatibilidade e preservação para documentos/Storage e auditoria, inclusive pré-registro/compensação, retry, cobertura e não duplicação; alinhar limites de upload.
4. Preparar fixtures descartáveis e identidades/papéis de pelo menos dois municípios; homologar autorização, isolamento, transições, concorrência, repetição, recebimento/conciliação, auditoria, upload/download e relatórios.
5. Só após evidências e revisão da matriz, especificar alterações/migrations ordenadas com rollback; migrar consumidores/dados de modo rastreável e reavaliar qualquer substituição ou exclusão separadamente.

### Lacunas que continuam pendentes

- Estado autoritativo remoto e histórico integral de migrations, dependências de banco e dados para as estruturas investigativas; especificamente entregas fracionadas, devoluções, itens de estorno, classificações/configurações, contratos/processos e tabelas sem definição local.
- Para o módulo futuro de aditivos: consumidores, constraints e semântica de itens, overloads e efeitos reais sobre itens/saldos; contrato de cancelamento. Essas lacunas não integram a homologação da Central frontend atual.
- Policies Storage efetivas, validação de pai para todas as entidades documentais, existência/correspondência do objeto e isolamento autenticado.
- Cobertura exata e não duplicada de auditoria por operação, staging, exportação e trilha legada; leitores e comportamento de `audit_compras_change`.
- Homologação de RLS por papel/município, concorrência, retry/idempotência e transições; status legado versus `estado_fluxo`.
- Uso de `registrar_consumo_unidade`, registros legados sem vínculo e destino/migração de `compras_documentos_modulo`; rotas que ainda consomem o adaptador frontend.
- Requisitos e retenção de fluxos, snapshots, artefatos, integrações, jobs e credenciais não comprovados localmente.


## 14. Atualização de implementação — upload documental seguro (30/11/2026)

Esta atualização supersede as observações anteriores sobre a política temporariamente ampla do bucket e o vínculo ainda incompleto da RPC; a linha de base histórica permanece preservada nos itens anteriores.

A migration forward `20261130011030_compras_documentos_upload_seguro.sql` foi aplicada no projeto de testes e registrada remotamente como versão `20261130011030`, nome `compras_documentos_upload_seguro`. Ela mantém `compras_documentos_modulo` como contrato ativo da Central e adiciona os estados `PENDENTE_UPLOAD` e `DISPONIVEL`. `compras_registrar_documento` agora pré-registra, valida existência e município da ATA, PEDIDO, ENTREGA, OCORRENCIA e ESTORNO, incluindo as cadeias de vínculo pedido→ata, entrega→pedido→ata, ocorrência→pedido/entrega e estorno→pedido→ata. O suporte genérico a `ADITIVO` continua aceito no backend, sem alteração das tabelas/RPCs específicas do módulo futuro e sem trazer esse fluxo de volta à Central.

O frontend usa `uploadPurchaseDocument`: valida MIME/tamanho, pré-registra, envia com `upsert:false`, confirma existência e igualdade de tamanho/MIME contra `storage.objects`, e só então torna o documento `DISPONIVEL`. Em falhas, tenta remover o objeto e cancelar metadados; a compensação por caminho cobre a perda da resposta do pré-registro, e uma falha de compensação mantém estado rastreável sem disponibilizar o arquivo. A leitura RLS da tabela e as policies de Storage ocultam pendências. As policies antigas por prefixo e as quatro policies `compras_bucket_*` foram substituídas por somente três regras autenticadas (SELECT de disponíveis, INSERT ligado a pendência do autor, DELETE de pendência própria); não há policy de UPDATE/UPSERT para este bucket. Uma guarda da migration aborta caso exista policy Storage adicional de compras não inventariada. O bucket continua privado, conserva os mesmos MIME e agora limita uploads a 26.214.400 bytes (25 MiB).

A inspeção pós-aplicação confirmou o registro da migration, o limite, a lista de MIME, as três policies Storage e os grants autenticados nas novas RPCs/helpers. `compras_documentos_modulo` permanece sem linhas; nenhum registro de ata/pedido/entrega foi alterado. As homologações com contas, sessões autenticadas, upload real e isolamento por município permanecem deliberadamente pendentes para a rodada final.


## 15. Atualização de escopo e implementação — 30/11/2026

Esta seção registra o estado após a implementação e publicação dos itens 1 e 2 e prevalece sobre observações históricas anteriores que descrevam esses pontos como ainda não implementados.

A Central atual contém o catálogo, o shell, workspaces, fluxos e páginas operacionais descritos no `TODO.md`. Aditivos não fazem parte do frontend desta Central. Tabelas, dados e RPCs do backend de aditivos foram preservados sem alteração nesta retirada; qualquer avaliação funcional pertence a um módulo futuro separado. Relatórios de aditivos tampouco são requisito funcional da Central atual.

O item 1 está implementado: o upload documental usa pré-registro, validação do pai e município, upload imutável, finalização e compensação; as policies Storage foram restringidas conforme o contrato e o limite do bucket é 25 MiB. O item 2 está implementado: a staging registra mudanças reais de conteúdo na trilha canônica, mudanças somente de status ficam no histórico funcional e seis operações usam wrappers idempotentes. As migrations `20261130011030` e `20261130093116` foram aplicadas e conferidas no catálogo. A publicação frontend correspondente ocorreu pelo commit `1a66c4a`.

Ainda não se deve considerar encerrada a implementação integral: a consolidação do item 13 depende de fechar decisões e inventários antes de novas migrations. Permanecem em aberto a reconciliação autoritativa do histórico remoto e das dependências; os contratos de estado/compatibilidade legada, ocorrência versus tarefa/obrigação, devolução versus estorno, entregas fracionadas e relação ata/contrato; a evolução do contrato documental legado; e a finalidade/cobertura da auditoria e dos relatórios de auditoria. Classificações, configurações e demais estruturas `Investigar` devem ser confirmadas ou formalmente adiadas, não alteradas por suposição. O FAQ/manual operacional da Central também permanece pendente.

Depois de concluídas essas decisões e quaisquer ajustes de implementação delas decorrentes, restará a homologação autenticada H13-01 a H13-13, incluindo isolamento, Storage, auditoria, transições, concorrência e retry. Nenhum desses cenários deve ser marcado aprovado com base apenas na inspeção estática ou no catálogo.

## 16. Fechamento das decisões abertas — 30/11/2026

Em 30/11/2026, o usuário aprovou explicitamente os quatro pontos de negócio apresentados para confirmação. Os demais itens abaixo foram encerrados como decisões técnicas sustentáveis pelas evidências do repositório e do catálogo. Esta seção atualiza o estado decisório descrito nas seções anteriores; não afirma que a implementação foi homologada. Não foram feitas alterações no banco, migrations, DML, testes funcionais, commit ou push nesta rodada. A seção 15 permanece como registro histórico da situação anterior.

| Tema | Decisão consolidada | Evidência e limite atual |
|---|---|---|
| Estado e compatibilidade dos pedidos | Manter `estado_fluxo` como estado canônico e preservar `status`, `status_aprovacao`, o sincronizador, os guards e as transições existentes. Para `EM_ANALISE`, sincronizar os legados como `PEDIDO_REALIZADO`/`AGUARDANDO_APROVACAO`; não escrever `EM_ANALISE` em `status_aprovacao`. | A revisão somente leitura confirmou que o validador legado exclui `EM_ANALISE`, a RPC de aprovação exige `AGUARDANDO_APROVACAO` e a UI usa esse valor para as decisões. A correção local não adiciona caminho de entrada; a aplicação e a homologação continuam pendentes. Ver seção 22. |
| Ocorrências, tarefas e obrigações | Manter conceitos e entidades distintos. Ocorrências ficam ligadas a pedidos/entregas; tarefas e obrigações ficam no fluxo de processos/contratos. Não converter, fundir ou duplicar registros automaticamente. | Relações e colunas do catálogo refletem domínios distintos. As tabelas consultadas de ocorrência/tarefa/obrigação estavam vazias; isso não prova ausência de uso futuro nem substitui validação de consumidores. |
| Devolução e estorno | Preservar devolução como retorno administrativo para ajuste e manter estorno separado. Não presumir efeitos em estoque físico ou contabilidade fora dos efeitos explicitamente implementados. | `compras_devolver_pedido` cria solicitação de ajuste e `compras_responder_devolucao` atualiza quantidades/reservas. `compras_solicitar_estorno` rejeita itens com entrega registrada; `compras_aprovar_estorno` recompõe `saldo_quantidade` e `saldo_valor` do item da ata quando aprovado. Isso não comprova integração contábil nem movimentação de estoque físico. |
| Entregas fracionadas | Preservar `entregas_fracionadas` como planejamento/programação de recebimentos; manter `pedidos_entregas` e itens como evidência de recebimentos efetivos. Não substituir nem excluir. | O schema separa datas/quantidades previstas dos campos de recebimento. A consulta agregada encontrou 4 linhas em `entregas_fracionadas` e 0 em `pedidos_entregas`; a contagem não demonstra uso por tela nem autoriza migração. |
| Classificações/configurações | Manter escopo municipal; não globalizar nesta Central. | `compras_classificacoes` tem `municipio_id NOT NULL` e configurações usam `municipio_id`. A consulta agregada encontrou 12 classificações e 1 configuração municipal; não foram lidos valores individuais. |
| Relação ata-processo-contrato | Preservar as FKs e constraints existentes. Manter a Central atual centrada em atas; processo/contrato não se tornam pré-requisito dos fluxos atuais. Não impor nova cardinalidade nem constraint de unicidade nesta etapa. | O catálogo liga ata e processo; contrato tem processo obrigatório e ata opcional. Contagens de 159 processos e 159 contratos não demonstram relação 1:1. A semântica de produto mais ampla fica para o módulo/escopo correspondente. |
| Documentos | Manter `compras_documentos_modulo` como contrato ativo da Central. Não migrar para `compras_documentos`/versões nem excluir a tabela sem mapa de equivalência, dependências e migração aprovada. | O frontend ainda consome a tabela legada. As três tabelas documentais consultadas estavam vazias, mas isso não comprova equivalência de vínculo, autorização, Storage ou fluxo. O modelo canônico pode ser reavaliado após especificação. |
| Auditoria de exportações | Registrar as exportações CSV/PDF produzidas pela Central em `auditoria_exportacoes`, persistindo somente metadados. | Writer e migration foram aplicados conforme seção 21; a leitura/autorização e o ciclo autenticado permanecem pendentes de H13-08. |
| Adaptadores e rotas legadas | Preservar adaptadores/rotas enquanto houver dependências não migradas. Retirar apenas após inventário de imports/rotas e prova de que o shell atual cobre os caminhos utilizados. | `ProcurementOperationsModule` permanece identificado como adaptador, e referências legadas continuam no projeto. Nenhum teste de cobertura de rotas foi executado nesta rodada. |

### Implementação e dependências após fechamento de decisões

1. Registro de exportações CSV/PDF em `auditoria_exportacoes`: implementação e migration aplicadas conforme seção 21; a chamada autenticada e o ciclo continuam pendentes em H13-08.
2. A revisão estática de compatibilidade canônica/legada de `EM_ANALISE` foi fechada conforme seção 22; aplicar a migration local e executar o caso H13-09 com identidade/fixtures. Nenhuma transição foi testada nesta rodada.
3. FAQ/manual operacional concluído posteriormente na interface e em `docs/central-compras-faq-manual-operacional.md`; a entrega não substitui a homologação H13.
4. Manter como dependências adiadas a obtenção do SQL original remoto `20261129233154_compras_item13_auditoria_unificada`, a eventual consolidação documental, a retirada futura de adaptadores e a ampliação do domínio processo/contrato. A consulta remota confirmou o registro da versão `20261129233154` e do forward `20261129234617`, mas não recuperou o SQL original ausente do clone. Não reconstruir ou reaplicar migrations com base apenas nos nomes.

O roteiro `docs/central-compras-homologacao-item-13.md` foi atualizado para explicitar a combinação de estados em H13-09; os cenários H13 seguem reservados para a rodada final. As contagens e definições de catálogo são evidência estrutural somente; não substituem testes autenticados, validação de RLS, concorrência, Storage ou transições.

## 17. Implementação do FAQ/manual operacional — 30/11/2026

O item de FAQ/manual foi concluído em dois pontos. A tela **FAQ e manual** da Central (`client/src/components/procurement/ProcurementComplementaryPages.tsx`) agora traz respostas pesquisáveis sobre acesso, consulta e saldos, carrinho, aprovação, recebimentos, ocorrências, documentos, importação, relatórios, auditoria de exportações, estados e limites de escopo. O manual detalhado está em `docs/central-compras-faq-manual-operacional.md`.

O conteúdo distingue aprovação/reserva de conciliação de consumo; devolução administrativa de estorno; programação `entregas_fracionadas` de recebimento efetivo; e documento original de importação de ata de anexos genéricos. O controle **Importar documento** foi confirmado no formulário de cadastro/importação, ligado a `uploadOriginal`; isso não comprova controles equivalentes para outros tipos de entidade. O FAQ registra que a auditoria de exportações foi aprovada como requisito, mas o writer permanece por implementar/verificar.

O texto evita atribuir permissões a papéis não homologados e mantém H13-01 a H13-13 como pendentes. Nenhuma migration, DML, alteração de dados ou homologação foi executada para esta entrega; o roteiro de homologação permanece inalterado. As verificações locais foram executadas e estão registradas na seção 18.

## 18. Verificações locais do FAQ/manual — 30/11/2026

`pnpm check` passou; `pnpm test` passou com 7 arquivos de teste e 40 testes; `pnpm build:static` passou; `git diff --check` passou. O build reportou o aviso já conhecido de chunk acima de 500 kB. Essas verificações confirmam compilação e testes automatizados locais, não autorização por usuário, isolamento municipal, uso autenticado, transições reais ou homologação H13. Nenhuma migration, DML, chamada transacional ao Supabase, commit ou push foi executada como parte da finalização do FAQ/manual.


## 19. Destino documental e preparação local da auditoria de exportações — 30/11/2026

Esta atualização complementa e prevalece sobre as pendências históricas anteriores relativas a esses dois assuntos. A inspeção remota foi somente leitura; nenhum dado, migration ou objeto do Supabase foi alterado.

| Tema | Decisão/implementação preparada | Estado e dependência |
|---|---|---|
| Destino documental da Central | Manter `compras_documentos_modulo` como contrato operacional ativo e o bucket privado `compras-documentos`. Não migrar nem fazer backfill para `compras_documentos`/`compras_documento_versoes` nesta etapa. | Migração futura exige mapa de equivalência, dependências de consumidores, ACL/Storage e plano de migração com reconciliação; nenhuma tabela ou histórico deve ser removido por suposição. |
| Fonte da auditoria de exportações | `auditoria_exportacoes` permanece como registro canônico de metadados; a leitura continua restrita a ADMIN e a escrita direta por `anon`/`authenticated` é vedada. O conteúdo do arquivo, linhas e valores exportados não deve ser persistido. | O preflight agregado remoto encontrou 0 linhas e 0 grupos duplicados de `(municipio_id, usuario_id, request_id)` em 30/11/2026; nenhuma linha foi selecionada. |
| Escrita para a Central | Preparadas as RPCs `compras_iniciar_exportacao_auditada` e `compras_finalizar_exportacao_auditada`, ambas `SECURITY DEFINER` e limitadas ao usuário/município derivados do contexto autenticado e `has_municipio_access`. O relatório é validado contra o catálogo ativo, excluindo aditivos; os filtros são allowlisted (`ata_id`, `orgao_id`, `limite_aplicado`, `truncado`). | A migration forward local `supabase/migrations/20261130113500_compras_item13_auditoria_exportacoes_governanca.sql` adiciona `formato`, `finalizado_em`, unicidade parcial por município/usuário/`request_id` e grants somente para `authenticated`. Não aplicada ao Supabase. |
| Ciclo e idempotência | O frontend preparado registra `INICIADA` antes de criar/disparar o arquivo e finaliza como `CONCLUIDA` ou `FALHOU`; retries usam os mesmos argumentos/`request_id`. Falha no início bloqueia o download. Falha de finalização é comunicada e deixa a tentativa reconciliável. | O frontend não foi publicado e nenhuma chamada das novas RPCs foi feita. A RPC administrativa preexistente `registrar_exportacao_auditada` permanece inalterada para não quebrar consumidores externos; a Central não a chama. |
| Homologação | Nenhum cenário H13 foi marcado aprovado por esta preparação. | H13-01 a H13-13 permanecem pendentes; em especial H13-08 deve verificar fail-closed, transições, retry, acesso ADMIN-only e ausência de conteúdo no payload persistido. |

**Limites de validação desta atualização:** os agregados e schemas foram verificados via catálogo remoto; a migration e o frontend foram preparados no clone local. Ainda são necessários revisão SQL, `pnpm check`, testes automatizados, build estático e `git diff --check`. Aplicação da migration, publicação, commit/push e homologação não foram autorizados nesta etapa.


## 20. Verificações da preparação local de auditoria — 30/11/2026

Após a seção 19, foram concluídos `pnpm check`, `pnpm test` (42 testes em 7 arquivos), `pnpm build:static` e `git diff --check`, todos aprovados. O build mantém o aviso conhecido de bundle acima de 500 kB. Um parser PostgreSQL aceitou as 16 instruções SQL externas da migration; isso não compila nem executa os corpos PL/pgSQL, não substitui uma revisão no PostgreSQL e não comprova os grants/RLS em runtime.

## 21. Aplicação da governança de exportações — 30/11/2026

A migration `20261130113500_compras_item13_auditoria_exportacoes_governanca.sql` foi aplicada ao projeto de testes `qgkjnzcqjhhqdgxmvtew` e registrada pelo Supabase como versão remota `20261130114827` (`compras_item13_auditoria_exportacoes_governanca`). A verificação pós-aplicação confirmou `formato`, `finalizado_em`, as constraints de formato/finalização, o índice único parcial por município/usuário/`request_id` e as RPCs `compras_iniciar_exportacao_auditada` e `compras_finalizar_exportacao_auditada`.

O catálogo confirmou ambas as RPCs como `SECURITY DEFINER`, com `EXECUTE` para `authenticated` e sem `EXECUTE` para `anon`. A tabela mantém RLS habilitada; `authenticated` não tem INSERT/UPDATE/DELETE diretos, e a policy de leitura exige `current_user_is_admin()` e município corrente. A RPC administrativa existente foi preservada. Nenhuma RPC nova foi chamada sob sessão autenticada e nenhum registro de exportação foi criado; portanto, isso não é homologação funcional.

A publicação do frontend foi concluída pelo commit `b0f8e96` em `main`; o workflow [GitHub Pages 46413011799](https://github.com/municipiopitangueiraspr-arch/matrixia/actions/runs/46413011799) terminou com sucesso, incluindo build e deploy. URL publicada: https://municipiopitangueiraspr-arch.github.io/matrixia/. H13-01 a H13-13 permanecem pendentes, inclusive H13-08 (fail-closed, finalização/reconciliação, retry, leitura ADMIN-only e payload sem conteúdo exportado). O destino documental segue `compras_documentos_modulo` e o bucket privado `compras-documentos`; não houve migração nem backfill para `compras_documentos`/`compras_documento_versoes`.

O verificador de issues do Supabase, executado após a migration, também listou alertas de segurança/performance no projeto. Três views SECURITY DEFINER e múltiplas RPCs SECURITY DEFINER foram sinalizadas; não foram alteradas nesta entrega e exigem triagem própria. As duas novas RPCs da Central foram verificadas separadamente quanto a ACL e não aceitam chamada anônima.


## 22. Revisão da compatibilidade de `EM_ANALISE` — 30/11/2026

A consulta somente leitura ao projeto de teste `qgkjnzcqjhhqdgxmvtew` confirmou que `compras_sincronizar_estado_canonico_pedido` projetava `estado_fluxo='EM_ANALISE'` para `status='PEDIDO_REALIZADO'` e `status_aprovacao='EM_ANALISE'`. Isso conflita com `app_private.validate_pedido_state_transition()`, cuja lista de `status_aprovacao` não inclui `EM_ANALISE`; o guard granular também não define essa transição. A RPC `compras_aprovar_pedido(integer)` exige `status_aprovacao='AGUARDANDO_APROVACAO'`, e a UI condiciona as ações de decisão a esse legado.

A agregação remota de `public.pedidos` encontrou somente dois pares existentes: um pedido `APROVADO` e um `ENVIADO_PARA_ANALISE` (`PEDIDO_REALIZADO`/`AGUARDANDO_APROVACAO`); não havia linha em `EM_ANALISE`. `authenticated` tem privilégio de `SELECT`, sem `UPDATE` direto em `pedidos`; as policies de escrita observadas limitam atualização direta a rascunhos/devolvidos próprios. Nenhum DML foi executado.

**Decisão técnica:** manter `EM_ANALISE` como estado exclusivamente canônico em `estado_fluxo`. Quando a projeção ocorrer, os campos legados permanecem `status='PEDIDO_REALIZADO'` e `status_aprovacao='AGUARDANDO_APROVACAO'`. Não alterar o guard, as permissões, as RPCs transacionais ou a lista de transições; não criar uma operação de entrada no estado como parte desta revisão. A migration forward `20261130121500_compras_em_analise_compatibilidade.sql` altera somente o ramo de sincronização que projetava o valor legado incompatível; foi aplicada ao projeto de testes e registrada como versão remota `20261130122122`. Não houve DML.

A inspeção não encontrou operação autenticada existente que faça a entrada em `EM_ANALISE`; portanto, esta correção resolve o contrato de sincronização, mas não demonstra que o estado possa ser alcançado no fluxo atual. A aplicação foi confirmada no catálogo remoto e o mapeamento pós-aplicação foi verificado; a análise de eventual caminho autorizado de entrada e a verificação H13-09 continuam pendentes. Nenhuma transição foi homologada, e H13-01 a H13-13 permanecem para a rodada final.


**Verificações desta revisão:** `pnpm check` passou; `pnpm test` passou com 42 testes em 7 arquivos; `pnpm build:static` passou com o aviso conhecido de chunk acima de 500 kB; `git diff --check` passou. `pglast` aceitou as duas instruções SQL externas da migration; a aplicação no Supabase confirmou a definição da função e a permanência do trigger. A fotografia dos pedidos continua com dois registros nos mesmos estados anteriores. Isso não substitui a homologação autenticada H13.


## 23. Publicação e estado da homologação de EM_ANALISE — 30/11/2026

A migration forward `20261130121500_compras_em_analise_compatibilidade.sql` permanece aplicada no Supabase de testes como versão `20261130122122`, sem DML; as verificações de função, trigger e projeção estão documentadas na seção 22. O frontend foi publicado em `main` pelo commit `894078a`; o workflow [GitHub Pages 46418180427](https://github.com/municipiopitangueiraspr-arch/matrixia/actions/runs/46418180427) concluiu com sucesso (build e deploy). URL: https://municipiopitangueiraspr-arch.github.io/matrixia/.

As verificações locais nesta entrega passaram: `pnpm check`, 42 testes em 7 arquivos, `pnpm build:static` e `git diff --check`; o build manteve o aviso conhecido de chunk acima de 500 kB. O preflight remoto encontrou 1 usuário autenticado, 1 município e 2 pedidos em 1 município. Não foram criadas contas/fixtures nem executados testes H13 autenticados; H13-01 a H13-13 permanecem pendentes e nenhuma transição foi homologada.
