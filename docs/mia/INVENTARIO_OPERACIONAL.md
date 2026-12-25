# Inventário operacional para o Espaço MIA
**Base inspecionada:** `1d336c0c1669f45b4eeacf6bda2e16c7495a6ae2`. Escopo: módulos não ACS e não administração compartilhada. Classificação baseada no código, rotas de tela, chamadas de back-end e guardas existentes, não na presença de cartões. Nenhum acesso remoto foi escrito ou homologado nesta frente.

| Domínio/funcionalidade | Classificação interna | Evidência e entrada MIA |
|---|---|---|
| Central de Compras | Operacional | `CentralFluxosComprasModule`, `ProcurementDeskPage`, `compras_mesa_resumo`; mesa `procurement/balcao`. Jornadas existentes são iniciadas pelo usuário no balcão, não pela resolução MIA. |
| Atas de registro de preços | Operacional | `ProcurementMinutesModule`, `compras_onda3_pagina('atas')`; `procurement/consulta`, busca predefinida por fornecedor. |
| Saldos de atas | Operacional | `ExecutionWorkspace`, `ProcurementBalancesPage`, `compras_onda3_pagina('itens')`; `procurement/saldos`. Não confundir saldo contratado com estoque físico. |
| Pedidos, solicitações, pendências e relatórios | Operacional | `ProcurementOrdersPage`, `IssuesWorkspace`, `ReportsWorkspace`, paginação server-side `compras_onda3_pagina('pedidos'/'ocorrencias')`; `procurement/pedidos/solicitacoes/pendencias/relatorios`. Pedido e fornecedor aproveitados como filtros, não autorização de decisão. |
| Decisões, anexos e fluxos de pedidos | Operacional dentro da central; acesso contextual | Aprovação e demais mutações têm autorização específica por pedido e verificação de estado. Não são oferecidas ações automáticas nem um atalho universal de aprovação, envio ou upload. Operador localiza a atividade e usa confirmação do módulo. Nota fiscal permanece no contexto de documentos/recebimento já disponível; não há um destino autônomo validado de anexação de nota fiscal. |
| Recebimentos e Almoxarifado | Operacional | `ReceivingAlmoxarifadoModule`, `ReceivingDeskPage`, `compras_recebimento_fila_pagina`, `compras_recebimento_pedidos_pagina`; `receiving/mesa` com busca de pedido ou fornecedor. Iniciar conferência é escolha humana após leitura dos pedidos elegíveis. |
| Estoque físico independente | Em desenvolvimento/indisponível nesta referência | Almoxarifado comprova conferência, reservas/consumo e recebimentos, mas não um módulo de inventário físico municipal autônomo. Nenhum atalho de estoque independente. |
| Biblioteca | Operacional | `LibraryManagementModule`, `LibraryServiceDesk`, `bib_pode_acessar`, operações `bib_*`; destinos `library/balcao,livros,leitores,emprestimos,devolucoes,reservas,inventario,relatorios`. Exige módulo pronto e RPC booleana positiva; jornadas e confirmação ficam na tela de origem. |
| Obrigações da Saúde | Administrativa operacional | `HealthObligationsModule` e `saude_obrigacoes_contexto`; `health-obligations` somente quando contexto identificado do mesmo usuário possui `pode_gerir=true`. Sem inferir acesso por tarjeta Saúde ou usar CRUD como teste. |
| Questionários da Saúde | Administrativa operacional | `HealthQuestionnairesModule`, `saude_questionarios_contexto`; `health-questionnaires` somente quando contexto do mesmo usuário confirma `pode_acessar=true`. |
| Central de demandas da Saúde (retaguarda) | Operacional no escopo atual | `HealthDemandList`, `health_demand_inbox_allowed` com módulo Saúde vigente; `health/demandas`. Recepção administrativa não recebe autoridade clínica; necessidade clínica tem gate separado no módulo de origem. Não representa consulta médica/prontuário. |
| Tarefas municipais, Manutenções, Atos oficiais, Frota | Indisponível como destino operacional neste frontend | Há vestígios de schemas, RPCs ou catálogo de módulos anteriores, mas não foi identificada montagem de jornada/tela operacional via Home atual para cada função. Não abrir cartões ou simular estas funcionalidades. |
| Demais secretarias, contabilidade, planejamento, obras, segurança, educação, esporte, desenvolvimento econômico | Em desenvolvimento / apresentação parcial | Há estruturas informativas e atalhos para a central compartilhada de compras; não comprovaram CRUD/jornadas próprias de operação. Não expor intents autônomos dessas áreas. |
| Saúde clínica futura (consulta, vacinação, pré-natal, especialidades) | Em desenvolvimento | Contratos e fundações não bastam para oferecer o atendimento clínico completo no Espaço MIA. O ACS e a gestão de território são inventariados em domínios separados. |

## Segurança e navegação

A lista local depende da identidade autenticada e de `municipal_governance_get_my_context` em estado ready, com UUID igual ao usuário que chegou ao Espaço MIA. Somente módulos prontos concedidos em atribuições efetivas (ou projeção do administrador confirmada pelo servidor) são candidatos. Para compras, cada recurso é confirmado por leitura de sua RPC com paginação de um registro ou resumo agregado; recebimentos possuem verificação própria. A consulta da Biblioteca exige booleano literal verdadeiro de `bib_pode_acessar`. Os dois módulos administrativos da Saúde usam seus RPCs de contexto, que retornam identidade e permissão próprias. Se houver timeout/erro/estrutura inválida, o respectivo acesso não é oferecido. Uma resposta válida sem registros não equivale a falta de autorização. Sem conexão não há intents operacionais deste domínio. Não se retém nenhum dado nominal recebido nos probes; somente IDs de capacidade.

MIA é resolução de navegação. Os RPCs existentes governam todos os acessos e mutações. `ProcurementDeskPage` com `initialRequest` inicia e persiste rascunho; por isso não é utilizado como atalho automático pela MIA. A abertura de uma tela não cria, aprova, envia, anexa, nem registra recebimentos. Os usuários confirmam as ações no destino.

## Aproveitamento de parâmetros

- Pedido: encaminhar texto validado ao filtro de `ProcurementOrdersPage` ou consulta do Almoxarifado; não inventar ID interno a partir de um número de pedido.
- Fornecedor: no cadastro de atas é filtro textual e muda a visão de favoritas para todas. No pedido, a RPC filtra por fornecedor_id e não pesquisa nome em p_busca; o nome é resolvido somente entre fornecedores retornados no contexto autorizado. Se não houver uma única correspondência, induz seleção explícita do fornecedor, sem substituir por todos os pedidos. Almoxarifado usa a própria busca paginada (pedido, fornecedor ou local).
- Biblioteca abre a aba relevante com `initialScreen`; nenhum leitor, empréstimo ou documento é presumido.

## Homologação

`client/src/lib/miaOperations.test.ts` cobre identidade incorreta, offline, atribuição ausente, erro de RPC, conteúdo inesperado, resultados vazios legítimos e disponibilidade dos destinos. Ausência de dados não é teste de impedimento de RLS; os probes exigem contexto + endpoint específico. Teste autenticado no ambiente municipal não foi realizado; após integração, revisar perfis efetivos e cenários de fornecedores homônimos, recebimento sem pedido aprovado, permissão revogada e Biblioteca sem lotação.
