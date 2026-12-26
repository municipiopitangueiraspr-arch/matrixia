-- G03 L06/L07: preserve the legacy catalog/organization contracts; guard
-- structural/availability changes for both retaguarda and conversational UI.
-- The old catalog is global, so scoped administrators must never alter a row
-- with assignments or health structures outside the verified municipality.
BEGIN;

CREATE FUNCTION app_private.g03_structure_admin() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.governance_identity_ready()
 OR app_private.current_municipio_id() IS NULL
 OR NOT public.municipal_governance_is_admin() THEN
  RAISE EXCEPTION 'Administração municipal obrigatória' USING ERRCODE='42501';
 END IF;
END$$;

-- These technical entry points are present in versioned MatrixIA source.
-- More modules require a deployment mapping with its actual entry point;
-- a catalog edit alone cannot certify technical availability.
CREATE FUNCTION app_private.g03_technical_module_ready(p_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE p_id
  WHEN 'census' THEN to_regprocedure('public.health_acs_entry_profile()') IS NOT NULL
  WHEN 'compras' THEN to_regprocedure('public.compras_mesa_resumo()') IS NOT NULL
  WHEN 'biblioteca' THEN to_regprocedure('public.bib_pode_acessar()') IS NOT NULL
  ELSE false END
$$;

CREATE FUNCTION app_private.g03_org_descendants(p_id text) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE nodes(id) AS (
 SELECT p_id UNION SELECT u.id FROM public.municipal_org_units u JOIN nodes n ON u.parent_id=n.id
 ) SELECT id FROM nodes
$$;
CREATE FUNCTION app_private.g03_protected_module(p_id text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT lower(coalesce(p_id,'')) IN ('governanca','governance','governance-admin','system-admin','administracao-sistema')
$$;

CREATE FUNCTION app_private.g03_structure_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE parent_active boolean; parent_type text; structural boolean:=false; own_city uuid;
BEGIN
 -- Versioned deployment/migration writes have no end-user JWT. Normal
 -- authenticated mutations, including existing backoffice RPCs, use the guard.
 IF auth.uid() IS NULL THEN
  IF current_setting('role',true) IN ('anon','authenticated','service_role') THEN
   RAISE EXCEPTION 'Sessão administrativa obrigatória' USING ERRCODE='42501';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 END IF;
 PERFORM app_private.g03_structure_admin();
 PERFORM app_private.governance_lock_administrative_lifecycle();
 own_city:=app_private.current_municipio_id();
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Preserve o histórico; utilize inativação' USING ERRCODE='42501';
 END IF;
 -- Existing legacy save RPCs use UPSERT. The UPDATE trigger below
 -- validates the actual old/new row when an INSERT conflicts.
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='municipal_org_units' AND EXISTS(SELECT 1 FROM public.municipal_org_units WHERE id=NEW.id)
   THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='municipal_modules' AND EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=NEW.id)
   THEN RETURN NEW; END IF;
 END IF;
 IF TG_TABLE_NAME='municipal_org_units' THEN
  IF NEW.id IS NULL OR length(btrim(NEW.code)) NOT BETWEEN 1 AND 40 OR length(btrim(NEW.name)) NOT BETWEEN 2 AND 160
   OR length(coalesce(NEW.description,''))>500 OR NEW.code IS NULL OR NEW.name IS NULL OR NEW.unit_type IS NULL OR NEW.is_active IS NULL
   OR NEW.unit_type NOT IN ('MUNICIPIO','ORGAO','SECRETARIA','DEPARTAMENTO','DIVISAO','ASSESSORIA','COMISSAO','UNIDADE')
  THEN RAISE EXCEPTION 'Código, nome ou tipo inválido' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.municipal_org_units u WHERE u.id<>NEW.id
     AND (lower(btrim(u.code))=lower(btrim(NEW.code)) OR
      (u.parent_id IS NOT DISTINCT FROM NEW.parent_id AND
       lower(btrim(u.name))=lower(btrim(NEW.name)))))
  THEN RAISE EXCEPTION 'Código ou nome duplicado' USING ERRCODE='23505'; END IF;
  IF TG_OP='INSERT' AND NEW.unit_type='MUNICIPIO' THEN
   RAISE EXCEPTION 'A criação do núcleo municipal exige implantação institucional' USING ERRCODE='42501'; END IF;
  IF TG_OP='UPDATE' AND OLD.id IS DISTINCT FROM NEW.id THEN
   RAISE EXCEPTION 'Identidade estável da unidade' USING ERRCODE='23514';
  END IF;
  -- Always check parent existence/cycles. Legacy records with no parent
  -- are not silently reparented; new/non-root units require a parent.
  IF NEW.parent_id IS NOT NULL THEN
   SELECT u.is_active,u.unit_type INTO parent_active,parent_type
   FROM public.municipal_org_units u WHERE u.id=NEW.parent_id FOR SHARE;
   IF NOT FOUND OR (NEW.is_active AND parent_active IS NOT TRUE)
      OR NEW.parent_id IN (SELECT app_private.g03_org_descendants(NEW.id))
      OR NEW.unit_type='MUNICIPIO'
   THEN RAISE EXCEPTION 'Unidade superior inválida ou ciclo' USING ERRCODE='23514'; END IF;
   IF EXISTS(SELECT 1 FROM public.municipal_user_assignments a WHERE a.org_unit_id=NEW.parent_id AND NOT app_private.governance_admin_target(a.user_id))
   THEN RAISE EXCEPTION 'Unidade superior fora da alçada municipal' USING ERRCODE='42501'; END IF;
  ELSIF NEW.unit_type<>'MUNICIPIO' AND (TG_OP='INSERT' OR OLD.parent_id IS DISTINCT FROM NEW.parent_id OR OLD.unit_type IS DISTINCT FROM NEW.unit_type)
   THEN RAISE EXCEPTION 'Escolha a unidade superior' USING ERRCODE='23514';
  END IF;
  IF NEW.is_active IS FALSE AND EXISTS(SELECT 1 FROM public.municipal_org_units u WHERE u.parent_id=NEW.id AND u.is_active)
   THEN RAISE EXCEPTION 'Transfira ou inative as unidades subordinadas primeiro' USING ERRCODE='23514'; END IF;
  -- Do not reparent/type-change a live branch of the hierarchy: this would
  -- silently change delegation and geographic access. Inactivation of a
  -- leaf with assignments is permitted only with explicit impact review
  -- (legacy save gate + this rule + guarded MIA review).
  IF TG_OP='UPDATE' THEN
   structural := (OLD.parent_id,OLD.unit_type) IS DISTINCT FROM (NEW.parent_id,NEW.unit_type);
   IF OLD.unit_type='MUNICIPIO' AND (structural OR NEW.is_active IS FALSE) THEN
    RAISE EXCEPTION 'Núcleo municipal de recuperação protegido' USING ERRCODE='42501';
   END IF;
   IF EXISTS(SELECT 1 FROM public.municipal_user_assignments a
     WHERE a.org_unit_id IN (SELECT app_private.g03_org_descendants(NEW.id))
       AND NOT app_private.governance_admin_target(a.user_id))
    OR EXISTS(SELECT 1 FROM public.municipal_assignment_scopes s JOIN public.municipal_user_assignments a ON a.id=s.assignment_id
      WHERE s.scope_type IN ('ORG_UNIT','SECRETARIAT') AND s.scope_key IN (SELECT app_private.g03_org_descendants(NEW.id))
      AND NOT app_private.governance_admin_target(a.user_id))
    OR EXISTS(SELECT 1 FROM public.health_teams t LEFT JOIN public.municipalities m ON m.id=t.municipality_id
      WHERE t.org_unit_id IN (SELECT app_private.g03_org_descendants(NEW.id)) AND m.tenant_municipio_id IS DISTINCT FROM own_city)
    OR EXISTS(SELECT 1 FROM public.health_establishments e LEFT JOIN public.municipalities m ON m.id=e.municipality_id
      WHERE e.org_unit_id IN (SELECT app_private.g03_org_descendants(NEW.id)) AND m.tenant_municipio_id IS DISTINCT FROM own_city)
   THEN RAISE EXCEPTION 'Estrutura fora da alçada municipal' USING ERRCODE='42501'; END IF;
   IF OLD.is_active IS TRUE AND NEW.is_active IS FALSE AND EXISTS(
    SELECT 1 FROM public.municipal_assignment_scopes s JOIN public.municipal_user_assignments a ON a.id=s.assignment_id
    WHERE s.scope_type IN ('ORG_UNIT','SECRETARIAT') AND s.scope_key IN(SELECT app_private.g03_org_descendants(NEW.id))
      AND a.active AND (a.valid_until IS NULL OR a.valid_until>=current_date))
   THEN RAISE EXCEPTION 'Revise os escopos vigentes antes de inativar a unidade' USING ERRCODE='23514'; END IF;
   IF structural AND (EXISTS(SELECT 1 FROM public.municipal_user_assignments a WHERE a.org_unit_id IN(SELECT app_private.g03_org_descendants(NEW.id)) AND a.active AND (a.valid_until IS NULL OR a.valid_until>=current_date))
    OR EXISTS(SELECT 1 FROM public.municipal_assignment_scopes s JOIN public.municipal_user_assignments a ON a.id=s.assignment_id
      WHERE s.scope_type IN ('ORG_UNIT','SECRETARIAT') AND s.scope_key IN(SELECT app_private.g03_org_descendants(NEW.id)) AND a.active AND (a.valid_until IS NULL OR a.valid_until>=current_date)))
   THEN RAISE EXCEPTION 'Revise os vínculos vigentes antes de alterar a hierarquia' USING ERRCODE='23514'; END IF;
   IF (structural OR OLD.is_active IS DISTINCT FROM NEW.is_active) AND (
    EXISTS(SELECT 1 FROM public.health_teams t WHERE t.org_unit_id IN(SELECT app_private.g03_org_descendants(NEW.id)) AND t.active)
    OR EXISTS(SELECT 1 FROM public.health_establishments e WHERE e.org_unit_id IN(SELECT app_private.g03_org_descendants(NEW.id)) AND e.active))
   THEN RAISE EXCEPTION 'Revise os vínculos de estabelecimentos e equipes primeiro' USING ERRCODE='23514'; END IF;
   -- No implicit regrant: activating a disabled unit with still-valid
   -- assignments would silently restore access. End/review assignments first.
   IF OLD.is_active IS FALSE AND NEW.is_active IS TRUE AND EXISTS(
    SELECT 1 FROM public.municipal_user_assignments a WHERE a.org_unit_id=NEW.id AND a.active AND (a.valid_until IS NULL OR a.valid_until>=current_date))
   THEN RAISE EXCEPTION 'Revise os vínculos pendentes antes de reativar a unidade' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  IF NEW.id IS NULL OR NEW.label IS NULL OR length(btrim(NEW.label)) NOT BETWEEN 2 AND 200 OR NEW.is_ready IS NULL
   THEN RAISE EXCEPTION 'Módulo inválido' USING ERRCODE='22023'; END IF;
  IF app_private.g03_protected_module(NEW.id) AND NEW.is_ready IS FALSE THEN
   RAISE EXCEPTION 'Caminho administrativo de recuperação protegido' USING ERRCODE='42501';
  END IF;
  IF TG_OP='UPDATE' AND OLD.id IS DISTINCT FROM NEW.id THEN
   RAISE EXCEPTION 'Identidade estável do módulo' USING ERRCODE='23514'; END IF;
  IF NEW.is_ready AND (TG_OP='INSERT' OR OLD.is_ready IS DISTINCT FROM NEW.is_ready)
     AND NOT app_private.g03_technical_module_ready(NEW.id)
   THEN RAISE EXCEPTION 'Implantação técnica não confirmada' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.municipal_assignment_modules am JOIN public.municipal_user_assignments a ON a.id=am.assignment_id
    WHERE am.module_id=NEW.id AND NOT app_private.governance_admin_target(a.user_id))
   THEN RAISE EXCEPTION 'Catálogo fora da alçada municipal' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END$$;

CREATE TRIGGER g03_org_structure_guard BEFORE INSERT OR UPDATE OR DELETE ON public.municipal_org_units
 FOR EACH ROW EXECUTE FUNCTION app_private.g03_structure_guard();
CREATE TRIGGER g03_module_structure_guard BEFORE INSERT OR UPDATE OR DELETE ON public.municipal_modules
 FOR EACH ROW EXECUTE FUNCTION app_private.g03_structure_guard();

-- Use the same filtered effective-access source as backoffice. The
-- snapshot includes local active/future assignments and effective counts.
-- No target names, emails, tokens or row IDs of affected users are returned.
CREATE FUNCTION public.municipal_governance_mia_structure_context() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE data jsonb; snapshot text; own_city uuid; change_stamp jsonb;
BEGIN
 PERFORM app_private.g03_structure_admin();
 own_city:=app_private.current_municipio_id();
 WITH effective AS MATERIALIZED (SELECT * FROM public.municipal_governance_list_effective_access()),
 units AS (
  SELECT jsonb_build_object('id',u.id,'code',u.code,'name',u.name,'unit_type',u.unit_type,
   'description',u.description,'sort_order',u.sort_order,'is_active',u.is_active,'parent_id',u.parent_id,'updated_at',u.updated_at)||jsonb_build_object(
   'child_count',(SELECT count(*) FROM public.municipal_org_units c WHERE c.parent_id=u.id AND c.is_active),
   'assignment_count',(SELECT count(*) FROM public.municipal_user_assignments a WHERE a.org_unit_id IN(SELECT app_private.g03_org_descendants(u.id)) AND a.active AND (a.valid_until IS NULL OR a.valid_until>=current_date) AND app_private.governance_admin_target(a.user_id)),
   'effective_count',(SELECT count(*) FROM effective f WHERE f.org_unit_id IN(SELECT app_private.g03_org_descendants(u.id))),
   'team_count',(SELECT count(*) FROM public.health_teams t JOIN public.municipalities m ON m.id=t.municipality_id WHERE m.tenant_municipio_id=own_city AND t.active AND t.org_unit_id IN(SELECT app_private.g03_org_descendants(u.id))),
   'establishment_count',(SELECT count(*) FROM public.health_establishments e JOIN public.municipalities m ON m.id=e.municipality_id WHERE m.tenant_municipio_id=own_city AND e.active AND e.org_unit_id IN(SELECT app_private.g03_org_descendants(u.id)))
  ) j,u.id FROM public.municipal_org_units u
 ), modules AS (
  SELECT jsonb_build_object('id',m.id,'label',m.label,'description',m.description,'icon_name',m.icon_name,
   'status_label',m.status_label,'sort_order',m.sort_order,'is_ready',m.is_ready,'updated_at',m.updated_at)||jsonb_build_object(
   'technical_ready',app_private.g03_technical_module_ready(m.id),
   'protected',app_private.g03_protected_module(m.id),
   'assignment_count',(SELECT count(*) FROM public.municipal_assignment_modules am JOIN public.municipal_user_assignments a ON a.id=am.assignment_id WHERE am.module_id=m.id AND a.active AND (a.valid_until IS NULL OR a.valid_until>=current_date) AND app_private.governance_admin_target(a.user_id)),
   'effective_count',(SELECT count(*) FROM effective f WHERE f.module_id=m.id)
  ) j,m.id FROM public.municipal_modules m
 )
 SELECT jsonb_build_object('units',(SELECT coalesce(jsonb_agg(j ORDER BY id),'[]'::jsonb) FROM units),
  'modules',(SELECT coalesce(jsonb_agg(j ORDER BY id),'[]'::jsonb) FROM modules),
  'module_write_supported',to_regprocedure('public.municipal_governance_save_module(text,text,text,text,text,integer,boolean)') IS NOT NULL)
 INTO data;
 -- Include exact local assignment/scope state in the digest; a replacement
 -- affecting the same count must still invalidate the approved review.
 SELECT jsonb_build_object(
  'assignments',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id),'[]'::jsonb) FROM public.municipal_user_assignments a WHERE app_private.governance_admin_target(a.user_id)),
  'modules',(SELECT coalesce(jsonb_agg(to_jsonb(am) ORDER BY am.assignment_id,am.module_id),'[]'::jsonb) FROM public.municipal_assignment_modules am WHERE app_private.governance_admin_assignment(am.assignment_id)),
  'tasks',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.assignment_id,t.task_id),'[]'::jsonb) FROM public.municipal_assignment_tasks t WHERE app_private.governance_admin_assignment(t.assignment_id)),
  'scopes',(SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.assignment_id,s.scope_type,s.scope_key),'[]'::jsonb) FROM public.municipal_assignment_scopes s WHERE app_private.governance_admin_assignment(s.assignment_id))
 ) INTO change_stamp;
 snapshot:=md5(data::text||change_stamp::text||own_city::text||auth.uid()::text||current_date::text);
 RETURN data||jsonb_build_object('version',snapshot);
END$$;

CREATE FUNCTION app_private.g03_lock_structure_review(p_expected_version text,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;
BEGIN
 PERFORM app_private.g03_structure_admin();
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 400 OR p_expected_version IS NULL
 THEN RAISE EXCEPTION 'Revise a operação e informe o motivo' USING ERRCODE='22023'; END IF;
 -- Serialize with legacy catalog changes and scoped-grant updates. Lock
 -- before taking the server snapshot. Concurrent changes fail/retry safely.
 LOCK TABLE public.municipal_org_units,public.municipal_modules IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE public.municipal_user_assignments,public.municipal_assignment_modules,public.municipal_assignment_scopes,
  public.municipal_assignment_tasks,public.municipal_module_tasks,public.health_teams,public.health_establishments IN SHARE MODE;
 s:=public.municipal_governance_mia_structure_context();
 IF s->>'version' IS DISTINCT FROM p_expected_version THEN
  RAISE EXCEPTION 'Estrutura ou acessos alterados desde a revisão' USING ERRCODE='40001';
 END IF;
 RETURN s;
END$$;

CREATE FUNCTION public.municipal_governance_mia_save_org_unit(p_draft jsonb,p_expected_version text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb; old_row jsonb; desired_id text; fresh jsonb;
BEGIN
 s:=app_private.g03_lock_structure_review(p_expected_version,p_reason);
 IF p_draft IS NULL OR jsonb_typeof(p_draft)<>'object'
  OR jsonb_typeof(p_draft->'is_active') IS DISTINCT FROM 'boolean'
  OR jsonb_typeof(p_draft->'is_new') IS DISTINCT FROM 'boolean'
 THEN RAISE EXCEPTION 'Rascunho inválido' USING ERRCODE='22023'; END IF;
 desired_id:=lower(btrim(p_draft->>'id'));
 SELECT x INTO old_row FROM jsonb_array_elements(s->'units') x WHERE x->>'id'=desired_id;
 IF desired_id IS NULL OR length(desired_id) NOT BETWEEN 1 AND 120
  OR (p_draft->>'is_new')::boolean IS DISTINCT FROM (old_row IS NULL)
 THEN RAISE EXCEPTION 'Unidade mudou; selecione de novo' USING ERRCODE='40001'; END IF;
 PERFORM public.municipal_governance_save_org_unit(desired_id,nullif(p_draft->>'parent_id',''),p_draft->>'code',p_draft->>'name',
  p_draft->>'unit_type',coalesce(p_draft->>'description',''),coalesce((p_draft->>'sort_order')::integer,0),(p_draft->>'is_active')::boolean);
 s:=public.municipal_governance_mia_structure_context();
 SELECT x INTO fresh FROM jsonb_array_elements(s->'units') x WHERE x->>'id'=desired_id;
 IF fresh IS NULL THEN RAISE EXCEPTION 'Não foi possível conferir a unidade' USING ERRCODE='40001';END IF;
 INSERT INTO public.municipal_access_audit(actor_user_id,action,details)
 VALUES(auth.uid(),'ORG_UNIT_SAVE',jsonb_build_object('source','MIA_G03','municipality_id',app_private.current_municipio_id(),
  'id',desired_id,'before',old_row,'after',fresh,'justification',btrim(p_reason)));
 RETURN s;
END$$;

CREATE FUNCTION public.municipal_governance_mia_save_module(p_draft jsonb,p_expected_version text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb; old_row jsonb; fresh jsonb; desired_id text; enabled boolean;
BEGIN
 s:=app_private.g03_lock_structure_review(p_expected_version,p_reason);
 IF p_draft IS NULL OR jsonb_typeof(p_draft)<>'object' OR jsonb_typeof(p_draft->'is_ready') IS DISTINCT FROM 'boolean'
 THEN RAISE EXCEPTION 'Rascunho inválido' USING ERRCODE='22023'; END IF;
 IF (s->>'module_write_supported')::boolean IS NOT TRUE
 THEN RAISE EXCEPTION 'Contrato de disponibilidade indisponível' USING ERRCODE='42883'; END IF;
 desired_id:=p_draft->>'id';enabled:=(p_draft->>'is_ready')::boolean;
 SELECT x INTO old_row FROM jsonb_array_elements(s->'modules') x WHERE x->>'id'=desired_id;
 IF old_row IS NULL THEN RAISE EXCEPTION 'Escolha um módulo existente' USING ERRCODE='23514'; END IF;
 IF (old_row->>'is_ready')::boolean IS NOT DISTINCT FROM enabled THEN
  RETURN s; -- repeated unchanged operation: no audit/effect duplicated.
 END IF;
 -- Invoke exact existing backoffice contract (body is a legacy dependency).
 -- Keep all metadata, only update availability and its displayed status.
 PERFORM public.municipal_governance_save_module(desired_id,old_row->>'label',old_row->>'description',old_row->>'icon_name',
  CASE WHEN enabled THEN 'Disponível' ELSE 'Indisponível' END,coalesce((old_row->>'sort_order')::integer,0),enabled);
 s:=public.municipal_governance_mia_structure_context();
 SELECT x INTO fresh FROM jsonb_array_elements(s->'modules') x WHERE x->>'id'=desired_id;
 IF fresh IS NULL OR (fresh->>'is_ready')::boolean IS DISTINCT FROM enabled
 THEN RAISE EXCEPTION 'Disponibilidade não confirmada' USING ERRCODE='40001'; END IF;
 INSERT INTO public.municipal_access_audit(actor_user_id,action,details)
 VALUES(auth.uid(),'MODULE_SAVE',jsonb_build_object('source','MIA_G03','municipality_id',app_private.current_municipio_id(),
  'id',desired_id,'before',old_row,'after',fresh,'justification',btrim(p_reason)));
 RETURN s;
END$$;

REVOKE ALL ON FUNCTION app_private.g03_structure_admin(),app_private.g03_technical_module_ready(text),
 app_private.g03_org_descendants(text),app_private.g03_protected_module(text),app_private.g03_structure_guard(),
 app_private.g03_lock_structure_review(text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.municipal_governance_mia_structure_context(),
 public.municipal_governance_mia_save_org_unit(jsonb,text,text),public.municipal_governance_mia_save_module(jsonb,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_governance_mia_structure_context(),
 public.municipal_governance_mia_save_org_unit(jsonb,text,text),public.municipal_governance_mia_save_module(jsonb,text,text) TO authenticated;
-- Remove anon's legacy EXECUTE if present. Keep authenticated's existing
-- contracts/roles; the shared trigger now protects changes in either surface.
DO $$ BEGIN
 IF to_regprocedure('public.municipal_governance_save_module(text,text,text,text,text,integer,boolean)') IS NOT NULL THEN
  REVOKE EXECUTE ON FUNCTION public.municipal_governance_save_module(text,text,text,text,text,integer,boolean) FROM PUBLIC,anon;
  GRANT EXECUTE ON FUNCTION public.municipal_governance_save_module(text,text,text,text,text,integer,boolean) TO authenticated;
 END IF;
END $$;
COMMIT;
