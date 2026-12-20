-- MatrixIA — Saúde: cor operacional e vínculo autorizado entre zonas cartográficas e microáreas.
-- A geometria continua pertencendo ao mapa; a Saúde mantém somente o vínculo operacional.

ALTER TABLE public.health_microareas
  ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#2c7892';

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
  v_updated integer;
BEGIN
  IF NOT public.municipal_health_territory_can_manage() THEN
    RAISE EXCEPTION 'Usuário não autorizado a gerenciar áreas de atuação';
  END IF;

  SELECT m.color, m.municipality_id
    INTO v_color, v_municipality_id
  FROM public.health_microareas m
  WHERE m.id = p_microarea_id
    AND m.municipality_id = app_private.current_municipio_id();

  IF v_color IS NULL OR v_municipality_id IS NULL THEN
    RAISE EXCEPTION 'Microárea não encontrada no município corrente';
  END IF;

  UPDATE public.census_zones z
     SET microarea_id = p_microarea_id,
         color = v_color,
         updated_at = now()
   WHERE z.id = ANY(COALESCE(p_zone_ids, ARRAY[]::uuid[]));

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.health_territory_assign_zones_to_microarea(uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.health_territory_assign_zones_to_microarea(uuid[], uuid) TO authenticated, service_role;
