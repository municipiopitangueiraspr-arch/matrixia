-- G03 L04/L05: catalog-driven delegation and reviewed scope changes.
-- Existing module-specific authorization remains the source of truth.
BEGIN;
CREATE FUNCTION public.municipal_governance_mia_delegable_modules()
RETURNS TABLE(id text,label text,is_ready boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.governance_identity_ready()
 OR app_private.current_municipio_id() IS NULL
 THEN RAISE EXCEPTION 'Contexto de acesso inválido' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT m.id,m.label::text,m.is_ready
 FROM public.municipal_modules m
 WHERE public.municipal_governance_is_admin() OR EXISTS(
   SELECT 1 FROM public.municipal_user_assignments a
   JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id=m.id
   JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active AND o.unit_type='SECRETARIA'
   JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
   WHERE a.user_id=app_private.current_user_id() AND a.active AND a.role_id='UNIT_MANAGER'
   AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date))
 ORDER BY m.label,m.id;
END $$;

-- Only scope types with an identifiable canonical catalog can be edited
-- from the guided journey. These records are additional metadata: they do
-- not substitute health professional lotation or grant new modules/tasks.
CREATE FUNCTION app_private.governance_mia_scope_options_for(p_unit text,p_modules text[])
RETURNS TABLE(scope_type text,scope_key text,label text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE descendants(id,name) AS (
   SELECT o.id,o.name::text FROM public.municipal_org_units o WHERE o.id=p_unit AND o.is_active
   UNION SELECT o.id,o.name::text FROM public.municipal_org_units o
     JOIN descendants d ON d.id=o.parent_id WHERE o.is_active
 ), ancestors(id,name,parent_id,unit_type) AS (
   SELECT o.id,o.name::text,o.parent_id,o.unit_type FROM public.municipal_org_units o
     WHERE o.id=p_unit AND o.is_active
   UNION SELECT o.id,o.name::text,o.parent_id,o.unit_type FROM public.municipal_org_units o
     JOIN ancestors a ON a.parent_id=o.id WHERE o.is_active
 )
 SELECT 'ORG_UNIT'::text,d.id,d.name FROM descendants d
 UNION SELECT 'SECRETARIAT',a.id,a.name FROM ancestors a
 WHERE a.unit_type='SECRETARIA' AND EXISTS(SELECT 1 FROM public.municipal_secretariats s WHERE s.id=a.id AND s.is_active)
 UNION SELECT 'MODULE',m.id,m.label::text FROM public.municipal_modules m
 WHERE m.id=ANY(p_modules) AND m.is_ready;
$$;
CREATE FUNCTION public.municipal_governance_mia_scope_destination_options(p_org_unit_id text,p_module_ids text[])
RETURNS TABLE(scope_type text,scope_key text,label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.municipal_governance_is_admin() OR app_private.current_municipio_id() IS NULL
 THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501'; END IF;
 IF p_org_unit_id IS NULL OR p_module_ids IS NULL OR cardinality(p_module_ids)>200
 OR NOT EXISTS(SELECT 1 FROM public.municipal_org_units WHERE id=p_org_unit_id AND is_active)
 OR EXISTS(SELECT 1 FROM unnest(p_module_ids) m WHERE NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=m AND is_ready))
 THEN RAISE EXCEPTION 'Vínculo ou catálogo inválido' USING ERRCODE='23514'; END IF;
 RETURN QUERY SELECT * FROM app_private.governance_mia_scope_options_for(p_org_unit_id,p_module_ids);
END $$;
CREATE FUNCTION app_private.governance_mia_scope_options(p_assignment uuid)
RETURNS TABLE(scope_type text,scope_key text,label text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT o.* FROM public.municipal_user_assignments a CROSS JOIN LATERAL
  app_private.governance_mia_scope_options_for(a.org_unit_id,
    ARRAY(SELECT am.module_id FROM public.municipal_assignment_modules am WHERE am.assignment_id=a.id)) o
 WHERE a.id=p_assignment;
$$;
CREATE FUNCTION app_private.governance_mia_assignment_scope_signature(p_assignment uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('assignment_id',a.id,'user_id',a.user_id,'org_unit_id',a.org_unit_id,'role_id',a.role_id,
  'active',a.active,'valid_from',a.valid_from,'valid_until',a.valid_until,
  'module_ids',coalesce((SELECT jsonb_agg(am.module_id ORDER BY am.module_id COLLATE "C")
    FROM public.municipal_assignment_modules am WHERE am.assignment_id=a.id),'[]'::jsonb))
 FROM public.municipal_user_assignments a WHERE a.id=p_assignment;
$$;
CREATE FUNCTION public.municipal_governance_mia_scope_context(p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE signature jsonb; baseline jsonb; options jsonb; diagnosis jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.governance_admin_assignment(p_assignment_id)
 THEN RAISE EXCEPTION 'Atribuição fora do contexto municipal' USING ERRCODE='42501'; END IF;
 signature:=app_private.governance_mia_assignment_scope_signature(p_assignment_id);
 SELECT coalesce(jsonb_agg(jsonb_build_object('scope_type',q.scope_type,'scope_key',q.scope_key,
  'label',q.label) ORDER BY q.scope_type COLLATE "C",q.scope_key COLLATE "C"),'[]'::jsonb)
 INTO options FROM app_private.governance_mia_scope_options(p_assignment_id) q;
 SELECT coalesce(jsonb_agg(jsonb_build_object('scope_type',s.scope_type,'scope_key',s.scope_key,
  'label',coalesce(q.label,'Escopo histórico (preservado)'),'supported',q.scope_key IS NOT NULL)
  ORDER BY s.scope_type COLLATE "C",s.scope_key COLLATE "C"),'[]'::jsonb)
 INTO baseline FROM public.municipal_assignment_scopes s LEFT JOIN app_private.governance_mia_scope_options(p_assignment_id) q
 ON q.scope_type=s.scope_type AND q.scope_key=s.scope_key WHERE s.assignment_id=p_assignment_id;
 IF signature->>'role_id'='ACS' THEN
  diagnosis:=app_private.governance_acs_assignment_diagnosis(p_assignment_id,app_private.current_municipio_id());
 END IF;
 RETURN jsonb_build_object('assignment_id',p_assignment_id,'assignment_signature',signature,
  'scopes',baseline,'options',options,'acs_diagnosis',diagnosis);
END $$;

-- Serialize existing retaguarda scope writes with reviewed G03 edits.
-- Compatibility: CUSTOM and historical types retain the legacy contract;
-- no new unsupported type is available in G03. A duplicate is not a write.
CREATE OR REPLACE FUNCTION public.municipal_governance_save_assignment_scope(p_assignment_id uuid,p_scope_type text,p_scope_key text,p_justification text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE typ text:=nullif(btrim(p_scope_type),''); k text:=nullif(btrim(p_scope_key),''); target integer; changed integer;
BEGIN
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_assignment(p_assignment_id) THEN
  RAISE EXCEPTION 'Atribuição fora do município' USING ERRCODE='42501';END IF;
 SELECT a.user_id INTO target FROM public.municipal_user_assignments a WHERE a.id=p_assignment_id FOR UPDATE;
 IF NOT FOUND OR typ IS NULL OR k IS NULL THEN
  RAISE EXCEPTION 'Atribuição, tipo e chave do escopo são obrigatórios' USING ERRCODE='22023';END IF;
 -- Preserve the legacy municipality capability only within this actor's
 -- explicitly mapped health municipality; never create other-city scope.
 IF typ='municipality' AND NOT EXISTS(SELECT 1 FROM public.municipalities m
  WHERE m.id::text=k AND m.active AND m.tenant_municipio_id=app_private.current_municipio_id())
 THEN RAISE EXCEPTION 'Município fora do contexto' USING ERRCODE='42501';END IF;
 INSERT INTO public.municipal_assignment_scopes(assignment_id,scope_type,scope_key)
 VALUES(p_assignment_id,typ,k) ON CONFLICT(assignment_id,scope_type,scope_key) DO NOTHING;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>0 THEN INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(auth.uid(),target,p_assignment_id,'SCOPE_SAVE',jsonb_build_object('scope_type',typ,'scope_key',k,
   'municipality_id',app_private.current_municipio_id(),'justification',nullif(btrim(p_justification),''),
   'before',NULL,'after',jsonb_build_object('scope_type',typ,'scope_key',k)));END IF;
END $$;
CREATE OR REPLACE FUNCTION public.municipal_governance_delete_assignment_scope(p_assignment_id uuid,p_scope_type text,p_scope_key text,p_justification text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target integer; changed integer;
BEGIN
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_assignment(p_assignment_id) THEN
  RAISE EXCEPTION 'Atribuição fora do município' USING ERRCODE='42501';END IF;
 SELECT a.user_id INTO target FROM public.municipal_user_assignments a WHERE a.id=p_assignment_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Atribuição indisponível' USING ERRCODE='42501';END IF;
 DELETE FROM public.municipal_assignment_scopes
 WHERE assignment_id=p_assignment_id AND scope_type=p_scope_type AND scope_key=p_scope_key;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>0 THEN INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(auth.uid(),target,p_assignment_id,'SCOPE_DELETE',jsonb_build_object('scope_type',p_scope_type,'scope_key',p_scope_key,
  'municipality_id',app_private.current_municipio_id(),'justification',nullif(btrim(p_justification),''),
  'before',jsonb_build_object('scope_type',p_scope_type,'scope_key',p_scope_key),'after',NULL));END IF;
END $$;

-- Desired set (not a list of incremental effects) and exact reviewed
-- assignment/scopes must match. Reuse existing scope writes atomically.
CREATE FUNCTION public.municipal_governance_mia_save_scopes(
 p_assignment_id uuid,p_scopes jsonb,p_expected_scopes jsonb,p_expected_assignment jsonb,p_justification text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c jsonb; actual jsonb; wanted jsonb; old jsonb; item jsonb;
BEGIN
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_assignment(p_assignment_id) THEN
  RAISE EXCEPTION 'Atribuição fora do município' USING ERRCODE='42501';END IF;
 IF p_scopes IS NULL OR jsonb_typeof(p_scopes)<>'array' OR p_expected_scopes IS NULL OR jsonb_typeof(p_expected_scopes)<>'array'
 OR length(btrim(coalesce(p_justification,''))) NOT BETWEEN 3 AND 400 THEN
  RAISE EXCEPTION 'Informe escopos e justificativa' USING ERRCODE='22023';END IF;
 IF jsonb_array_length(p_scopes)>200 OR jsonb_array_length(p_expected_scopes)>200 OR EXISTS(
 SELECT 1 FROM jsonb_array_elements(p_scopes) x WHERE jsonb_typeof(x)<>'object'
 OR coalesce(jsonb_typeof(x->'scope_type'),'')<>'string' OR coalesce(jsonb_typeof(x->'scope_key'),'')<>'string'
 OR length(x->>'scope_type') NOT BETWEEN 1 AND 100 OR length(x->>'scope_key') NOT BETWEEN 1 AND 400
 ) THEN RAISE EXCEPTION 'Escopos inválidos' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.municipal_user_assignments WHERE id=p_assignment_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.governance_admin_assignment(p_assignment_id) THEN
  RAISE EXCEPTION 'Atribuição indisponível' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.municipal_user_assignments a JOIN public.usuarios u ON u.id=a.user_id
 WHERE a.id=p_assignment_id AND a.active IS TRUE AND u.ativo IS TRUE) THEN
  RAISE EXCEPTION 'Conta ou vínculo inativo; consulte sem alterar escopos' USING ERRCODE='42501';END IF;
 c:=public.municipal_governance_mia_scope_context(p_assignment_id);
 SELECT coalesce(jsonb_agg(jsonb_build_object('scope_type',s->>'scope_type','scope_key',s->>'scope_key')
 ORDER BY (s->>'scope_type') COLLATE "C",(s->>'scope_key') COLLATE "C"),'[]'::jsonb)
 INTO actual FROM jsonb_array_elements(c->'scopes') s;
 IF actual IS DISTINCT FROM p_expected_scopes OR (c->'assignment_signature') IS DISTINCT FROM p_expected_assignment THEN
  RAISE EXCEPTION 'Escopos ou permissão alterados desde a revisão' USING ERRCODE='40001';END IF;
 SELECT coalesce(jsonb_agg(s ORDER BY (s->>'scope_type') COLLATE "C",(s->>'scope_key') COLLATE "C"),'[]'::jsonb) INTO wanted
 FROM (SELECT DISTINCT jsonb_build_object('scope_type',x->>'scope_type','scope_key',x->>'scope_key') s FROM jsonb_array_elements(p_scopes) x) z;
 IF jsonb_array_length(wanted)<>jsonb_array_length(p_scopes) THEN
  RAISE EXCEPTION 'Escopo duplicado' USING ERRCODE='23514';END IF;
 -- A historical/unsupported scope (including actual municipality grants)
 -- cannot silently disappear or be created through a generic unit editor.
 FOR item IN SELECT value FROM jsonb_array_elements(c->'scopes') LOOP
  old:=jsonb_build_object('scope_type',item->>'scope_type','scope_key',item->>'scope_key');
  IF NOT (item->>'supported')::boolean AND NOT wanted @> jsonb_build_array(old) THEN
   RAISE EXCEPTION 'Escopo histórico precisa de revisão especializada' USING ERRCODE='42501';END IF;
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(wanted) LOOP
  IF NOT actual @> jsonb_build_array(item) AND NOT EXISTS(
    SELECT 1 FROM app_private.governance_mia_scope_options(p_assignment_id) q
    WHERE q.scope_type=item->>'scope_type' AND q.scope_key=item->>'scope_key') THEN
   RAISE EXCEPTION 'Escopo fora do vínculo ou indisponível' USING ERRCODE='42501';END IF;
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(wanted) LOOP
  IF NOT actual @> jsonb_build_array(item) THEN
   PERFORM public.municipal_governance_save_assignment_scope(p_assignment_id,item->>'scope_type',item->>'scope_key',p_justification);
  END IF;
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(actual) LOOP
  IF NOT wanted @> jsonb_build_array(item) THEN
   PERFORM public.municipal_governance_delete_assignment_scope(p_assignment_id,item->>'scope_type',item->>'scope_key',p_justification);
  END IF;
 END LOOP;
 RETURN public.municipal_governance_mia_scope_context(p_assignment_id);
END $$;
-- The original G01 reviewed delegation RPC remains the write entry.
-- Serialize with administrator lifecycle/catalog changes before checking
-- the manager again. Preserve the pre-existing module-specific mutation.
CREATE OR REPLACE FUNCTION public.municipal_governance_mia_save_scoped_tasks(
 p_assignment_id uuid,p_module_id text,p_task_ids text[],p_justification text,p_expected_task_ids text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actual text[];
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.governance_manages_assignment(p_assignment_id,p_module_id)
 THEN RAISE EXCEPTION 'Atribuição fora do seu escopo' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(20261225,81);
 PERFORM 1 FROM public.usuarios WHERE uuid=auth.uid() FOR SHARE;
 PERFORM 1 FROM public.municipal_user_assignments WHERE user_id=app_private.current_user_id() ORDER BY id FOR SHARE;
 PERFORM 1 FROM public.municipal_modules WHERE id=p_module_id FOR SHARE;
 PERFORM 1 FROM public.municipal_module_tasks WHERE module_id=p_module_id ORDER BY id FOR SHARE;
 PERFORM 1 FROM public.municipal_user_assignments WHERE id=p_assignment_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.governance_manages_assignment(p_assignment_id,p_module_id)
 THEN RAISE EXCEPTION 'Atribuição fora do seu escopo' USING ERRCODE='42501';END IF;
 SELECT coalesce(array_agg(at.task_id ORDER BY at.task_id COLLATE "C"),'{}') INTO actual
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id
 WHERE at.assignment_id=p_assignment_id AND t.module_id=p_module_id AND t.is_active AND at.active
 AND (at.valid_until IS NULL OR at.valid_until>=current_date);
 IF p_expected_task_ids IS NULL OR actual IS DISTINCT FROM ARRAY(SELECT DISTINCT x COLLATE "C" FROM unnest(p_expected_task_ids) x ORDER BY x COLLATE "C")
 THEN RAISE EXCEPTION 'Concessões alteradas desde a revisão' USING ERRCODE='40001';END IF;
 RETURN app_private.governance_save_scoped_tasks(p_assignment_id,p_module_id,p_task_ids,p_justification);
END $$;
REVOKE ALL ON FUNCTION app_private.governance_mia_scope_options_for(text,text[]),app_private.governance_mia_scope_options(uuid),
 app_private.governance_mia_assignment_scope_signature(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.municipal_governance_mia_delegable_modules(),
 public.municipal_governance_mia_scope_destination_options(text,text[]),public.municipal_governance_mia_scope_context(uuid),
 public.municipal_governance_mia_save_scopes(uuid,jsonb,jsonb,jsonb,text),
 public.municipal_governance_save_assignment_scope(uuid,text,text,text),public.municipal_governance_delete_assignment_scope(uuid,text,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_governance_mia_delegable_modules(),
 public.municipal_governance_mia_scope_destination_options(text,text[]),public.municipal_governance_mia_scope_context(uuid),
 public.municipal_governance_mia_save_scopes(uuid,jsonb,jsonb,jsonb,text),
 public.municipal_governance_save_assignment_scope(uuid,text,text,text),public.municipal_governance_delete_assignment_scope(uuid,text,text,text)
 TO authenticated;
COMMIT;
