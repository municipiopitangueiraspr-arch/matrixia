-- Prepara a autorização por tarefa nas operações sensíveis de circulação.
-- O modo amplo permanece ativo: a chave retorna false até os testes e a
-- autorização explícita para ativação do enforcement granular.

BEGIN;

CREATE OR REPLACE FUNCTION public.municipal_governance_task_enforcement_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $$
  SELECT false;
$$;

REVOKE ALL ON FUNCTION public.municipal_governance_task_enforcement_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_task_enforcement_active() TO authenticated;

-- Preserva os corpos legados e coloca a validação de tarefa em wrappers
-- compatíveis com os contratos já consumidos pelo frontend.
ALTER FUNCTION public.bib_registrar_emprestimo(integer, integer[], integer)
  RENAME TO bib_registrar_emprestimo_legacy;

ALTER FUNCTION public.bib_registrar_devolucao(integer, integer[])
  RENAME TO bib_registrar_devolucao_legacy;

CREATE FUNCTION public.bib_registrar_emprestimo(
  p_leitor_id integer,
  p_exemplares integer[],
  p_dias integer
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
     AND NOT public.municipal_user_has_task('biblioteca.circulacao.registrar_emprestimo') THEN
    RAISE EXCEPTION 'Tarefa de registrar empréstimo não concedida' USING ERRCODE = '42501';
  END IF;

  RETURN public.bib_registrar_emprestimo_legacy(p_leitor_id, p_exemplares, p_dias);
END;
$function$;

CREATE FUNCTION public.bib_registrar_devolucao(
  p_emprestimo_id integer,
  p_itens integer[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'app_private'
AS $function$
DECLARE
  v_task_id text := 'biblioteca.circulacao.devolucao';
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING ERRCODE = '42501';
  END IF;

  IF public.municipal_governance_task_enforcement_active()
     AND NOT public.municipal_user_has_task(v_task_id) THEN
    RAISE EXCEPTION 'Tarefa de devolução não concedida' USING ERRCODE = '42501';
  END IF;

  RETURN public.bib_registrar_devolucao_legacy(p_emprestimo_id, p_itens);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_renovar_emprestimo(
  p_emprestimo_id integer,
  p_dias integer DEFAULT NULL::integer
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
     AND NOT public.municipal_user_has_task('biblioteca.circulacao.renovar') THEN
    RAISE EXCEPTION 'Tarefa de renovar empréstimo não concedida' USING ERRCODE = '42501';
  END IF;

  RETURN public.bib_renovar_emprestimo_legacy(p_emprestimo_id, p_dias);
END;
$function$;

REVOKE ALL ON FUNCTION public.bib_registrar_emprestimo_legacy(integer, integer[], integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bib_registrar_devolucao_legacy(integer, integer[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bib_renovar_emprestimo_legacy(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bib_registrar_emprestimo(integer, integer[], integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bib_registrar_devolucao(integer, integer[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bib_renovar_emprestimo(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bib_registrar_emprestimo(integer, integer[], integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bib_registrar_devolucao(integer, integer[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bib_renovar_emprestimo(integer, integer) TO authenticated;

COMMIT;
