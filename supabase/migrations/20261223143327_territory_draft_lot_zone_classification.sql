-- Aplicada no projeto Supabase qgkjnzcqjhhqdgxmvtew sob o ID remoto 20261223143327.
-- A cadeia de vínculo permanece lot.zone_id → census_zones.id → census_zones.microarea_id → health_microareas.id.
-- A classificação altera somente lotes de DRAFT; geometrias e versões publicadas ficam intocadas.
CREATE OR REPLACE FUNCTION public.census_map_save_draft_lot_zone_assignment(
  p_draft_import_id uuid,
  p_lot_ids uuid[],
  p_zone_id uuid DEFAULT NULL,
  p_new_zone_name text DEFAULT NULL,
  p_new_zone_color text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private', 'auth'
AS $function$
DECLARE
  v_status text;
  v_is_current boolean;
  v_requested_count integer;
  v_locked_count integer;
  v_valid_count integer;
  v_updated_count integer;
  v_zone_id uuid := p_zone_id;
  v_zone_name text;
  v_zone_color text;
  v_new_zone_name text;
  v_operation text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(app_private.current_user_is_admin(), false) THEN
    RAISE EXCEPTION 'Somente um administrador pode classificar lotes no rascunho.'
      USING ERRCODE = '42501';
  END IF;

  IF p_draft_import_id IS NULL THEN
    RAISE EXCEPTION 'Informe o rascunho cartográfico.' USING ERRCODE = '22023';
  END IF;

  SELECT map_import.status, map_import.is_current
    INTO v_status, v_is_current
  FROM public.census_map_imports AS map_import
  WHERE map_import.id = p_draft_import_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O rascunho cartográfico não foi encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF v_status <> 'DRAFT' OR v_is_current IS TRUE THEN
    RAISE EXCEPTION 'Somente um rascunho não publicado pode receber classificação de lotes.'
      USING ERRCODE = '23514';
  END IF;
  IF p_lot_ids IS NULL OR cardinality(p_lot_ids) = 0 THEN
    RAISE EXCEPTION 'Selecione ao menos um lote válido do rascunho.' USING ERRCODE = '22023';
  END IF;
  IF array_position(p_lot_ids, NULL::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'A seleção contém identificador de lote inválido.' USING ERRCODE = '22023';
  END IF;

  SELECT count(DISTINCT requested.lot_id)::integer
    INTO v_requested_count
  FROM unnest(p_lot_ids) AS requested(lot_id);
  IF v_requested_count <> cardinality(p_lot_ids) THEN
    RAISE EXCEPTION 'A seleção contém lotes repetidos.' USING ERRCODE = '22023';
  END IF;

  IF p_zone_id IS NOT NULL THEN
    IF p_new_zone_name IS NOT NULL OR p_new_zone_color IS NOT NULL THEN
      RAISE EXCEPTION 'Escolha uma zona existente ou crie uma zona, sem combinar as duas opções.'
        USING ERRCODE = '22023';
    END IF;
    v_operation := 'ASSIGN';
    SELECT zone.id, zone.name, zone.color
      INTO v_zone_id, v_zone_name, v_zone_color
    FROM public.census_zones AS zone
    WHERE zone.id = p_zone_id AND zone.active IS TRUE
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A zona selecionada não existe ou está inativa.' USING ERRCODE = '23503';
    END IF;
  ELSIF p_new_zone_name IS NOT NULL OR p_new_zone_color IS NOT NULL THEN
    IF p_new_zone_name IS NULL OR p_new_zone_color IS NULL THEN
      RAISE EXCEPTION 'Informe nome e cor para criar uma zona.' USING ERRCODE = '22023';
    END IF;
    v_new_zone_name := btrim(p_new_zone_name);
    IF v_new_zone_name = '' OR char_length(v_new_zone_name) > 80 THEN
      RAISE EXCEPTION 'O nome da zona deve conter de 1 a 80 caracteres.' USING ERRCODE = '22023';
    END IF;
    IF p_new_zone_color !~* '^#[0-9a-f]{6}$' THEN
      RAISE EXCEPTION 'A cor da zona deve estar no formato hexadecimal #RRGGBB.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.census_zones (name, color, active, microarea_id)
    VALUES (v_new_zone_name, lower(p_new_zone_color), TRUE, NULL)
    RETURNING id, name, color INTO v_zone_id, v_zone_name, v_zone_color;
    v_operation := 'CREATE_AND_ASSIGN';
  ELSE
    v_operation := 'CLEAR';
    v_zone_id := NULL;
  END IF;

  PERFORM 1
  FROM public.census_map_lots AS lot
  WHERE lot.id = ANY (p_lot_ids)
    AND lot.import_id = p_draft_import_id
  FOR UPDATE;
  GET DIAGNOSTICS v_locked_count = ROW_COUNT;
  IF v_locked_count <> v_requested_count THEN
    RAISE EXCEPTION 'Todos os lotes selecionados precisam pertencer ao mesmo rascunho.'
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*)::integer
    INTO v_valid_count
  FROM public.census_map_lots AS lot
  WHERE lot.id = ANY (p_lot_ids)
    AND lot.import_id = p_draft_import_id
    AND lot.is_valid IS TRUE;
  IF v_valid_count <> v_requested_count THEN
    RAISE EXCEPTION 'Somente lotes com geometria válida podem receber classificação.'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.census_map_lots AS lot
     SET zone_id = v_zone_id,
         zone_number = NULL,
         updated_at = now()
   WHERE lot.id = ANY (p_lot_ids)
     AND lot.import_id = p_draft_import_id
     AND lot.is_valid IS TRUE;
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  IF v_updated_count <> v_requested_count THEN
    RAISE EXCEPTION 'A classificação não foi aplicada integralmente; nenhuma alteração foi confirmada.'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.census_map_imports AS map_import
     SET division_saved_at = now(),
         updated_at = now()
   WHERE map_import.id = p_draft_import_id
     AND map_import.status = 'DRAFT'
     AND map_import.is_current IS NOT TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O rascunho deixou de estar disponível durante a classificação.'
      USING ERRCODE = '23514';
  END IF;

  RETURN jsonb_build_object(
    'operation', v_operation,
    'draft_import_id', p_draft_import_id,
    'lot_count', v_updated_count,
    'zone_id', v_zone_id,
    'zone_name', v_zone_name,
    'zone_color', v_zone_color
  );
END;
$function$;

COMMENT ON FUNCTION public.census_map_save_draft_lot_zone_assignment(uuid, uuid[], uuid, text, text)
IS 'Classifica lotes válidos somente dentro de um import DRAFT, com revisão pelo cliente e proteção transacional contra publicação concorrente. Zonas novas são criadas sem vínculo implícito de microárea.';

REVOKE ALL ON FUNCTION public.census_map_save_draft_lot_zone_assignment(uuid, uuid[], uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.census_map_save_draft_lot_zone_assignment(uuid, uuid[], uuid, text, text) TO authenticated;

-- O acesso de leitura segue em census_map_lots_select_accessible. Escritas REST diretas ficam limitadas a drafts;
-- a RPC de publicação SECURITY DEFINER continua responsável pela troca atômica da versão vigente.
DROP POLICY IF EXISTS census_map_lots_admin_manage ON public.census_map_lots;
DROP POLICY IF EXISTS census_map_lots_admin_insert_draft ON public.census_map_lots;
DROP POLICY IF EXISTS census_map_lots_admin_update_draft ON public.census_map_lots;
DROP POLICY IF EXISTS census_map_lots_admin_delete_draft ON public.census_map_lots;

CREATE POLICY census_map_lots_admin_insert_draft
  ON public.census_map_lots
  FOR INSERT TO authenticated
  WITH CHECK (
    app_private.current_user_is_admin()
    AND EXISTS (
      SELECT 1 FROM public.census_map_imports AS draft
      WHERE draft.id = import_id
        AND draft.status = 'DRAFT'
        AND draft.is_current IS NOT TRUE
    )
  );

CREATE POLICY census_map_lots_admin_update_draft
  ON public.census_map_lots
  FOR UPDATE TO authenticated
  USING (
    app_private.current_user_is_admin()
    AND EXISTS (
      SELECT 1 FROM public.census_map_imports AS draft
      WHERE draft.id = import_id
        AND draft.status = 'DRAFT'
        AND draft.is_current IS NOT TRUE
    )
  )
  WITH CHECK (
    app_private.current_user_is_admin()
    AND EXISTS (
      SELECT 1 FROM public.census_map_imports AS draft
      WHERE draft.id = import_id
        AND draft.status = 'DRAFT'
        AND draft.is_current IS NOT TRUE
    )
  );

CREATE POLICY census_map_lots_admin_delete_draft
  ON public.census_map_lots
  FOR DELETE TO authenticated
  USING (
    app_private.current_user_is_admin()
    AND EXISTS (
      SELECT 1 FROM public.census_map_imports AS draft
      WHERE draft.id = import_id
        AND draft.status = 'DRAFT'
        AND draft.is_current IS NOT TRUE
    )
  );
