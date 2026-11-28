-- MatrixIA — Fase 2: recebimentos, divergências e pendências como filas de trabalho.
-- Migration aditiva: usa pedidos_ocorrencias como entidade auditável de pendência.

ALTER TABLE public.pedidos_ocorrencias
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ABERTA',
  ADD COLUMN IF NOT EXISTS responsavel_id integer,
  ADD COLUMN IF NOT EXISTS prazo date,
  ADD COLUMN IF NOT EXISTS bloqueante boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS instrucao text,
  ADD COLUMN IF NOT EXISTS resolucao text;

UPDATE public.pedidos_ocorrencias
   SET status = CASE WHEN resolvida THEN 'RESOLVIDA' ELSE 'ABERTA' END
 WHERE status IS NULL OR status NOT IN ('ABERTA', 'EM_ANALISE', 'RESOLVIDA', 'CANCELADA');

CREATE INDEX IF NOT EXISTS pedidos_ocorrencias_fila_idx
  ON public.pedidos_ocorrencias (municipio_id, resolvida, bloqueante, severidade, created_at DESC);
CREATE INDEX IF NOT EXISTS pedidos_ocorrencias_pedido_idx
  ON public.pedidos_ocorrencias (municipio_id, pedido_id, resolvida);

DROP FUNCTION IF EXISTS public.compras_registrar_entrega(integer, jsonb, text, date, text, text);

CREATE OR REPLACE FUNCTION public.compras_registrar_entrega(
  p_pedido_id integer,
  p_itens jsonb,
  p_tipo text DEFAULT 'PARCIAL',
  p_data_entrega date DEFAULT CURRENT_DATE,
  p_documento text DEFAULT NULL,
  p_observacao text DEFAULT NULL,
  p_ocorrencia jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  p public.pedidos;
  e public.pedidos_entregas;
  x jsonb;
  ip public.itens_pedido%rowtype;
  entregue numeric;
  nova numeric;
  n integer;
  uid integer;
  tid uuid;
  faltantes integer;
  total_solicitado numeric;
  total_entregue numeric;
  novo_estado text;
  ocorrencia public.pedidos_ocorrencias;
BEGIN
  uid := app_private.current_user_id();
  tid := app_private.current_municipio_id();
  IF uid IS NULL OR tid IS NULL THEN
    RAISE EXCEPTION 'Usuário ou tenant não identificado' USING ERRCODE = '42501';
  END IF;
  IF p_tipo NOT IN ('PARCIAL', 'FINAL') THEN
    RAISE EXCEPTION 'Tipo de entrega inválido' USING ERRCODE = '22023';
  END IF;
  IF p_data_entrega IS NULL OR p_data_entrega > current_date THEN
    RAISE EXCEPTION 'Data de entrega inválida' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO p FROM public.pedidos
   WHERE id = p_pedido_id AND municipio_id = tid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF p.status_aprovacao <> 'APROVADO' THEN
    RAISE EXCEPTION 'Somente pedidos aprovados podem receber entrega' USING ERRCODE = '22023';
  END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN', 'SECRETARIO')
     OR NOT app_private.can_access_pedido(p_pedido_id) THEN
    RAISE EXCEPTION 'Sem escopo para registrar entrega neste pedido' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array'
     OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Entrega sem itens' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(max(numero), 0) + 1 INTO n
    FROM public.pedidos_entregas
   WHERE pedido_id = p_pedido_id AND municipio_id = tid;
  INSERT INTO public.pedidos_entregas (
    pedido_id, municipio_id, numero, data_entrega, tipo,
    documento_referencia, observacao, recebido_por, unidade_organizacional_id
  ) VALUES (
    p_pedido_id, tid, n, p_data_entrega, btrim(p_tipo),
    nullif(btrim(p_documento), ''), nullif(btrim(p_observacao), ''), uid,
    p.unidade_organizacional_id
  ) RETURNING * INTO e;

  FOR x IN SELECT value FROM jsonb_array_elements(p_itens)
  LOOP
    SELECT * INTO ip FROM public.itens_pedido
     WHERE id = (x->>'item_pedido_id')::integer
       AND pedido_id = p_pedido_id
       AND municipio_id = tid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item de pedido inválido' USING ERRCODE = 'P0002';
    END IF;
    nova := (x->>'quantidade')::numeric;
    IF nova IS NULL OR nova <= 0 THEN
      RAISE EXCEPTION 'Quantidade de entrega inválida' USING ERRCODE = '22023';
    END IF;
    SELECT coalesce(sum(quantidade), 0) INTO entregue
      FROM public.pedidos_entregas_itens
     WHERE item_pedido_id = ip.id AND municipio_id = tid;
    IF entregue + nova > ip.quantidade_solicitada THEN
      RAISE EXCEPTION 'Entrega excede quantidade do item %', ip.id USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.pedidos_entregas_itens (
      entrega_id, pedido_id, item_pedido_id, municipio_id, quantidade,
      observacao, unidade_organizacional_id
    ) VALUES (
      e.id, p_pedido_id, ip.id, tid, nova,
      nullif(btrim(x->>'observacao'), ''), p.unidade_organizacional_id
    );
  END LOOP;

  SELECT coalesce(sum(ip.quantidade_solicitada), 0),
         coalesce(sum(coalesce(entregue.total, 0)), 0)
    INTO total_solicitado, total_entregue
    FROM public.itens_pedido ip
    LEFT JOIN (
      SELECT dei.item_pedido_id, sum(dei.quantidade) AS total
        FROM public.pedidos_entregas_itens dei
       WHERE dei.pedido_id = p_pedido_id AND dei.municipio_id = tid
       GROUP BY dei.item_pedido_id
    ) entregue ON entregue.item_pedido_id = ip.id
   WHERE ip.pedido_id = p_pedido_id AND ip.municipio_id = tid;

  IF p_tipo = 'FINAL' AND total_entregue < total_solicitado THEN
    RAISE EXCEPTION 'Recebimento final incompleto' USING ERRCODE = '22023';
  END IF;

  IF p_ocorrencia IS NOT NULL THEN
    IF length(btrim(coalesce(p_ocorrencia->>'descricao', ''))) < 5 THEN
      RAISE EXCEPTION 'Descrição da divergência deve possuir ao menos 5 caracteres' USING ERRCODE = '22023';
    END IF;
    IF coalesce(p_ocorrencia->>'tipo', 'DIVERGENCIA') NOT IN ('DIVERGENCIA', 'AVARIA', 'ATRASO', 'RECUSA', 'DEVOLUCAO', 'OUTRA') THEN
      RAISE EXCEPTION 'Tipo de divergência inválido' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.pedidos_ocorrencias (
      municipio_id, pedido_id, entrega_id, tipo, severidade, descricao,
      registrada_por, unidade_organizacional_id, status, bloqueante, prazo, instrucao
    ) VALUES (
      tid, p_pedido_id, e.id,
      coalesce(p_ocorrencia->>'tipo', 'DIVERGENCIA'),
      coalesce(p_ocorrencia->>'severidade', 'ALTA'),
      btrim(p_ocorrencia->>'descricao'), uid, p.unidade_organizacional_id,
      'ABERTA', coalesce((p_ocorrencia->>'bloqueante')::boolean, true),
      nullif(p_ocorrencia->>'prazo', '')::date,
      nullif(btrim(p_ocorrencia->>'instrucao'), '')
    ) RETURNING * INTO ocorrencia;
    novo_estado := 'COM_DIVERGENCIA';
  ELSE
    novo_estado := CASE
      WHEN total_entregue >= total_solicitado AND total_solicitado > 0 THEN 'RECEBIDO'
      WHEN total_entregue > 0 THEN 'PARCIALMENTE_RECEBIDO'
      ELSE 'EM_RECEBIMENTO'
    END;
  END IF;

  UPDATE public.pedidos
     SET estado_fluxo = novo_estado, updated_at = now(), versao = coalesce(versao, 1) + 1
   WHERE id = p_pedido_id AND municipio_id = tid;
  PERFORM app_private.registrar_evento_pedido(
    p_pedido_id, 'ENTREGA_REGISTRADA', p.estado_fluxo, novo_estado, p_observacao,
    jsonb_build_object('entrega_id', e.id, 'numero', e.numero, 'tipo', p_tipo,
      'ocorrencia_id', ocorrencia.id, 'quantidade_entregue', total_entregue,
      'quantidade_solicitada', total_solicitado)
  );
  RETURN jsonb_build_object(
    'entrega_id', e.id, 'numero', e.numero, 'pedido_id', p_pedido_id,
    'tipo', p_tipo, 'estado_fluxo', novo_estado,
    'ocorrencia_id', ocorrencia.id, 'idempotente', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_registrar_entrega(integer, jsonb, text, date, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_registrar_entrega(integer, jsonb, text, date, text, text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.compras_registrar_ocorrencia(
  p_pedido_id integer,
  p_tipo text,
  p_descricao text,
  p_severidade text DEFAULT 'NORMAL',
  p_entrega_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  uid integer := app_private.current_user_id();
  tid uuid := app_private.current_municipio_id();
  p public.pedidos;
  o public.pedidos_ocorrencias;
BEGIN
  IF uid IS NULL OR tid IS NULL THEN RAISE EXCEPTION 'Usuário ou tenant não identificado' USING ERRCODE = '42501'; END IF;
  IF p_tipo NOT IN ('DIVERGENCIA','AVARIA','ATRASO','RECUSA','DEVOLUCAO','OUTRA') THEN RAISE EXCEPTION 'Tipo de ocorrência inválido' USING ERRCODE = '22023'; END IF;
  IF p_severidade NOT IN ('NORMAL','ALTA','CRITICA') THEN RAISE EXCEPTION 'Severidade inválida' USING ERRCODE = '22023'; END IF;
  IF length(btrim(coalesce(p_descricao, ''))) < 5 THEN RAISE EXCEPTION 'Descrição da ocorrência deve possuir ao menos 5 caracteres' USING ERRCODE = '22023'; END IF;
  SELECT * INTO p FROM public.pedidos WHERE id = p_pedido_id AND municipio_id = tid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado no tenant corrente' USING ERRCODE = 'P0002'; END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN','SECRETARIO') OR NOT app_private.can_access_pedido(p_pedido_id) THEN RAISE EXCEPTION 'Sem escopo para registrar ocorrência neste pedido' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.pedidos_ocorrencias (
    municipio_id, pedido_id, entrega_id, tipo, severidade, descricao,
    registrada_por, unidade_organizacional_id, status, bloqueante
  ) VALUES (
    tid, p_pedido_id, p_entrega_id, p_tipo, p_severidade, btrim(p_descricao),
    uid, p.unidade_organizacional_id, 'ABERTA', true
  ) RETURNING * INTO o;
  UPDATE public.pedidos SET estado_fluxo = 'COM_DIVERGENCIA', updated_at = now(), versao = coalesce(versao, 1) + 1
   WHERE id = p_pedido_id AND municipio_id = tid;
  PERFORM app_private.registrar_evento_pedido(p_pedido_id, 'OCORRENCIA_REGISTRADA', p.estado_fluxo, 'COM_DIVERGENCIA', btrim(p_descricao), jsonb_build_object('ocorrencia_id', o.id, 'tipo', p_tipo, 'severidade', p_severidade));
  RETURN jsonb_build_object('ocorrencia_id', o.id, 'pedido_id', p_pedido_id, 'tipo', p_tipo, 'severidade', p_severidade, 'estado_fluxo', 'COM_DIVERGENCIA');
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_resolver_ocorrencia(
  p_ocorrencia_id bigint,
  p_resolucao text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  uid integer := app_private.current_user_id();
  tid uuid := app_private.current_municipio_id();
  o public.pedidos_ocorrencias;
  p public.pedidos;
  total_solicitado numeric;
  total_entregue numeric;
  novo_estado text;
BEGIN
  IF uid IS NULL OR tid IS NULL THEN RAISE EXCEPTION 'Usuário ou tenant não identificado' USING ERRCODE = '42501'; END IF;
  IF length(btrim(coalesce(p_resolucao, ''))) < 5 THEN RAISE EXCEPTION 'Informe uma resolução com ao menos 5 caracteres' USING ERRCODE = '22023'; END IF;
  SELECT * INTO o FROM public.pedidos_ocorrencias WHERE id = p_ocorrencia_id AND municipio_id = tid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pendência não encontrada' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO p FROM public.pedidos WHERE id = o.pedido_id AND municipio_id = tid FOR UPDATE;
  IF NOT FOUND OR NOT app_private.can_access_pedido(o.pedido_id) THEN RAISE EXCEPTION 'Pedido fora do escopo organizacional' USING ERRCODE = '42501'; END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN','SECRETARIO') THEN RAISE EXCEPTION 'Usuário sem escopo para resolver pendência' USING ERRCODE = '42501'; END IF;
  IF o.resolvida THEN
    RETURN jsonb_build_object('ocorrencia_id', o.id, 'pedido_id', o.pedido_id, 'idempotente', true, 'estado_fluxo', p.estado_fluxo);
  END IF;
  UPDATE public.pedidos_ocorrencias
     SET resolvida = true, status = 'RESOLVIDA', resolvida_por = uid,
         resolvida_em = now(), resolucao = btrim(p_resolucao), updated_at = now()
   WHERE id = o.id AND municipio_id = tid;

  IF EXISTS (SELECT 1 FROM public.pedidos_ocorrencias x WHERE x.pedido_id = p.id AND x.municipio_id = tid AND NOT x.resolvida AND x.bloqueante) THEN
    novo_estado := 'COM_DIVERGENCIA';
  ELSE
    SELECT coalesce(sum(ip.quantidade_solicitada), 0), coalesce(sum(coalesce(entregue.total, 0)), 0)
      INTO total_solicitado, total_entregue
      FROM public.itens_pedido ip
      LEFT JOIN (SELECT dei.item_pedido_id, sum(dei.quantidade) AS total FROM public.pedidos_entregas_itens dei WHERE dei.pedido_id = p.id AND dei.municipio_id = tid GROUP BY dei.item_pedido_id) entregue
        ON entregue.item_pedido_id = ip.id
     WHERE ip.pedido_id = p.id AND ip.municipio_id = tid;
    novo_estado := CASE WHEN total_entregue >= total_solicitado AND total_solicitado > 0 THEN 'RECEBIDO' WHEN total_entregue > 0 THEN 'PARCIALMENTE_RECEBIDO' ELSE 'EM_RECEBIMENTO' END;
  END IF;
  UPDATE public.pedidos SET estado_fluxo = novo_estado, updated_at = now(), versao = coalesce(versao, 1) + 1 WHERE id = p.id AND municipio_id = tid;
  PERFORM app_private.registrar_evento_pedido(p.id, 'OCORRENCIA_RESOLVIDA', p.estado_fluxo, novo_estado, p_resolucao, jsonb_build_object('ocorrencia_id', o.id));
  RETURN jsonb_build_object('ocorrencia_id', o.id, 'pedido_id', p.id, 'idempotente', false, 'estado_fluxo', novo_estado);
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_registrar_ocorrencia(integer, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_registrar_ocorrencia(integer, text, text, text, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.compras_resolver_ocorrencia(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_resolver_ocorrencia(bigint, text) TO authenticated, service_role;
