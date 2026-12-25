-- Clarify the existing journey's new, explicit observation capability.
-- Preserve its ID, availability, assignment grants and all other catalog rows.
BEGIN;
UPDATE public.municipal_module_tasks
 SET description='Identificar lotes e edificações da área atribuída e registrar observações territoriais para revisão, sem alterar a cartografia oficial.',
     operation='write',risk='gravacao',version=version+1,updated_at=clock_timestamp()
 WHERE id='acs.territorio.reconhecer' AND module_id='census'
   AND operation='read' AND risk='consulta';
COMMIT;
