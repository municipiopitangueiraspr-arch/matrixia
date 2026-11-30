-- Item 1 das pendências: fluxo seguro de documentos da Central.
-- Mantém o contrato legado compras_documentos_modulo e o suporte backend a ADITIVO.

ALTER TABLE public.compras_documentos_modulo
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'DISPONIVEL';

UPDATE public.compras_documentos_modulo
   SET status = 'DISPONIVEL'
 WHERE status IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.compras_documentos_modulo'::regclass
       AND conname = 'compras_documentos_modulo_status_check'
  ) THEN
    ALTER TABLE public.compras_documentos_modulo
      ADD CONSTRAINT compras_documentos_modulo_status_check
      CHECK (status IN ('PENDENTE_UPLOAD', 'DISPONIVEL'));
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS compras_documentos_modulo_storage_path_uidx
  ON public.compras_documentos_modulo (storage_path);

-- O limite de armazenamento precisa coincidir com a validação da RPC e do cliente.
UPDATE storage.buckets
   SET file_size_limit = 26214400
 WHERE id = 'compras-documentos';

-- A RPC usada antes do envio cria apenas metadados pendentes. Os tipos fora de
-- ADITIVO validam a entidade pai e toda a cadeia municipal relacionada.
CREATE OR REPLACE FUNCTION public.compras_registrar_documento(
  p_entidade text,
  p_entidade_id text,
  p_nome_arquivo text,
  p_storage_path text,
  p_mime_type text,
  p_tamanho_bytes bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  tid uuid := app_private.current_municipio_id();
  uid integer := app_private.current_user_id();
  d public.compras_documentos_modulo;
  v_mime text := lower(btrim(coalesce(p_mime_type, '')));
  v_entidade text := upper(btrim(coalesce(p_entidade, '')));
  v_entidade_id text := btrim(coalesce(p_entidade_id, ''));
  v_nome text := btrim(coalesce(p_nome_arquivo, ''));
  v_path_parts text[];
BEGIN
  IF tid IS NULL OR uid IS NULL THEN
    RAISE EXCEPTION 'Tenant ou usuário não identificado' USING errcode = '42501';
  END IF;
  IF v_entidade NOT IN ('ATA','ADITIVO','PEDIDO','ENTREGA','OCORRENCIA','ESTORNO') THEN
    RAISE EXCEPTION 'Entidade inválida' USING errcode = '22023';
  END IF;
  IF v_nome = '' OR length(v_nome) > 255 THEN
    RAISE EXCEPTION 'Nome de arquivo inválido' USING errcode = '22023';
  END IF;
  IF v_mime NOT IN (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg'
  ) THEN
    RAISE EXCEPTION 'Tipo MIME não permitido' USING errcode = '22023';
  END IF;
  IF p_tamanho_bytes IS NULL OR p_tamanho_bytes <= 0 OR p_tamanho_bytes > 26214400 THEN
    RAISE EXCEPTION 'Documento excede o limite de 25 MiB' USING errcode = '22023';
  END IF;

  IF v_entidade = 'ENTREGA' THEN
    IF v_entidade_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Identificador de entrega inválido' USING errcode = '22023';
    END IF;
    v_entidade_id := lower(v_entidade_id);
  ELSIF v_entidade_id !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'Identificador de entidade inválido' USING errcode = '22023';
  END IF;

  IF p_storage_path IS NULL THEN
    RAISE EXCEPTION 'Caminho de documento inválido' USING errcode = '22023';
  END IF;
  v_path_parts := string_to_array(p_storage_path, '/');
  IF array_length(v_path_parts, 1) <> 4
     OR v_path_parts[1] <> tid::text
     OR v_path_parts[2] <> v_entidade
     OR v_path_parts[3] <> v_entidade_id
     OR v_path_parts[4] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-[A-Za-z0-9._-]+$' THEN
    RAISE EXCEPTION 'Caminho de documento inválido' USING errcode = '22023';
  END IF;

  IF v_entidade = 'ATA' AND NOT EXISTS (
    SELECT 1 FROM public.atas a
     WHERE a.id::text = v_entidade_id
       AND a.municipio_id = tid
  ) THEN
    RAISE EXCEPTION 'Ata inexistente ou pertencente a outro município' USING errcode = '22023';
  ELSIF v_entidade = 'PEDIDO' AND NOT EXISTS (
    SELECT 1
      FROM public.pedidos p
      JOIN public.atas a
        ON a.id = p.ata_id
       AND a.municipio_id = p.municipio_id
     WHERE p.id::text = v_entidade_id
       AND p.municipio_id = tid
  ) THEN
    RAISE EXCEPTION 'Pedido inexistente, inconsistente ou pertencente a outro município' USING errcode = '22023';
  ELSIF v_entidade = 'ENTREGA' AND NOT EXISTS (
    SELECT 1
      FROM public.pedidos_entregas e
      JOIN public.pedidos p
        ON p.id = e.pedido_id
       AND p.municipio_id = e.municipio_id
      JOIN public.atas a
        ON a.id = p.ata_id
       AND a.municipio_id = p.municipio_id
     WHERE e.id::text = v_entidade_id
       AND e.municipio_id = tid
  ) THEN
    RAISE EXCEPTION 'Entrega inexistente, inconsistente ou pertencente a outro município' USING errcode = '22023';
  ELSIF v_entidade = 'OCORRENCIA' AND NOT EXISTS (
    SELECT 1
      FROM public.pedidos_ocorrencias o
      JOIN public.pedidos p
        ON p.id = o.pedido_id
       AND p.municipio_id = o.municipio_id
      JOIN public.atas a
        ON a.id = p.ata_id
       AND a.municipio_id = p.municipio_id
      LEFT JOIN public.pedidos_entregas e
        ON e.id = o.entrega_id
       AND e.pedido_id = o.pedido_id
       AND e.municipio_id = o.municipio_id
     WHERE o.id::text = v_entidade_id
       AND o.municipio_id = tid
       AND (o.entrega_id IS NULL OR e.id IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Ocorrência inexistente, inconsistente ou pertencente a outro município' USING errcode = '22023';
  ELSIF v_entidade = 'ESTORNO' AND NOT EXISTS (
    SELECT 1
      FROM public.pedidos_estornos e
      JOIN public.pedidos p
        ON p.id = e.pedido_id
       AND p.municipio_id = e.municipio_id
      JOIN public.atas a
        ON a.id = p.ata_id
       AND a.municipio_id = p.municipio_id
     WHERE e.id::text = v_entidade_id
       AND e.municipio_id = tid
  ) THEN
    RAISE EXCEPTION 'Estorno inexistente, inconsistente ou pertencente a outro município' USING errcode = '22023';
  END IF;
  -- ADITIVO permanece aceito para o módulo futuro; sua validação específica
  -- não faz parte do fluxo da Central nesta mudança.

  INSERT INTO public.compras_documentos_modulo (
    municipio_id, entidade, entidade_id, nome_arquivo, storage_path,
    mime_type, tamanho_bytes, enviado_por, status
  )
  VALUES (
    tid, v_entidade, v_entidade_id, v_nome, p_storage_path,
    v_mime, p_tamanho_bytes, uid, 'PENDENTE_UPLOAD'
  )
  RETURNING * INTO d;

  RETURN to_jsonb(d);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.compras_registrar_documento(text,text,text,text,text,bigint)
  FROM public, anon;
GRANT EXECUTE ON FUNCTION public.compras_registrar_documento(text,text,text,text,text,bigint)
  TO authenticated;

-- Finalização é idempotente para permitir retry seguro quando a resposta de rede
-- se perde depois que o banco já confirmou a transação.
CREATE OR REPLACE FUNCTION public.compras_confirmar_upload_documento(p_documento_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, storage
AS $$
DECLARE
  tid uuid := app_private.current_municipio_id();
  uid integer := app_private.current_user_id();
  d public.compras_documentos_modulo;
  v_size_text text;
  v_mime text;
BEGIN
  IF tid IS NULL OR uid IS NULL THEN
    RAISE EXCEPTION 'Tenant ou usuário não identificado' USING errcode = '42501';
  END IF;
  SELECT * INTO d
    FROM public.compras_documentos_modulo
   WHERE id = p_documento_id
     AND municipio_id = tid
     AND enviado_por = uid
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento pendente não encontrado' USING errcode = '42501';
  END IF;
  IF d.status NOT IN ('PENDENTE_UPLOAD', 'DISPONIVEL') THEN
    RAISE EXCEPTION 'Estado documental inválido' USING errcode = '22023';
  END IF;

  SELECT coalesce(o.metadata->>'size', o.metadata->>'contentLength'),
         lower(coalesce(o.metadata->>'mimetype', o.metadata->>'contentType', ''))
    INTO v_size_text, v_mime
    FROM storage.objects o
   WHERE o.bucket_id = 'compras-documentos'
     AND o.name = d.storage_path;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O arquivo ainda não existe no Storage' USING errcode = '23503';
  END IF;
  IF v_size_text IS NULL OR v_size_text !~ '^[0-9]+$'
     OR v_size_text::bigint <> d.tamanho_bytes THEN
    RAISE EXCEPTION 'O tamanho armazenado não corresponde aos metadados' USING errcode = '22023';
  END IF;
  IF v_mime <> d.mime_type THEN
    RAISE EXCEPTION 'O tipo MIME armazenado não corresponde aos metadados' USING errcode = '22023';
  END IF;

  IF d.status = 'PENDENTE_UPLOAD' THEN
    UPDATE public.compras_documentos_modulo
       SET status = 'DISPONIVEL'
     WHERE id = d.id
     RETURNING * INTO d;
  END IF;
  RETURN to_jsonb(d);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.compras_confirmar_upload_documento(uuid)
  FROM public, anon;
GRANT EXECUTE ON FUNCTION public.compras_confirmar_upload_documento(uuid)
  TO authenticated;

-- Só remove metadados pendentes do próprio usuário e apenas após remover (ou
-- confirmar ausência de) o objeto; falha de limpeza deixa pendência rastreável.
CREATE OR REPLACE FUNCTION public.compras_cancelar_upload_documento(p_documento_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, storage
AS $$
DECLARE
  tid uuid := app_private.current_municipio_id();
  uid integer := app_private.current_user_id();
  d public.compras_documentos_modulo;
BEGIN
  IF tid IS NULL OR uid IS NULL THEN
    RAISE EXCEPTION 'Tenant ou usuário não identificado' USING errcode = '42501';
  END IF;
  SELECT * INTO d
    FROM public.compras_documentos_modulo
   WHERE id = p_documento_id
     AND municipio_id = tid
     AND enviado_por = uid
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento pendente não encontrado' USING errcode = '42501';
  END IF;
  IF d.status <> 'PENDENTE_UPLOAD' THEN
    RAISE EXCEPTION 'Somente uploads pendentes podem ser cancelados' USING errcode = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM storage.objects o
     WHERE o.bucket_id = 'compras-documentos'
       AND o.name = d.storage_path
  ) THEN
    RAISE EXCEPTION 'Remova o objeto do Storage antes de cancelar os metadados' USING errcode = '23514';
  END IF;

  DELETE FROM public.compras_documentos_modulo WHERE id = d.id;
  RETURN jsonb_build_object('id', d.id, 'cancelado', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.compras_cancelar_upload_documento(uuid)
  FROM public, anon;
GRANT EXECUTE ON FUNCTION public.compras_cancelar_upload_documento(uuid)
  TO authenticated;

-- Helper SECURITY DEFINER para que a policy consiga ler metadados pendentes sem
-- expô-los pela policy SELECT da tabela ao restante do cliente autenticado.
CREATE OR REPLACE FUNCTION public.compras_documento_storage_autorizado(
  p_bucket_id text,
  p_storage_path text,
  p_acao text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT CASE
    WHEN p_bucket_id <> 'compras-documentos' OR p_storage_path IS NULL THEN false
    WHEN p_acao = 'SELECT' THEN EXISTS (
      SELECT 1 FROM public.compras_documentos_modulo d
       WHERE d.storage_path = p_storage_path
         AND d.municipio_id = app_private.current_municipio_id()
         AND d.status = 'DISPONIVEL'
    )
    WHEN p_acao = 'INSERT' THEN EXISTS (
      SELECT 1 FROM public.compras_documentos_modulo d
       WHERE d.storage_path = p_storage_path
         AND d.municipio_id = app_private.current_municipio_id()
         AND d.enviado_por = app_private.current_user_id()
         AND d.status = 'PENDENTE_UPLOAD'
    )
    WHEN p_acao = 'DELETE' THEN EXISTS (
      SELECT 1 FROM public.compras_documentos_modulo d
       WHERE d.storage_path = p_storage_path
         AND d.municipio_id = app_private.current_municipio_id()
         AND d.enviado_por = app_private.current_user_id()
         AND d.status = 'PENDENTE_UPLOAD'
    )
    ELSE false
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.compras_documento_storage_autorizado(text,text,text)
  FROM public, anon;
GRANT EXECUTE ON FUNCTION public.compras_documento_storage_autorizado(text,text,text)
  TO authenticated;

-- Pendências não aparecem na leitura direta dos metadados nem são listadas pelo app.
DROP POLICY IF EXISTS compras_documentos_modulo_municipio_select
  ON public.compras_documentos_modulo;
CREATE POLICY compras_documentos_modulo_municipio_select
  ON public.compras_documentos_modulo
  FOR SELECT TO authenticated
  USING (
    municipio_id = app_private.current_municipio_id()
    AND status = 'DISPONIVEL'
  );

-- Abortamos se existir qualquer policy adicional que mencione este bucket ou
-- seja uma policy de compras ainda não inventariada; não removemos regras de
-- outros módulos/buckets por inferência.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage'
       AND tablename = 'objects'
       AND (
         coalesce(qual, '') ILIKE '%compras-documentos%'
         OR coalesce(with_check, '') ILIKE '%compras-documentos%'
         OR policyname LIKE 'compras_%'
       )
       AND policyname NOT IN (
         'compras_documentos_storage_select',
         'compras_documentos_storage_insert',
         'compras_documentos_storage_delete',
         'compras_bucket_select',
         'compras_bucket_insert',
         'compras_bucket_update',
         'compras_bucket_delete',
         'compras_documentos_storage_select',
         'compras_documentos_storage_insert',
         'compras_documentos_storage_delete'
       )
  ) THEN
    RAISE EXCEPTION 'Policy Storage adicional não revisada; migration interrompida por segurança';
  END IF;
END;
$$;

-- Remove policies antigas inventariadas, inclusive as permissivas por prefixo
-- municipal e as policies do esquema documental novo sem estágio de upload.
DROP POLICY IF EXISTS compras_documentos_storage_select ON storage.objects;
DROP POLICY IF EXISTS compras_documentos_storage_insert ON storage.objects;
DROP POLICY IF EXISTS compras_documentos_storage_delete ON storage.objects;
DROP POLICY IF EXISTS compras_bucket_select ON storage.objects;
DROP POLICY IF EXISTS compras_bucket_insert ON storage.objects;
DROP POLICY IF EXISTS compras_bucket_update ON storage.objects;
DROP POLICY IF EXISTS compras_bucket_delete ON storage.objects;

CREATE POLICY compras_documentos_storage_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'compras-documentos'
    AND public.compras_documento_storage_autorizado(bucket_id, name, 'SELECT')
  );

CREATE POLICY compras_documentos_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'compras-documentos'
    AND public.compras_documento_storage_autorizado(bucket_id, name, 'INSERT')
  );

CREATE POLICY compras_documentos_storage_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'compras-documentos'
    AND public.compras_documento_storage_autorizado(bucket_id, name, 'DELETE')
  );

-- Sem policy UPDATE/UPSERT: documentos são imutáveis depois do envio.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage'
       AND tablename = 'objects'
       AND (
         coalesce(qual, '') ILIKE '%compras-documentos%'
         OR coalesce(with_check, '') ILIKE '%compras-documentos%'
         OR policyname LIKE 'compras_%'
       )
       AND policyname NOT IN (
         'compras_documentos_storage_select',
         'compras_documentos_storage_insert',
         'compras_documentos_storage_delete'
       )
  ) THEN
    RAISE EXCEPTION 'Policy Storage não revisada ainda alcança o bucket compras-documentos';
  END IF;
  IF (
    SELECT count(*) FROM pg_policies
     WHERE schemaname = 'storage'
       AND tablename = 'objects'
       AND policyname IN (
         'compras_documentos_storage_select',
         'compras_documentos_storage_insert',
         'compras_documentos_storage_delete'
       )
  ) <> 3 THEN
    RAISE EXCEPTION 'Policies Storage documentais esperadas não foram criadas';
  END IF;
END;
$$;


-- Compensa o caso em que o servidor gravou o pré-registro, mas a resposta da RPC
-- se perdeu antes de o cliente receber o UUID. Só afeta uma linha pendente do
-- próprio usuário e nunca apaga metadados enquanto o objeto existir.
CREATE OR REPLACE FUNCTION public.compras_cancelar_upload_documento_por_caminho(
  p_storage_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, storage
AS $$
DECLARE
  tid uuid := app_private.current_municipio_id();
  uid integer := app_private.current_user_id();
  d public.compras_documentos_modulo;
BEGIN
  IF tid IS NULL OR uid IS NULL OR p_storage_path IS NULL THEN
    RAISE EXCEPTION 'Tenant, usuário ou caminho não identificado' USING errcode = '42501';
  END IF;
  SELECT * INTO d
    FROM public.compras_documentos_modulo
   WHERE storage_path = p_storage_path
     AND municipio_id = tid
     AND enviado_por = uid
     AND status = 'PENDENTE_UPLOAD'
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('cancelado', false);
  END IF;
  IF EXISTS (
    SELECT 1 FROM storage.objects o
     WHERE o.bucket_id = 'compras-documentos'
       AND o.name = d.storage_path
  ) THEN
    RAISE EXCEPTION 'Remova o objeto do Storage antes de cancelar os metadados' USING errcode = '23514';
  END IF;
  DELETE FROM public.compras_documentos_modulo WHERE id = d.id;
  RETURN jsonb_build_object('id', d.id, 'cancelado', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.compras_cancelar_upload_documento_por_caminho(text)
  FROM public, anon;
GRANT EXECUTE ON FUNCTION public.compras_cancelar_upload_documento_por_caminho(text)
  TO authenticated;
