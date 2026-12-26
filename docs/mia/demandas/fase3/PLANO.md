# Fase 3 — Mesa de trabalho do setor e resolução (plano de execução)

## Verificação R2 (2026-12-25)
- §1 Contexto municipal assíncrono: CORRIGIDO em 23f7b90 + 64684f5 (gate de sessão/contexto nos dois wrappers; DemandFlow aguarda municipalityId; testes audit-r2 8/8 + panel 8 cenários).
- §2 Busca manual sem seleção: CORRIGIDO em 23f7b90 (rascunho pendente sem exibir conteúdo; só restaura após seleção autorizada na sessão atual; testes revogação/offline/válido).
- §3 F1.4: núcleo autenticado VERIFICADO (demanda f8bb33d3... mesmo ID origem/caixa/histórico + negativos). Pendente apenas retomada de rascunho em campo físico (sem sessão nesta máquina).
- Baseline atual: 117 arquivos / 682 testes; pnpm check/build a confirmar.

## Fase 3 (CONTRATO.md, Publicação 3 de 4)
### F3.1 Minha fila no Espaço MIA
- RPC health_demands_worklist(p_inbox,p_offset,p_query,p_service,p_team,p_priority,p_assignee,p_overdue,p_status) -> {items,total,counts{total,porSituacao,atrasadas,semResponsavel}}
- Filtros: busca (serviço/pessoa sintética), serviço, equipe, prioridade, responsável, atrasadas (SLA), situação.
- Totais reais (contagem sem LIMIT). Ações disponíveis por item (demandActions).
- Assumir: health_demand_assign(p_id,p_expected,p_operation,p_assignee) — operador elegível do serviço (mesma equipe/papel) assume para si; triagem assume demandas sem equipe. Atribuir: gestor/triagem atribui a operador elegível.
- Coluna nova: health_demands.assignee_professional_id uuid NULL -> health_professional_assignments(id); índice.
- Restrição pós-transferência (F3.4): após ASSUMIR/ATRIBUIR/ENCAMINHAR, health_service_operator deixa de autorizar quem não é o responsável quando houver responsável designado? NÃO — manter operador do serviço como leitura da caixa, mas transições exigem responsável designado OU operador sem responsável designado. Decisão: se assignee IS NOT NULL, só o responsável (ou triagem quando sem equipe) transiciona; leitura da caixa permanece para a equipe (auditoria/histórico). Documentar.
- UI: HealthDemandList ganha modo mesa (lista compacta + quadro por situação alternável), paginação, filtros, totais, assumir/atribuir.

### F3.2 Ciclo por demanda
- Transições já existem no servidor (RECEBER/ACEITAR/DEVOLVER/REPROVAR/AGENDAR/REAGENDAR/FALTA/REALIZAR + ENCAMINHAR + REENVIAR).
- Faltam: CONCLUIR administrativo (encerramento próprio p/ ADMINISTRATIVA sem agenda), CORRIGIR/REENVIAR já existe (resend), reagendar após falta já existe (REAGENDAR de NAO_COMPARECEU).
- Nova ação CONCLUIR: apenas natureza ADMINISTRATIVA, estados ENVIADA/RECEBIDA/ACEITA_AGUARDANDO -> CONCLUIDA (novo status). Exige motivo? Não; exige responsável/operador. Evento CONCLUIR.
- UI: detalhe único por demanda (resumo mínimo, histórico, ações contextuais), devolvida com como corrigir (form resend já existe; melhorar orientação), agendar/reagendar com datetime-local já existe.

### F3.3 Arrastar + equivalente
- Quadro Kanban por situação com draggable HTML5 + botões equivalentes por teclado/toque (menu de ações já é o equivalente). Arrastar abre a decisão (não grava direto): pré-seleciona a ação e foca o formulário; cancelar/desfazer visual = não chama RPC. Conflito de horário: validar no cliente (sobreposição com outras AGENDADA do mesmo responsável) + servidor mantém validação de data futura. Calendário: datetime-local (existe).
- Nada essencial depende de arrastar (T2).

### F3.4 Sincronia
- Minhas Solicitações já lê a mesma fonte; após transição da caixa, refresh por evento (polling leve 60s + foco, como HealthInbox já faz) + botão Atualizar.
- Devolução acionável: card DEVOLVIDA com formulário de correção (existe; destacar).
- Anti-duplicação: operation_id + expected version já existem; manter.
- Restrição pós-transferência: ver F3.1 (transição só do responsável quando designado).

## Migração
20261225220000_saude_demandas_fase3_mesa.sql (timestamp futuro em relação a 20261225211000):
- ADD COLUMN assignee_professional_id + FK + índice parcial
- ALTER status CHECK += CONCLUIDA (e FINALIZADAS inclui CONCLUIDA)
- CREATE health_demands_worklist (app_private + public wrapper)
- CREATE health_demand_assign (assumir/atribuir, evento ASSUMIR/ATRIBUIR, notifica criador + novo responsável? notificações só p/ criador — manter padrão)
- REPLACE health_demand_transition: + CONCLUIR (ADMINISTRATIVA), + guarda de responsável, + eventos ASSUMIR não são transição (função própria)
- REPLACE health_demands_list: incluir assignee + CONCLUIDA em FINALIZADAS; manter compatibilidade
- REPLACE health_demand_history: incluir actor label? NÃO (sigilo) — manter. Incluir assignee no request_data do evento ASSUMIR (sem nome? nome do profissional é dado interno do setor; manter só ids no request_data, UI resolve label via worklist operators)
- CREATE health_demand_operators(p_service,p_revision) -> operadores elegíveis (id, label, papel) p/ atribuir — só p/ quem já é operador/triagem/gestor do serviço
- Grants authenticated; revoke anon/public.

## Frontend
- healthDemands.ts: tipos WorklistItem/Counts, DemandOperator; fns worklist(), assignDemand(), operators(); demandActions + CONCLUIR p/ ADMINISTRATIVA (cliente deriva por nature+status); demandLabel CONCLUIR/CONCLUIDA/ASSUMIR/ATRIBUIR.
- HealthDemandPanel.tsx HealthDemandList: modo mesa quando inbox: filtros (busca/serviço/equipe/prioridade/responsável/atrasadas/situação), totais reais, alternar lista/quadro, arrastar (HTML5) abre decisão, assumir/atribuir com histórico, detalhe por demanda. Não-inbox: manter + destacar DEVOLVIDA acionável + polling leve.
- CSS: acs.css quadro/filtros (reutilizar classes existentes; mínimo).
- MiaDestinationView: HealthInbox já integra; título "Minha fila" quando allowed. Não alterar laboratório MIA.

## Testes
- Novos: HealthDemandList.fase3.test.tsx (filtros/totais/quadro/arrastar-assumir/conflito versão), migração conferida por SQL de leitura.
- Aceite autenticado (simulação com sessão real via claims, dados sintéticos existentes): conclusão administrativa, devolução+reenvio, reprovação, falta->reagendamento, roteamento, transição inválida no servidor, duas alterações simultâneas (conflito de versão), histórico coerente. Separar simulação de homologação física.
- pnpm test/check/build:static; commit main; workflow; PROGRESSO.md; capturas emuladas.

## Estado 2026-12-25 23:00 (pré-publicação)
- Migração Fase3 aplicada no Supabase qgkjnzcqjhhqdgxmvtew em partes (mesa, helpers, assign, transition, worklist x2 fix, list). Arquivo consolidado: supabase/migrations/20261225220000_saude_demandas_fase3_mesa.sql (worklist corrigida no arquivo).
- Frontend: healthDemands.ts (worklist/operators/assign/demandActionsFor/CONCLUIR), HealthDemandPanel.tsx mesa (lista/quadro/filtros/totais/assumir-atribuir/arrastar-abre-decisão/conflito horário/polling criador), acs.css quadro.
- Testes: 118 arquivos/688 (6 novos fase3 + policy atualizado). pnpm check OK, build:static OK (local).
- Aceite autenticado (simulação claims+session_id real): CONCLUIR admin 0ba51d14 -> CONCLUIDA v2 (gestor/triagem); ASSUMIR f8bb33d3 v1->v2 + RECEBER v3; DEVOLVER v4. REENVIAR pendente: health_acs_field_context exige current_setting('role')='authenticated' — simulação via execute_sql (role postgres) bloqueia; testar com SET ROLE authenticated ou registrar limitação.
- Falta: reenvio, falta->reagendamento (CLINICA e73bb9a7), transição inválida servidor, 2 alterações simultâneas (conflito versão), histórico coerente, capturas, PROGRESSO.md, commit+workflow, verificar publicado.
- IDs sintéticos: mun c97c4776-449a-4ff3-981b-2533bf0d27a6; ODONTO c69cd995... rev1; CLINICA 7396ac27...; demandas f8bb33d3(ODONTO), e73bb9a7(CLINICA), 0ba51d14(INTERNO_F2 CONCLUIDA v2); usuários 80 gestor 7e818156..., 81 ACS 2fd88e2b..., 82 operador a490a5af...; sessões: op 2a486fd5..., gestor ccd84896..., ACS 64daac62... (verificar validade; buscar recentes se expirar).
