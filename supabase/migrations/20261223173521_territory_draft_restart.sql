-- Reinício seguro do rascunho cartográfico (homologação/testes e operação assistida).
-- Descarta SOMENTE um import DRAFT não vigente: lotes e entidades DXF saem por CASCADE.
-- A versão publicada (is_current/status PUBLISHED/ARCHIVED) nunca é tocada por esta RPC.
CREATE OR REPLACE FUNCTION public.census_map_discard_draft(p_draft_import_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private', 'auth'
AS $function$
DECLARE
  v_status text;
  v_is_current boolean;
  v_storage_path text;
  v_file_name text;
  v_lot_count integer := 0;
  v_entity_count integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(app_private.current_user_is_admin(), false) THEN
    RAISE EXCEPTION 'Somente um administrador pode reiniciar o rascunho do mapa.'
      USING ERRCODE = '42501';
  END IF;

  IF p_draft_import_id IS NULL THEN
    RAISE EXCEPTION 'Informe o rascunho cartográfico.' USING ERRCODE = '22023';
  END IF;

  SELECT map_import.status, map_import.is_current, map_import.storage_path, map_import.file_name
    INTO v_status, v_is_current, v_storage_path, v_file_name
  FROM public.census_map_imports AS map_import
  WHERE map_import.id = p_draft_import_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O rascunho cartográfico não foi encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF v_status <> 'DRAFT' OR v_is_current IS TRUE THEN
    RAISE EXCEPTION 'Somente um rascunho não publicado pode ser reiniciado. A versão publicada permanece inalterada.'
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*)::integer INTO v_lot_count
  FROM public.census_map_lots AS lot
  WHERE lot.import_id = p_draft_import_id;

  SELECT count(*)::integer INTO v_entity_count
  FROM public.census_map_dxf_entities AS entity
  WHERE entity.import_id = p_draft_import_id;

  DELETE FROM public.census_map_imports AS map_import
  WHERE map_import.id = p_draft_import_id
    AND map_import.status = 'DRAFT'
    AND map_import.is_current IS NOT TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O rascunho deixou de estar disponível durante o reinício.'
      USING ERRCODE = '23514';
  END IF;

  RETURN jsonb_build_object(
    'operation', 'DISCARD_DRAFT',
    'draft_import_id', p_draft_import_id,
    'file_name', v_file_name,
    'storage_path', v_storage_path,
    'discarded_lots', v_lot_count,
    'discarded_entities', v_entity_count,
    'published_map_untouched', true
  );
END;
$function$;

COMMENT ON FUNCTION public.census_map_discard_draft(uuid)
IS 'Reinicia o rascunho cartográfico: exclui somente o import DRAFT informado (lotes/entidades por CASCADE). Recusa PUBLISHED/ARCHIVED/is_current, preservando a versão operacional publicada.';

REVOKE ALL ON FUNCTION public.census_map_discard_draft(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.census_map_discard_draft(uuid) TO authenticated;
