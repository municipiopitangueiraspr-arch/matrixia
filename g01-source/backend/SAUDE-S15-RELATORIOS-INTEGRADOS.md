# S15 — Relatórios e indicadores integrados da Saúde (Prefeitura Única)

## Objetivo e limites
Mesa de gestão municipal autenticada, somente leitura, sobre fatos canônicos das S01–S14.
Nenhuma tabela de indicadores paralela, nenhum registro sintético no Supabase ativo,
nenhuma alteração de migração histórica, política de RLS, conta, DXF ou dado clínico.
Não se trata de portal público ou de exportação oficial e-SUS APS/SISAB/RNDS/SINAN/SIEVISA.
O relatório é apoio à operação interna; não mede cobertura, incidência, cumprimento de
metas oficiais, pacientes únicos ou produção faturável.

## Contrato
- Edge existente `pu-governanca`, operação `health_integrated_report` com JWT e sessão
  institucional vigente. Reutiliza `actor` e `canManageHealth` (administrador geral ou
  secretário vigente da Saúde com origem funcional verificada). Não modifica autorização,
  catálogo G03, RLS nem funções de outros módulos. Revalida competência no contexto
  transacional; nenhum filtro livre, consulta livre ou retorno nominal.
- Entrada: par de datas civis inclusivas `from`, `to`, sem dias futuros, no máximo 366 dias.
  Ausência de ambas usa mês corrente até hoje, conforme `municipal_installation.civil_timezone`.
  Não aceita seleção por pessoa, profissional ou unidade. Sem demais parâmetros.
- Saída: `{from,to,today,scope:"municipal",period,current}`. As duas coleções são calculadas
  sobre um único snapshot de leitura SQL; `current` não é situação histórica do período.
  Não há inferência de eventos inexistentes. Ausência factual de registros equivale a zero;
  falha de consulta não é zero. Dados históricos de unidades posteriormente inativadas
  permanecem no relatório de produção.
- Epidemiologia: somente faixa de volume de notificações registradas (0–4 reservado,
  depois intervalos de cinco). Sem agravo, classificação, nomes, endereço, geolocalização
  ou cruzamento de categoria/unidade; não representa casos confirmados/incidência.
  A faixa é minimização operacional, não promessa de anonimização irreversível.
- CSV UTF-8 com BOM, ponto e vírgula, sem identificadores e sem notas clínicas; produzido
  após nova consulta autenticada. Inclui período e fotografia atual, e marca limites.
  Nenhum armazenamento local permanente ou transmissão para IA/terceiros.

## Fontes de produção (35 medidas)
| Área | Fonte canônica | Unidade de contagem |
|---|---|---|
| ACS | acs_contacts (occurred_on ou instante em dia municipal), acs_search_cases (opened_at) | contato registrado/realizado; busca aberta |
| Demandas | health_demands, health_demand_events (requested_at/occurred_at) | demandas criadas, distintas concluídas no período, eventos de falta |
| UBS | health_episodes, health_triage_records (arrived_at/closed_at/measured_at) | chegadas, episódios distintos triados, episódios encerrados |
| Atendimentos | health_encounters + health_encounter_details (ended_at, practice_kind) | encontros encerrados por prática (médica, enfermagem, odontologia, psicologia, fisioterapia, nutrição, especialista local) |
| Procedimentos | health_performed_procedures (performed_at) | registros de procedimento, não quantidade total |
| Farmácia | health_prescriptions (local/issued_at), pharmacy_dispensations (dispensed_on) | receitas emitidas, atos de dispensação |
| Vacinação | health_vaccination_records (administered/occurred_on; historical/recorded_at) | doses aplicadas, registros históricos inseridos |
| Exames | health_exam_orders, health_exam_samples, health_exam_reports (requested_at/collected_at/received_at; revision_no=1) | pedidos, coletas, primeiros laudos; revisões não multiplicam |
| Regulação | health_regulation_cases, health_regulation_events | casos abertos, distintos concluídos |
| Transporte | health_transport_requests, health_transport_events | pedidos, trechos distintos iniciados/encerrados; não significa atendimento clínico |
| ACE | ace_inspections (visit_on ou occurred_at civil), ace_ovitrap_cycles | visitas, inspeções realizadas, coletas registradas |
| Epidemiologia | health_epi_cases (notified_on) | faixa de notificações registradas, inclusive posteriores duplicidades/reclassificações |
| Sanitária | health_visa_inspections (occurred_on) | registros de inspeção, concluídas como inspected |

## Situação atual (17 medidas)
- Unidades ativas e departamentos ativos; equipes cadastradas nessas unidades.
- Vínculos vigentes de microárea e lotação profissional; famílias com residência vigente,
  seus domicílios e pessoas com vínculo familiar vigente. Não é população oficial.
- Demandas em aberto: último evento requested/accepted/returned/resubmitted/scheduled/rescheduled.
  Episódios não encerrados. Regulação em andamento: queued/authorized/booked/returned.
  Buscas ativas abertas: último evento não é refused/resolved.
- Atrasos: retornos ACS pendentes; acompanhamentos ACS abertos com next_due anterior ao
  dia civil; retornos vacinais não cumpridos; retornos ACE não cancelados/concluídos;
  pendências sanitárias abertas/reprogramadas e com prazo vencido.
- Todas as fontes são existentes. Estado atual não somável com produção do período.

## Interface
Espaço MIA → Relatórios e indicadores da Saúde. Busca convencional conforme permissões.
Produção, Pendências e Estrutura em painéis compactos. Data inicial e final, consulta,
atualização manual e CSV. Desabilita exportação com período ainda não aplicado, falha ou
ausência de sessão; nova consulta antes do download. Limpa dados ao ocultar/navegar,
revalidação periódica/foco; não promete revogação instantânea da informação já lida.
Desktop/tablet/celular com testes de layout. Nenhum novo endpoint público.

## Evolução
Filtros setoriais e relatórios oficiais devem ter contrato e apreciação próprios, incluindo
regras de competência, minimização e layouts oficiais vigentes. Não inferir indicadores
não registrados ou apresentar o zero de um sistema ainda não integrado como dado oficial.
