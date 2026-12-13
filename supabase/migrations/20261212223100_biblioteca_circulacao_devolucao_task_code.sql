-- O catálogo atual usa um único código para devolução parcial e total.
-- A distinção operacional continua sendo feita pelo parâmetro p_itens.

BEGIN;

CREATE OR REPLACE FUNCTION public.bib_registrar_devolucao(
  p_emprestimo_id integer,
  p_itens integer[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'app_private'
AS $function$
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING ERRCODE = '42501';
  END IF;

  IF public.municipal_governance_task_enforcement_active()
     AND NOT public.municipal_user_has_task('biblioteca.circulacao.devolucao') THEN
    RAISE EXCEPTION 'Tarefa de devolução não concedida' USING ERRCODE = '42501';
  END IF;

  RETURN public.bib_registrar_devolucao_legacy(p_emprestimo_id, p_itens);
END;
$function$;

REVOKE ALL ON FUNCTION public.bib_registrar_devolucao(integer, integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bib_registrar_devolucao(integer, integer[]) TO authenticated;

COMMIT;
