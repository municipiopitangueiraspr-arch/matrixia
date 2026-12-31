# R05 — integridade documental e correções supervisionadas

## Implementado: adendo documental após conclusão (S05, S08 e S11)

A ficha concluída do atendimento mantém suas versões SOAP originais. A própria pessoa profissional que iniciou o encontro, com a atribuição institucional e lotação qualificadas vigentes conferidas pelo fluxo UBS já existente, pode anexar um **adendo** separado, com motivo e texto obrigatório e referência à versão da evolução. A disponibilidade exige atendimento e episódio encerrados e evolução existente; tanto a versão de referência quanto a sequência de adendos são conferidas antes da gravação.

A operação não abre encontro, modifica evolução, diagnósticos, medidas, procedimentos, prescrições, encaminhamentos, retorno ou indicador de produção. O adendo recebe sequência e carimbo temporal do servidor; a tabela privada preserva autoria, atribuição e lotação. O recibo existente da UBS registra a intenção idempotente, enquanto a auditoria guarda IDs e sequência, não o texto clínico. RLS permanece habilitada, sem nova política ou autorização direta para cliente. Um gatilho rejeita UPDATE/DELETE nesta tabela de adendos. Todos os adendos ficam visíveis na ficha concluída e no histórico reservado do próprio autor. Não há mudança nas competências de acesso ao prontuário.

Esta é uma complementação documental, não um mecanismo de alteração de conduta clínica após o fato e nem uma autorização para que terceiros modifiquem anotações. Correção que implique novo ato assistencial usa nova jornada clínica apropriada.

## Contratos a validar com farmacêutico e responsável vacinal antes de implementar correções factuais

A base atual vincula dispensação à saída de estoque por lote, prescrição local e recebimento. Transcrição de histórico vacinal já pode ser invalidada; uma aplicação efetiva está vinculada à movimentação de estoque e ao registro assistencial. Não há contrato autorizado que permita supor retorno físico, refazer lote/data ou apagar uma dose. Sem a decisão documental abaixo, um estorno genérico poderia restituir estoque que nunca retornou ou gerar produção duplicada. Nenhum fluxo novo de alteração de estoque ou aplicação foi publicado neste incremento.

A fonte de saldo por lote atual (pharmacyLotStock, pharmacy-s06.ts) combina pharmacy_receipt_lots, inventory_receipt_allocations, pharmacy_dispense_lots e health_vaccination_records/inventory_issues; já sinaliza transferências ou movimentos sem rastreabilidade de lote para revisão. inventory_operation_events hoje admite allocate/issue/transfer. O contrato adicional precisa preservar esses eventos canônicos e seus IDs e ampliar a fonte de projeção de saldo de maneira explícita, não criar uma contabilidade de estoque paralela.

### Abertura/inventário e divergência de estoque

- Responsável farmacêutico confere contagem física, catálogo, lote/fabricante/validade e documento de abertura ou inventário, unidade e data civil.
- Registrar evento canônico de abertura ou ajuste (tipo explícito, quantidade positiva/negativa, documento, autor, atribuição, evidência e motivo), separado de recebimento por compra. Não inventar pedido ou fornecedor.
- Revisão/confirmação humana, proteção a operações concorrentes por lote e impedimento de saldo negativo; preservar todo movimento histórico, sem alteração direta do saldo.
- Aceite: reenvio/idempotência, operação concorrente, lote expirado/restrito, autorização vigente, ausência de documento, contagem divergente e reconciliação após o fato, sem compra sintética ou efeito no S15 como dispensação.

### Correção de dispensação e devolução

- Distinguir correção exclusivamente documental, devolução física recebida e erro de registro de saída (não devolução por inferência).
- Referenciar dispensação e cada linha original, lote real, quantidade, motivo e documento de conferência; registrar reversão/sucessor de maneira append-only. Somente a devolução física confirmada pode recompor estoque se os critérios técnicos do responsável forem atendidos. Produto não retornado ou impróprio não é saldo disponível.
- Conter quantidade corrigível ao saldo do ato referenciado ainda não corrigido; conferir prescrição e rastreabilidade sem alterar o ato original.
- Aceite: parcial/total, repetição de intenção, devolução não recebida, medicamento impróprio/restrito, estoque negativo, concorrência, cancelamento prévio, preservação de original e relatório separado.

### Correção factual de vacinação aplicada

- Registrar motivo da retificação, referência à aplicação original, autoria e função habilitada, revisão humana e informação corrigida de forma append-only. A recepção/gestor/IA não retifica o ato clínico.
- Distinguir erro exclusivamente documental de quantidade física/lote. Uma aplicação real não é desfeita pela retificação cadastral. Não recreditar estoque sem conferência factual do responsável e contrato de estoque; não gerar segunda dose fictícia.
- Aceite: encaminhamento de revisão por profissional habilitado, negativa sem evidência, idempotência, proteção a duplicidade, validade e quantidade reais, histórico de origem, situação de exportação distinta (a exportação oficial ainda não está homologada). S15 não pode contar o evento de correção como nova aplicação.

**Condição de avanço:** pactuar inventário inicial, tipos de eventos e autoridades de confirmação; conferir parâmetros/catálogos oficiais vigentes com os responsáveis; homologar no laboratório com dados sintéticos, integrar a gestão operacional e só então publicar. Não usar o sistema para alterar prontuário ou saldo real antes da homologação humana.
