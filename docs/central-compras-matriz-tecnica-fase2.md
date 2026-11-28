# MatrixIA — Matriz técnica da Fase 2 (Solicitação → Aprovação)

Escopo: incremento transacional de rascunho, itens, envio e aprovação. Projeto Supabase de homologação `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`). A migration desta etapa é `20261128223259_compras_fluxo_solicitacao_aprovacao.sql`.

| Estrutura | Tipo | Decisão | Motivo e regra resultante | Migration |
|---|---|---|---|---|
| `pedidos` | Tabela | Manter | Preservar `estado_fluxo`, `versao`, RBAC, tenant e triggers canônicos; aprovação continua atualizando o campo legado sob sincronização canônica. | Sem alteração estrutural; RPC substituída |
| `itens_pedido` | Tabela | Manter | Continuar usando validação de item/ata e auditoria existentes; não reservar ao inserir/editar itens antes da aprovação. | Remover `trg_reservar_item_pedido`; nova RPC atômica |
| `pedidos_reservas` | Tabela | Manter | Inserção/atualização exclusivamente no backend; aprovação cria reserva ativa; devolução/reprovação/cancelamento liberam. Grants/RLS de tabela não são ampliados. | Substituição de RPCs/triggers |
| `consumos` | Tabela | Manter; investigar vínculo | A aprovação deixa de escrever consumo. A tabela não tem FK para pedido/entrega; o registro de consumo referenciado é etapa posterior. Não há backfill. | Nenhuma mudança nesta etapa |
| `pedidos_entregas` e `pedidos_entregas_itens` | Tabelas | Manter; alterar em fase seguinte | O RPC atual de recebimento permanece sem mudança e não atualiza o estado canônico/consumo. O encerramento é bloqueado enquanto houver reserva ativa para não fechar uma execução sem conciliação. | Guard de encerramento nesta migration; recebimento pendente |
| `compras_criar_pedido_rascunho` + `compras_substituir_itens_pedido` | RPCs | Manter e orquestrar | Nova wrapper transacional chama as RPCs seguras existentes; se validação/gravação de item falhar, todo o comando reverte. Mantêm-se permissões granulares e eventos existentes. | `compras_criar_pedido_rascunho_com_itens` |
| `compras_aprovar_pedido` | RPC | Alterar | Trava saldo por item da ata, agrega linhas repetidas para validar concorrência, cria/atualiza reservas ativas, registra evento e muda estado; não cria consumo nem reduz saldo. | Substituída |
| `app_private.liberar_reserva_pedido` | Trigger function | Alterar | Aprovação mantém reserva; devolução/reprovação/cancelamento liberam; encerramento só consome reserva após etapa de conciliação. | Substituída |
| `compras_encerrar_pedido` | RPC | Alterar | Mantém validações existentes de perfil, escopo e entrega integral; bloqueia encerramento se ainda existir reserva ativa. | Substituída |
| Histórico de migrations | Controle de versão | Investigar | A migration canônica está registrada no Supabase remoto como `20261128213746`, mas seu arquivo não está no clone; o repositório também não contém várias migrations remotas mais antigas. Não reescrever histórico nesta etapa. | Pendência transversal |

## Integridade e autorização

A migration não atualiza linhas existentes, não insere reservas, não cria consumos e não reduz saldos. Na inspeção, `pedidos_reservas` estava vazia; os pedidos 29 e 30 permaneceram sem alterações. O novo wrapper é `SECURITY INVOKER` e delega as verificações às RPCs existentes, com execução concedida somente a `authenticated` e `service_role`. As ações de aprovação continuam protegidas por `require_pedido_action` e pelo gate de transição do pedido. O acesso DML direto à tabela de reservas não é ampliado.

## Limites e sequência

Não houve execução de aprovação real nem teste autenticado de RLS/concorrência por sessão de usuário. A validação automatizada desta entrega cobre TypeScript, testes do projeto e build estático; a equipe deve rodar o roteiro de homologação em pedido de teste acordado. O próximo incremento precisa ligar recebimento aos estados `PARCIALMENTE_RECEBIDO`/`RECEBIDO`, modelar divergências/pendências e relacionar consumo a pedido/entrega antes de liberar encerramento de novos pedidos.
