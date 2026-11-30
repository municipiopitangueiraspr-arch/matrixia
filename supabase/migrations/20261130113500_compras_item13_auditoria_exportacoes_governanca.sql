-- Governança de exportações da Central: apenas metadados, sem conteúdo de arquivo/linhas/valores.
-- A RPC administrativa registrar_exportacao_auditada é preservada sem mudança de contrato.
BEGIN;

ALTER TABLE public.auditoria_exportacoes
  ADD COLUMN IF NOT EXISTS formato text,
  ADD COLUMN IF NOT EXISTS finalizado_em timestamptz;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.auditoria_exportacoes'::regclass
      AND conname = 'auditoria_exportacoes_formato_check'
  ) THEN
    ALTER TABLE public.auditoria_exportacoes
      ADD CONSTRAINT auditoria_exportacoes_formato_check
      CHECK (formato IS NULL OR formato IN ('CSV', 'PDF'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.auditoria_exportacoes'::regclass
      AND conname = 'auditoria_exportacoes_finalizacao_check'
  ) THEN
    ALTER TABLE public.auditoria_exportacoes
      ADD CONSTRAINT auditoria_exportacoes_finalizacao_check
      CHECK (
        formato IS NULL
        OR (status = 'INICIADA' AND finalizado_em IS NULL)
        OR (status IN ('CONCLUIDA', 'FALHOU') AND finalizado_em IS NOT NULL)
      );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.auditoria_exportacoes
    WHERE request_id IS NOT NULL
    GROUP BY municipio_id, usuario_id, request_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'auditoria_exportacoes contém request_id duplicado por município/usuário; reconciliar antes de criar a unicidade';
  END IF;
END;
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS auditoria_exportacoes_request_idempotencia_uidx
  ON public.auditoria_exportacoes (municipio_id, usuario_id, request_id)
  WHERE request_id IS NOT NULL;

COMMENT ON COLUMN public.auditoria_exportacoes.formato IS
  'Formato da exportação da Central (CSV/PDF); null para registros legados sem formato conhecido.';
COMMENT ON COLUMN public.auditoria_exportacoes.finalizado_em IS
  'Instante em que a tentativa da Central passou de INICIADA para CONCLUIDA/FALHOU; null enquanto INICIADA ou em registros legados.';

-- Mantém SELECT sujeito à policy administrativa vigente e impede escrita direta pelas roles de aplicação.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.auditoria_exportacoes FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.compras_iniciar_exportacao_auditada(
  p_tipo_relatorio text,
  p_formato text,
  p_periodo_inicio date,
  p_periodo_fim date,
  p_filtros jsonb,
  p_quantidade_registros integer,
  p_correlacao_id text,
  p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio_id uuid := app_private.current_municipio_id();
  v_usuario_id integer := app_private.current_user_id();
  v_tipo_relatorio text := upper(btrim(coalesce(p_tipo_relatorio, '')));
  v_formato text := upper(btrim(coalesce(p_formato, '')));
  v_filtros jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_limite integer;
  v_correlacao_id text := coalesce(nullif(btrim(p_correlacao_id), ''), p_request_id::text);
  v_id uuid;
  v_existente public.auditoria_exportacoes%ROWTYPE;
BEGIN
  IF v_municipio_id IS NULL OR v_usuario_id IS NULL
     OR NOT app_private.has_municipio_access(v_municipio_id) THEN
    RAISE EXCEPTION 'Acesso municipal não autorizado para registrar exportação' USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request_id é obrigatório' USING ERRCODE = '22023';
  END IF;
  IF v_tipo_relatorio = '' THEN
    RAISE EXCEPTION 'tipo de relatório inválido' USING ERRCODE = '22023';
  END IF;
  IF v_formato NOT IN ('CSV', 'PDF') THEN
    RAISE EXCEPTION 'formato de exportação inválido' USING ERRCODE = '22023';
  END IF;
  IF p_periodo_inicio IS NOT NULL AND p_periodo_fim IS NOT NULL
     AND p_periodo_inicio > p_periodo_fim THEN
    RAISE EXCEPTION 'período de exportação inválido' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(coalesce(app_private.relatorios_catalogo(), '[]'::jsonb)) AS item
    WHERE upper(coalesce(item->>'id', '')) = v_tipo_relatorio
      AND lower(coalesce(item->>'id', '') || ' ' || coalesce(item->>'titulo', '')) NOT LIKE '%aditiv%'
  ) THEN
    RAISE EXCEPTION 'relatório não permitido para exportação pela Central' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_filtros) <> 'object'
     OR NOT (v_filtros ?& ARRAY['ata_id', 'orgao_id', 'limite_aplicado', 'truncado']::text[])
     OR (v_filtros - ARRAY['ata_id', 'orgao_id', 'limite_aplicado', 'truncado']::text[]) <> '{}'::jsonb THEN
    RAISE EXCEPTION 'filtros de auditoria fora da allowlist' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_filtros->'limite_aplicado') <> 'number'
     OR (v_filtros->>'limite_aplicado') !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'limite_aplicado inválido' USING ERRCODE = '22023';
  END IF;
  v_limite := (v_filtros->>'limite_aplicado')::integer;
  IF v_limite < 1 OR v_limite > 5000 THEN
    RAISE EXCEPTION 'limite_aplicado fora do intervalo permitido' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_filtros->'truncado') <> 'boolean' THEN
    RAISE EXCEPTION 'truncado deve ser booleano' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_filtros->'ata_id') NOT IN ('number', 'null')
     OR jsonb_typeof(v_filtros->'orgao_id') NOT IN ('number', 'null') THEN
    RAISE EXCEPTION 'ata_id e orgao_id devem ser numéricos ou null' USING ERRCODE = '22023';
  END IF;
  IF (jsonb_typeof(v_filtros->'ata_id') = 'number' AND (v_filtros->>'ata_id') !~ '^[1-9][0-9]*$')
     OR (jsonb_typeof(v_filtros->'orgao_id') = 'number' AND (v_filtros->>'orgao_id') !~ '^[1-9][0-9]*$') THEN
    RAISE EXCEPTION 'ata_id e orgao_id devem ser inteiros positivos' USING ERRCODE = '22023';
  END IF;
  IF p_quantidade_registros IS NULL OR p_quantidade_registros < 0
     OR p_quantidade_registros > v_limite THEN
    RAISE EXCEPTION 'quantidade de registros incompatível com o limite' USING ERRCODE = '22023';
  END IF;
  IF length(v_correlacao_id) > 128 THEN
    RAISE EXCEPTION 'correlacao_id excede o limite permitido' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existente
  FROM public.auditoria_exportacoes AS a
  WHERE a.municipio_id = v_municipio_id
    AND a.usuario_id = v_usuario_id
    AND a.request_id = p_request_id::text
  FOR UPDATE;

  IF FOUND THEN
    IF v_existente.tipo_relatorio IS DISTINCT FROM v_tipo_relatorio
       OR v_existente.formato IS DISTINCT FROM v_formato
       OR v_existente.periodo_inicio IS DISTINCT FROM p_periodo_inicio::timestamptz
       OR v_existente.periodo_fim IS DISTINCT FROM p_periodo_fim::timestamptz
       OR v_existente.filtros IS DISTINCT FROM v_filtros
       OR v_existente.quantidade_registros IS DISTINCT FROM p_quantidade_registros
       OR v_existente.correlacao_id IS DISTINCT FROM v_correlacao_id THEN
      RAISE EXCEPTION 'request_id já utilizado com metadados diferentes' USING ERRCODE = '23505';
    END IF;
    RETURN v_existente.id;
  END IF;

  INSERT INTO public.auditoria_exportacoes (
    municipio_id, usuario_id, tipo_relatorio, formato, periodo_inicio, periodo_fim,
    filtros, quantidade_registros, status, correlacao_id, request_id
  ) VALUES (
    v_municipio_id, v_usuario_id, v_tipo_relatorio, v_formato,
    p_periodo_inicio::timestamptz, p_periodo_fim::timestamptz,
    v_filtros, p_quantidade_registros, 'INICIADA', v_correlacao_id, p_request_id::text
  )
  ON CONFLICT (municipio_id, usuario_id, request_id)
    WHERE request_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT * INTO v_existente
    FROM public.auditoria_exportacoes AS a
    WHERE a.municipio_id = v_municipio_id
      AND a.usuario_id = v_usuario_id
      AND a.request_id = p_request_id::text
    FOR UPDATE;
    IF NOT FOUND
       OR v_existente.tipo_relatorio IS DISTINCT FROM v_tipo_relatorio
       OR v_existente.formato IS DISTINCT FROM v_formato
       OR v_existente.periodo_inicio IS DISTINCT FROM p_periodo_inicio::timestamptz
       OR v_existente.periodo_fim IS DISTINCT FROM p_periodo_fim::timestamptz
       OR v_existente.filtros IS DISTINCT FROM v_filtros
       OR v_existente.quantidade_registros IS DISTINCT FROM p_quantidade_registros
       OR v_existente.correlacao_id IS DISTINCT FROM v_correlacao_id THEN
      RAISE EXCEPTION 'request_id concorrente com metadados diferentes' USING ERRCODE = '23505';
    END IF;
    RETURN v_existente.id;
  END IF;

  INSERT INTO public.usuarios_acesso_eventos (usuario_id, municipio_id, evento, ator_id, detalhes)
  VALUES (
    v_usuario_id, v_municipio_id, 'EXPORTACAO_AUDITADA', v_usuario_id,
    jsonb_build_object(
      'auditoria_exportacao_id', v_id,
      'tipo_relatorio', v_tipo_relatorio,
      'formato', v_formato,
      'periodo_inicio', p_periodo_inicio,
      'periodo_fim', p_periodo_fim,
      'quantidade_registros', p_quantidade_registros,
      'status', 'INICIADA',
      'correlacao_id', v_correlacao_id,
      'request_id', p_request_id
    )
  );

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_finalizar_exportacao_auditada(
  p_request_id uuid,
  p_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio_id uuid := app_private.current_municipio_id();
  v_usuario_id integer := app_private.current_user_id();
  v_status text := upper(btrim(coalesce(p_status, '')));
  v_id uuid;
  v_status_atual text;
BEGIN
  IF v_municipio_id IS NULL OR v_usuario_id IS NULL
     OR NOT app_private.has_municipio_access(v_municipio_id) THEN
    RAISE EXCEPTION 'Acesso municipal não autorizado para finalizar exportação' USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR v_status NOT IN ('CONCLUIDA', 'FALHOU') THEN
    RAISE EXCEPTION 'request_id ou status final inválido' USING ERRCODE = '22023';
  END IF;

  SELECT id, status INTO v_id, v_status_atual
  FROM public.auditoria_exportacoes AS a
  WHERE a.municipio_id = v_municipio_id
    AND a.usuario_id = v_usuario_id
    AND a.request_id = p_request_id::text
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'tentativa de exportação não encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_status_atual = v_status THEN
    RETURN v_id;
  END IF;
  IF v_status_atual <> 'INICIADA' THEN
    RAISE EXCEPTION 'tentativa já finalizada com outro status' USING ERRCODE = '23514';
  END IF;

  UPDATE public.auditoria_exportacoes
  SET status = v_status, finalizado_em = clock_timestamp()
  WHERE id = v_id;

  INSERT INTO public.usuarios_acesso_eventos (usuario_id, municipio_id, evento, ator_id, detalhes)
  VALUES (
    v_usuario_id, v_municipio_id, 'EXPORTACAO_AUDITADA', v_usuario_id,
    jsonb_build_object(
      'auditoria_exportacao_id', v_id,
      'status', v_status,
      'correlacao_id', p_request_id,
      'request_id', p_request_id
    )
  );

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_iniciar_exportacao_auditada(text, text, date, date, jsonb, integer, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.compras_finalizar_exportacao_auditada(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_iniciar_exportacao_auditada(text, text, date, date, jsonb, integer, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.compras_finalizar_exportacao_auditada(uuid, text) TO authenticated;

COMMENT ON FUNCTION public.compras_iniciar_exportacao_auditada(text, text, date, date, jsonb, integer, text, uuid) IS
  'Insere metadados allowlisted da tentativa CSV/PDF da Central, derivando usuário/município no servidor e deduplicando por request_id.';
COMMENT ON FUNCTION public.compras_finalizar_exportacao_auditada(uuid, text) IS
  'Finaliza uma tentativa da Central como CONCLUIDA ou FALHOU, sem aceitar conteúdo exportado.';

COMMIT;
