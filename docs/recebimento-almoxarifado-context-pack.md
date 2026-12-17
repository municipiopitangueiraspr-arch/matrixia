# Context pack — Recebimento e Almoxarifado

## Origem e estado atual

- Projeto: `municipiopitangueiraspr-arch/matrixia` (GitHub Pages), branch `main`, clone local em `/home/ubuntu/matrixia`.
- Backend Supabase: projeto `Inteligência Municipal`, ref `qgkjnzcqjhhqdgxmvtew`, status `ACTIVE_HEALTHY`.
- O projeto Webdev não está anexado nesta tarefa; a implementação será validada no checkout GitHub.
- Modo de trabalho: migração. Já existem CRUDs, RPCs, jornadas e auditoria confiáveis nos domínios de compras e biblioteca.

## Padrões estudados

- Biblioteca: experiência principal por mesa de trabalho + jornadas determinísticas; retaguarda administrativa permanece para consulta e exceções.
- Compras: `ProcurementDeskPage` como mesa; `ProcurementJourneyConsole` como console; `compras_jornadas` + RPCs para retomada; `ReceiptsMonitorPage` atual é somente acompanhamento e informa que não registra entrada.
- O novo nome adotado para a primeira entrega do produto é **Recebimento e Almoxarifado**. A Central de Compras permanece como módulo de origem/acompanha- mento.

## Backend confirmado

- Tabelas existentes: `pedidos`, `itens_pedido`, `pedidos_entregas`, `pedidos_entregas_itens`, `pedidos_ocorrencias`, `compras_jornadas`, `fornecedores`, `unidades_organizacionais`.
- View existente: `compras_vw_pedidos_entregas`, que consolida solicitado, entregue, pendente e número de entregas.
- RPCs existentes: `compras_aprovar_pedido`, `compras_registrar_entrega`, `compras_registrar_entrega_idempotente`, `compras_obter_jornada`, `compras_obter_jornada_ativa`, `compras_salvar_jornada`.
- `compras_registrar_entrega` aceita apenas pedidos aprovados, limita a quantidade ao pendente por item, registra a entrega e ocorrência na mesma operação, e atualiza `pedidos.estado_fluxo` para `PARCIALMENTE_RECEBIDO`, `COM_DIVERGENCIA` ou `RECEBIDO` conforme o total.
- A aprovação cria reserva e muda o pedido para `APROVADO`; a fila do almoxarifado pode ser derivada de pedidos aprovados com quantidade pendente. Não há, no esquema atual, uma entidade separada de “tarefa de entrega” criada na aprovação.
- Os triggers de escopo/RBAC protegem as tabelas de entrega; a RPC continua sendo o único caminho seguro de gravação.

## Decisão de primeira onda

Implementar um módulo frontend vertical e seguro usando as RPCs atuais, sem duplicar regra de banco:

1. Cartão de entrada na Secretaria de Administração e Finanças.
2. Mesa de trabalho própria do Recebimento e Almoxarifado, com indicadores de aguardando, atrasados, parciais e divergências.
3. Fila operacional de pedidos aprovados/pendentes; a aprovação passa a aparecer imediatamente como uma entrega a receber (fila derivada, sem falso registro de mercadoria).
4. Jornada “Registrar recebimento” reaproveitando `ProcurementJourneyConsole` e `compras_registrar_entrega` após confirmação explícita.
5. Ações de contato do fornecedor quando telefone/e-mail estiver disponível, sem simular cobrança ou criar auditoria falsa.
6. Retaguarda administrativa separada para histórico de recebimentos e detalhe do pedido.
7. Retorno/atualização no módulo Gestão de Saldos, Pedidos e Entregas por meio do estado canônico do pedido e das entregas registradas.

## Lacunas pendentes

- O backend ainda não tem uma tabela persistente de agenda/tarefa de entrega independente do pedido. Nesta onda, a fila derivada evita inventar uma entidade e o documento registra esse limite.
- A RPC atual usa `p_tipo = PARCIAL` no adaptador do frontend; quando a soma atinge o solicitado, o estado canônico vira `RECEBIDO`. Isso preserva o contrato atual, mas a distinção formal de “entrega integral” pode ser refinada numa próxima migration.
- O perfil granular do responsável do almoxarifado deve ser homologado com Governança antes de abrir nova permissão; o módulo não contorna os guards existentes.

## Validação esperada

- `pnpm check`
- testes unitários/componentes do novo workdesk e integração de fluxo
- `pnpm build:static`
- `git diff --check`
- inspeção do status Git e publicação apenas após validação; nenhuma migration remota será aplicada nesta primeira onda sem contrato aprovado.
