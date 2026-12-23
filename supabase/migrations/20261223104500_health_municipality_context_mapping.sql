-- MatrixIA — Saúde/Território: mapear o tenant autorizado ao catálogo de municípios da Saúde.
-- Mantém public.municipios como fonte do vínculo de acesso e public.municipalities
-- como identidade referenciada pelas tabelas de Saúde, sem afrouxar RLS ou triggers.

ALTER TABLE public.municipalities
  ADD COLUMN tenant_municipio_id uuid;

ALTER TABLE public.municipalities
  ADD CONSTRAINT municipalities_tenant_municipio_id_fkey
  FOREIGN KEY (tenant_municipio_id)
  REFERENCES public.municipios (id)
  ON DELETE RESTRICT;

CREATE UNIQUE INDEX municipalities_tenant_municipio_id_uq
  ON public.municipalities (tenant_municipio_id)
  WHERE tenant_municipio_id IS NOT NULL;

DO $migration$
DECLARE
  v_match_count integer;
  v_updated_count integer;
BEGIN
  SELECT count(*)
    INTO v_match_count
  FROM public.municipalities AS health_municipality
  JOIN public.municipios AS tenant_municipality
    ON lower(tenant_municipality.slug) = lower(health_municipality.code)
  WHERE health_municipality.active IS TRUE
    AND tenant_municipality.ativo IS TRUE;

  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Esperada exatamente uma correspondência ativa entre municipalities.code e municipios.slug; encontradas: %', v_match_count;
  END IF;

  UPDATE public.municipalities AS health_municipality
     SET tenant_municipio_id = tenant_municipality.id
    FROM public.municipios AS tenant_municipality
   WHERE lower(tenant_municipality.slug) = lower(health_municipality.code)
     AND health_municipality.active IS TRUE
     AND tenant_municipality.ativo IS TRUE;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  IF v_updated_count <> 1 THEN
    RAISE EXCEPTION 'O vínculo entre o município de Saúde e o tenant não foi gravado de forma única';
  END IF;
END
$migration$;

COMMENT ON COLUMN public.municipalities.tenant_municipio_id IS
  'Vínculo explícito com public.municipios, fonte do contexto municipal autenticado; não substitui o ID usado pelas FKs de Saúde.';

CREATE OR REPLACE FUNCTION public.health_current_municipality_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
  SELECT (array_agg(hm.id ORDER BY hm.id))[1]
  FROM public.municipalities AS hm
  WHERE hm.active IS TRUE
    AND (
      hm.tenant_municipio_id = app_private.current_municipio_id()
      OR (
        public.municipal_governance_is_admin()
        AND (SELECT count(*) FROM public.municipalities AS active_hm WHERE active_hm.active IS TRUE) = 1
      )
    )
  HAVING count(*) = 1
$function$;

REVOKE ALL ON FUNCTION public.health_current_municipality_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.health_current_municipality_id() TO authenticated;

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
    IF NEW.team_id IS NULL THEN
      IF NOT public.municipal_governance_is_admin()
        AND NEW.municipality_id IS DISTINCT FROM public.health_current_municipality_id() THEN
        RAISE EXCEPTION 'A microárea sem equipe deve pertencer ao município corrente do usuário'
          USING ERRCODE = '23514';
      END IF;
    ELSIF NOT EXISTS (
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

    IF NEW.establishment_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.health_establishments e
      WHERE e.id = NEW.establishment_id
        AND e.municipality_id = NEW.municipality_id
    ) THEN
      RAISE EXCEPTION 'O estabelecimento do vínculo não pertence ao município informado'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.team_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.health_teams t
      WHERE t.id = NEW.team_id
        AND t.municipality_id = NEW.municipality_id
        AND (NEW.establishment_id IS NULL OR t.establishment_id = NEW.establishment_id)
    ) THEN
      RAISE EXCEPTION 'A equipe do vínculo não pertence ao estabelecimento informado'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.microarea_id IS NOT NULL AND NOT EXISTS (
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
