# Lacuna 2 — Mapeamento de consumidores do snapshot amplo

## Escopo do passo 1

Este documento registra quais partes de Recebimento e Almoxarifado dependem de `AtasWorkspaceData` e quais dados precisam ser substituídos por consultas resumidas, paginadas ou sob demanda. Nenhuma alteração funcional foi feita neste passo.

## Matriz de consumidores

| Consumidor | Arquivo | Dependências atuais | Estratégia prevista | Prioridade |
|---|---|---|---|---|
| Carregamento principal | `ReceivingAlmoxarifadoModule.tsx` | `loadAtasWorkspace()` carrega todas as coleções do workspace | Substituir por resumo da Mesa + loaders de fila e detalhe | Alta |
| Fila operacional | `receivingQueue.ts` | `pedidos`, `itensPedidos`, `itens`, `entregasItens`, `entregas`, `consumos`, `ocorrencias` | RPC server-side de fila/resumo com saldo, atraso, parcial, divergência e contagem de entregas | Alta |
| Indicadores e prioridades | `receivingOperationalCenter.ts` | Recebe a fila já derivada; o parâmetro `data` está sem uso efetivo | Remover `data` da assinatura após a fila server-side | Alta |
| Mesa de Trabalho | `ReceivingDeskPage.tsx` | Fila, resumo, prioridades, fornecedor via `atas`/`fornecedores`, busca de pedidos e unidades | Receber `ReceivingDeskSummary` e resultados de consulta sob demanda | Alta |
| Busca de pedidos | `ReceivingOrderLookup.tsx` | Já pagina pedidos via `compras_onda3_pagina`, mas usa snapshot para fornecedor e unidade | Retornar fornecedor e unidade no payload server-side ou usar catálogo mínimo separado | Alta |
| Retaguarda histórica | `ReceivingBackofficePage.tsx` | Ainda recebe `AtasWorkspaceData` para contrato e apoio da fila | Histórico e ocorrências já usam RPC; remover dependência residual depois da migração da fila | Média |
| Abertura da jornada | `ReceivingAlmoxarifadoModule.tsx` | Passa o snapshot completo para `ProcurementJourneyConsole` | Buscar detalhe do pedido selecionado antes de abrir a jornada | Alta |
| Console de conferência | `ProcurementJourneyConsole.tsx` | Usa `atas`, `itens`, `pedidos`, `orgaos`, `unidades`, `ocorrencias`, `reservas`, `eventos`, `historico`, `fornecedores` e progresso local | Criar adaptador `ReceivingOrderDetail` baseado em `compras_onda3_detalhe_pedido`; manter snapshot apenas para jornadas legadas não relacionadas | Alta |
| Jornada/retomada | `procurementJourney.ts` | `orderProgress`, `pendingReversalsOf`, `blockingOccurrencesOf` e cálculos de saldo usam o workspace completo | Reaproveitar detalhe server-side e limitar os cálculos ao pedido selecionado | Alta |
| Testes de fila | `receivingQueue.test.tsx` | Fixtures completas de `AtasWorkspaceData` | Adicionar testes do contrato de resposta da fila server-side; manter testes puros de compatibilidade | Média |

## Dependências que não são necessárias para a Mesa

O carregamento inicial da Mesa não precisa trazer documentos, importações, histórico de atas, atas-órgãos, consumos de todos os pedidos, reservas de todos os pedidos, eventos globais, estornos globais ou todos os itens de todas as atas. Esses dados devem ser carregados somente quando exigidos por uma jornada ou detalhe específico.

## Contratos mínimos identificados

A futura fila server-side precisa entregar, por pedido, `id`, `numero_pedido`, `ata_id`, `fornecedor_id` ou nome do fornecedor, `local_entrega`, estado, previsão, unidades solicitadas, recebidas e pendentes, quantidade de entregas, indicador de atraso, indicador de parcial e indicador de divergência aberta.

O detalhe sob demanda precisa manter compatibilidade com a console de conferência: pedido, itens, itens da ata, entregas e itens de entrega, reservas relevantes, ocorrências do pedido, eventos/histórico necessários para auditoria e referências de fornecedor, órgão e unidade.

A consulta de pedidos já possui uma base reutilizável em `compras_onda3_pagina`, mas seu retorno atual não inclui todos os rótulos de fornecedor e unidade usados na interface. Isso deve ser resolvido no contrato server-side, evitando reintroduzir o snapshot apenas para enriquecer a apresentação.

## Ordem recomendada após o mapeamento

1. Definir e testar o tipo `ReceivingDeskSummary`/`ReceivingQueuePage`.
2. Criar a RPC server-side da fila operacional e seus grants.
3. Migrar `buildReceivingQueue` e `buildReceivingOperationalCenter` para o novo contrato.
4. Ajustar `ReceivingOrderLookup` para receber rótulos server-side.
5. Implementar detalhe sob demanda antes de remover o snapshot usado pela console.
6. Retirar gradualmente `AtasWorkspaceData` das props de Recebimento.
