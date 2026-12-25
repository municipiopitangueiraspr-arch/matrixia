-- Consumo anterior à abertura é histórico informativo; o saldo importado é o ponto inicial canônico.
-- A publicação continua gravando o saldo de abertura em itens_ata.saldo_quantidade.
-- Reversão: supabase/rollbacks/20261224221200_compras_importacao_saldo_abertura_rollback.sql
CREATE OR REPLACE FUNCTION public.compras_analisar_publicacao_ata_importacao(p_importacao_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_user integer := app_private.current_user_id();
  v_import public.compras_atas_importacoes;
  v_ata public.atas;
  v_base jsonb;
  v_existing_analysis jsonb;
  v_header_conflicts jsonb := '[]'::jsonb;
  v_dados jsonb;
  v_item jsonb;
  v_issues jsonb := '[]'::jsonb;
  v_idx integer := 0;
  v_contracted numeric;
  v_unit numeric;
  v_total numeric;
  v_opening numeric;
  v_executed numeric;
  v_opening_date date;
  v_tolerance numeric;
  v_supplier_id integer;
  v_orgao_id integer;
  v_start_date date;
  v_end_date date;
  v_homologation_date date;
  v_header_cast_invalid boolean := false;
BEGIN
  IF v_tenant IS NULL OR v_user IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_tenant, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para analisar publicação' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_import FROM public.compras_atas_importacoes
   WHERE id = p_importacao_id AND municipio_id = v_tenant;
  IF v_import.id IS NULL THEN RAISE EXCEPTION 'Importação não encontrada' USING ERRCODE = 'P0002'; END IF;
  IF v_import.status <> 'VALIDADO' THEN RAISE EXCEPTION 'Somente staging validado pode ser analisado' USING ERRCODE = '22023'; END IF;
  IF v_import.ata_id IS NOT NULL THEN
    v_existing_analysis := public.compras_analisar_publicacao_ata_importacao_existente(p_importacao_id);
    SELECT * INTO v_ata FROM public.atas WHERE id=v_import.ata_id AND municipio_id=v_tenant;
    v_base := coalesce(v_import.dados->'_base_ata','{}'::jsonb);
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'tipo','ATA_ALTERADA','campo',field.campo,'base',field.valor_base,
      'atual',field.valor_atual,'proposto',field.valor_proposto
    )),'[]'::jsonb) INTO v_header_conflicts
    FROM (VALUES
      ('numero_contratacao',v_base->>'numero_contratacao',v_ata.numero_contratacao,v_import.dados->>'numero_contratacao'),
      ('data_homologacao',v_base->>'data_homologacao',v_ata.data_homologacao::text,v_import.dados->>'data_homologacao')
    ) AS field(campo,valor_base,valor_atual,valor_proposto)
    WHERE v_base ? field.campo
      AND coalesce(field.valor_base,'')<>coalesce(field.valor_atual,'');
    RETURN v_existing_analysis || jsonb_build_object(
      'ok',coalesce((v_existing_analysis->>'ok')::boolean,false)
        AND jsonb_array_length(v_header_conflicts)=0,
      'conflitos',coalesce(v_existing_analysis->'conflitos','[]'::jsonb)||v_header_conflicts
    );
  END IF;
  v_dados := v_import.dados - '_base_ata';
  BEGIN
    v_supplier_id := nullif(v_dados->>'fornecedor_id','')::integer;
    v_orgao_id := nullif(v_dados->>'orgao_responsavel_id','')::integer;
    v_start_date := nullif(v_dados->>'data_inicio_vigencia','')::date;
    v_end_date := nullif(v_dados->>'data_fim_vigencia','')::date;
    v_homologation_date := nullif(v_dados->>'data_homologacao','')::date;
  EXCEPTION WHEN others THEN
    v_header_cast_invalid := true;
  END;
  IF nullif(btrim(v_dados->>'numero_ata'),'') IS NULL
     OR nullif(btrim(v_dados->>'objeto'),'') IS NULL
     OR v_header_cast_invalid
     OR nullif(v_dados->>'fornecedor_id','') IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.fornecedores f
        WHERE f.id = v_supplier_id
          AND f.municipio_id = v_tenant
     )
     OR nullif(v_dados->>'orgao_responsavel_id','') IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.orgaos o WHERE o.id = v_orgao_id
     )
     OR nullif(v_dados->>'fornecedor_id','') IS NULL
     OR nullif(v_dados->>'orgao_responsavel_id','') IS NULL
     OR nullif(v_dados->>'data_inicio_vigencia','') IS NULL
     OR nullif(v_dados->>'data_fim_vigencia','') IS NULL
     OR (nullif(v_dados->>'data_homologacao','') IS NOT NULL AND v_homologation_date IS NULL)
     OR v_end_date < v_start_date THEN
    v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','DADOS_INVALIDOS','campo','dados','mensagem','Dados principais, fornecedor, órgão ou vigência inválidos.'));
  END IF;
  IF jsonb_typeof(v_import.itens) IS DISTINCT FROM 'array' OR jsonb_array_length(v_import.itens) = 0 THEN
    v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','ITENS_INVALIDOS','campo','itens','mensagem','Inclua ao menos um item.'));
  ELSE
    FOR v_item IN SELECT value FROM jsonb_array_elements(v_import.itens) LOOP
      v_idx := v_idx + 1;
      BEGIN
        v_contracted := nullif(v_item->>'quantidade_contratada','')::numeric;
        v_unit := nullif(v_item->>'valor_unitario','')::numeric;
        v_total := coalesce(nullif(v_item->>'valor_total','')::numeric,v_contracted*v_unit);
        v_opening := nullif(v_item->>'saldo_abertura_quantidade','')::numeric;
        v_executed := nullif(v_item->>'quantidade_executada_legada','')::numeric;
        v_opening_date := nullif(v_item->>'data_saldo_abertura','')::date;
      EXCEPTION WHEN others THEN
        v_contracted := NULL; v_unit := NULL; v_total := NULL;
        v_opening := NULL; v_executed := NULL; v_opening_date := NULL;
      END;
      IF nullif(btrim(v_item->>'item_numero'),'') IS NULL
         OR nullif(btrim(v_item->>'descricao'),'') IS NULL
         OR nullif(btrim(v_item->>'unidade_medida'),'') IS NULL
         OR v_contracted IS NULL OR v_contracted <= 0
         OR v_unit IS NULL OR v_unit < 0 OR v_total IS NULL OR v_total < 0
         OR abs(v_total-v_contracted*v_unit) > greatest(0.01,abs(v_contracted*v_unit)*0.000001)
         OR v_opening IS NULL
         OR v_opening < 0 OR (v_executed IS NOT NULL AND v_executed < 0)
         OR v_opening_date IS NULL THEN
        v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','ITEM_INVALIDO','campo',format('itens[%s]',v_idx),'mensagem','Item, saldo de abertura e data precisam estar preenchidos e válidos; consumo histórico opcional deve ser zero ou maior.'));
      ELSE
        v_tolerance := greatest(0.0001, abs(v_contracted) * 0.000001);
        IF v_opening > v_contracted + v_tolerance THEN
          v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','SALDO_INVALIDO','campo',format('itens[%s].saldo_abertura_quantidade',v_idx),'mensagem','O saldo de abertura não pode exceder a quantidade contratada.'));
        END IF;
      END IF;
    END LOOP;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_import.itens) a(value)
      GROUP BY lower(btrim(a.value->>'item_numero')) HAVING count(*) > 1
    ) THEN
      v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','ITEM_DUPLICADO','campo','itens','mensagem','Há número de item repetido no mesmo staging.'));
    END IF;
  END IF;
  RETURN jsonb_build_object(
    'ok',jsonb_array_length(v_issues)=0,'importacao_id',v_import.id,
    'ata_id',NULL,'status',v_import.status,'conflitos',v_issues,
    'proposta',jsonb_build_object('dados',v_dados,'itens',v_import.itens)
  );
END
$function$;
