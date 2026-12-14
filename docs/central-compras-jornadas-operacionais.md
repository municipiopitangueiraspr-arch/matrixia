# Jornadas operacionais — Gestão de Saldos, Pedidos e Entregas

## Objetivo

Transformar a Central de Compras em uma mesa de trabalho conduzida por jornadas, no mesmo padrão do Balcão da Biblioteca Municipal. A operadora escolhe a tarefa (consultar saldo, ajustar saldo, reconciliar, abrir pedido, decidir pedido, registrar entrega, conciliar consumo, encerrar, estornar, cancelar ou tratar pendência); o sistema pergunta uma informação por vez, confere as pré-condições das RPCs, explica bloqueios com solução e só grava depois da confirmação.

As telas de consulta, cadastro, listas e relatórios continuam como **retaguarda administrativa**. As jornadas chamam as mesmas RPCs transacionais, com as mesmas regras de permissão, auditoria e idempotência.

## Context pack

```text
Módulo: Gestão de Saldos, Pedidos e Entregas (Central de Compras)
Modo: migração (CRUDs, RPCs e auditoria já existem)
Objetivo operacional: conduzir saldos, decisões de pedido e recebimentos como tarefas guiadas
Entidades: atas, itens_ata, pedidos, itens_pedido, pedidos_reservas, pedidos_entregas,
           pedidos_entregas_itens, pedidos_eventos, pedidos_ocorrencias, pedidos_estornos,
           consumos, fornecedores, orgaos, unidades_organizacionais
CRUDs existentes: ProcurementBalancesPage, ProcurementOrdersPage, ProcurementIssuesPage,
                  ProcurementCartPage, ProcurementRegistrationPage, ProcurementReportsPage
Jornadas existentes: nenhuma (apenas wrappers "flows/" sobre as mesmas telas)
Regras/RPCs confirmadas no catálogo remoto (projeto Inteligência Municipal):
  gestao_atas_consulta_saldos, gestao_atas_ajustar_saldo, gestao_atas_reconciliacao,
  compras_finalizar_carrinho, compras_enviar_pedido_aprovacao, compras_aprovar_pedido,
  compras_devolver_pedido, compras_rejeitar_pedido, compras_responder_devolucao,
  compras_cancelar_pedido, compras_registrar_entrega (wrapper idempotente),
  compras_conciliar_consumo_pedido (wrapper idempotente), compras_encerrar_pedido
  (wrapper idempotente), compras_solicitar_estorno, compras_aprovar_estorno,
  compras_registrar_ocorrencia, compras_resolver_ocorrencia
Persistência da jornada: tabela public.compras_jornadas com RLS e RPCs
  compras_salvar_jornada, compras_obter_jornada_ativa, compras_obter_jornada e
  compras_cancelar_jornada; identidade/município resolvidos por app_private;
Lacunas: paginação server-side das listas (loadAtasWorkspace carrega snapshots limitados);
         ajuste de itens de pedido permanece na retaguarda; alçada de aprovação só é
         validada pela RPC; prévia de aditivos fora do escopo do frontend
Arquivos novos: lib/procurementJourney.ts, lib/procurementService.ts,
                components/procurement/journeys/*
Próximo checkpoint: jornada de entrega e conciliação homologadas com dados reais
```

## Mapa de jornadas

| Jornada | Intenção | Primeira informação | Regra conferida antes de avançar | Confirmação | Gravação |
| --- | --- | --- | --- | --- | --- |
| Consultar saldo | saber quanto resta | item | saldo armazenado x fórmula | — (consulta) | nenhuma |
| Ajustar saldo | corrigir saldo documental | item | piso = reservas + consumo; teto = contratado; justificativa ≥ 10 | resumo saldo atual → novo | `gestao_atas_ajustar_saldo` |
| Reconciliar saldos | recalcular pela fórmula | escopo (ata/todas) | quantidade de itens do escopo | escopo e efeito | `gestao_atas_reconciliacao` |
| Abrir pedido | montar rascunho | ata | saldo disponível por item; número, órgão, unidade | itens, total, prazo | `compras_finalizar_carrinho` |
| Decidir pedido | aprovar, devolver ou rejeitar | pedido na fila | estado, pendência bloqueante, saldo por item | decisão e efeito | `compras_aprovar_pedido` / `_devolver_pedido` / `_rejeitar_pedido` |
| Registrar entrega | conferir recebimento | pedido em recebimento | estado, itens pendentes, divergência | itens, divergência, documento | `compras_registrar_entrega` |
| Conciliar consumo | baixar consumo | pedido entregue | pendência bloqueante, entrega registrada, quantidade ≤ recebido | itens e efeito na reserva | `compras_conciliar_consumo_pedido` |
| Encerrar pedido | fechar execução | pedido recebido | reserva ativa, consumo pendente, entrega pendente, pendência | resumo e observação | `compras_encerrar_pedido` |
| Tratar estorno | solicitar ou decidir | pedido aprovado / estorno pendente | estado, quantidade ≤ solicitada, justificativa, segregação de funções | itens ou decisão | `compras_solicitar_estorno` / `compras_aprovar_estorno` |
| Cancelar pedido | encerrar sem execução | pedido editável | estado; entrega exige estorno | motivo ≥ 10 | `compras_cancelar_pedido` |
| Tratar pendência | resolver ou abrir ocorrência | ocorrência/pedido | descrição ≥ 5; severidade; bloqueio | resumo | `compras_resolver_ocorrencia` / `compras_registrar_ocorrencia` |

## Regras traduzidas em conversa

- **Saldo**: piso de ajuste = reservas ativas + consumo conciliado; teto = quantidade contratada. A divergência entre saldo armazenado e fórmula aparece como aviso com atalho para reconciliação.
- **Aprovação**: a aprovação cria reserva ativa e **não** baixa saldo nem registra consumo. Pedido com pendência bloqueante ou saldo insuficiente não permite aprovar; devolver ajusta as quantidades sugeridas para o mínimo entre solicitado e disponível.
- **Entrega**: só em pedido aprovado; cada quantidade é limitada ao pendente do item; divergência abre ocorrência bloqueante na mesma operação.
- **Consumo**: só em pedido aprovado e com entrega; a quantidade é limitada ao entregue menos o já conciliado; a operação baixa a reserva.
- **Encerramento**: exige `RECEBIDO`, sem reserva ativa, sem consumo pendente, sem entrega pendente e sem pendência bloqueante.
- **Estorno**: solicitação apenas em pedido aprovado; decisão separada do solicitante (validada pela RPC).
- **Cancelamento**: apenas em rascunho, enviado, em análise ou devolvido; pedido com entrega exige estorno formal.

## Erros traduzidos

`friendlyProcurementError` cobre as mensagens reais das RPCs: permissão/tenant, escopo organizacional, piso/teto de saldo, saldo insuficiente, pendência bloqueante, reserva ativa, consumo não conciliado, entrega pendente, consumo acima do recebido, entrega acima do item, cancelamento com entrega, itens bloqueados para edição, estados inválidos, solicitante não pode aprovar o próprio estorno, estorno já decidido, justificativa/resolução curta, pedido/pendência não encontrados, rede e fallback.

## Contrato e retomada

`ProcurementJourneyContext` segue o contrato serializável (`journeyId`, `type`, `step`, `ids`, `data`, `status`, `expiresAt`, `events`) e é persistido no servidor pela tabela `public.compras_jornadas`, sem duplicar pedidos ou regras de negócio. O adaptador `client/src/lib/procurementJourneyServer.ts` mapeia camelCase/snake_case e guarda `operatorId`, restrições e confirmações em um envelope reservado dentro de `data`. `sessionStorage` (`matrixia:compras:jornada-ativa`) permanece como fallback transitório para falhas de rede ou sessão. Ao reabrir a mesa, a RPC server-side é tentada primeiro e a jornada em andamento é oferecida para retomada; a expiração continua em 120 minutos.

## Interface

- **Mesa de trabalho** (`balcao`): situação do dia (saldos críticos, decisões pendentes, entregas atrasadas, pendências bloqueantes), cartões de jornada, fila imediata e atalhos para a retaguarda.
- **Console**: conversa com bolhas de agente/operadora, trilha de passos, cartões de restrição com solução e atalho, ficha lateral com os dados coletados, confirmação com efeito explícito e recibo com protocolo e próximo passo.
- Entradas contextuais: saldos, pedidos e pendências abrem a jornada já preenchida com o item, o pedido ou a ocorrência.

## Testes

- `client/src/lib/procurementJourney.test.ts`: contrato, expiração, serialização, saldo e piso/teto, progresso do pedido, riscos por finalidade, resumo da mesa, buscas e tradução de erros.
- `client/src/components/procurement/journeys/ProcurementJourneyConsole.test.tsx`: fluxo de ajuste com bloqueio e confirmação, aprovação com saldo insuficiente, entrega com divergência e retomada.
- `client/src/lib/procurementJourneyServer.test.ts`: mapeamento camelCase/snake_case, envelope de metadados, salvamento, retomada, cancelamento e propagação de falha sem apagar o contexto local.

## Lacunas assumidas

- As listas continuam carregando snapshots limitados por `loadAtasWorkspace`; a paginação server-side é o próximo bloco técnico.
- O ajuste de itens de pedido (rascunho e análise) permanece na retaguarda, com o mesmo efeito das RPCs.
- A resposta a devolução (aceitar/contestar) permanece na retaguarda até a jornada de devolução formal.
- A migration `supabase/migrations/20261214210000_compras_jornadas_persistencia.sql` foi aplicada no Supabase de testes `qgkjnzcqjhhqdgxmvtew`. Ela cria a tabela, índices, RLS, policy de leitura própria, DML direto revogado e RPCs `SECURITY DEFINER` com execução somente para `authenticated`.
- Ainda não foi executado E2E autenticado com uma fixture descartável neste ambiente; a validação remota realizada foi estrutural/read-only. O adaptador mantém o fallback local até essa homologação.

## Publicação

- PR #15 mesclado em `main` no commit `46f79a3`.
- Workflow GitHub Pages `48650593914` concluiu build e deploy com sucesso.
- Página e bundle `index-BequuqTC.js` responderam HTTP 200; o bundle publicado contém a mesa de trabalho, os textos das jornadas e a chave de retomada.
