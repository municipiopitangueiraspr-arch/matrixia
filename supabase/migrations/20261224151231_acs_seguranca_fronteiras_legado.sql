-- Fase 10C. Fronteiras canônicas ACS x Censo legado; nenhum dado removido.
BEGIN;
CREATE FUNCTION app_private.acs_legacy_import_scope(p_import uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND NOT app_private.health_acs_field_profile()
 AND EXISTS(SELECT 1 FROM territorio_previa.importacoes_legado_municipios x JOIN public.municipalities m ON m.tenant_municipio_id=x.municipio_id AND m.active AND m.id=public.health_current_municipality_id() WHERE x.importacao_legado_id=p_import AND x.municipio_id=app_private.current_municipio_id() AND app_private.has_municipio_access(x.municipio_id))
$$;
CREATE FUNCTION app_private.acs_legacy_lot_scope(p_lot uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.census_map_lots l WHERE l.id=p_lot AND app_private.acs_legacy_import_scope(l.import_id))
$$;
REVOKE ALL ON FUNCTION app_private.acs_legacy_import_scope(uuid),app_private.acs_legacy_lot_scope(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.acs_legacy_import_scope(uuid),app_private.acs_legacy_lot_scope(uuid) TO authenticated;
-- Views públicas que antes ignoravam RLS. Não tocar snapshots/registro do usuário.
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['visitas_acs','census_territory_map_lots','census_acs_family_lot_projection'] LOOP
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=t AND c.relkind='v') THEN
 EXECUTE format('ALTER VIEW public.%I SET (security_invoker=true)',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon',t);
 END IF;END LOOP;
 FOREACH t IN ARRAY ARRAY['census_citizens','census_agenda_tasks','census_population_history','census_acs_field_days','census_questionnaire_responses','census_visit_reason_links','census_medical_visits','census_medical_lot_priorities','census_acs','census_acs_zone_assignments','census_lot_indicator_exclusions','census_lot_indicator_exclusion_history','pessoa_duplicidade_candidatos','historico_deduplicacao_pessoa'] LOOP
 IF to_regclass('public.'||t) IS NOT NULL THEN
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon',t);
 EXECUTE format('CREATE POLICY acs_field_legacy_boundary ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING(NOT app_private.health_acs_field_profile()) WITH CHECK(NOT app_private.health_acs_field_profile())',t);
 END IF;END LOOP;
 -- Para leitura de geometria/atribuição legada exigir importação explicitamente associada.
 IF to_regclass('public.census_map_lots') IS NOT NULL THEN
 REVOKE ALL ON public.census_map_lots FROM PUBLIC,anon;
 CREATE POLICY acs_legacy_lot_tenant_read ON public.census_map_lots AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.acs_legacy_import_scope(import_id));
 END IF;
 IF to_regclass('public.census_map_imports') IS NOT NULL THEN
 REVOKE ALL ON public.census_map_imports FROM PUBLIC,anon;
 CREATE POLICY acs_legacy_import_tenant_read ON public.census_map_imports AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.acs_legacy_import_scope(id));
 END IF;
 IF to_regclass('public.census_map_dxf_entities') IS NOT NULL THEN
 REVOKE ALL ON public.census_map_dxf_entities FROM PUBLIC,anon;
 CREATE POLICY acs_legacy_entity_tenant_read ON public.census_map_dxf_entities AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.acs_legacy_import_scope(import_id));
 END IF;
END$$;
-- RPCs substituídos e chamados desautorizados por cliente, inclusive overloads.
DO $$DECLARE r record;BEGIN
 FOR r IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN('census_foundation_my_context','census_save_professional_zone_assignment','census_save_acs_zone_assignment','census_record_population_history','acs_require_authenticated') LOOP
 EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,anon,authenticated',r.signature);END LOOP;
END$$;
DO $install$ BEGIN IF to_regprocedure('public.census_user_can_access_lot(uuid)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_user_can_access_lot(p_lot_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ SELECT app_private.acs_legacy_lot_scope(p_lot_id) AND (coalesce(app_private.current_user_is_admin(),false) OR (public.municipal_user_has_module('census') AND EXISTS(SELECT 1 FROM public.census_map_lots lot JOIN public.census_map_imports mi ON mi.id=lot.import_id AND mi.is_current IS TRUE AND mi.status='PUBLISHED' AND mi.division_saved_at IS NOT NULL JOIN public.census_zones z ON z.id=lot.zone_id AND z.active IS TRUE AND z.microarea_id IS NOT NULL JOIN public.health_professional_assignments a ON a.microarea_id=z.microarea_id AND a.professional_id=public.census_current_professional_id() AND a.active IS TRUE AND a.role_id='ACS' AND current_date>=a.valid_from AND (a.valid_until IS NULL OR current_date<=a.valid_until) WHERE lot.id=p_lot_id AND lot.is_valid IS TRUE))) $function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_user_can_access_lot(uuid) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_user_can_access_lot(uuid) TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_user_can_access_household(uuid)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_user_can_access_household(p_household_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.census_households h WHERE h.id=p_household_id AND h.active IS TRUE AND h.canonical_municipality_id IS NULL AND public.census_user_can_access_lot(h.lot_id)) $function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_user_can_access_household(uuid) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_user_can_access_household(uuid) TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_manager_lot_assignments()') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_manager_lot_assignments()
 RETURNS TABLE(lot_id uuid, acs_id uuid, acs_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
WITH current_import AS (SELECT id FROM public.census_territory_map_imports WHERE app_private.acs_legacy_import_scope(id) AND division_saved_at IS NOT NULL AND status IN('DRAFT','PUBLISHED') ORDER BY division_saved_at DESC NULLS LAST,updated_at DESC NULLS LAST LIMIT 1), current_lots AS (SELECT lot.id,lot.zone_id FROM public.census_territory_map_lots lot JOIN current_import mi ON mi.id=lot.import_id WHERE lot.is_valid IS TRUE), effective AS (SELECT l.id AS lot_id,coalesce(d.professional_id,zone_professional.professional_id) AS professional_id FROM current_lots l LEFT JOIN LATERAL(SELECT professional_id FROM public.census_lot_acs_assignments x WHERE x.lot_id=l.id AND x.active IS TRUE AND x.professional_id IS NOT NULL ORDER BY x.updated_at DESC,x.created_at DESC LIMIT 1)d ON TRUE LEFT JOIN LATERAL(SELECT a.professional_id FROM public.census_zones z JOIN public.health_professional_assignments a ON a.microarea_id=z.microarea_id AND a.active IS TRUE AND a.role_id='ACS' AND current_date>=a.valid_from AND(a.valid_until IS NULL OR current_date<=a.valid_until) WHERE z.id=l.zone_id ORDER BY a.valid_from DESC,a.created_at DESC LIMIT 1)zone_professional ON TRUE) SELECT e.lot_id,p.id,p.full_name FROM effective e JOIN public.health_professionals p ON p.id=e.professional_id AND p.active IS TRUE AND app_private.health_catalog_scope(p.municipality_id) WHERE app_private.health_catalog_manager() AND public.municipal_user_has_module('census') ORDER BY p.full_name,e.lot_id $function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_manager_lot_assignments() FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_manager_lot_assignments() TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_manager_monitoring_context()') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_manager_monitoring_context()
 RETURNS TABLE(lot_id uuid, zone_id uuid, zone_name text, acs_id uuid, acs_name text, lot_status text, visit_status text, last_movement_at timestamp with time zone, pending_reason text, household_count bigint, visit_count bigint, submitted_response_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
WITH current_import AS(SELECT id FROM public.census_territory_map_imports WHERE app_private.acs_legacy_import_scope(id) AND division_saved_at IS NOT NULL AND status IN('DRAFT','PUBLISHED') ORDER BY division_saved_at DESC NULLS LAST,updated_at DESC NULLS LAST LIMIT 1), current_lots AS(SELECT lot.id,lot.zone_id,z.name AS zone_name FROM public.census_territory_map_lots lot LEFT JOIN public.census_zones z ON z.id=lot.zone_id JOIN current_import mi ON mi.id=lot.import_id WHERE lot.is_valid IS TRUE), effective AS(SELECT l.id AS lot_id,coalesce(d.professional_id,za.professional_id) AS professional_id FROM current_lots l LEFT JOIN LATERAL(SELECT professional_id FROM public.census_lot_acs_assignments x WHERE x.lot_id=l.id AND x.active IS TRUE AND x.professional_id IS NOT NULL ORDER BY x.updated_at DESC,x.created_at DESC LIMIT 1)d ON TRUE LEFT JOIN LATERAL(SELECT a.professional_id FROM public.census_zones z JOIN public.health_professional_assignments a ON a.microarea_id=z.microarea_id AND a.active IS TRUE AND a.role_id='ACS' AND current_date>=a.valid_from AND(a.valid_until IS NULL OR current_date<=a.valid_until) WHERE z.id=l.zone_id ORDER BY a.valid_from DESC,a.created_at DESC LIMIT 1)za ON TRUE), activity AS(SELECT l.id AS lot_id,count(DISTINCT h.id) FILTER(WHERE h.active IS TRUE) AS household_count,count(DISTINCT v.id) AS visit_count,count(DISTINCT r.id) FILTER(WHERE r.status='SUBMITTED') AS submitted_response_count,max(greatest(h.created_at,v.created_at,r.created_at)) AS last_movement_at,(array_agg(v.status ORDER BY v.visit_date DESC NULLS LAST,v.created_at DESC NULLS LAST))[1] AS latest_visit_status,(array_agg(NULLIF(trim(v.notes),'') ORDER BY v.visit_date DESC NULLS LAST,v.created_at DESC NULLS LAST))[1] AS latest_visit_notes,bool_or(r.status='SUBMITTED') AS has_submitted_response FROM current_lots l LEFT JOIN public.census_households h ON h.lot_id=l.id AND h.active IS TRUE LEFT JOIN public.census_visits v ON v.household_id=h.id LEFT JOIN public.census_questionnaire_responses r ON r.visit_id=v.id GROUP BY l.id) SELECT l.id,l.zone_id,l.zone_name,p.id,p.full_name,CASE WHEN a.household_count=0 THEN 'NOT_STARTED' WHEN a.has_submitted_response IS TRUE THEN 'COMPLETED' WHEN a.latest_visit_status='NO_CONTACT' THEN 'NO_CONTACT' ELSE 'PENDING' END,CASE WHEN a.household_count=0 THEN 'NO_ACTIVITY' WHEN a.visit_count=0 THEN 'NO_VISIT' WHEN a.latest_visit_status='NO_CONTACT' THEN 'NO_CONTACT' WHEN a.latest_visit_status='IN_PROGRESS' THEN 'IN_PROGRESS' WHEN a.latest_visit_status='CANCELLED' THEN 'CANCELLED' ELSE 'COMPLETED' END,a.last_movement_at,CASE WHEN a.household_count=0 THEN 'Nenhum domicílio cadastrado.' WHEN a.latest_visit_status='NO_CONTACT' THEN 'Sem contato informado pelo ACS.' WHEN a.visit_count=0 THEN 'Domicílio cadastrado, mas sem visita registrada.' WHEN a.has_submitted_response IS NOT TRUE THEN 'Visita registrada, mas falta concluir o questionário.' ELSE NULL END,a.household_count,a.visit_count,a.submitted_response_count FROM current_lots l JOIN activity a ON a.lot_id=l.id LEFT JOIN effective e ON e.lot_id=l.id LEFT JOIN public.health_professionals p ON p.id=e.professional_id AND p.active IS TRUE AND app_private.health_catalog_scope(p.municipality_id) WHERE auth.uid() IS NOT NULL AND public.municipal_user_has_module('census') AND(public.municipal_user_has_role('SYSTEM_ADMIN') OR public.municipal_user_has_role('EXECUTIVE_VIEW') OR public.municipal_user_has_role('UNIT_MANAGER')) ORDER BY l.zone_name NULLS LAST,l.id $function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_manager_monitoring_context() FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_manager_monitoring_context() TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_lot_registration_overview(uuid,date,date)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_lot_registration_overview(p_zone_id uuid DEFAULT NULL::uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS TABLE(lot_id uuid, zone_id uuid, zone_name text, microarea_id uuid, microarea_code text, lot_label text, street_name text, neighborhood_name text, block_reference text, registration_status text, exclusion_reason text, household_count bigint, household_without_family_count bigint, family_count bigint, last_visit_date date, visit_attempt_count bigint, completed_visit_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'É necessário autenticar para consultar o território.' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'O início do período não pode ser posterior ao fim.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH current_map AS (
    SELECT mi.id
    FROM public.census_map_imports mi
    WHERE app_private.acs_legacy_import_scope(mi.id) AND mi.is_current IS TRUE
      AND mi.status = 'PUBLISHED'
      AND mi.division_saved_at IS NOT NULL
    ORDER BY mi.updated_at DESC
    LIMIT 1
  ), lots AS (
    SELECT l.id, l.zone_id, l.label, l.cadastral_label, l.street_name,
           l.neighborhood_name, l.block_reference,
           z.name AS zone_name, z.microarea_id, m.code AS microarea_code
    FROM public.census_map_lots l
    JOIN current_map cm ON cm.id = l.import_id
    LEFT JOIN public.census_zones z ON z.id = l.zone_id
    LEFT JOIN public.health_microareas m ON m.id = z.microarea_id
    WHERE l.is_valid IS TRUE
      AND (p_zone_id IS NULL OR l.zone_id = p_zone_id)
  ), household_summary AS (
    SELECT l.id AS lot_id,
           count(DISTINCT h.id) FILTER (WHERE h.id IS NOT NULL AND h.active IS TRUE)::bigint AS household_count,
           count(DISTINCT h.id) FILTER (
             WHERE h.id IS NOT NULL AND h.active IS TRUE
               AND NOT EXISTS (
                 SELECT 1 FROM public.census_families f
                 WHERE f.household_id = h.id AND f.active IS TRUE
               )
           )::bigint AS household_without_family_count,
           count(DISTINCT f.id) FILTER (WHERE f.active IS TRUE)::bigint AS family_count
    FROM lots l
    LEFT JOIN public.census_households h ON h.lot_id = l.id AND h.active IS TRUE
    LEFT JOIN public.census_families f ON f.household_id = h.id AND f.active IS TRUE
    GROUP BY l.id
  )
  SELECT l.id, l.zone_id, l.zone_name, l.microarea_id, l.microarea_code,
         COALESCE(l.cadastral_label, l.label), l.street_name, l.neighborhood_name,
         l.block_reference,
         CASE
           WHEN hs.household_count = 0 AND e.reason IN ('COMMERCE','MUNICIPAL_AREA','PUBLIC') THEN 'EXCLUDED_NONRESIDENTIAL'
           WHEN hs.household_count = 0 AND e.reason = 'VACANT' THEN 'EXCLUDED_VACANT'
           WHEN hs.household_count = 0 THEN 'NO_HOUSEHOLD'
           WHEN hs.household_without_family_count > 0 THEN 'HOUSEHOLD_WITHOUT_FAMILY'
           ELSE 'FAMILIES_LINKED'
         END,
         e.reason, hs.household_count, hs.household_without_family_count, hs.family_count,
         visits.last_visit_date, visits.visit_attempt_count, visits.completed_visit_count
  FROM lots l
  JOIN household_summary hs ON hs.lot_id = l.id
  LEFT JOIN public.census_lot_indicator_exclusions e ON e.lot_id = l.id
  LEFT JOIN LATERAL (
    SELECT max(v.visit_date) AS last_visit_date,
           count(v.id)::bigint AS visit_attempt_count,
           count(v.id) FILTER (WHERE v.status = 'COMPLETED' OR outcome.code = 'REALIZADA')::bigint AS completed_visit_count
    FROM public.census_households h
    JOIN public.census_visits v ON v.household_id = h.id
    LEFT JOIN public.census_visit_outcome_catalog outcome
      ON outcome.id = v.outcome_id AND outcome.version = v.outcome_version
    WHERE h.lot_id = l.id AND h.active IS TRUE
      AND (p_from IS NULL OR v.visit_date >= p_from)
      AND (p_to IS NULL OR v.visit_date <= p_to)
  ) visits ON true
  WHERE app_private.current_user_is_admin()
     OR public.census_user_can_access_lot(l.id)
     OR (
       public.municipal_user_has_module('census')
       AND (
         public.municipal_user_has_role('SYSTEM_ADMIN')
         OR public.municipal_user_has_role('EXECUTIVE_VIEW')
         OR public.municipal_user_has_role('UNIT_MANAGER')
       )
     )
  ORDER BY l.zone_name NULLS LAST, l.microarea_code NULLS LAST, l.id;
END;
$function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_lot_registration_overview(uuid,date,date) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_lot_registration_overview(uuid,date,date) TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_attach_task_subject(uuid,uuid,uuid)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_attach_task_subject(p_task_id uuid, p_family_id uuid, p_citizen_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE v_household_id uuid; v_professional_id uuid;
BEGIN
  IF auth.uid() IS NULL OR app_private.health_acs_field_profile() THEN RAISE EXCEPTION 'Use a jornada canônica ACS.' USING ERRCODE='42501';END IF;
  SELECT t.household_id INTO v_household_id FROM public.census_agenda_tasks t
  WHERE t.id=p_task_id AND t.status IN ('PLANNED','IN_PROGRESS') FOR UPDATE;
  IF v_household_id IS NULL THEN RAISE EXCEPTION 'Tarefa de agenda não encontrada ou já encerrada.' USING ERRCODE='42501'; END IF;
  IF NOT public.census_user_can_access_household(v_household_id) THEN RAISE EXCEPTION 'A tarefa está fora do escopo territorial.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.census_families f WHERE f.id=p_family_id AND f.household_id=v_household_id) THEN RAISE EXCEPTION 'A família não pertence ao domicílio da tarefa.' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.census_citizens c WHERE c.id=p_citizen_id AND c.family_id=p_family_id) THEN RAISE EXCEPTION 'O cidadão não pertence à família informada.' USING ERRCODE='23514'; END IF;
  SELECT p.id INTO v_professional_id FROM public.health_professionals p JOIN public.usuarios u ON u.id=p.user_id WHERE u.uuid=auth.uid() AND p.active IS TRUE LIMIT 1;
  IF v_professional_id IS NULL THEN RAISE EXCEPTION 'Usuário sem vínculo profissional ativo.' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.census_agenda_tasks t WHERE t.id=p_task_id AND t.professional_id IS NOT NULL AND t.professional_id<>v_professional_id) THEN RAISE EXCEPTION 'A tarefa pertence a outro profissional.' USING ERRCODE='42501'; END IF;
  UPDATE public.census_agenda_tasks SET family_id=p_family_id, citizen_id=p_citizen_id, updated_at=now() WHERE id=p_task_id;
END; $function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_attach_task_subject(uuid,uuid,uuid) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_attach_task_subject(uuid,uuid,uuid) TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_transfer_family_member(uuid,uuid,text,boolean,date,uuid)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_transfer_family_member(p_citizen_id uuid, p_target_family_id uuid, p_relationship_code text DEFAULT 'MEMBER'::text, p_is_responsible boolean DEFAULT false, p_effective_date date DEFAULT CURRENT_DATE, p_replacement_responsible_citizen_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_membership public.census_family_members%ROWTYPE;
  v_target public.census_families%ROWTYPE;
  v_source_household uuid;
  v_target_responsible uuid;
  v_other_responsible boolean;
  v_new_membership_id uuid;
BEGIN
  IF auth.uid() IS NULL OR app_private.health_acs_field_profile() THEN
    RAISE EXCEPTION 'É necessário autenticar para transferir um membro.' USING ERRCODE = '42501';
  END IF;
  SELECT fm.* INTO v_membership
  FROM public.census_family_members fm
  WHERE fm.citizen_id = p_citizen_id AND fm.valid_until IS NULL
  FOR UPDATE;
  IF v_membership.id IS NULL THEN
    RAISE EXCEPTION 'A pessoa não possui vínculo familiar ativo.' USING ERRCODE = '22023';
  END IF;
  IF p_effective_date IS NULL OR p_effective_date > current_date OR p_effective_date < v_membership.valid_from THEN
    RAISE EXCEPTION 'A data efetiva precisa estar entre o início do vínculo atual e hoje.' USING ERRCODE = '23514';
  END IF;

  SELECT household_id INTO v_source_household
  FROM public.census_families WHERE id = v_membership.family_id;
  SELECT f.* INTO v_target FROM public.census_families f
  WHERE f.id = p_target_family_id AND f.active IS TRUE;
  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'A família de destino não está ativa.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.census_user_can_access_household(v_source_household)
     OR NOT public.census_user_can_access_household(v_target.household_id) THEN
    RAISE EXCEPTION 'A origem ou o destino está fora do seu território autorizado.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.census_family_relationship_catalog r
    WHERE r.code = CASE WHEN p_is_responsible THEN 'RESPONSIBLE' ELSE p_relationship_code END
      AND r.active IS TRUE AND current_date >= r.valid_from
      AND (r.valid_until IS NULL OR current_date <= r.valid_until)
  ) THEN
    RAISE EXCEPTION 'Selecione um parentesco disponível no catálogo vigente.' USING ERRCODE = '23514';
  END IF;

  IF v_membership.family_id = p_target_family_id THEN
    IF p_is_responsible IS TRUE AND EXISTS (
      SELECT 1 FROM public.census_family_members fm
      WHERE fm.family_id = p_target_family_id AND fm.valid_until IS NULL
        AND fm.is_responsible IS TRUE AND fm.citizen_id <> p_citizen_id
    ) THEN
      RAISE EXCEPTION 'A família já possui outro responsável ativo.' USING ERRCODE = '23514';
    END IF;
    PERFORM set_config('app.census_family_transfer', 'on', true);
    UPDATE public.census_family_members
    SET relationship_code = CASE WHEN p_is_responsible THEN 'RESPONSIBLE' ELSE p_relationship_code END,
        is_responsible = p_is_responsible
    WHERE id = v_membership.id;
    RETURN v_membership.id;
  END IF;

  SELECT fm.citizen_id INTO v_target_responsible
  FROM public.census_family_members fm
  WHERE fm.family_id = p_target_family_id AND fm.valid_until IS NULL
    AND fm.is_responsible IS TRUE
  LIMIT 1;
  IF p_is_responsible IS TRUE AND v_target_responsible IS NOT NULL THEN
    RAISE EXCEPTION 'A família de destino já possui um responsável ativo.' USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.census_family_members fm
    WHERE fm.family_id = v_membership.family_id
      AND fm.valid_until IS NULL AND fm.is_responsible IS TRUE
      AND fm.citizen_id <> p_citizen_id
  ) INTO v_other_responsible;
  IF v_membership.is_responsible IS TRUE AND NOT v_other_responsible THEN
    IF p_replacement_responsible_citizen_id IS NULL THEN
      RAISE EXCEPTION 'Escolha outro integrante como responsável pela família de origem antes da transferência.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.census_family_members fm
      WHERE fm.family_id = v_membership.family_id
        AND fm.citizen_id = p_replacement_responsible_citizen_id
        AND fm.valid_until IS NULL
    ) THEN
      RAISE EXCEPTION 'O responsável substituto precisa ser membro ativo da família de origem.' USING ERRCODE = '23514';
    END IF;
  END IF;

  PERFORM set_config('app.census_family_transfer', 'on', true);
  IF v_membership.is_responsible IS TRUE AND NOT v_other_responsible THEN
    UPDATE public.census_family_members
    SET is_responsible = true, relationship_code = 'RESPONSIBLE'
    WHERE family_id = v_membership.family_id
      AND citizen_id = p_replacement_responsible_citizen_id
      AND valid_until IS NULL;
  END IF;
  UPDATE public.census_family_members
  SET valid_until = p_effective_date - CASE WHEN p_effective_date > v_membership.valid_from THEN 1 ELSE 0 END
  WHERE id = v_membership.id;

  INSERT INTO public.census_family_members
    (family_id, citizen_id, relationship_code, is_responsible, valid_from, valid_until, created_by)
  VALUES
    (p_target_family_id, p_citizen_id,
     CASE WHEN p_is_responsible THEN 'RESPONSIBLE' ELSE p_relationship_code END,
     p_is_responsible, p_effective_date, NULL, auth.uid())
  RETURNING id INTO v_new_membership_id;
  RETURN v_new_membership_id;
END;
$function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_transfer_family_member(uuid,uuid,text,boolean,date,uuid) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_transfer_family_member(uuid,uuid,text,boolean,date,uuid) TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.census_assign_professional_to_lot(uuid,uuid)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.census_assign_professional_to_lot(p_lot_id uuid, p_professional_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF NOT app_private.acs_legacy_lot_scope(p_lot_id) OR NOT COALESCE(app_private.current_user_is_admin(), false) THEN
    RAISE EXCEPTION 'Somente um administrador municipal pode vincular profissionais a lotes.' USING errcode = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.health_professionals p
    JOIN public.health_professional_assignments a ON a.professional_id = p.id
    WHERE p.id = p_professional_id AND app_private.health_catalog_scope(p.municipality_id)
      AND p.active IS TRUE
      AND p.professional_category = 'ACS'
      AND a.role_id = 'ACS'
      AND a.active IS TRUE
      AND current_date >= a.valid_from
      AND (a.valid_until IS NULL OR current_date <= a.valid_until)
  ) THEN
    RAISE EXCEPTION 'Selecione um ACS com vínculo profissional vigente.' USING errcode = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.census_map_lots lot
    JOIN public.census_map_imports map_import ON map_import.id = lot.import_id
    WHERE lot.id = p_lot_id
      AND lot.is_valid IS TRUE
      AND map_import.division_saved_at IS NOT NULL
      AND map_import.status IN ('DRAFT', 'PUBLISHED')
  ) THEN
    RAISE EXCEPTION 'O lote precisa pertencer a uma divisão válida e salva.' USING errcode = '23514';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_lot_id::text, 0));
  UPDATE public.census_lot_acs_assignments
  SET active = false, updated_at = now()
  WHERE lot_id = p_lot_id AND active IS TRUE;

  INSERT INTO public.census_lot_acs_assignments (lot_id, acs_id, professional_id, active, assigned_by)
  VALUES (p_lot_id, NULL, p_professional_id, true, auth.uid());
END;
$function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.census_assign_professional_to_lot(uuid,uuid) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.census_assign_professional_to_lot(uuid,uuid) TO authenticated'; END IF; END $install$;
DO $install$ BEGIN IF to_regprocedure('public.pessoas_fundir(uuid,uuid,text)') IS NOT NULL THEN EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.pessoas_fundir(p_pessoa_mantida_id uuid, p_pessoa_duplicada_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL OR app_private.health_acs_field_profile() OR NOT public.municipal_foundation_is_admin() THEN
    RAISE EXCEPTION 'Somente administrador municipal autorizado pode fundir pessoas.' USING ERRCODE = '42501';
  END IF;
  IF p_pessoa_mantida_id = p_pessoa_duplicada_id THEN
    RAISE EXCEPTION 'A pessoa mantida e a pessoa duplicada devem ser diferentes.' USING ERRCODE = '22023';
  END IF;
  IF NULLIF(btrim(p_motivo), '') IS NULL THEN
    RAISE EXCEPTION 'A fusão exige motivo.' USING ERRCODE = '22023';
  END IF;
  IF public.health_current_municipality_id() IS NULL OR (SELECT count(*) FROM public.pessoas WHERE id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id) AND municipio_id=public.health_current_municipality_id())<>2 THEN RAISE EXCEPTION 'Pessoas fora do contexto autorizado.' USING ERRCODE='42501';END IF;
  -- Serializar as duas identidades em ordem determinística. Após timeout/retry,
  -- rejeitar origem já fundida, sem gerar outro snapshot nem histórico.
  PERFORM 1 FROM public.pessoas WHERE id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id)
    AND municipio_id=public.health_current_municipality_id() ORDER BY id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.pessoas WHERE id=p_pessoa_mantida_id AND municipio_id=public.health_current_municipality_id() AND situacao_cadastral<>'duplicada') THEN RAISE EXCEPTION 'Pessoa mantida inválida.' USING ERRCODE='23514';END IF;
  IF NOT EXISTS(SELECT 1 FROM public.pessoas WHERE id=p_pessoa_duplicada_id AND municipio_id=public.health_current_municipality_id() AND situacao_cadastral<>'duplicada') THEN RAISE EXCEPTION 'Pessoa de origem já fundida ou inválida.' USING ERRCODE='23514';END IF;
  IF EXISTS(SELECT 1 FROM public.census_family_members WHERE pessoa_id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id) AND canonical_municipality_id IS NOT NULL) OR EXISTS(SELECT 1 FROM app_private.acs_field_contacts WHERE pessoa_id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id)) OR EXISTS(SELECT 1 FROM app_private.health_needs WHERE pessoa_id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id)) OR EXISTS(SELECT 1 FROM app_private.health_demands WHERE pessoa_id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id)) OR EXISTS(SELECT 1 FROM app_private.acs_followups WHERE pessoa_id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id)) OR EXISTS(SELECT 1 FROM app_private.acs_esus_complements WHERE subject_type='PESSOA' AND subject_id IN(p_pessoa_mantida_id,p_pessoa_duplicada_id)) THEN RAISE EXCEPTION 'Identidade ACS exige revisão especializada, não fusão legada.' USING ERRCODE='42501';END IF;
  SELECT jsonb_build_object('duplicada', to_jsonb(p), 'identificadores', COALESCE((SELECT jsonb_agg(i) FROM public.pessoa_identificadores i WHERE i.pessoa_id = p.id), '[]'::jsonb))
    INTO v_snapshot FROM public.pessoas p WHERE p.id = p_pessoa_duplicada_id;
  UPDATE public.census_visits SET pessoa_id = p_pessoa_mantida_id WHERE pessoa_id = p_pessoa_duplicada_id;
  UPDATE public.census_agenda_tasks SET pessoa_id = p_pessoa_mantida_id WHERE pessoa_id = p_pessoa_duplicada_id;
  UPDATE public.census_family_members SET pessoa_id = p_pessoa_mantida_id WHERE pessoa_id = p_pessoa_duplicada_id;
  UPDATE public.pessoa_identificadores i SET pessoa_id = p_pessoa_mantida_id, updated_at = now(), version = i.version + 1
    WHERE i.pessoa_id = p_pessoa_duplicada_id
      AND NOT EXISTS (SELECT 1 FROM public.pessoa_identificadores x WHERE x.pessoa_id = p_pessoa_mantida_id AND x.tipo = i.tipo AND x.valor_hash = i.valor_hash AND x.situacao = 'ativo');
  UPDATE public.pessoas SET situacao_cadastral = 'duplicada', updated_at = now(), version = version + 1 WHERE id = p_pessoa_duplicada_id;
  INSERT INTO public.historico_deduplicacao_pessoa (pessoa_mantida_id, pessoa_fundida_id, motivo, evidencias, valores_anteriores, executada_por)
    VALUES (p_pessoa_mantida_id, p_pessoa_duplicada_id, p_motivo, jsonb_build_object('metodo','pessoas_fundir'), v_snapshot, auth.uid());
  UPDATE public.pessoa_duplicidade_candidatos SET status = 'fundida', analisada_por = auth.uid(), analisada_em = now()
    WHERE (pessoa_id = p_pessoa_mantida_id AND candidata_id = p_pessoa_duplicada_id)
       OR (pessoa_id = p_pessoa_duplicada_id AND candidata_id = p_pessoa_mantida_id);
  RETURN p_pessoa_mantida_id;
END;
$function$;
$ddl$; EXECUTE 'REVOKE EXECUTE ON FUNCTION public.pessoas_fundir(uuid,uuid,text) FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.pessoas_fundir(uuid,uuid,text) TO authenticated'; END IF; END $install$;
DO $$BEGIN IF to_regprocedure('public.acs_can_access_lot(uuid)') IS NOT NULL THEN
 EXECUTE 'CREATE OR REPLACE FUNCTION public.acs_can_access_lot(p_lot_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT app_private.acs_legacy_lot_scope(p_lot_id) AND public.census_user_can_access_lot(p_lot_id) $fn$';
 REVOKE EXECUTE ON FUNCTION public.acs_can_access_lot(uuid) FROM PUBLIC,anon;
 GRANT EXECUTE ON FUNCTION public.acs_can_access_lot(uuid) TO authenticated;
 END IF;END$$;
-- Isolar leitura nominal/PII de Censo legado por tenant quando há chave de lote ou domicílio.
DO $$DECLARE t text;BEGIN
 IF to_regclass('public.census_households') IS NOT NULL THEN CREATE POLICY acs_legacy_household_tenant ON public.census_households AS RESTRICTIVE FOR ALL TO authenticated USING(canonical_municipality_id IS NULL AND app_private.acs_legacy_lot_scope(lot_id)) WITH CHECK(canonical_municipality_id IS NULL AND app_private.acs_legacy_lot_scope(lot_id));END IF;
 IF to_regclass('public.census_families') IS NOT NULL AND to_regprocedure('public.census_user_can_access_household(uuid)') IS NOT NULL THEN CREATE POLICY acs_legacy_family_tenant ON public.census_families AS RESTRICTIVE FOR ALL TO authenticated USING(canonical_municipality_id IS NULL AND public.census_user_can_access_household(household_id)) WITH CHECK(canonical_municipality_id IS NULL AND public.census_user_can_access_household(household_id));END IF;
 IF to_regclass('public.census_population_history') IS NOT NULL THEN
 REVOKE SELECT ON public.census_population_history FROM PUBLIC,anon,authenticated;
 END IF;
 IF to_regclass('public.historico_deduplicacao_pessoa') IS NOT NULL THEN
 REVOKE SELECT ON public.historico_deduplicacao_pessoa FROM PUBLIC,anon,authenticated;
 END IF;
 IF to_regclass('public.pessoa_duplicidade_candidatos') IS NOT NULL THEN
 CREATE POLICY acs_duplicate_tenant ON public.pessoa_duplicidade_candidatos AS RESTRICTIVE FOR ALL TO authenticated USING(EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=pessoa_id AND p.municipio_id=public.health_current_municipality_id()) AND EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=candidata_id AND p.municipio_id=public.health_current_municipality_id())) WITH CHECK(EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=pessoa_id AND p.municipio_id=public.health_current_municipality_id()) AND EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=candidata_id AND p.municipio_id=public.health_current_municipality_id()));
 END IF;
 IF to_regclass('public.census_agenda_tasks') IS NOT NULL THEN
 CREATE POLICY acs_legacy_agenda_tenant ON public.census_agenda_tasks AS RESTRICTIVE FOR ALL TO authenticated USING(app_private.health_catalog_scope(municipality_id)) WITH CHECK(app_private.health_catalog_scope(municipality_id));
 END IF;
 IF to_regclass('public.census_visits') IS NOT NULL AND to_regprocedure('public.census_user_can_access_household(uuid)') IS NOT NULL THEN CREATE POLICY acs_legacy_visit_tenant ON public.census_visits AS RESTRICTIVE FOR ALL TO authenticated USING(public.census_user_can_access_household(household_id)) WITH CHECK(public.census_user_can_access_household(household_id));END IF;
END$$;
COMMIT;
