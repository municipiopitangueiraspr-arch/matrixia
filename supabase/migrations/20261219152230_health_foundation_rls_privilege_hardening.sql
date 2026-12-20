-- RECONSTRUÇÃO EQUIVALENTE (não é o SQL original).
-- Proveniência: inspeção read-only do schema remoto Supabase em 2026-12-19.
-- Evidência: definição remota de health_foundation_validate_scope(), policies,
-- RLS, ACLs e triggers observados nas tabelas de Saúde.

CREATE OR REPLACE FUNCTION public.health_foundation_validate_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_municipality_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'health_teams' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.health_establishments e
      WHERE e.id = NEW.establishment_id
        AND e.municipality_id = NEW.municipality_id
    ) THEN
      RAISE EXCEPTION 'A equipe deve pertencer ao mesmo município do estabelecimento'
        USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'health_microareas' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.health_teams t
      WHERE t.id = NEW.team_id
        AND t.municipality_id = NEW.municipality_id
    ) THEN
      RAISE EXCEPTION 'A microárea deve pertencer ao mesmo município da equipe'
        USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'health_professional_assignments' THEN
    SELECT p.municipality_id
      INTO v_municipality_id
    FROM public.health_professionals p
    WHERE p.id = NEW.professional_id;

    IF v_municipality_id IS DISTINCT FROM NEW.municipality_id THEN
      RAISE EXCEPTION 'O vínculo profissional deve pertencer ao município do profissional'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.establishment_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.health_establishments e
         WHERE e.id = NEW.establishment_id
           AND e.municipality_id = NEW.municipality_id
       ) THEN
      RAISE EXCEPTION 'O estabelecimento do vínculo não pertence ao município informado'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.team_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.health_teams t
         WHERE t.id = NEW.team_id
           AND t.municipality_id = NEW.municipality_id
           AND (NEW.establishment_id IS NULL OR t.establishment_id = NEW.establishment_id)
       ) THEN
      RAISE EXCEPTION 'A equipe do vínculo não pertence ao estabelecimento informado'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.microarea_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.health_microareas m
         WHERE m.id = NEW.microarea_id
           AND m.municipality_id = NEW.municipality_id
           AND (NEW.team_id IS NULL OR m.team_id = NEW.team_id)
       ) THEN
      RAISE EXCEPTION 'A microárea do vínculo não pertence à equipe informada'
        USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'census_acs' AND NEW.professional_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.health_professionals p
      JOIN public.usuarios u ON u.id = p.user_id
      WHERE p.id = NEW.professional_id
        AND p.active IS TRUE
        AND u.uuid = NEW.user_id
        AND u.ativo IS TRUE
    ) THEN
      RAISE EXCEPTION 'O cadastro ACS deve apontar para o mesmo usuário do profissional institucional'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.health_foundation_validate_scope() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.health_foundation_validate_scope() TO authenticated;

ALTER TABLE public.health_establishments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_microareas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_professionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_professional_assignments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_establishments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_teams TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_microareas TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_professionals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_professional_assignments TO authenticated;

DROP POLICY IF EXISTS health_establishments_read ON public.health_establishments;
CREATE POLICY health_establishments_read ON public.health_establishments
  FOR SELECT TO authenticated
  USING (public.municipal_foundation_can_access_municipality(municipality_id));

DROP POLICY IF EXISTS health_establishments_manage ON public.health_establishments;
CREATE POLICY health_establishments_manage ON public.health_establishments
  FOR ALL TO authenticated
  USING (public.municipal_health_territory_can_manage() OR public.municipal_foundation_is_admin())
  WITH CHECK (public.municipal_health_territory_can_manage() OR public.municipal_foundation_is_admin());

DROP POLICY IF EXISTS health_teams_read ON public.health_teams;
CREATE POLICY health_teams_read ON public.health_teams
  FOR SELECT TO authenticated
  USING (public.municipal_foundation_can_access_municipality(municipality_id));

DROP POLICY IF EXISTS health_teams_manage ON public.health_teams;
CREATE POLICY health_teams_manage ON public.health_teams
  FOR ALL TO authenticated
  USING (public.municipal_health_territory_can_manage())
  WITH CHECK (public.municipal_health_territory_can_manage());

DROP POLICY IF EXISTS health_microareas_read ON public.health_microareas;
CREATE POLICY health_microareas_read ON public.health_microareas
  FOR SELECT TO authenticated
  USING (public.municipal_foundation_can_access_municipality(municipality_id));

DROP POLICY IF EXISTS health_microareas_manage ON public.health_microareas;
CREATE POLICY health_microareas_manage ON public.health_microareas
  FOR ALL TO authenticated
  USING (public.municipal_health_territory_can_manage())
  WITH CHECK (public.municipal_health_territory_can_manage());

DROP POLICY IF EXISTS health_professionals_read ON public.health_professionals;
CREATE POLICY health_professionals_read ON public.health_professionals
  FOR SELECT TO authenticated
  USING (
    public.municipal_foundation_can_access_municipality(municipality_id)
    OR user_id = (
      SELECT u.id
      FROM public.usuarios u
      WHERE u.uuid = auth.uid()
    )
  );

DROP POLICY IF EXISTS health_professionals_manage ON public.health_professionals;
CREATE POLICY health_professionals_manage ON public.health_professionals
  FOR ALL TO authenticated
  USING (public.municipal_health_territory_can_manage() OR public.municipal_foundation_is_admin())
  WITH CHECK (public.municipal_health_territory_can_manage() OR public.municipal_foundation_is_admin());

DROP POLICY IF EXISTS health_assignments_read ON public.health_professional_assignments;
CREATE POLICY health_assignments_read ON public.health_professional_assignments
  FOR SELECT TO authenticated
  USING (
    public.municipal_foundation_can_access_municipality(municipality_id)
    OR professional_id IN (
      SELECT p.id
      FROM public.health_professionals p
      WHERE p.user_id = (
        SELECT u.id
        FROM public.usuarios u
        WHERE u.uuid = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS health_assignments_manage ON public.health_professional_assignments;
CREATE POLICY health_assignments_manage ON public.health_professional_assignments
  FOR ALL TO authenticated
  USING (public.municipal_health_territory_can_manage())
  WITH CHECK (public.municipal_health_territory_can_manage());

DROP TRIGGER IF EXISTS health_teams_validate_scope ON public.health_teams;
CREATE TRIGGER health_teams_validate_scope
  BEFORE INSERT OR UPDATE ON public.health_teams
  FOR EACH ROW EXECUTE FUNCTION public.health_foundation_validate_scope();

DROP TRIGGER IF EXISTS health_microareas_validate_scope ON public.health_microareas;
CREATE TRIGGER health_microareas_validate_scope
  BEFORE INSERT OR UPDATE ON public.health_microareas
  FOR EACH ROW EXECUTE FUNCTION public.health_foundation_validate_scope();

DROP TRIGGER IF EXISTS health_professional_assignments_validate_scope
  ON public.health_professional_assignments;
CREATE TRIGGER health_professional_assignments_validate_scope
  BEFORE INSERT OR UPDATE ON public.health_professional_assignments
  FOR EACH ROW EXECUTE FUNCTION public.health_foundation_validate_scope();

DROP TRIGGER IF EXISTS census_acs_validate_professional ON public.census_acs;
CREATE TRIGGER census_acs_validate_professional
  BEFORE INSERT OR UPDATE OF user_id, professional_id ON public.census_acs
  FOR EACH ROW EXECUTE FUNCTION public.health_foundation_validate_scope();
