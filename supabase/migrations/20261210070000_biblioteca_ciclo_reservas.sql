-- Ciclo operacional completo das reservas da Biblioteca Municipal.
-- Libera a fila, expira reservas vencidas e registra a retirada como empréstimo.

CREATE OR REPLACE FUNCTION public.bib_liberar_reserva(
  p_reserva_id integer,
  p_dias_retirada integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  r public.bib_reservas;
  v_mun uuid := app_private.current_municipio_id();
  v_dias integer := greatest(1, least(coalesce(p_dias_retirada, 7), 30));
  v_disponivel integer;
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501';
  END IF;

  SELECT * INTO r
  FROM public.bib_reservas
  WHERE id = p_reserva_id AND municipio_id = v_mun
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva não encontrada' USING errcode = 'P0002';
  END IF;
  IF r.status <> 'ATIVA' THEN
    RAISE EXCEPTION 'Somente reservas ativas podem ser liberadas para retirada' USING errcode = '22023';
  END IF;

  SELECT count(*) INTO v_disponivel
  FROM public.bib_exemplares e
  WHERE e.municipio_id = v_mun
    AND e.livro_id = r.livro_id
    AND e.ativo
    AND e.situacao = 'DISPONIVEL';

  IF v_disponivel < 1 THEN
    RAISE EXCEPTION 'Nenhum exemplar disponível para liberar esta reserva' USING errcode = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bib_reservas anterior
    WHERE anterior.municipio_id = v_mun
      AND anterior.livro_id = r.livro_id
      AND anterior.status = 'ATIVA'
      AND (anterior.data_reserva, anterior.id) < (r.data_reserva, r.id)
  ) THEN
    RAISE EXCEPTION 'Há uma reserva anterior na fila para esta obra' USING errcode = '22023';
  END IF;

  UPDATE public.bib_reservas
  SET status = 'AGUARDANDO_RETIRADA',
      data_expiracao = current_date + v_dias,
      observacoes = CASE
        WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL THEN 'Liberada para retirada até ' || (current_date + v_dias)::text
        ELSE observacoes || ' | Liberada para retirada até ' || (current_date + v_dias)::text
      END
  WHERE id = r.id AND municipio_id = v_mun
  RETURNING * INTO r;

  PERFORM public.bib_registrar_auditoria(
    'RESERVA_LIBERADA', 'RESERVA', r.id::text,
    jsonb_build_object('livro_id', r.livro_id, 'leitor_id', r.leitor_id, 'data_expiracao', r.data_expiracao)
  );

  RETURN to_jsonb(r);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_processar_reservas(
  p_dias_retirada integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_mun uuid := app_private.current_municipio_id();
  v_dias integer := greatest(1, least(coalesce(p_dias_retirada, 7), 30));
  v_liberadas integer := 0;
  item record;
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501';
  END IF;

  FOR item IN
    SELECT r.id
    FROM public.bib_reservas r
    WHERE r.municipio_id = v_mun AND r.status = 'ATIVA'
      AND NOT EXISTS (
        SELECT 1 FROM public.bib_reservas aguardando
        WHERE aguardando.municipio_id = v_mun
          AND aguardando.livro_id = r.livro_id
          AND aguardando.status = 'AGUARDANDO_RETIRADA'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.bib_reservas anterior
        WHERE anterior.municipio_id = v_mun
          AND anterior.livro_id = r.livro_id
          AND anterior.status = 'ATIVA'
          AND (anterior.data_reserva, anterior.id) < (r.data_reserva, r.id)
      )
      AND EXISTS (
        SELECT 1 FROM public.bib_exemplares e
        WHERE e.municipio_id = v_mun
          AND e.livro_id = r.livro_id
          AND e.ativo AND e.situacao = 'DISPONIVEL'
      )
    ORDER BY r.data_reserva, r.id
  LOOP
    BEGIN
      PERFORM public.bib_liberar_reserva(item.id, v_dias);
      v_liberadas := v_liberadas + 1;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  RETURN jsonb_build_object('liberadas', v_liberadas);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_expirar_reservas()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_mun uuid := app_private.current_municipio_id();
  v_expiradas integer;
  item record;
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501';
  END IF;

  v_expiradas := 0;
  FOR item IN
    SELECT id, livro_id, leitor_id
    FROM public.bib_reservas
    WHERE municipio_id = v_mun
      AND status = 'AGUARDANDO_RETIRADA'
      AND data_expiracao IS NOT NULL
      AND data_expiracao < current_date
    ORDER BY data_expiracao, id
    FOR UPDATE
  LOOP
    UPDATE public.bib_reservas
    SET status = 'EXPIRADA',
        observacoes = CASE
          WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL THEN 'Reserva expirada por falta de retirada'
          ELSE observacoes || ' | Reserva expirada por falta de retirada'
        END
    WHERE id = item.id AND municipio_id = v_mun;
    PERFORM public.bib_registrar_auditoria(
      'RESERVA_EXPIRADA', 'RESERVA', item.id::text,
      jsonb_build_object('livro_id', item.livro_id, 'leitor_id', item.leitor_id)
    );
    v_expiradas := v_expiradas + 1;
  END LOOP;

  RETURN jsonb_build_object('expiradas', v_expiradas);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_retirar_reserva(
  p_reserva_id integer,
  p_exemplar_id integer DEFAULT NULL,
  p_dias integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  r public.bib_reservas;
  v_mun uuid := app_private.current_municipio_id();
  v_exemplar integer;
  v_emprestimo jsonb;
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501';
  END IF;

  SELECT * INTO r
  FROM public.bib_reservas
  WHERE id = p_reserva_id AND municipio_id = v_mun
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva não encontrada' USING errcode = 'P0002';
  END IF;
  IF r.status <> 'AGUARDANDO_RETIRADA' THEN
    RAISE EXCEPTION 'A reserva precisa estar aguardando retirada' USING errcode = '22023';
  END IF;
  IF r.data_expiracao IS NOT NULL AND r.data_expiracao < current_date THEN
    RAISE EXCEPTION 'O prazo de retirada desta reserva expirou' USING errcode = '22023';
  END IF;

  SELECT e.id INTO v_exemplar
  FROM public.bib_exemplares e
  WHERE e.municipio_id = v_mun
    AND e.livro_id = r.livro_id
    AND e.ativo AND e.situacao = 'DISPONIVEL'
    AND (p_exemplar_id IS NULL OR e.id = p_exemplar_id)
  ORDER BY e.id
  LIMIT 1
  FOR UPDATE;

  IF v_exemplar IS NULL THEN
    RAISE EXCEPTION 'Nenhum exemplar disponível para esta retirada' USING errcode = '22023';
  END IF;

  v_emprestimo := public.bib_registrar_emprestimo(r.leitor_id, ARRAY[v_exemplar], p_dias);

  UPDATE public.bib_reservas
  SET status = 'RETIRADA', data_expiracao = NULL,
      observacoes = CASE
        WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL THEN 'Retirada registrada com empréstimo ' || coalesce(v_emprestimo->>'codigo', '#' || (v_emprestimo->>'id'))
        ELSE observacoes || ' | Retirada registrada com empréstimo ' || coalesce(v_emprestimo->>'codigo', '#' || (v_emprestimo->>'id'))
      END
  WHERE id = r.id AND municipio_id = v_mun
  RETURNING * INTO r;

  PERFORM public.bib_registrar_auditoria(
    'RESERVA_RETIRADA', 'RESERVA', r.id::text,
    jsonb_build_object('livro_id', r.livro_id, 'leitor_id', r.leitor_id, 'exemplar_id', v_exemplar, 'emprestimo', v_emprestimo)
  );

  RETURN jsonb_build_object('reserva', to_jsonb(r), 'emprestimo', v_emprestimo, 'exemplar_id', v_exemplar);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.bib_liberar_reserva(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bib_processar_reservas(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bib_expirar_reservas() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bib_retirar_reserva(integer, integer, integer) TO authenticated;
