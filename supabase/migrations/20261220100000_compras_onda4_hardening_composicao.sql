-- Fase 4 — persistência e invariantes da composição física alternativa.
-- A quantidade canônica continua sendo a equivalente; os valores físicos e a
-- composição recebida permanecem disponíveis para conferência e auditoria.

ALTER TABLE public.pedidos_entregas_itens
  ADD COLUMN IF NOT EXISTS unidade_fisica text;

COMMENT ON COLUMN public.pedidos_entregas_itens.unidade_fisica IS
  'Unidade informada na conferência física da entrega; não altera a unidade canônica do item.';
COMMENT ON COLUMN public.pedidos_entregas_itens.quantidade_equivalente IS
  'Quantidade convertida para a unidade canônica do pedido e usada no saldo.';
COMMENT ON COLUMN public.pedidos_entregas_itens.composicao_aceita IS
  'Indica aceite operacional da composição diferente; divergência informativa não bloqueante.';

-- NOT VALID preserva instalações que já possuem dados legados. Novas inserções e
-- atualizações passam a respeitar os invariantes da composição.
ALTER TABLE public.pedidos_entregas_itens
  ADD CONSTRAINT pedidos_entregas_itens_composicao_positiva_ck
  CHECK (
    quantidade_fisica IS NULL
    OR (
      quantidade_fisica > 0
      AND coalesce(conteudo_esperado, 0) > 0
      AND coalesce(conteudo_recebido, 0) > 0
      AND coalesce(fator_equivalencia, 0) > 0
      AND coalesce(quantidade_equivalente, 0) > 0
    )
  ) NOT VALID;

ALTER TABLE public.pedidos_entregas_itens
  ADD CONSTRAINT pedidos_entregas_itens_equivalencia_canonica_ck
  CHECK (
    quantidade_equivalente IS NULL
    OR quantidade_equivalente = quantidade
  ) NOT VALID;

CREATE OR REPLACE FUNCTION public.compras_validar_composicao_entrega()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.quantidade_fisica IS NULL THEN
    IF NEW.quantidade_equivalente IS NOT NULL
       OR NEW.fator_equivalencia IS NOT NULL
       OR NEW.conteudo_esperado IS NOT NULL
       OR NEW.conteudo_recebido IS NOT NULL THEN
      RAISE EXCEPTION 'Dados físicos incompletos para a entrega'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.quantidade_fisica <= 0
     OR NEW.conteudo_esperado IS NULL OR NEW.conteudo_esperado <= 0
     OR NEW.conteudo_recebido IS NULL OR NEW.conteudo_recebido <= 0
     OR NEW.fator_equivalencia IS NULL OR NEW.fator_equivalencia <= 0
     OR NEW.quantidade_equivalente IS NULL OR NEW.quantidade_equivalente <= 0 THEN
    RAISE EXCEPTION 'Composição física inválida'
      USING ERRCODE = '22023';
  END IF;

  IF abs(NEW.quantidade_equivalente - NEW.quantidade) > 0.000001 THEN
    RAISE EXCEPTION 'Quantidade equivalente deve ser a quantidade canônica da entrega'
      USING ERRCODE = '22023';
  END IF;

  NEW.fator_equivalencia := round(NEW.conteudo_recebido / NEW.conteudo_esperado, 6);
  NEW.diferenca_equivalencia := round(NEW.quantidade_equivalente - NEW.quantidade_fisica, 6);
  NEW.divergencia_composicao := CASE
    WHEN NEW.quantidade_equivalente > NEW.quantidade_fisica + 0.000001 THEN 'ACIMA'
    WHEN NEW.quantidade_equivalente < NEW.quantidade_fisica - 0.000001 THEN 'ABAIXO'
    ELSE 'EXATA'
  END;
  NEW.composicao_aceita := coalesce(NEW.composicao_aceita, true);
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_compras_validar_composicao_entrega
  ON public.pedidos_entregas_itens;
CREATE TRIGGER trg_compras_validar_composicao_entrega
BEFORE INSERT OR UPDATE OF quantidade, quantidade_fisica, conteudo_esperado,
  conteudo_recebido, fator_equivalencia, quantidade_equivalente,
  composicao_aceita
ON public.pedidos_entregas_itens
FOR EACH ROW
EXECUTE FUNCTION public.compras_validar_composicao_entrega();

COMMENT ON FUNCTION public.compras_validar_composicao_entrega() IS
  'Valida e classifica a composição física; composição diferente é informativa e não bloqueante.';


-- A RPC continua sendo a autoridade do cálculo e agora preserva a unidade física informada.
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
  composicao jsonb;
  quantidade_fisica numeric;
  conteudo_esperado numeric;
  conteudo_recebido numeric;
  fator_equivalencia numeric;
  unidade_fisica text;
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
    composicao := x->'composicao';
    quantidade_fisica := (x->>'quantidade')::numeric;
    IF composicao IS NOT NULL AND jsonb_typeof(composicao) <> 'null' THEN
      quantidade_fisica := coalesce((composicao->>'quantidade_fisica')::numeric, quantidade_fisica);
      conteudo_esperado := (composicao->>'unidades_esperadas')::numeric * (composicao->>'medida_esperada')::numeric;
      conteudo_recebido := (composicao->>'unidades_recebidas')::numeric * (composicao->>'medida_recebida')::numeric;
      IF quantidade_fisica IS NULL OR quantidade_fisica <= 0
         OR conteudo_esperado IS NULL OR conteudo_esperado <= 0
         OR conteudo_recebido IS NULL OR conteudo_recebido <= 0 THEN
        RAISE EXCEPTION 'Composição física inválida' USING ERRCODE = '22023';
      END IF;
      fator_equivalencia := conteudo_recebido / conteudo_esperado;
      unidade_fisica := nullif(btrim(composicao->>'unidade_medida'), '');
      nova := quantidade_fisica * fator_equivalencia;
    ELSE
      nova := quantidade_fisica;
      conteudo_esperado := NULL;
      conteudo_recebido := NULL;
      fator_equivalencia := NULL;
      unidade_fisica := NULL;
    END IF;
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
      observacao, unidade_organizacional_id, quantidade_fisica, unidade_fisica, conteudo_esperado,
      conteudo_recebido, fator_equivalencia, quantidade_equivalente,
      composicao_esperada, composicao_recebida
    ) VALUES (
      e.id, p_pedido_id, ip.id, tid, nova,
      nullif(btrim(x->>'observacao'), ''), p.unidade_organizacional_id,
      quantidade_fisica, unidade_fisica, conteudo_esperado, conteudo_recebido, fator_equivalencia,
      nova,
      CASE WHEN composicao IS NULL OR jsonb_typeof(composicao) = 'null' THEN NULL
           ELSE jsonb_build_object('unidades', (composicao->>'unidades_esperadas')::numeric, 'medida', (composicao->>'medida_esperada')::numeric) END,
      CASE WHEN composicao IS NULL OR jsonb_typeof(composicao) = 'null' THEN NULL
           ELSE jsonb_build_object('unidades', (composicao->>'unidades_recebidas')::numeric, 'medida', (composicao->>'medida_recebida')::numeric) END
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
