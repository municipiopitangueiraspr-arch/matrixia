-- MatrixIA — Saúde/Território: cor operacional da microárea e vínculo de zonas
-- à microárea, sem alterar nem publicar a versão cartográfica ativa.

ALTER TABLE public.health_microareas
  ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#2c7892';

ALTER TABLE public.health_microareas
  ALTER COLUMN color SET DEFAULT '#2c7892';

UPDATE public.health_microareas
   SET color = '#2c7892'
 WHERE color IS NULL;

ALTER TABLE public.health_microareas
  ALTER COLUMN color SET NOT NULL;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'health_microareas_color_hex_check'
      AND conrelid = 'public.health_microareas'::regclass
  ) THEN
    ALTER TABLE public.health_microareas
      ADD CONSTRAINT health_microareas_color_hex_check
      CHECK (color ~ '^#[0-9A-Fa-f]{6}$');
  END IF;
END
$migration$;

COMMENT ON COLUMN public.health_microareas.color IS
  'Cor operacional escolhida para identificar visualmente os lotes vinculados à microárea no mapa.';

CREATE OR REPLACE FUNCTION public.health_territory_assign_zones_to_microarea(
  p_zone_ids uuid[],
  p_microarea_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, auth
AS $function$
DECLARE
  v_color text;
  v_municipality_id uuid;
  v_requested_count bigint;
  v_updated integer;
BEGIN
  IF NOT public.municipal_health_territory_can_manage() THEN
    RAISE EXCEPTION 'Usuário não autorizado a gerenciar áreas de atuação'
      USING ERRCODE = '42501';
  END IF;

  SELECT m.color, m.municipality_id
    INTO v_color, v_municipality_id
  FROM public.health_microareas AS m
  WHERE m.id = p_microarea_id
    AND m.municipality_id = app_private.current_municipio_id();

  IF v_color IS NULL OR v_municipality_id IS NULL THEN
    RAISE EXCEPTION 'Microárea não encontrada no município corrente'
      USING ERRCODE = '42501';
  END IF;

  IF p_zone_ids IS NULL OR cardinality(p_zone_ids) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos uma zona cartográfica';
  END IF;

  IF array_position(p_zone_ids, NULL::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'A seleção contém uma zona inválida';
  END IF;

  SELECT count(DISTINCT requested.zone_id)
    INTO v_requested_count
  FROM unnest(p_zone_ids) AS requested(zone_id);

  IF EXISTS (
    SELECT 1
    FROM unnest(p_zone_ids) AS requested(zone_id)
    JOIN public.census_zones AS z ON z.id = requested.zone_id
    JOIN public.health_microareas AS existing_area ON existing_area.id = z.microarea_id
    WHERE existing_area.municipality_id IS DISTINCT FROM v_municipality_id
  ) THEN
    RAISE EXCEPTION 'A seleção contém zona vinculada a outro município'
      USING ERRCODE = '42501';
  END IF;

  -- Só associa zonas presentes em lotes válidos da versão publicada e atual.
  -- A verificação não importa, substitui nem publica qualquer arquivo cartográfico.
  UPDATE public.census_zones AS z
     SET microarea_id = p_microarea_id,
         color = v_color,
         updated_at = now()
   WHERE z.id = ANY (p_zone_ids)
     AND EXISTS (
       SELECT 1
       FROM public.census_map_lots AS lot
       JOIN public.census_map_imports AS map_import
         ON map_import.id = lot.import_id
       WHERE lot.zone_id = z.id
         AND lot.is_valid IS TRUE
         AND map_import.is_current IS TRUE
         AND map_import.status = 'PUBLISHED'
         AND map_import.division_saved_at IS NOT NULL
     );

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated <> v_requested_count THEN
    RAISE EXCEPTION 'Uma ou mais zonas não pertencem à cartografia publicada atual';
  END IF;

  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.health_territory_assign_zones_to_microarea(uuid[], uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.health_territory_assign_zones_to_microarea(uuid[], uuid)
  TO authenticated;

COMMENT ON FUNCTION public.health_territory_assign_zones_to_microarea(uuid[], uuid) IS
  'Vincula zonas da cartografia já publicada a uma microárea autorizada do município corrente, sem alterar a publicação cartográfica.';
