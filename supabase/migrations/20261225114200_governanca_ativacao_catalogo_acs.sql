-- Ativa somente as 22 capacidades incluídas no pacote. Nenhum papel
-- ou acesso recebe tarefas automaticamente; concessões são explícitas.
BEGIN;
DO $$
DECLARE ids text[]:=ARRAY['acs.territorio.reconhecer','acs.territorio.consultar','acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa','acs.cadastro.movimentar','acs.cadastro.obito','acs.cadastro.consultar','acs.visita.agendar','acs.visita.registrar','acs.visita.reprogramar','acs.visita.corrigir','acs.visita.consultar','acs.acompanhamento.registrar','acs.acompanhamento.consultar','acs.busca.registrar','acs.busca.consultar','acs.demanda.criar','acs.demanda.consultar','acs.relatorio.consultar','acs.relatorio.exportar','acs.esus.complementar']::text[];
BEGIN
 IF (SELECT count(*) FROM public.municipal_module_tasks WHERE id=ANY(ids) AND module_id='census' AND surface IN ('JORNADA','RETAGUARDA'))<>cardinality(ids)
 THEN RAISE EXCEPTION 'Catálogo ACS incompleto ou incompatível.'; END IF;
 IF to_regprocedure('app_private.governance_acs_assignment_diagnosis(uuid,uuid)') IS NULL
 OR to_regprocedure('app_private.governance_acs_task_ids()') IS NULL
 OR to_regprocedure('public.health_acs_journey_subjects(text,text,text)') IS NULL
 THEN RAISE EXCEPTION 'Contratos de autorização ACS ausentes.'; END IF;
 UPDATE public.municipal_module_tasks SET is_active=true WHERE id=ANY(ids) AND module_id='census';
END$$;
COMMIT;
