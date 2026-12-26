-- Reversão da migration G01 (apenas endpoints novos; não altera dados,
-- permissões legadas ou histórico de migrations). Aplicar somente mediante
-- aprovação em ambiente autorizado, depois de remover o frontend G01.
BEGIN;
DROP FUNCTION IF EXISTS public.municipal_governance_mia_save_assignment(uuid,integer,text,text,text[],boolean,date,date,text,text[],jsonb);
DROP FUNCTION IF EXISTS public.municipal_governance_mia_save_scoped_tasks(uuid,text,text[],text,text[]);
COMMIT;
