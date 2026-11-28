# MatrixIA — Central de compras: notas para teste

Este registro acompanha a nova Central operacional e as filas de solicitações, aprovações e recebimentos publicadas para homologação.

## Referências funcionais e técnicas

- [Documento funcional de apoio](https://docs.google.com/document/d/1Mh0zj9Y8e0OCkp6fcqX_OCdVcNzAOJiP/edit)
- [Contrato técnico de apoio](https://docs.google.com/document/d/18l0PayBx_VwvLJ2pa40HjcAJ0br05bRG/edit)

A interface consulta os registros autorizados pelo Supabase e prioriza `estado_fluxo`. Os campos canônicos selecionados incluem prioridade, responsável, correlação e versão. O helper local mantém compatibilidade com estados legados durante a transição. Estados não reconhecidos ficam visíveis, sem serem tratados como rascunhos nem receberem ações automáticas.

## Cautelas antes de testar aprovações

O banco de homologação já possui o estado canônico e a view `compras_pedidos_estado`, mas a RPC atualmente instalada `compras_aprovar_pedido` ainda registra consumo e reduz saldo no momento da aprovação. Isso difere do fluxo descrito no contrato, que prevê reservar na aprovação e efetivar o consumo no recebimento. A implementação desta entrega não altera RPCs nem schema; a Central avisa sobre essa diferença, e as duas telas de aprovação pedem confirmação contextual. **A aprovação altera saldos reais do ambiente de homologação e não deve ser tratada como uma ação visual inofensiva.**

A criação de um pedido também ocorre em duas chamadas sequenciais: primeiro o rascunho, depois seus itens. Não há transação atômica entre essas chamadas; uma falha na segunda pode deixar um rascunho sem itens. A tela informa essa limitação e não afirma que uma reserva inicial foi criada.

Antes de exercitar aprovações ou recebimentos, use registros de teste identificáveis e combine com a equipe como verificar ou restaurar o saldo afetado. A implantação deixa o backend sem mudanças para que a discrepância seja resolvida separadamente.

## Roteiro rápido

1. Abrir a Visão geral e conferir os contadores de solicitações, aprovações e recebimentos; pedidos em `RECEBIDO` devem permanecer contabilizados enquanto aguardam encerramento.
2. Conferir se os rótulos usam os estados canônicos e se registros legados continuam aparecendo na fila correta.
3. Alternar entre Solicitações, Aprovações, Recebimentos e Todos os pedidos; verificar que cada fila atualiza seus filtros, busca e resultados.
4. Verificar metadados disponíveis (prazo, prioridade, ata, unidade, responsável, versão e correlação) e os nomes acessíveis/foco visível dos controles.
5. Confirmar que estados desconhecidos aparecem identificados e sem ações automáticas; estados terminais não aparecem como tarefas abertas; `RECEBIDO` aparece como pendente de encerramento.
6. Usar o atalho “Nova solicitação”; selecionar uma ata e iniciar o pedido pelo fluxo disponível.
7. Não aprovar pedidos de operação real. Para testar a aprovação, usar somente pedido de homologação acordado e ler a confirmação: a RPC atual consome saldo na aprovação.
8. Registrar entregas apenas para pedidos de teste aprovados e conferir o histórico retornado pelo Supabase; quando o recebimento estiver completo, verificar o encerramento do pedido.

## Escopo desta publicação

Inclui a Central de compras, filas separadas e sincronizadas, normalização dos estados na interface, confirmações de aprovação e testes unitários do helper. Não altera o schema, as RPCs ou os dados do Supabase. O deploy é acionado pelo workflow existente do GitHub Pages na branch `main`.
