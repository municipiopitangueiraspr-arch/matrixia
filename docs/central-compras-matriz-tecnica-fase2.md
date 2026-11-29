# MatrixIA — Matriz técnica da Fase 2 (Solicitação → Aprovação → Execução)

Escopo: incremento transacional de rascunho, itens, envio e aprovação. Projeto Supabase de homologação `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`). A migration desta etapa é `20261128223259_compras_fluxo_solicitacao_aprovacao.sql`.

| Estrutura | Tipo | Decisão | Motivo e regra resultante | Migration |
|---|---|---|---|---|
| `pedidos` | Tabela | Manter | Preservar `estado_fluxo`, `versao`, RBAC, tenant e triggers canônicos; aprovação continua atualizando o campo legado sob sincronização canônica. | Sem alteração estrutural; RPC substituída |
| `itens_pedido` | Tabela | Manter | Continuar usando validação de item/ata e auditoria existentes; não reservar ao inserir/editar itens antes da aprovação. | Remover `trg_reservar_item_pedido`; nova RPC atômica |
| `pedidos_reservas` | Tabela | Manter | Inserção/atualização exclusivamente no backend; aprovação cria reserva ativa; devolução/reprovação/cancelamento liberam. Grants/RLS de tabela não são ampliados. | Substituição de RPCs/triggers |
| `consumos` | Tabela | Manter; vincular na conciliação | A aprovação continua sem escrever consumo. A conciliação passa a gravar `pedido_id`, `item_pedido_id`, `entrega_id` e `entrega_item_id`, preservando consumos legados sem vínculo. | `20261128235900_compras_conciliacao_consumo_encerramento.sql` |
| `pedidos_entregas` e `pedidos_entregas_itens` | Tabelas | Manter; referenciar | A conciliação valida a quantidade entregue por item e referencia o item de entrega usado como evidência do consumo. | `20261128235000_compras_recebimentos_divergencias_pendencias.sql` + `20261128235900_compras_conciliacao_consumo_encerramento.sql` |
| `compras_criar_pedido_rascunho` + `compras_substituir_itens_pedido` | RPCs | Manter e orquestrar | Nova wrapper transacional chama as RPCs seguras existentes; se validação/gravação de item falhar, todo o comando reverte. Mantêm-se permissões granulares e eventos existentes. | `compras_criar_pedido_rascunho_com_itens` |
| `compras_aprovar_pedido` | RPC | Alterar | Trava saldo por item da ata, agrega linhas repetidas para validar concorrência, cria/atualiza reservas ativas, registra evento e muda estado; não cria consumo nem reduz saldo. | Substituída |
| `app_private.liberar_reserva_pedido` | Trigger function | Alterar | Aprovação mantém reserva; devolução/reprovação/cancelamento liberam; encerramento só consome reserva após etapa de conciliação. | Substituída |
| `compras_encerrar_pedido` | RPC | Alterar | Exige entrega integral, consumo conciliado por item, ausência de pendência bloqueante e ausência de reserva ativa antes de mudar o pedido para `ENCERRADO`. | Substituída em `20261128235900_compras_conciliacao_consumo_encerramento.sql` |
| `compras_conciliar_consumo_pedido` | RPC | Criar | Recebe lançamentos por item, valida entrega e saldo solicitado, insere consumo vinculado à entrega, marca reservas totalmente conciliadas como `CONSUMIDA` e registra evento auditável. | `20261128235900_compras_conciliacao_consumo_encerramento.sql` |
| Histórico de migrations | Controle de versão | Investigar | A migration canônica está registrada no Supabase remoto como `20261128213746`, mas seu arquivo não está no clone; o repositório também não contém várias migrations remotas mais antigas. Não reescrever histórico nesta etapa. | Pendência transversal |

## Integridade e autorização

A migration não atualiza linhas existentes, não insere reservas, não cria consumos e não reduz saldos. Na inspeção, `pedidos_reservas` estava vazia; os pedidos 29 e 30 permaneceram sem alterações. O novo wrapper é `SECURITY INVOKER` e delega as verificações às RPCs existentes, com execução concedida somente a `authenticated` e `service_role`. As ações de aprovação continuam protegidas por `require_pedido_action` e pelo gate de transição do pedido. O acesso DML direto à tabela de reservas não é ampliado.

## Limites e sequência

Não houve execução de aprovação, recebimento ou conciliação real em registro de produção, nem teste autenticado de RLS/concorrência por sessão de usuário. A validação automatizada cobre TypeScript, testes do projeto e build estático; a equipe deve rodar o roteiro de homologação em pedido de teste acordado. Consumos legados permanecem válidos e sem backfill; somente o novo fluxo de conciliação cria referências de pedido/entrega.

## Incremento: segurança das RPCs e Relatórios (item 11)
| Estrutura | Tipo | Decisão | Motivo e regra resultante | Migration |
|---|---|---|---|---|
| Funções `compras_*`, `gestao_atas_*`, `registrar_consumo_*` | Permissões | Alterar | EXECUTE revogado de PUBLIC e `anon`; mantido para `authenticated`. Guarda de regressão na própria migration. | `20261129141110_compras_seguranca_rpcs_views.sql` |
| `compras_vw_saldos_operacionais` | View | Excluir | Duplicava a fórmula de saldo, não respeitava o RLS granular e não tinha consumidor no front-end. A fórmula canônica continua em `vw_matrixia_atas_saude_itens`. | `20261129141110_compras_seguranca_rpcs_views.sql` |
| `app_private.rel_*` | Funções auxiliares | Criar | Builders por relatório, escopo por RLS (`rel_atas_escopo`, `rel_itens_escopo`), envelope padronizado (`rel_montar`) e KPIs (`rel_kpi`). Sem EXECUTE para `anon`. | `20261129142009_compras_relatorios_base.sql`, `20261129142153_compras_relatorios_rpc.sql` |
| `compras_relatorios_catalogo`, `compras_alternar_relatorio_favorito`, `compras_relatorio` | RPCs | Criar | `SECURITY INVOKER`, somente `authenticated`. Os favoritos ficam por usuário. | `20261129142153_compras_relatorios_rpc.sql` |
| Janela da projeção | Regra | Ajustar | 180 dias exatos (hoje − 179). | `20261129142323_compras_relatorios_ajuste_projecao.sql` |
| `ProcurementReportsPage` | Front-end | Reescrever | Deixa de calcular no navegador e de usar `window.print()` como PDF. Consome as RPCs e exporta CSV e PDF reais. | Sem migration |
