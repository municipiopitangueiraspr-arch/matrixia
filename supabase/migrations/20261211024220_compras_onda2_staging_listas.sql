-- Onda 2: Atas novas em staging e listas de compras com pedidos-filhos.
-- Migration forward-only. Não cria pedidos nem consumos para execução histórica.

ALTER TABLE public.atas
  ADD COLUMN IF NOT EXISTS numero_contratacao text,
  ADD COLUMN IF NOT EXISTS data_homologacao date;

ALTER TABLE public.itens_ata
  ADD COLUMN IF NOT EXISTS descricao_detalhada text,
  ADD COLUMN IF NOT EXISTS especificacao_tecnica text,
  ADD COLUMN IF NOT EXISTS saldo_abertura_quantidade numeric,
  ADD COLUMN IF NOT EXISTS data_saldo_abertura date,
  ADD COLUMN IF NOT EXISTS quantidade_executada_legada numeric;

ALTER TABLE public.compras_atas_importacoes
  ALTER COLUMN documento_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS modo text NOT NULL DEFAULT 'EXISTENTE',
  ADD COLUMN IF NOT EXISTS source_json jsonb,
  ADD COLUMN IF NOT EXISTS source_file_name text;

ALTER TABLE public.compras_documentos_modulo
  DROP CONSTRAINT IF EXISTS compras_documentos_modulo_entidade_check;
ALTER TABLE public.compras_documentos_modulo
  ADD CONSTRAINT compras_documentos_modulo_entidade_check
  CHECK (entidade = ANY (ARRAY['ATA','ADITIVO','PEDIDO','ENTREGA','OCORRENCIA','ESTORNO','IMPORTACAO_ATA']::text[]));

UPDATE public.compras_atas_importacoes
   SET modo = CASE WHEN ata_id IS NULL THEN 'NOVA' ELSE 'EXISTENTE' END
 WHERE modo IS NULL OR modo = 'EXISTENTE';

DO $mode_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.compras_atas_importacoes'::regclass
       AND conname = 'compras_atas_importacoes_modo_check'
  ) THEN
    ALTER TABLE public.compras_atas_importacoes
      ADD CONSTRAINT compras_atas_importacoes_modo_check
      CHECK (modo IN ('NOVA','JSON','MANUAL','EXISTENTE'));
  END IF;
END
$mode_check$;

DROP TRIGGER IF EXISTS compras_atas_importacoes_auditoria_canonica_update
  ON public.compras_atas_importacoes;
CREATE TRIGGER compras_atas_importacoes_auditoria_canonica_update
AFTER UPDATE OF municipio_id, documento_id, ata_id, modo, dados, itens, pendencias,
                source_json, source_file_name, criado_por
ON public.compras_atas_importacoes
FOR EACH ROW
WHEN (
  OLD.municipio_id IS DISTINCT FROM NEW.municipio_id
  OR OLD.documento_id IS DISTINCT FROM NEW.documento_id
  OR OLD.ata_id IS DISTINCT FROM NEW.ata_id
  OR OLD.modo IS DISTINCT FROM NEW.modo
  OR OLD.dados IS DISTINCT FROM NEW.dados
  OR OLD.itens IS DISTINCT FROM NEW.itens
  OR OLD.pendencias IS DISTINCT FROM NEW.pendencias
  OR OLD.source_json IS DISTINCT FROM NEW.source_json
  OR OLD.source_file_name IS DISTINCT FROM NEW.source_file_name
  OR OLD.criado_por IS DISTINCT FROM NEW.criado_por
)
EXECUTE FUNCTION app_private.registrar_auditoria_canonica();

-- Cria apenas um rascunho de Ata nova. A tabela oficial permanece intocada.
CREATE OR REPLACE FUNCTION public.compras_criar_rascunho_nova_ata(
  p_modo text,
  p_dados jsonb,
  p_itens jsonb,
  p_pendencias jsonb,
  p_source_json jsonb DEFAULT NULL,
  p_source_file_name text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_id uuid;
  v_item jsonb;
BEGIN
  IF v_municipio IS NULL OR v_usuario IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_municipio, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para criar staging de Ata' USING ERRCODE = '42501';
  END IF;
  IF upper(coalesce(p_modo,'')) NOT IN ('JSON','MANUAL') THEN
    RAISE EXCEPTION 'Modo de staging inválido' USING ERRCODE = '22023';
  END IF;
  IF upper(p_modo) = 'JSON' AND (p_source_json IS NULL OR jsonb_typeof(p_source_json) <> 'object') THEN
    RAISE EXCEPTION 'Importação JSON precisa preservar o objeto original' USING ERRCODE = '22023';
  END IF;
  IF nullif(btrim(p_dados->>'numero_ata'),'') IS NULL
     OR nullif(btrim(p_dados->>'objeto'),'') IS NULL
     OR nullif(p_dados->>'fornecedor_id','') IS NULL
     OR nullif(p_dados->>'orgao_responsavel_id','') IS NULL
     OR nullif(p_dados->>'data_inicio_vigencia','') IS NULL
     OR nullif(p_dados->>'data_fim_vigencia','') IS NULL THEN
    RAISE EXCEPTION 'Dados principais, fornecedor, órgão e vigência são obrigatórios' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'O staging precisa ter ao menos um item' USING ERRCODE = '22023';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
    IF nullif(btrim(v_item->>'item_numero'),'') IS NULL
       OR nullif(btrim(v_item->>'descricao'),'') IS NULL
       OR nullif(btrim(v_item->>'unidade_medida'),'') IS NULL
       OR coalesce(nullif(v_item->>'quantidade_contratada','')::numeric,0) <= 0
       OR coalesce(nullif(v_item->>'valor_unitario','')::numeric,-1) < 0 THEN
      RAISE EXCEPTION 'Item inválido no staging' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  INSERT INTO public.compras_atas_importacoes(
    municipio_id, documento_id, ata_id, modo, status, dados, itens,
    pendencias, source_json, source_file_name, criado_por
  ) VALUES (
    v_municipio, NULL, NULL, upper(p_modo), 'EM_REVISAO',
    coalesce(p_dados,'{}'::jsonb), coalesce(p_itens,'[]'::jsonb),
    coalesce(p_pendencias,'[]'::jsonb), p_source_json,
    nullif(btrim(p_source_file_name),''), v_usuario
  ) RETURNING id INTO v_id;
  RETURN v_id;
END
$function$;
REVOKE ALL ON FUNCTION public.compras_criar_rascunho_nova_ata(text,jsonb,jsonb,jsonb,jsonb,text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.compras_criar_rascunho_nova_ata_idempotente(
  p_request_id uuid,
  p_modo text,
  p_dados jsonb,
  p_itens jsonb,
  p_pendencias jsonb,
  p_source_json jsonb,
  p_source_file_name text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_cache jsonb;
  v_result uuid;
  v_payload jsonb := jsonb_build_object(
    'modo',p_modo,'dados',p_dados,'itens',p_itens,'pendencias',p_pendencias,
    'source_json',p_source_json,'source_file_name',p_source_file_name
  );
BEGIN
  IF p_request_id IS NULL OR v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_municipio, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para criar staging de Ata' USING ERRCODE = '42501';
  END IF;
  -- Reutiliza a operação existente no ledger privado; o payload distingue esta ação
  -- da criação de staging de Ata existente.
  v_cache := app_private.compras_idempotencia_claim(
    'compras_criar_rascunho_ata_importacao', p_request_id, v_payload
  );
  IF v_cache IS NOT NULL THEN RETURN (v_cache #>> '{}')::uuid; END IF;
  v_result := public.compras_criar_rascunho_nova_ata(
    p_modo,p_dados,p_itens,p_pendencias,p_source_json,p_source_file_name
  );
  PERFORM app_private.compras_idempotencia_finish(
    'compras_criar_rascunho_ata_importacao',p_request_id,to_jsonb(v_result)
  );
  RETURN v_result;
END
$function$;
REVOKE ALL ON FUNCTION public.compras_criar_rascunho_nova_ata_idempotente(uuid,text,jsonb,jsonb,jsonb,jsonb,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_criar_rascunho_nova_ata_idempotente(uuid,text,jsonb,jsonb,jsonb,jsonb,text)
  TO authenticated;

-- Registro de JSON usa o UUID da staging como entidade; o bucket continua privado.
CREATE OR REPLACE FUNCTION public.compras_registrar_documento_importacao(
  p_entidade_id text,
  p_nome_arquivo text,
  p_storage_path text,
  p_mime_type text,
  p_tamanho_bytes bigint
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_user integer := app_private.current_user_id();
  v_importacao uuid;
  v_documento public.compras_documentos_modulo;
  v_parts text[];
BEGIN
  IF v_tenant IS NULL OR v_user IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_tenant, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para anexar JSON à importação' USING ERRCODE = '42501';
  END IF;
  IF p_entidade_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Identificador de staging inválido' USING ERRCODE = '22023';
  END IF;
  v_importacao := lower(p_entidade_id)::uuid;
  IF NOT EXISTS (
    SELECT 1 FROM public.compras_atas_importacoes i
     WHERE i.id = v_importacao AND i.municipio_id = v_tenant
       AND i.status IN ('RASCUNHO','EM_REVISAO','VALIDADO')
  ) THEN
    RAISE EXCEPTION 'Staging inexistente, encerrado ou de outro município' USING ERRCODE = '22023';
  END IF;
  IF lower(coalesce(p_mime_type,'')) <> 'application/json'
     OR p_nome_arquivo IS NULL OR length(btrim(p_nome_arquivo)) NOT BETWEEN 1 AND 255
     OR p_tamanho_bytes IS NULL OR p_tamanho_bytes <= 0 OR p_tamanho_bytes > 26214400 THEN
    RAISE EXCEPTION 'JSON inválido ou fora do limite de 25 MiB' USING ERRCODE = '22023';
  END IF;
  v_parts := string_to_array(coalesce(p_storage_path,''),'/');
  IF array_length(v_parts,1) <> 4
     OR v_parts[1] <> v_tenant::text OR v_parts[2] <> 'IMPORTACAO_ATA'
     OR v_parts[3] <> v_importacao::text
     OR v_parts[4] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-[A-Za-z0-9._-]+$' THEN
    RAISE EXCEPTION 'Caminho documental incompatível com o staging' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.compras_documentos_modulo(
    municipio_id,entidade,entidade_id,nome_arquivo,storage_path,mime_type,
    tamanho_bytes,enviado_por,status
  ) VALUES (
    v_tenant,'IMPORTACAO_ATA',v_importacao::text,btrim(p_nome_arquivo),
    p_storage_path,'application/json',p_tamanho_bytes,v_user,'PENDENTE_UPLOAD'
  ) RETURNING * INTO v_documento;
  RETURN to_jsonb(v_documento);
END
$function$;
REVOKE ALL ON FUNCTION public.compras_registrar_documento_importacao(text,text,text,text,bigint)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_registrar_documento_importacao(text,text,text,text,bigint)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.compras_vincular_documento_importacao(
  p_importacao_id uuid,
  p_documento_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_row public.compras_atas_importacoes;
BEGIN
  IF v_tenant IS NULL OR NOT coalesce(app_private.has_municipio_role(v_tenant, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para vincular documento' USING ERRCODE = '42501';
  END IF;
  UPDATE public.compras_atas_importacoes i
     SET documento_id = p_documento_id, updated_at = now()
   WHERE i.id = p_importacao_id AND i.municipio_id = v_tenant
     AND i.status IN ('RASCUNHO','EM_REVISAO','VALIDADO')
     AND EXISTS (
       SELECT 1 FROM public.compras_documentos_modulo d
        WHERE d.id = p_documento_id AND d.municipio_id = v_tenant
          AND d.entidade = 'IMPORTACAO_ATA'
          AND d.entidade_id = p_importacao_id::text
          AND d.status = 'DISPONIVEL'
     )
   RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Documento indisponível ou incompatível com a identidade de staging' USING ERRCODE = '22023';
  END IF;
  RETURN to_jsonb(v_row);
END
$function$;
REVOKE ALL ON FUNCTION public.compras_vincular_documento_importacao(uuid,uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_vincular_documento_importacao(uuid,uuid)
  TO authenticated;

-- Mantém o bucket/policies existentes e acrescenta somente o MIME JSON.
UPDATE storage.buckets
   SET allowed_mime_types = CASE
     WHEN allowed_mime_types IS NULL THEN NULL
     ELSE ARRAY(SELECT DISTINCT unnest(allowed_mime_types || ARRAY['application/json']::text[]))
   END
 WHERE id = 'compras-documentos';

-- Nova Ata usa a mesma confirmação/análise e a mesma RPC já existente para gerar
-- o registro oficial e seus itens, dentro da transação desta publicação.
ALTER FUNCTION public.compras_analisar_publicacao_ata_importacao(uuid)
  RENAME TO compras_analisar_publicacao_ata_importacao_existente;
ALTER FUNCTION public.compras_publicar_ata_importacao(uuid,boolean,jsonb)
  RENAME TO compras_publicar_ata_importacao_existente;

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
         OR v_opening IS NULL OR v_executed IS NULL
         OR v_opening < 0 OR v_executed < 0
         OR v_opening_date IS NULL THEN
        v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','ITEM_INVALIDO','campo',format('itens[%s]',v_idx),'mensagem','Item, saldo de abertura, execução legada e data precisam estar preenchidos e válidos.'));
      ELSE
        v_tolerance := greatest(0.0001, abs(v_contracted) * 0.000001);
        IF v_opening > v_contracted + v_tolerance OR abs(v_contracted - v_opening - v_executed) > v_tolerance THEN
          v_issues := v_issues || jsonb_build_array(jsonb_build_object('tipo','SALDO_INCONSISTENTE','campo',format('itens[%s]',v_idx),'mensagem','Quantidade contratada deve ser igual ao saldo de abertura mais a execução legada agregada.'));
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

CREATE OR REPLACE FUNCTION public.compras_publicar_ata_importacao(
  p_importacao_id uuid,
  p_confirmar boolean,
  p_conflitos_confirmados jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_user integer := app_private.current_user_id();
  v_import public.compras_atas_importacoes;
  v_analysis jsonb;
  v_issues jsonb;
  v_dados jsonb;
  v_items jsonb;
  v_created jsonb;
  v_ata_id integer;
  v_item jsonb;
  v_updated integer := 0;
BEGIN
  IF NOT coalesce(p_confirmar,false) THEN RAISE EXCEPTION 'Confirmação explícita obrigatória para publicar' USING ERRCODE = '22023'; END IF;
  IF v_tenant IS NULL OR v_user IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_tenant, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para publicar importação' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_import FROM public.compras_atas_importacoes
   WHERE id = p_importacao_id AND municipio_id = v_tenant FOR UPDATE;
  IF v_import.id IS NULL OR v_import.status <> 'VALIDADO' THEN
    RAISE EXCEPTION 'Staging não encontrado ou não validado' USING ERRCODE = '22023';
  END IF;
  IF v_import.ata_id IS NOT NULL THEN
    v_created := public.compras_publicar_ata_importacao_existente(
      p_importacao_id,p_confirmar,p_conflitos_confirmados
    );
    v_dados := v_import.dados - '_base_ata';
    UPDATE public.atas SET
      numero_contratacao=nullif(v_dados->>'numero_contratacao',''),
      data_homologacao=nullif(v_dados->>'data_homologacao','')::date,
      updated_at=now()
    WHERE id=v_import.ata_id AND municipio_id=v_tenant;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ata não encontrada após revisão' USING ERRCODE = 'P0002'; END IF;
    INSERT INTO public.atas_historico(
      municipio_id,ata_id,usuario_id,campo_alterado,valor_antigo,valor_novo,created_at
    ) VALUES (
      v_tenant,v_import.ata_id,v_user,'CAMPOS_CONTRATACAO_HOMOLOGACAO',
      jsonb_build_object('numero_contratacao',v_import.dados->'_base_ata'->>'numero_contratacao',
        'data_homologacao',v_import.dados->'_base_ata'->>'data_homologacao')::text,
      jsonb_build_object('numero_contratacao',v_dados->>'numero_contratacao',
        'data_homologacao',v_dados->>'data_homologacao','importacao_id',v_import.id)::text,now()
    );
    RETURN v_created || jsonb_build_object(
      'numero_contratacao',v_dados->>'numero_contratacao',
      'data_homologacao',v_dados->>'data_homologacao'
    );
  END IF;
  v_analysis := public.compras_analisar_publicacao_ata_importacao(p_importacao_id);
  v_issues := coalesce(v_analysis->'conflitos','[]'::jsonb);
  IF jsonb_array_length(v_issues) > 0 THEN
    RAISE EXCEPTION 'A revisão possui pendências; resolva-as antes de publicar' USING ERRCODE = '22023', DETAIL = v_issues::text;
  END IF;
  IF NOT coalesce((v_analysis->>'ok')::boolean,false) THEN
    RAISE EXCEPTION 'O staging não está pronto para publicação' USING ERRCODE = '22023';
  END IF;
  v_dados := v_import.dados - '_base_ata';
  v_items := v_import.itens;
  v_created := public.compras_criar_ata_com_itens(v_dados,v_items);
  v_ata_id := (v_created->>'id')::integer;
  UPDATE public.atas SET
    numero_contratacao = nullif(v_dados->>'numero_contratacao',''),
    data_homologacao = nullif(v_dados->>'data_homologacao','')::date,
    updated_at = now()
  WHERE id = v_ata_id AND municipio_id = v_tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ata criada não encontrada no município corrente' USING ERRCODE = 'P0002'; END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) LOOP
    UPDATE public.itens_ata SET
      descricao_detalhada = nullif(v_item->>'descricao_detalhada',''),
      especificacao_tecnica = nullif(v_item->>'especificacao_tecnica',''),
      saldo_abertura_quantidade = (v_item->>'saldo_abertura_quantidade')::numeric,
      data_saldo_abertura = (v_item->>'data_saldo_abertura')::date,
      quantidade_executada_legada = (v_item->>'quantidade_executada_legada')::numeric,
      saldo_quantidade = (v_item->>'saldo_abertura_quantidade')::numeric,
      saldo_valor = (v_item->>'saldo_abertura_quantidade')::numeric * (v_item->>'valor_unitario')::numeric,
      updated_at = now()
    WHERE ata_id = v_ata_id AND municipio_id = v_tenant
      AND item_numero = btrim(v_item->>'item_numero');
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> 1 THEN RAISE EXCEPTION 'Não foi possível vincular item recém-criado ao snapshot de abertura' USING ERRCODE = '40001'; END IF;
  END LOOP;
  UPDATE public.compras_atas_importacoes
     SET ata_id = v_ata_id, status = 'PUBLICADO', revisado_por = v_user,
         revisado_em = now(), updated_at = now()
   WHERE id = v_import.id AND municipio_id = v_tenant;
  INSERT INTO public.atas_historico(municipio_id,ata_id,usuario_id,campo_alterado,valor_antigo,valor_novo,created_at)
  VALUES (v_tenant,v_ata_id,v_user,'PUBLICACAO_IMPORTACAO_NOVA',NULL,
    jsonb_build_object('importacao_id',v_import.id,'modo',v_import.modo,
      'source_json_preservado',v_import.source_json IS NOT NULL,
      'numero_contratacao',v_dados->>'numero_contratacao',
      'data_homologacao',v_dados->>'data_homologacao')::text,now());
  RETURN jsonb_build_object('ok',true,'importacao_id',v_import.id,'ata_id',v_ata_id,
    'itens_criados',jsonb_array_length(v_items),'transacional',true);
END
$function$;

REVOKE ALL ON FUNCTION public.compras_analisar_publicacao_ata_importacao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_analisar_publicacao_ata_importacao(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.compras_publicar_ata_importacao(uuid,boolean,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.compras_analisar_publicacao_ata_importacao_existente(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.compras_publicar_ata_importacao_existente(uuid,boolean,jsonb) FROM PUBLIC, anon, authenticated;

-- A edição administrativa existente conserva suas regras e ganha persistência dos
-- campos introduzidos na Onda 2, sem acesso direto ao helper legado.
ALTER FUNCTION public.compras_atualizar_ata_com_itens(integer,jsonb,jsonb)
  RENAME TO compras_atualizar_ata_com_itens_legado;
CREATE OR REPLACE FUNCTION public.compras_atualizar_ata_com_itens(
  p_ata_id integer,p_ata jsonb,p_itens jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_result jsonb;
BEGIN
  v_result := public.compras_atualizar_ata_com_itens_legado(p_ata_id,p_ata,p_itens);
  UPDATE public.atas SET
    numero_contratacao=nullif(p_ata->>'numero_contratacao',''),
    data_homologacao=nullif(p_ata->>'data_homologacao','')::date,
    updated_at=now()
  WHERE id=p_ata_id AND municipio_id=v_tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ata não encontrada após edição' USING ERRCODE = 'P0002'; END IF;
  RETURN v_result || jsonb_build_object(
    'numero_contratacao',nullif(p_ata->>'numero_contratacao',''),
    'data_homologacao',nullif(p_ata->>'data_homologacao','')
  );
END
$function$;
REVOKE ALL ON FUNCTION public.compras_atualizar_ata_com_itens_legado(integer,jsonb,jsonb)
  FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.compras_atualizar_ata_com_itens(integer,jsonb,jsonb)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.compras_atualizar_ata_com_itens(integer,jsonb,jsonb)
  TO authenticated;

-- Cabeçalho persistente da lista e relação explícita com os pedidos-filhos.
CREATE TABLE IF NOT EXISTS public.compras_listas_compra (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
  numero_lista text NOT NULL,
  request_user_id integer NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL,
  payload_sha256 text NOT NULL,
  orgao_solicitante_id integer NOT NULL,
  unidade_id uuid NOT NULL,
  unidade_organizacional_id uuid NOT NULL,
  local_entrega text,
  data_prevista_entrega date,
  resultado jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(municipio_id,request_user_id,request_id)
);
CREATE TABLE IF NOT EXISTS public.compras_lista_pedidos (
  lista_id uuid NOT NULL REFERENCES public.compras_listas_compra(id) ON DELETE RESTRICT,
  municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
  pedido_id integer NOT NULL REFERENCES public.pedidos(id) ON DELETE RESTRICT,
  ata_id integer NOT NULL REFERENCES public.atas(id) ON DELETE RESTRICT,
  numero_pedido text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(lista_id,pedido_id),
  UNIQUE(municipio_id,pedido_id)
);
CREATE INDEX IF NOT EXISTS compras_listas_compra_tenant_recent_idx
  ON public.compras_listas_compra(municipio_id,created_at DESC);
ALTER TABLE public.compras_listas_compra ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compras_lista_pedidos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS compras_listas_compra_read ON public.compras_listas_compra;
CREATE POLICY compras_listas_compra_read ON public.compras_listas_compra
  FOR SELECT TO authenticated USING (app_private.has_municipio_access(municipio_id));
DROP POLICY IF EXISTS compras_lista_pedidos_read ON public.compras_lista_pedidos;
CREATE POLICY compras_lista_pedidos_read ON public.compras_lista_pedidos
  FOR SELECT TO authenticated USING (app_private.has_municipio_access(municipio_id));
REVOKE ALL ON public.compras_listas_compra, public.compras_lista_pedidos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.compras_listas_compra, public.compras_lista_pedidos TO authenticated;

CREATE OR REPLACE FUNCTION public.compras_finalizar_lista_compra_idempotente(
  p_request_id uuid,
  p_numero_lista text,
  p_orgao_solicitante_id integer,
  p_unidade_id uuid,
  p_unidade_organizacional_id uuid,
  p_local_entrega text,
  p_data_prevista_entrega date,
  p_pedidos jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, extensions
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_user integer := app_private.current_user_id();
  v_hash text;
  v_lista public.compras_listas_compra;
  v_pedido jsonb;
  v_created jsonb;
  v_item_snapshot jsonb;
  v_children jsonb := '[]'::jsonb;
  v_result jsonb;
  v_count integer := 0;
BEGIN
  IF v_tenant IS NULL OR v_user IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Usuário, município e request_id são obrigatórios' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_numero_lista),'') IS NULL
     OR p_orgao_solicitante_id IS NULL OR p_unidade_id IS NULL
     OR p_unidade_organizacional_id IS NULL
     OR jsonb_typeof(p_pedidos) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_pedidos)=0 THEN
    RAISE EXCEPTION 'Lista precisa de número, órgão, unidade e pedidos-filhos' USING ERRCODE = '22023';
  END IF;
  v_hash := encode(extensions.digest(convert_to(jsonb_build_object(
    'numero_lista',btrim(p_numero_lista),'orgao',p_orgao_solicitante_id,
    'unidade',p_unidade_id,'unidade_org',p_unidade_organizacional_id,
    'local',p_local_entrega,'data',p_data_prevista_entrega,'pedidos',p_pedidos
  )::text,'UTF8'),'sha256'),'hex');
  INSERT INTO public.compras_listas_compra(
    municipio_id,numero_lista,request_user_id,request_id,payload_sha256,
    orgao_solicitante_id,unidade_id,unidade_organizacional_id,local_entrega,
    data_prevista_entrega
  ) VALUES (
    v_tenant,btrim(p_numero_lista),v_user,p_request_id,v_hash,
    p_orgao_solicitante_id,p_unidade_id,p_unidade_organizacional_id,
    nullif(btrim(p_local_entrega),''),p_data_prevista_entrega
  ) ON CONFLICT(municipio_id,request_user_id,request_id) DO NOTHING;
  SELECT * INTO v_lista FROM public.compras_listas_compra
   WHERE municipio_id=v_tenant AND request_user_id=v_user AND request_id=p_request_id
   FOR UPDATE;
  IF v_lista.payload_sha256 IS DISTINCT FROM v_hash THEN
    RAISE EXCEPTION 'request_id já foi usado com outro conteúdo' USING ERRCODE = '22023';
  END IF;
  IF v_lista.resultado IS NOT NULL THEN RETURN v_lista.resultado; END IF;

  FOR v_pedido IN SELECT value FROM jsonb_array_elements(p_pedidos) LOOP
    IF jsonb_typeof(v_pedido->'itens') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_pedido->'itens')=0
       OR nullif(v_pedido->>'ata_id','') IS NULL THEN
      RAISE EXCEPTION 'Cada pedido-filho precisa de Ata e ao menos um item' USING ERRCODE = '22023';
    END IF;
    v_created := public.compras_criar_pedido_rascunho_com_itens(
      nullif(v_pedido->>'numero_pedido',''),
      (v_pedido->>'ata_id')::integer,p_orgao_solicitante_id,
      nullif(v_pedido->>'fornecedor_id','')::integer,
      coalesce(nullif(v_pedido->>'data_solicitacao','')::date,current_date),
      p_unidade_id,p_unidade_organizacional_id,v_pedido->'itens',
      NULL,'Lista de compras '||btrim(p_numero_lista),NULL,
      coalesce(nullif(v_pedido->>'local_entrega',''),nullif(btrim(p_local_entrega),''))
    );
    IF p_data_prevista_entrega IS NOT NULL THEN
      PERFORM public.compras_atualizar_data_prevista_entrega((v_created->>'id')::integer,p_data_prevista_entrega);
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'itemAtaId',ia.id,'ataId',ia.ata_id,
      'quantidade',(requested.value->>'quantidade')::numeric,
      'descricao',ia.descricao,'itemNumero',ia.item_numero,
      'unidade',ia.unidade_medida,'valorUnitario',ia.valor_unitario,
      'fornecedor',coalesce(nullif(btrim(f.nome_fantasia),''),f.razao_social,'Fornecedor não informado'),
      'numeroAta',a.numero_ata
    ) ORDER BY ia.item_numero),'[]'::jsonb)
      INTO v_item_snapshot
      FROM jsonb_array_elements(v_pedido->'itens') requested(value)
      JOIN public.itens_ata ia
        ON ia.id=(requested.value->>'item_ata_id')::integer
       AND ia.ata_id=(v_pedido->>'ata_id')::integer
       AND ia.municipio_id=v_tenant
      JOIN public.atas a ON a.id=ia.ata_id AND a.municipio_id=ia.municipio_id
      LEFT JOIN public.fornecedores f
        ON f.id=nullif(v_pedido->>'fornecedor_id','')::integer
       AND f.municipio_id=v_tenant;
    IF jsonb_array_length(coalesce(v_item_snapshot,'[]'::jsonb))
       <> jsonb_array_length(v_pedido->'itens') THEN
      RAISE EXCEPTION 'Snapshot do pedido-filho incompleto; a lista não será gravada' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.compras_lista_pedidos(lista_id,municipio_id,pedido_id,ata_id,numero_pedido)
    VALUES(v_lista.id,v_tenant,(v_created->>'id')::integer,
      (v_pedido->>'ata_id')::integer,v_created->>'numero_pedido');
    v_children := v_children || jsonb_build_array(jsonb_build_object(
      'id',(v_created->>'id')::integer,
      'numero_pedido',v_created->>'numero_pedido',
      'ata_id',(v_pedido->>'ata_id')::integer,
      'itens',v_created->'itens','valor_total',v_created->'valor_total',
      'itensPedidoSnapshot',v_item_snapshot
    ));
    v_count := v_count+1;
  END LOOP;
  v_result := jsonb_build_object('ok',true,'lista_id',v_lista.id,
    'numero_lista',v_lista.numero_lista,
    'orgaoNome',(SELECT o.nome FROM public.orgaos o WHERE o.id=p_orgao_solicitante_id),
    'unidadeNome',(SELECT u.nome FROM public.unidades_organizacionais u WHERE u.id=p_unidade_organizacional_id AND u.municipio_id=v_tenant),
    'pedidos',v_children,
    'pedidos_criados',v_count,'transacional',true);
  UPDATE public.compras_listas_compra SET resultado=v_result WHERE id=v_lista.id;
  RETURN v_result;
END
$function$;
REVOKE ALL ON FUNCTION public.compras_finalizar_lista_compra_idempotente(uuid,text,integer,uuid,uuid,text,date,jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_finalizar_lista_compra_idempotente(uuid,text,integer,uuid,uuid,text,date,jsonb)
  TO authenticated;

DO $assert_onda2$
BEGIN
  IF to_regprocedure('public.compras_criar_rascunho_nova_ata_idempotente(uuid,text,jsonb,jsonb,jsonb,jsonb,text)') IS NULL
     OR to_regprocedure('public.compras_finalizar_lista_compra_idempotente(uuid,text,integer,uuid,uuid,text,date,jsonb)') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger t
        WHERE t.tgrelid='public.compras_atas_importacoes'::regclass
          AND t.tgname='compras_atas_importacoes_auditoria_canonica_update'
          AND NOT t.tgisinternal AND t.tgenabled<>'D'
     ) THEN
    RAISE EXCEPTION 'Contratos de staging/lista ou trilha de auditoria Onda 2 ausentes';
  END IF;
END
$assert_onda2$;
