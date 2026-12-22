-- MatrixIA — Saúde/Território: leitura da cartografia compartilhada pelo gestor de Saúde
-- e cadastro de microáreas sem equipe, sem duplicar geometrias ou alterar a publicação.

ALTER TABLE public.health_microareas ALTER COLUMN team_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.health_foundation_validate_scope()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE v_municipality_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'health_teams' THEN
    IF NOT EXISTS (SELECT 1 FROM public.health_establishments e WHERE e.id = NEW.establishment_id AND e.municipality_id = NEW.municipality_id) THEN
      RAISE EXCEPTION 'A equipe deve pertencer ao mesmo município do estabelecimento' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'health_microareas' THEN
    IF NEW.team_id IS NULL THEN
      IF NOT public.municipal_governance_is_admin() AND NEW.municipality_id IS DISTINCT FROM app_private.current_municipio_id() THEN
        RAISE EXCEPTION 'A microárea sem equipe deve pertencer ao município corrente do usuário' USING ERRCODE = '23514';
      END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM public.health_teams t WHERE t.id = NEW.team_id AND t.municipality_id = NEW.municipality_id) THEN
      RAISE EXCEPTION 'A microárea deve pertencer ao mesmo município da equipe' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'health_professional_assignments' THEN
    SELECT p.municipality_id INTO v_municipality_id FROM public.health_professionals p WHERE p.id = NEW.professional_id;
    IF v_municipality_id IS DISTINCT FROM NEW.municipality_id THEN
      RAISE EXCEPTION 'O vínculo profissional deve pertencer ao município do profissional' USING ERRCODE = '23514';
    END IF;
    IF NEW.establishment_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.health_establishments e WHERE e.id = NEW.establishment_id AND e.municipality_id = NEW.municipality_id) THEN
      RAISE EXCEPTION 'O estabelecimento do vínculo não pertence ao município informado' USING ERRCODE = '23514';
    END IF;
    IF NEW.team_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.health_teams t WHERE t.id = NEW.team_id AND t.municipality_id = NEW.municipality_id AND (NEW.establishment_id IS NULL OR t.establishment_id = NEW.establishment_id)) THEN
      RAISE EXCEPTION 'A equipe do vínculo não pertence ao estabelecimento informado' USING ERRCODE = '23514';
    END IF;
    IF NEW.microarea_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.health_microareas m WHERE m.id = NEW.microarea_id AND m.municipality_id = NEW.municipality_id AND (NEW.team_id IS NULL OR m.team_id = NEW.team_id)) THEN
      RAISE EXCEPTION 'A microárea do vínculo não pertence à equipe informada' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'census_acs' AND NEW.professional_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.health_professionals p JOIN public.usuarios u ON u.id = p.user_id WHERE p.id = NEW.professional_id AND p.active IS TRUE AND u.uuid = NEW.user_id AND u.ativo IS TRUE) THEN
      RAISE EXCEPTION 'O cadastro ACS deve apontar para o mesmo usuário do profissional institucional' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

ALTER POLICY census_zones_select_accessible ON public.census_zones USING (
  app_private.current_user_is_admin()
  OR (municipal_user_has_module('census'::text) AND (municipal_user_has_role('SYSTEM_ADMIN'::text) OR municipal_user_has_role('EXECUTIVE_VIEW'::text) OR municipal_user_has_role('UNIT_MANAGER'::text)))
  OR (municipal_user_has_module('census'::text) AND microarea_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM health_professional_assignments a
    WHERE a.professional_id = census_current_professional_id() AND a.microarea_id = census_zones.microarea_id
      AND a.role_id = 'ACS'::text AND a.active IS TRUE AND CURRENT_DATE >= a.valid_from
      AND (a.valid_until IS NULL OR CURRENT_DATE <= a.valid_until)
  ))
  OR municipal_health_territory_can_manage()
);

CREATE OR REPLACE VIEW public.census_territory_map_lots AS
SELECT lot.id, lot.import_id, lot.source_handle, lot.label, lot.layer_name,
       lot.geometry, lot.area, lot.is_valid, lot.zone_number, lot.zone_id,
       exclusion.reason AS indicator_exclusion_reason, exclusion.excluded_at AS indicator_excluded_at,
       lot.cadastral_label, lot.street_name, lot.neighborhood_name, lot.block_reference
FROM public.census_map_lots lot
JOIN public.census_map_imports map_import ON map_import.id = lot.import_id
LEFT JOIN public.census_lot_indicator_exclusions exclusion ON exclusion.lot_id = lot.id
WHERE map_import.is_current IS TRUE AND map_import.status = 'PUBLISHED'::text
  AND map_import.division_saved_at IS NOT NULL AND lot.is_valid IS TRUE
  AND (public.census_user_can_access_lot(lot.id) OR public.municipal_health_territory_can_manage());
