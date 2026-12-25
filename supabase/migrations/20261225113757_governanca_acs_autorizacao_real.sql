-- Governança: permissão de jornada ACS derivada da mesma atribuição de
-- papel/módulo/tarefa, não do bypass genérico de administrador.
BEGIN;
CREATE FUNCTION app_private.governance_acs_task_ids()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE health_units(id) AS (
   SELECT o.id FROM public.municipal_org_units o
   WHERE o.id='ssvs' AND o.unit_type='SECRETARIA' AND o.is_active
   UNION SELECT o.id FROM public.municipal_org_units o JOIN health_units p ON p.id=o.parent_id WHERE o.is_active
 ), professional_org(id) AS (
   SELECT coalesce(t.org_unit_id,e.org_unit_id,'ssvs')
   FROM public.health_professional_assignments h
   JOIN public.health_professionals pr ON (pr.municipality_id,pr.id)=(h.municipality_id,h.professional_id)
   JOIN public.health_teams t ON (t.municipality_id,t.id)=(h.municipality_id,h.team_id)
   JOIN public.health_establishments e ON (e.municipality_id,e.id)=(h.municipality_id,h.establishment_id)
   JOIN public.municipalities mu ON mu.id=h.municipality_id AND mu.active
   WHERE pr.user_id=app_private.current_user_id() AND pr.active AND h.active AND h.role_id='ACS'
   AND h.microarea_id IS NOT NULL AND t.active AND e.active AND t.establishment_id=e.id
   AND mu.tenant_municipio_id=app_private.current_municipio_id()
   AND app_private.health_catalog_today(h.municipality_id) BETWEEN h.valid_from AND coalesce(h.valid_until,app_private.health_catalog_today(h.municipality_id))
 ), professional_ancestry(id) AS (
   SELECT o.id FROM public.municipal_org_units o JOIN professional_org p ON p.id=o.id WHERE o.is_active
   UNION SELECT parent.id FROM public.municipal_org_units parent
   JOIN public.municipal_org_units child ON child.parent_id=parent.id
   JOIN professional_ancestry a ON a.id=child.id WHERE parent.is_active
 ), eligible AS (
   SELECT a.id FROM public.municipal_user_assignments a
   JOIN health_units o ON o.id=a.org_unit_id
   JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
   JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id='census'
   JOIN public.municipal_modules m ON m.id=am.module_id
   WHERE a.user_id=app_private.current_user_id() AND a.role_id='ACS' AND a.active
   AND a.org_unit_id IN(SELECT id FROM professional_ancestry)
   AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
   AND app_private.governance_identity_ready()
   AND app_private.current_municipio_id() IS NOT NULL
   AND app_private.current_municipio_id()=app_private.governance_municipio_for_actor(auth.uid())
 )
 SELECT coalesce(array_agg(DISTINCT t.id ORDER BY t.id),'{}'::text[])
 FROM eligible a
 JOIN public.municipal_assignment_tasks at ON at.assignment_id=a.id AND at.active
 JOIN public.municipal_module_tasks t ON t.id=at.task_id AND t.module_id='census' AND t.is_active
 WHERE t.id LIKE 'acs.%' AND current_date BETWEEN coalesce(at.valid_from,current_date) AND coalesce(at.valid_until,current_date)
$$;
CREATE FUNCTION app_private.governance_acs_has_any(VARIADIC p_tasks text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(app_private.governance_acs_task_ids() && p_tasks,false)
$$;
CREATE FUNCTION app_private.governance_acs_require(VARIADIC p_tasks text[])
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app_private.governance_acs_has_any(VARIADIC p_tasks) THEN
  RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501';
 END IF;
END$$;
-- Resumo de acesso somente do próprio usuário com vínculo territorial vigente.
CREATE FUNCTION app_private.governance_acs_effective_tasks()
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM app_private.health_acs_field_context();
 RETURN app_private.governance_acs_task_ids();
END$$;
CREATE FUNCTION public.municipal_governance_acs_effective_tasks()
RETURNS text[] LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_acs_effective_tasks()
$$;
REVOKE ALL ON FUNCTION app_private.governance_acs_task_ids(),app_private.governance_acs_has_any(text[]),
 app_private.governance_acs_require(text[]),app_private.governance_acs_effective_tasks(),
 public.municipal_governance_acs_effective_tasks() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.governance_acs_effective_tasks(), public.municipal_governance_acs_effective_tasks() TO authenticated;
-- A busca contextual da jornada abaixo NÃO reutiliza o diretório amplo.
-- Exige 3 caracteres e limita a projeção a dez alvos; não retorna CPF/CNS,
-- composição, histórico ou contagens. A operação final revalida o sujeito.
CREATE FUNCTION app_private.governance_acs_visit_subjects(p_kind text,p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; q text:=lower(btrim(coalesce(p_query,''))); result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.agendar','acs.visita.registrar');
 IF p_kind NOT IN('DOMICILIO','FAMILIA','PESSOA') OR p_kind IS NULL OR length(q) NOT BETWEEN 3 AND 100
 THEN RAISE EXCEPTION 'Informe pelo menos três caracteres para procurar.' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Mapa operacional indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.id),'[]') INTO result FROM (
 SELECT s.id,s.label,s.context FROM (
  SELECT h.id,h.unit_reference label,h.registry_code context FROM app_private.acs_current_households h
   WHERE p_kind='DOMICILIO' AND h.municipality_id=c.municipality_id AND h.microarea_id=c.microarea_id
  UNION ALL SELECT f.id,f.family_reference,f.unit_reference FROM app_private.acs_current_families f
   WHERE p_kind='FAMILIA' AND f.municipality_id=c.municipality_id AND f.microarea_id=c.microarea_id
  UNION ALL SELECT p.id,p.name,p.family_reference FROM app_private.acs_current_people p
   WHERE p_kind='PESSOA' AND p.municipality_id=c.municipality_id AND p.microarea_id=c.microarea_id
 ) s WHERE strpos(lower(s.label),q)>0 AND app_private.acs_contact_try_subject(p_kind,s.id) IS NOT NULL
 ORDER BY s.label,s.id LIMIT 10)x;
 RETURN result;
END$$;
CREATE FUNCTION public.health_acs_visit_subjects(p_kind text,p_query text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_acs_visit_subjects(p_kind,p_query)
$$;
REVOKE ALL ON FUNCTION app_private.governance_acs_visit_subjects(text,text),public.health_acs_visit_subjects(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.governance_acs_visit_subjects(text,text),public.health_acs_visit_subjects(text,text) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.health_acs_field_context()
RETURNS TABLE(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; t uuid; n integer;
BEGIN
 IF cardinality(app_private.governance_acs_task_ids())=0 THEN RAISE EXCEPTION 'Nenhuma jornada ACS autorizada.' USING ERRCODE='42501'; END IF;
 IF auth.uid() IS NULL OR current_setting('role',true) IS DISTINCT FROM 'authenticated' THEN
   RAISE EXCEPTION 'Sessão ACS autenticada necessária.' USING ERRCODE='42501'; END IF;
 hm:=public.health_current_municipality_id();t:=app_private.current_municipio_id();
 IF hm IS NULL OR t IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Município de atuação indefinido.' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO n FROM public.health_professional_assignments a JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
 WHERE a.municipality_id=hm AND p.user_id=app_private.current_user_id() AND p.active AND a.role_id='ACS' AND a.active
 AND a.microarea_id IS NOT NULL AND a.valid_from<=app_private.health_catalog_today(hm)
 AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(hm));
 IF n<>1 THEN RAISE EXCEPTION 'É necessária uma única atribuição ACS vigente de microárea.' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT hm,t,ma.id,ma.code,ma.name,te.name,e.name,a.id,
 (SELECT v.id FROM territorio_previa.versoes_cartograficas v WHERE v.municipio_id=t AND v.estado='PUBLICADA')
 FROM public.health_professional_assignments a JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
 JOIN public.health_microareas ma ON (ma.municipality_id,ma.id)=(a.municipality_id,a.microarea_id)
 JOIN public.health_teams te ON (te.municipality_id,te.id)=(a.municipality_id,a.team_id)
 JOIN public.health_establishments e ON (e.municipality_id,e.id)=(a.municipality_id,a.establishment_id)
 WHERE a.municipality_id=hm AND p.user_id=app_private.current_user_id() AND p.active AND a.role_id='ACS' AND a.active
 AND a.valid_from<=app_private.health_catalog_today(hm) AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(hm))
 AND app_private.health_acs_can_access_microarea(hm,ma.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'A atribuição ACS não está operacional.' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION app_private.health_acs_plan_visit(p_operation uuid,p_kind text,p_subject uuid,p_date date,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;t app_private.acs_field_tasks;d date;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.agendar');
 s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE created_by=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF(t.subject_type,t.subject_id,t.kind,t.reason,t.municipality_id) IS DISTINCT FROM(p_kind,p_subject,'VISITA',btrim(p_reason),(s->>'municipality_id')::uuid) OR t.plan_input IS DISTINCT FROM jsonb_build_object('date',p_date,'days',p_days) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);END IF;
 d:=app_private.acs_due_date((s->>'municipality_id')::uuid,p_date,p_days);
 t:=app_private.acs_new_task(p_operation,(s->>'municipality_id')::uuid,p_kind,p_subject,'VISITA',d,p_reason);
 UPDATE app_private.acs_field_tasks SET plan_input=jsonb_build_object('date',p_date,'days',p_days) WHERE id=t.id;
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_change_task(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_date date,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_field_tasks;e app_private.acs_task_events;s jsonb;old date;d date;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.reprogramar');
 IF p_operation IS NULL OR p_action IS NULL OR p_action NOT IN('REPROGRAMADA','CANCELADA') OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Alteração inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE id=p_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Tarefa indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject(t.subject_type,t.subject_id);
 IF t.municipality_id IS DISTINCT FROM(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Tarefa indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM app_private.acs_task_events WHERE task_id=t.id AND operation_id=p_operation;
 IF FOUND THEN IF e.action<>p_action OR e.actor_uid<>auth.uid() OR e.reason<>btrim(p_reason) OR e.version<>p_expected+1 OR e.change_input IS DISTINCT FROM jsonb_build_object('date',p_date,'days',p_days) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);END IF;
 IF t.status<>'ABERTA' OR t.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Tarefa alterada.' USING ERRCODE='40001';END IF;
 old:=t.due_date;IF p_action='REPROGRAMADA' THEN d:=app_private.acs_due_date(t.municipality_id,p_date,p_days);ELSE d:=old;END IF;
 UPDATE app_private.acs_field_tasks SET due_date=d,status=CASE WHEN p_action='CANCELADA' THEN 'CANCELADA' ELSE status END,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,change_input) VALUES(t.id,t.version,p_operation,auth.uid(),p_action,old,d,btrim(p_reason),jsonb_build_object('date',p_date,'days',p_days));
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_record_contact(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;hm uuid;a public.health_professional_assignments;e app_private.acs_field_contacts;t app_private.acs_field_tasks;due date;req jsonb;old date;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.registrar');
 s:=app_private.acs_contact_subject(p_kind,p_subject);hm:=(s->>'municipality_id')::uuid;
 IF p_operation IS NULL OR (p_task IS NULL)<>(p_task_version IS NULL) THEN RAISE EXCEPTION 'Operação incompleta.' USING ERRCODE='22023';END IF;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_notes:=nullif(btrim(p_notes),'');p_return_reason:=nullif(btrim(p_return_reason),'');
 req:=jsonb_build_object('kind',p_kind,'subject',p_subject,'task',p_task,'task_version',p_task_version,'date',p_date,'time',p_time,'mode',p_mode,'outcome',p_outcome,'reasons',p_reasons,'source',p_source,'report',p_report,'guidance',p_guidance,'notes',p_notes,'return_date',p_return_date,'return_days',p_return_days,'return_reason',p_return_reason);
 SELECT * INTO e FROM app_private.acs_field_contacts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 IF e.initial_request IS DISTINCT FROM req OR e.municipality_id<>hm THEN RAISE EXCEPTION 'Operação reutilizada com dados diferentes.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);END IF;
 SELECT * INTO a FROM public.health_professional_assignments WHERE id=(s->>'assignment_id')::uuid;
 IF p_date IS NULL OR p_date>app_private.health_catalog_today(hm) OR p_date<a.valid_from OR(a.valid_until IS NOT NULL AND p_date>a.valid_until) THEN RAISE EXCEPTION 'Data fora da atribuição vigente.' USING ERRCODE='22023';END IF;
 PERFORM app_private.acs_validate_contact(p_kind,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes);
 IF p_return_date IS NOT NULL OR p_return_days IS NOT NULL THEN
 due:=app_private.acs_due_date(hm,p_return_date,p_return_days);IF length(coalesce(p_return_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe o motivo do retorno.' USING ERRCODE='22023';END IF;
 ELSIF p_return_reason IS NOT NULL THEN RAISE EXCEPTION 'Informe o prazo do retorno.' USING ERRCODE='22023';END IF;
 IF p_task IS NOT NULL THEN
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE id=p_task AND municipality_id=hm AND subject_type=p_kind AND subject_id=p_subject FOR UPDATE;
 IF NOT FOUND OR t.status<>'ABERTA' OR t.version IS DISTINCT FROM p_task_version THEN RAISE EXCEPTION 'Tarefa indisponível ou alterada.' USING ERRCODE='40001';END IF;END IF;
 INSERT INTO app_private.acs_field_contacts(operation_id,actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,professional_id,team_id,establishment_id,subject_type,subject_id,lot_id,building_id,household_id,family_id,pessoa_id,member_id,contact_date,contact_time,mode,outcome,reason_codes,report_source,report,guidance,notes,initial_request,export_status)
 VALUES(p_operation,auth.uid(),hm,(s->>'municipio_id')::uuid,(s->>'microarea_id')::uuid,a.id,a.professional_id,a.team_id,a.establishment_id,p_kind,p_subject,(s->>'lot_id')::uuid,(s->>'building_id')::uuid,(s->>'household_id')::uuid,(s->>'family_id')::uuid,(s->>'person_id')::uuid,(s->>'member_id')::uuid,p_date,p_time,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes,req,CASE WHEN p_mode='PRESENCIAL' THEN 'NAO_HOMOLOGADO' ELSE 'SOMENTE_LOCAL' END) RETURNING * INTO e;
 INSERT INTO app_private.acs_contact_revisions(contact_id,version,operation_id,actor_uid,reason,content) VALUES(e.id,1,p_operation,auth.uid(),'Registro original',req);
 IF t.id IS NOT NULL AND p_outcome='REALIZADA' THEN
 UPDATE app_private.acs_field_tasks SET status='CUMPRIDA',version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,contact_id) VALUES(t.id,t.version,p_operation,auth.uid(),'CUMPRIDA',t.due_date,t.due_date,'Contato registrado',e.id);
 ELSIF t.id IS NOT NULL AND due IS NOT NULL THEN
 old:=t.due_date;UPDATE app_private.acs_field_tasks SET due_date=due,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,contact_id) VALUES(t.id,t.version,p_operation,auth.uid(),'REPROGRAMADA',old,due,p_return_reason,e.id);
 END IF;
 IF due IS NOT NULL AND(t.id IS NULL OR p_outcome='REALIZADA') THEN PERFORM app_private.acs_new_task(gen_random_uuid(),hm,p_kind,p_subject,'RETORNO',due,p_return_reason,e.id);END IF;
 RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_correct_contact(p_id uuid,p_expected integer,p_operation uuid,p_reason text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e app_private.acs_field_contacts;s jsonb;r app_private.acs_contact_revisions;payload jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.corrigir');
 IF p_operation IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Justificativa obrigatória.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_field_contacts WHERE id=p_id AND actor_uid=auth.uid() FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Contato indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject(e.subject_type,e.subject_id);IF e.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Contato indisponível.' USING ERRCODE='42501';END IF;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_notes:=nullif(btrim(p_notes),'');
 payload:=jsonb_build_object('reasons',p_reasons,'source',p_source,'report',p_report,'guidance',p_guidance,'notes',p_notes);
 SELECT * INTO r FROM app_private.acs_contact_revisions WHERE contact_id=e.id AND operation_id=p_operation;
 IF FOUND THEN IF r.version<>p_expected+1 OR r.reason<>btrim(p_reason) OR r.content<>payload THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);END IF;
 IF e.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Contato alterado.' USING ERRCODE='40001';END IF;
 PERFORM app_private.acs_validate_contact(e.subject_type,e.mode,e.outcome,p_reasons,p_source,p_report,p_guidance,p_notes);
 UPDATE app_private.acs_field_contacts SET reason_codes=p_reasons,report_source=p_source,report=p_report,guidance=p_guidance,notes=p_notes,version=version+1,updated_at=now() WHERE id=e.id RETURNING * INTO e;
 INSERT INTO app_private.acs_contact_revisions(contact_id,version,operation_id,actor_uid,reason,content) VALUES(e.id,e.version,p_operation,auth.uid(),btrim(p_reason),payload);
 RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_contact_catalog(p_kind text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.registrar','acs.visita.corrigir'); SELECT * INTO c FROM app_private.health_acs_field_context();SELECT coalesce(jsonb_agg(jsonb_build_object('code',x.code,'label',x.label) ORDER BY x.code),'[]') INTO r FROM app_private.acs_contact_reasons x WHERE x.active AND p_kind=ANY(x.subjects);RETURN r;END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_agenda(p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.consultar','acs.visita.registrar','acs.visita.reprogramar'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.due_date,x.id),'[]') INTO r FROM(
 SELECT t.id,t.kind,t.subject_type,t.subject_id,t.due_date,t.reason,t.status,t.version,sc.s->>'label' AS label,
 CASE WHEN t.due_date<app_private.health_catalog_today(c.municipality_id) THEN 'ATRASADO' WHEN t.due_date=app_private.health_catalog_today(c.municipality_id) THEN 'HOJE' ELSE 'PROXIMO' END AS urgency
 FROM app_private.acs_field_tasks t CROSS JOIN LATERAL (SELECT app_private.acs_contact_try_subject(t.subject_type,t.subject_id) AS s) sc
 WHERE t.municipality_id=c.municipality_id AND t.status='ABERTA' AND sc.s IS NOT NULL  AND (p_filter IS NULL OR p_filter=CASE WHEN t.due_date<app_private.health_catalog_today(c.municipality_id) THEN 'ATRASADO' WHEN t.due_date=app_private.health_catalog_today(c.municipality_id) THEN 'HOJE' ELSE 'PROXIMO' END) ORDER BY t.due_date,t.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_contact_history(p_kind text,p_subject uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.consultar','acs.visita.corrigir'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.contact_date DESC,x.created_at DESC,x.id),'[]') INTO r FROM(
 SELECT e.id,e.contact_date,e.contact_time,e.mode,e.outcome,e.reason_codes,e.report_source,e.report,e.guidance,e.notes,e.version,e.export_status,e.created_at,e.actor_uid=auth.uid() AS can_correct
 FROM app_private.acs_field_contacts e WHERE e.municipality_id=(s->>'municipality_id')::uuid AND e.subject_type=p_kind AND e.subject_id=p_subject ORDER BY e.contact_date DESC,e.created_at DESC,e.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_directory(p_kind text,p_query text,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;total integer;q text:=lower(btrim(coalesce(p_query,'')));
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.consultar');
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Mapa operacional indisponível.' USING ERRCODE='42501';END IF;
 IF p_kind IS NULL OR p_kind NOT IN('DOMICILIO','FAMILIA','PESSOA') OR length(q)>100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
 WITH records AS MATERIALIZED(
 SELECT h.id,h.id AS household_id,h.lot_id,h.building_id,h.registry_code,h.unit_reference AS label,h.address_line AS context,NULL::uuid AS family_id,NULL::uuid AS member_id FROM app_private.acs_current_households h WHERE p_kind='DOMICILIO' AND h.municipality_id=c.municipality_id AND h.microarea_id=c.microarea_id
 UNION ALL SELECT f.id,f.household_id,f.lot_id,f.building_id,f.registry_code,f.family_reference,f.unit_reference,f.id,NULL::uuid FROM app_private.acs_current_families f WHERE p_kind='FAMILIA' AND f.municipality_id=c.municipality_id AND f.microarea_id=c.microarea_id
 UNION ALL SELECT p.id,p.household_id,p.lot_id,p.building_id,p.registry_code,p.name,p.family_reference,p.family_id,p.member_id FROM app_private.acs_current_people p WHERE p_kind='PESSOA' AND p.municipality_id=c.municipality_id AND p.microarea_id=c.microarea_id
 ), filtered AS MATERIALIZED(SELECT * FROM records WHERE q='' OR strpos(lower(label),q)>0 OR strpos(lower(coalesce(registry_code,'')),q)>0 OR strpos(lower(coalesce(context,'')),q)>0)
 SELECT (SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.id),'[]') FROM(SELECT * FROM filtered ORDER BY label,id LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('items',result,'total',total,'offset',p_offset,'limit',p_limit,'map_version_id',c.map_version_id);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_start_draft(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;d app_private.acs_field_drafts;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.domicilio');
 IF p_operation IS NULL OR p_map IS NULL THEN RAISE EXCEPTION 'Contexto incompleto.' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 INSERT INTO app_private.acs_field_drafts(actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,map_version_id,lot_id,building_id,client_uuid,flow)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id,c.map_version_id,p_lot,p_building,p_operation,'DOMICILIO')
 ON CONFLICT(actor_uid,client_uuid) DO NOTHING RETURNING * INTO d;
 IF FOUND THEN
  INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'INICIO',1);
 ELSE
  SELECT * INTO d FROM app_private.acs_field_drafts WHERE actor_uid=auth.uid() AND client_uuid=p_operation;
  IF d.household_id IS NOT NULL OR d.flow<>'DOMICILIO' OR (d.lot_id,d.building_id,d.assignment_id) IS DISTINCT FROM (p_lot,p_building,c.assignment_id) THEN
    RAISE EXCEPTION 'Operação já utilizada em outro contexto.' USING ERRCODE='40001'; END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END $$;
CREATE OR REPLACE FUNCTION app_private.health_acs_start_household_update(p_operation uuid,p_household uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;h public.census_households;d app_private.acs_field_drafts;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.atualizar_domicilio');
 IF p_operation IS NULL OR p_map IS NULL THEN RAISE EXCEPTION 'Contexto incompleto.' USING ERRCODE='22023'; END IF;
 h:=app_private.health_acs_household_context(p_household,false);
 SELECT * INTO c FROM app_private.health_acs_assert_building(h.municipal_lot_id,h.municipal_building_id,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 INSERT INTO app_private.acs_field_drafts(actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,map_version_id,lot_id,building_id,client_uuid,flow,revision,household_id,household_expected_version,answers)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id,c.map_version_id,h.municipal_lot_id,h.municipal_building_id,p_operation,'DOMICILIO',2,h.id,h.version,
 jsonb_build_object('unidade',h.unit_reference,'logradouro',h.address_line,'numero',h.address_number,'complemento',h.address_complement,
 'bairro',h.neighborhood,'cep',h.postal_code,'tipo',h.property_type,'moradia',h.occupancy_status,'construcao',h.construction_material,'agua',h.water_supply,
 'tratamento',h.water_treatment,'esgoto',h.sewage_disposal,'sanitario',h.toilet_available,'energia',h.electricity_access,'residuos',h.garbage_disposal,'moradores',h.declared_residents))
 ON CONFLICT(actor_uid,client_uuid) DO NOTHING RETURNING * INTO d;
 IF FOUND THEN INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'INICIO',1);
 ELSE
  SELECT * INTO d FROM app_private.acs_field_drafts WHERE actor_uid=auth.uid() AND client_uuid=p_operation;
  IF d.household_id IS DISTINCT FROM h.id OR d.flow<>'DOMICILIO' THEN RAISE EXCEPTION 'Operação já utilizada em outro contexto.' USING ERRCODE='40001'; END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_open_family_person(p_operation uuid,p_household uuid,p_family uuid,p_member uuid,p_flow text,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;f public.census_families;m public.census_family_members;p public.pessoas;c record;d app_private.acs_field_drafts;a jsonb:='{}';
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.familia_pessoa');
 IF p_operation IS NULL OR p_map IS NULL OR p_flow NOT IN ('FAMILIA','PESSOA') OR (p_flow='PESSOA' AND p_family IS NULL) OR(p_flow='FAMILIA' AND p_member IS NOT NULL) THEN RAISE EXCEPTION 'Contexto incompleto.' USING ERRCODE='22023'; END IF;
 h:=app_private.health_acs_household_context(p_household,false);
 SELECT * INTO c FROM app_private.health_acs_assert_building(h.municipal_lot_id,h.municipal_building_id,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 IF p_family IS NOT NULL THEN
  f:=app_private.health_acs_family_context(p_family,false);
  IF f.household_id IS DISTINCT FROM h.id THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF p_flow='FAMILIA' AND p_family IS NOT NULL THEN a:=jsonb_build_object('referencia',f.family_reference,'integrantes',f.declared_members,'desde',f.resides_since);END IF;
 IF p_member IS NOT NULL THEN
  SELECT * INTO m FROM public.census_family_members WHERE id=p_member AND family_id=f.id AND canonical_municipality_id=c.municipality_id AND valid_until IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membro indisponível.' USING ERRCODE='42501';END IF;
  SELECT * INTO p FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=c.municipality_id AND situacao_cadastral='ativa';
  IF NOT FOUND THEN RAISE EXCEPTION 'Pessoa indisponível.' USING ERRCODE='42501';END IF;
  a:=jsonb_build_object('nome',p.nome_completo,'nome_social',p.nome_social,'nascimento',p.data_nascimento,'sexo',p.sexo_codigo,'nome_mae',p.nome_mae,'parentesco',m.relationship_code,'cpf',null,'cns',null);
 END IF;
 INSERT INTO app_private.acs_field_drafts(actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,map_version_id,lot_id,building_id,client_uuid,flow,revision,household_id,household_expected_version,family_id,family_expected_version,member_id,person_expected_version,answers)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id,c.map_version_id,h.municipal_lot_id,h.municipal_building_id,p_operation,p_flow,2,h.id,h.version,p_family,f.version,p_member,p.version,a)
 ON CONFLICT(actor_uid,client_uuid) DO NOTHING RETURNING * INTO d;
 IF FOUND THEN INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'INICIO',1);
 ELSE SELECT * INTO d FROM app_private.acs_field_drafts WHERE actor_uid=auth.uid() AND client_uuid=p_operation;
  IF (d.flow,d.household_id,d.family_id,d.member_id) IS DISTINCT FROM (p_flow,p_household,p_family,p_member) THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_commit_family_person(p_id uuid,p_expected integer,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;h public.census_households;f public.census_families;m public.census_family_members;p public.pessoas;
 a jsonb;identity record;review_reason text;rid uuid;entity_id uuid;entity_kind text;v integer:=1;cpf text;cns text;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.familia_pessoa');
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação obrigatória.' USING ERRCODE='22023';END IF;
 SELECT x.* INTO d FROM app_private.acs_field_drafts x JOIN app_private.acs_field_draft_events e ON e.draft_id=x.id
 WHERE x.id=p_id AND x.actor_uid=auth.uid() AND x.status='EFETIVADO' AND x.flow IN ('FAMILIA','PESSOA') AND e.action='EFETIVACAO' AND e.operation_id=p_operation;
 IF FOUND THEN
  h:=app_private.health_acs_household_context(d.household_id,false);
  IF d.family_id IS NOT NULL THEN f:=app_private.health_acs_family_context(d.family_id,false);END IF;
  RETURN jsonb_build_object('id',d.committed_entity_id,'version',d.version,'status',CASE WHEN d.committed_kind='REVISAO' THEN 'REVISAO_PENDENTE' ELSE 'EFETIVADO' END);
 END IF;
 d:=app_private.health_acs_get_draft(p_id,true);
 IF d.version IS DISTINCT FROM p_expected OR d.revision<>2 OR d.flow NOT IN ('FAMILIA','PESSOA') OR (app_private.health_acs_draft_projection(d)->>'ready')::boolean IS NOT TRUE THEN
 RAISE EXCEPTION 'Entrevista incompleta ou alterada.' USING ERRCODE='40001';END IF;
 h:=app_private.health_acs_household_context(d.household_id,true);
 IF h.version<>d.household_expected_version THEN RAISE EXCEPTION 'Domicílio alterado; reabra a entrevista.' USING ERRCODE='40001';END IF;
 a:=d.answers;
 IF d.family_id IS NOT NULL THEN f:=app_private.health_acs_family_context(d.family_id,true);
  IF f.version<>d.family_expected_version OR f.household_id<>h.id THEN RAISE EXCEPTION 'Família alterada; reabra a entrevista.' USING ERRCODE='40001';END IF;
 END IF;
 IF d.flow='FAMILIA' THEN
  IF length(btrim(a->>'referencia')) NOT BETWEEN 1 AND 100 OR (a->>'integrantes')::integer+coalesce((SELECT sum(declared_members) FROM public.census_families z WHERE z.household_id=h.id AND z.canonical_municipality_id=d.municipality_id AND z.active AND z.id IS DISTINCT FROM d.family_id),0)>h.declared_residents THEN RAISE EXCEPTION 'Revise referência e quantidade de integrantes.' USING ERRCODE='23514';END IF;
  IF d.family_id IS NULL THEN
   INSERT INTO public.census_families(household_id,family_reference,canonical_municipality_id,declared_members,resides_since,source,created_by)
   VALUES(h.id,a->>'referencia',d.municipality_id,(a->>'integrantes')::integer,(a->>'desde')::date,'matrixia_acs',auth.uid()) RETURNING * INTO f;
  ELSE
   IF (a->>'integrantes')::integer<(SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL) THEN RAISE EXCEPTION 'Quantidade menor que os vínculos ativos.' USING ERRCODE='23514';END IF;
   UPDATE public.census_families SET family_reference=a->>'referencia',declared_members=(a->>'integrantes')::integer,resides_since=(a->>'desde')::date,version=version+1,updated_at=now() WHERE id=f.id RETURNING * INTO f;
  END IF;
  entity_id:=f.id;entity_kind:='FAMILIA';v:=f.version;
 ELSE
  IF length(btrim(a->>'nome')) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Nome completo necessário.' USING ERRCODE='23514';END IF;
  IF d.member_id IS NOT NULL THEN
   SELECT * INTO m FROM public.census_family_members WHERE id=d.member_id AND family_id=f.id AND valid_until IS NULL AND canonical_municipality_id=d.municipality_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo alterado.' USING ERRCODE='40001';END IF;
   SELECT * INTO p FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=d.municipality_id AND situacao_cadastral='ativa' FOR UPDATE;
   IF NOT FOUND OR p.version<>d.person_expected_version THEN RAISE EXCEPTION 'Pessoa alterada.' USING ERRCODE='40001';END IF;
   IF a->>'cpf' IS NOT NULL OR a->>'cns' IS NOT NULL OR a->>'parentesco'<>m.relationship_code THEN RAISE EXCEPTION 'Documento e vínculo exigem revisão própria.' USING ERRCODE='23514';END IF;
   IF nullif(btrim(a->>'motivo'),'') IS NULL THEN RAISE EXCEPTION 'Informe o motivo da atualização.' USING ERRCODE='23514';END IF;
   INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
   VALUES(d.municipality_id,auth.uid(),'PESSOA',p.id,'CORRECAO',to_jsonb(p),jsonb_build_object('nome',a->>'nome','nome_social',a->>'nome_social','nascimento',a->>'nascimento','sexo',a->>'sexo','nome_mae',a->>'nome_mae','motivo',a->>'motivo'));
   UPDATE public.pessoas SET nome_completo=a->>'nome',nome_social=a->>'nome_social',data_nascimento=(a->>'nascimento')::date,sexo_codigo=a->>'sexo',nome_mae=a->>'nome_mae',version=version+1,updated_at=now() WHERE id=p.id RETURNING * INTO p;
   entity_id:=m.id;entity_kind:='PESSOA';v:=p.version;
  ELSE
   IF (SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL)>=f.declared_members THEN RAISE EXCEPTION 'Atualize a quantidade de integrantes antes de incluir.' USING ERRCODE='23514';END IF;
   IF a->>'parentesco'='RESPONSIBLE' AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL AND is_responsible) THEN RAISE EXCEPTION 'Já existe responsável ativo.' USING ERRCODE='23514';END IF;
   cpf:=app_private.health_acs_normalize_id('CPF',a->>'cpf');cns:=app_private.health_acs_normalize_id('CNS',a->>'cns');
   SELECT * INTO identity FROM app_private.health_acs_resolve_identity(cpf,cns);
   IF identity.outcome='SEM_DOCUMENTO' THEN review_reason:='SEM_DOCUMENTO';
   ELSIF identity.outcome='REVISAO' THEN review_reason:='CONFLITO';
   ELSIF identity.outcome='CANDIDATO_LOCAL' THEN
    SELECT * INTO p FROM public.pessoas WHERE id=identity.pessoa_id AND municipio_id=d.municipality_id AND situacao_cadastral='ativa' FOR UPDATE;
    IF NOT FOUND OR lower(btrim(p.nome_completo))<>lower(btrim(a->>'nome')) OR p.data_nascimento IS DISTINCT FROM(a->>'nascimento')::date OR p.sexo_codigo IS DISTINCT FROM a->>'sexo' THEN review_reason:='DADOS_DIVERGENTES';
    ELSIF EXISTS(SELECT 1 FROM public.census_family_members WHERE pessoa_id=p.id AND valid_until IS NULL) THEN review_reason:='VINCULO_EXISTENTE';END IF;
   ELSIF identity.outcome='NAO_LOCALIZADO' THEN
    -- O índice global garante conflito concorrente sem duplicata; a transação
    -- inteira é revertida se outro cadastro ganhar a corrida.
    INSERT INTO public.pessoas(municipio_id,nome_completo,nome_social,data_nascimento,sexo_codigo,nome_mae,origem_cadastro)
    VALUES(d.municipality_id,a->>'nome',a->>'nome_social',(a->>'nascimento')::date,a->>'sexo',a->>'nome_mae','matrixia_acs') RETURNING * INTO p;
    IF cpf IS NOT NULL THEN INSERT INTO public.pessoa_identificadores(pessoa_id,tipo,valor,valor_hash,fonte,situacao) VALUES(p.id,'CPF',cpf,encode(extensions.digest(cpf,'sha256'),'hex'),'matrixia_acs','ativo');END IF;
    IF cns IS NOT NULL THEN INSERT INTO public.pessoa_identificadores(pessoa_id,tipo,valor,valor_hash,fonte,situacao) VALUES(p.id,'CNS',cns,encode(extensions.digest(cns,'sha256'),'hex'),'matrixia_acs','ativo');END IF;
    INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data) VALUES(d.municipality_id,auth.uid(),'PESSOA',p.id,'INSERT',to_jsonb(p));
   ELSE review_reason:='CONFLITO';END IF;
   IF review_reason IS NOT NULL THEN
    INSERT INTO app_private.acs_identity_reviews(municipality_id,family_id,actor_uid,reason,submitted) VALUES(d.municipality_id,f.id,auth.uid(),review_reason,a) RETURNING id INTO rid;
    entity_kind:='REVISAO';entity_id:=rid;
   ELSE
    INSERT INTO public.census_family_members(family_id,pessoa_id,canonical_municipality_id,relationship_code,is_responsible,created_by)
    VALUES(f.id,p.id,d.municipality_id,a->>'parentesco',a->>'parentesco'='RESPONSIBLE',auth.uid()) RETURNING * INTO m;
    entity_kind:='PESSOA';entity_id:=m.id;v:=p.version;
   END IF;
  END IF;
 END IF;
 UPDATE app_private.acs_field_drafts SET status='EFETIVADO',committed_entity_id=entity_id,committed_kind=entity_kind,answers='{}',version=version+1,updated_at=now() WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'EFETIVACAO',d.version);
 RETURN jsonb_build_object('id',entity_id,'version',v,'status',CASE WHEN entity_kind='REVISAO' THEN 'REVISAO_PENDENTE' ELSE 'EFETIVADO' END);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Cadastro ou vínculo em conflito. Reabra e encaminhe para revisão.' USING ERRCODE='23505';
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_commit_household(p_id uuid,p_expected integer,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;h public.census_households;a jsonb;municipality_name text;c record;
BEGIN
 PERFORM app_private.governance_acs_require((SELECT CASE WHEN x.household_id IS NULL THEN 'acs.cadastro.domicilio' ELSE 'acs.cadastro.atualizar_domicilio' END FROM app_private.acs_field_drafts x WHERE x.id=p_id AND x.actor_uid=auth.uid()));
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação obrigatória.' USING ERRCODE='22023'; END IF;
 -- Retentativa de efetivação exige novamente autorização do domicílio.
 SELECT x.* INTO d FROM app_private.acs_field_drafts x JOIN app_private.acs_field_draft_events e ON e.draft_id=x.id
 WHERE x.id=p_id AND x.actor_uid=auth.uid() AND x.status='EFETIVADO' AND x.flow='DOMICILIO' AND e.action='EFETIVACAO' AND e.operation_id=p_operation;
 IF FOUND THEN
  h:=app_private.health_acs_household_context(d.committed_entity_id,false);
  RETURN jsonb_build_object('id',h.id,'version',h.version,'status','EFETIVADO');
 END IF;
 d:=app_private.health_acs_get_draft(p_id,true);
 IF d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Rascunho alterado. Reabra antes de confirmar.' USING ERRCODE='40001'; END IF;
 IF d.flow<>'DOMICILIO' OR d.revision<>2 OR (app_private.health_acs_draft_projection(d)->>'ready')::boolean IS NOT TRUE THEN
 RAISE EXCEPTION 'Respostas pendentes ou versão da entrevista desatualizada.' USING ERRCODE='23514'; END IF;
 a:=d.answers;
 IF length(a->>'unidade') NOT BETWEEN 1 AND 100 OR length(a->>'logradouro')>300 OR length(a->>'numero')>60 OR length(a->>'bairro')>200
 OR (a->>'cep' IS NOT NULL AND regexp_replace(a->>'cep','[^0-9]','','g')!~'^[0-9]{8}$') THEN
 RAISE EXCEPTION 'Verifique referência da moradia, endereço e CEP.' USING ERRCODE='23514'; END IF;
 SELECT m.name INTO municipality_name FROM public.municipalities m WHERE m.id=d.municipality_id AND m.active;
 IF municipality_name IS NULL THEN RAISE EXCEPTION 'Município indisponível.' USING ERRCODE='42501'; END IF;
 IF d.household_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.census_households old WHERE old.canonical_municipio_id IS NULL AND old.active
  AND (old.municipal_lot_id=d.lot_id OR old.lot_id IN (SELECT l.map_lot_id FROM public.municipal_lots l WHERE l.id=d.lot_id AND l.municipio_id=d.municipio_id AND l.map_lot_id IS NOT NULL))) THEN
   RAISE EXCEPTION 'Há domicílio legado a revisar neste lote antes de criar novo cadastro.' USING ERRCODE='23514'; END IF;
  INSERT INTO public.census_households(label,canonical_municipio_id,canonical_municipality_id,municipal_lot_id,municipal_building_id,unit_reference,declared_residents,acs_collection_revision,
    address_line,address_number,address_complement,neighborhood,postal_code,locality,property_type,occupancy_status,construction_material,water_supply,water_treatment,sewage_disposal,toilet_available,electricity_access,garbage_disposal,source,created_by)
   VALUES(a->>'unidade',d.municipio_id,d.municipality_id,d.lot_id,d.building_id,a->>'unidade',(a->>'moradores')::integer,2,
    a->>'logradouro',a->>'numero',a->>'complemento',a->>'bairro',a->>'cep',municipality_name,a->>'tipo',a->>'moradia',a->>'construcao',a->>'agua',a->>'tratamento',a->>'esgoto',a->>'sanitario',a->>'energia',a->>'residuos','matrixia_acs',auth.uid())
   RETURNING * INTO h;
 ELSE
  h:=app_private.health_acs_household_context(d.household_id,true);
  IF h.version<>d.household_expected_version OR (h.municipal_lot_id,h.municipal_building_id) IS DISTINCT FROM(d.lot_id,d.building_id) THEN
    RAISE EXCEPTION 'Domicílio alterado. Abra nova entrevista de atualização.' USING ERRCODE='40001'; END IF;
  UPDATE public.census_households SET label=a->>'unidade',unit_reference=a->>'unidade',declared_residents=(a->>'moradores')::integer,
    address_line=a->>'logradouro',address_number=a->>'numero',address_complement=a->>'complemento',neighborhood=a->>'bairro',postal_code=a->>'cep',locality=municipality_name,
    property_type=a->>'tipo',occupancy_status=a->>'moradia',construction_material=a->>'construcao',water_supply=a->>'agua',water_treatment=a->>'tratamento',
    sewage_disposal=a->>'esgoto',toilet_available=a->>'sanitario',electricity_access=a->>'energia',garbage_disposal=a->>'residuos',version=version+1,updated_at=now()
  WHERE id=h.id RETURNING * INTO h;
 END IF;
 UPDATE app_private.acs_field_drafts SET status='EFETIVADO',committed_entity_id=h.id,answers='{}',version=version+1,updated_at=now() WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'EFETIVACAO',d.version);
 RETURN jsonb_build_object('id',h.id,'version',h.version,'status','EFETIVADO');
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_record_movement(p_operation uuid,p_member uuid,p_kind text,p_target uuid,p_relationship text,p_replacement uuid,p_date date,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m public.census_family_members;r public.census_family_members;f public.census_families;dest public.census_families;event app_private.acs_member_movements;v uuid;today date;c record;no_date boolean:=p_date IS NULL;
BEGIN
 PERFORM app_private.governance_acs_require(CASE WHEN p_kind='OBITO' THEN 'acs.cadastro.obito' ELSE 'acs.cadastro.movimentar' END);
 SELECT * INTO c FROM app_private.health_acs_field_context();today:=app_private.health_catalog_today(c.municipality_id);
 IF p_kind<>'OBITO' AND p_date IS NULL THEN p_date:=today;END IF;
 IF p_operation IS NULL OR (p_kind IS NULL OR p_kind NOT IN('TRANSFERENCIA','SAIDA','OBITO')) OR p_date IS NULL OR p_date>today OR p_date IS DISTINCT FROM today AND p_kind<>'OBITO' OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000
 OR(p_kind='TRANSFERENCIA') IS DISTINCT FROM(p_target IS NOT NULL) OR(p_kind='TRANSFERENCIA') IS DISTINCT FROM(p_relationship IS NOT NULL)
 THEN RAISE EXCEPTION 'Movimento inválido.' USING ERRCODE='22023';END IF;
 SELECT * INTO event FROM app_private.acs_member_movements WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  IF (event.member_id,event.kind,event.target_family_id,event.target_relationship,event.replacement_member_id,event.reason) IS DISTINCT FROM(p_member,p_kind,p_target,p_relationship,p_replacement,btrim(p_reason)) OR (NOT no_date AND event.reported_date IS DISTINCT FROM p_date) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
  IF NOT app_private.health_catalog_scope(event.municipality_id) THEN RAISE EXCEPTION 'Movimento indisponível.' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('id',event.id,'status',event.status);
 END IF;
 SELECT * INTO m FROM public.census_family_members WHERE id=p_member AND canonical_municipality_id IS NOT NULL AND valid_until IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 f:=app_private.health_acs_family_context(m.family_id,true);
 PERFORM 1 FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=f.canonical_municipality_id AND situacao_cadastral='ativa' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pessoa indisponível.' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT 1 FROM app_private.acs_member_movements WHERE member_id=m.id AND kind='OBITO' AND status='PENDENTE') THEN RAISE EXCEPTION 'Há relato de óbito aguardando análise.' USING ERRCODE='23514';END IF;
 r:=app_private.acs_validate_replacement(m,p_replacement);
 IF p_kind='TRANSFERENCIA' THEN
  dest:=app_private.health_acs_family_context(p_target,true);
  IF dest.id=f.id OR dest.canonical_municipality_id<>f.canonical_municipality_id OR (SELECT count(*) FROM public.census_family_members WHERE family_id=dest.id AND valid_until IS NULL)>=dest.declared_members THEN RAISE EXCEPTION 'Destino inválido ou sem capacidade declarada.' USING ERRCODE='23514';END IF;
  IF p_relationship='RESPONSIBLE' AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=dest.id AND valid_until IS NULL AND is_responsible) THEN RAISE EXCEPTION 'Destino já tem responsável.' USING ERRCODE='23514';END IF;
 END IF;
 INSERT INTO app_private.acs_member_movements(operation_id,actor_uid,municipality_id,member_id,source_family_id,target_family_id,replacement_member_id,kind,target_relationship,reported_date,reason,status)
 VALUES(p_operation,auth.uid(),f.canonical_municipality_id,m.id,f.id,p_target,p_replacement,p_kind,p_relationship,p_date,btrim(p_reason),CASE WHEN p_kind='OBITO' THEN 'PENDENTE' ELSE 'EFETIVADO' END) RETURNING * INTO event;
 IF p_kind<>'OBITO' THEN
  PERFORM app_private.acs_close_member(m);
  IF r.id IS NOT NULL THEN PERFORM app_private.acs_close_member(r);PERFORM app_private.acs_insert_member(r.family_id,r.pessoa_id,r.canonical_municipality_id,'RESPONSIBLE');END IF;
  IF p_kind='TRANSFERENCIA' THEN v:=app_private.acs_insert_member(dest.id,m.pessoa_id,m.canonical_municipality_id,p_relationship);END IF;
 END IF;
 RETURN jsonb_build_object('id',event.id,'status',event.status);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_move_targets(p_member uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m public.census_family_members;f public.census_families;c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.movimentar','acs.cadastro.obito');
 SELECT * INTO m FROM public.census_family_members WHERE id=p_member AND canonical_municipality_id IS NOT NULL AND valid_until IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 f:=app_private.health_acs_family_context(m.family_id,false);
 SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.reference,x.id),'[]') INTO r FROM(
 SELECT g.id,g.family_reference AS reference,h.unit_reference AS household, l.registry_code AS lot
 FROM public.census_families g JOIN public.census_households h ON h.id=g.household_id
 JOIN public.health_microarea_lot_links a ON a.municipio_id=h.canonical_municipio_id AND a.municipal_lot_id=h.municipal_lot_id
 JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 WHERE g.id<>f.id AND g.active AND h.active AND g.canonical_municipality_id=c.municipality_id AND h.canonical_municipio_id=c.municipio_id
 AND a.municipality_id=c.municipality_id AND a.microarea_id=c.microarea_id
 AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL'
 ORDER BY g.family_reference,g.id LIMIT 200)x;
 RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_family_move_targets(p_family uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.movimentar'); f:=app_private.health_acs_family_context(p_family,false);SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.unit_reference,x.id),'[]') INTO r FROM(
 SELECT h.id,h.unit_reference,l.registry_code AS lot FROM public.census_households h JOIN public.health_microarea_lot_links a ON a.municipio_id=h.canonical_municipio_id AND a.municipal_lot_id=h.municipal_lot_id
 JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 WHERE h.active AND h.id<>f.household_id AND h.canonical_municipality_id=c.municipality_id AND a.municipality_id=c.municipality_id AND a.microarea_id=c.microarea_id
 AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL' ORDER BY h.unit_reference,h.id LIMIT 200)x;
 RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_record_family_move(p_operation uuid,p_family uuid,p_kind text,p_target uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;h public.census_households;c record;e app_private.acs_family_moves;ids uuid[];
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.movimentar'); SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_operation IS NULL OR p_kind IS NULL OR p_kind NOT IN('LOCAL','GESTAO','SAIDA') OR(p_kind='LOCAL') IS DISTINCT FROM(p_target IS NOT NULL) OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Mudança inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_family_moves WHERE actor_uid=auth.uid() AND operation_id=p_operation AND municipality_id=c.municipality_id;
 IF FOUND THEN
 IF(e.family_id,e.kind,e.reason) IS DISTINCT FROM(p_family,p_kind,btrim(p_reason)) OR (p_kind='LOCAL' AND e.target_household_id IS DISTINCT FROM p_target) THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',e.id,'status',e.status);END IF;
 f:=app_private.health_acs_family_context(p_family,true);
 IF p_kind='LOCAL' THEN h:=app_private.health_acs_household_context(p_target,true);END IF;
 ids:=app_private.acs_family_move_ready(f.id);
 INSERT INTO app_private.acs_family_moves(operation_id,actor_uid,municipality_id,family_id,source_household_id,target_household_id,kind,reason,family_version,member_ids,status)
 VALUES(p_operation,auth.uid(),c.municipality_id,f.id,f.household_id,p_target,p_kind,btrim(p_reason),f.version,ids,CASE WHEN p_kind='GESTAO' THEN 'PENDENTE' ELSE 'EFETIVADO' END) RETURNING * INTO e;
 IF p_kind<>'GESTAO' THEN PERFORM app_private.acs_execute_family_move(e,p_target);END IF;
 RETURN jsonb_build_object('id',e.id,'status',e.status);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_my_movements()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.movimentar','acs.cadastro.obito'); SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') INTO r FROM(
 SELECT id,kind,status,created_at,decided_at FROM app_private.acs_member_movements WHERE actor_uid=auth.uid() AND municipality_id=c.municipality_id ORDER BY created_at DESC LIMIT 100)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_my_family_moves()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.movimentar'); SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') INTO r FROM(SELECT id,kind,status,created_at,decided_at FROM app_private.acs_family_moves WHERE municipality_id=c.municipality_id AND actor_uid=auth.uid() ORDER BY created_at DESC LIMIT 100)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_my_notifications()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.familia_pessoa','acs.cadastro.movimentar'); SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') INTO r FROM(
 SELECT id,kind,created_at FROM app_private.acs_field_notifications WHERE actor_uid=auth.uid() AND municipality_id=c.municipality_id ORDER BY created_at DESC LIMIT 100)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_confirm_inventory(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid,p_units integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;ids uuid[];old app_private.acs_building_inventories;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio');
 IF p_operation IS NULL OR p_map IS NULL OR p_units IS NULL OR p_units NOT BETWEEN 1 AND 999 THEN RAISE EXCEPTION 'Informe a quantidade conferida de domicílios.' USING ERRCODE='22023';END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 SELECT * INTO old FROM app_private.acs_building_inventories WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  IF (old.lot_id,old.building_id,old.map_version_id,old.declared_units) IS DISTINCT FROM(p_lot,p_building,p_map,p_units) THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
  RETURN app_private.acs_building_progress(c.municipality_id,c.municipio_id,p_lot,p_building);
 END IF;
 SELECT coalesce(array_agg(h.id ORDER BY h.id),'{}') INTO ids FROM public.census_households h WHERE h.canonical_municipality_id=c.municipality_id AND h.canonical_municipio_id=c.municipio_id
 AND h.municipal_lot_id=p_lot AND h.municipal_building_id=p_building AND h.active;
 IF cardinality(ids)<>p_units THEN RAISE EXCEPTION 'A quantidade conferida difere dos domicílios cadastrados.' USING ERRCODE='23514';END IF;
 INSERT INTO app_private.acs_building_inventories(actor_uid,municipality_id,municipio_id,lot_id,building_id,assignment_id,map_version_id,operation_id,declared_units,household_ids)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,p_lot,p_building,c.assignment_id,p_map,p_operation,p_units,ids);
 RETURN app_private.acs_building_progress(c.municipality_id,c.municipio_id,p_lot,p_building);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_list_households(p_lot uuid,p_building uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa','acs.cadastro.movimentar','acs.cadastro.obito','acs.cadastro.consultar','acs.esus.complementar');
 SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'unit_reference',h.unit_reference,'version',h.version,'declared_residents',h.declared_residents)
 ORDER BY h.unit_reference,h.id),'[]') INTO result FROM public.census_households h
 WHERE h.canonical_municipality_id=c.municipality_id AND h.canonical_municipio_id=c.municipio_id
 AND h.municipal_lot_id=p_lot AND h.municipal_building_id=p_building AND h.active;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_list_families(p_household uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.familia_pessoa','acs.cadastro.movimentar','acs.cadastro.obito','acs.cadastro.consultar','acs.esus.complementar');
 h:=app_private.health_acs_household_context(p_household,false);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'reference',f.family_reference,'declared_members',f.declared_members,'version',f.version,
 'members',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'person_id',p.id,'name',p.nome_completo,'relationship',m.relationship_code,'responsible',m.is_responsible) ORDER BY m.is_responsible DESC,p.nome_completo),'[]')
 FROM public.census_family_members m JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=h.canonical_municipality_id AND p.situacao_cadastral='ativa'
 WHERE m.family_id=f.id AND m.canonical_municipality_id=h.canonical_municipality_id AND m.valid_until IS NULL),
 'pending_reviews',(SELECT count(*) FROM app_private.acs_identity_reviews r WHERE r.family_id=f.id AND r.actor_uid=auth.uid() AND r.status='PENDENTE')) ORDER BY f.family_reference),'[]') INTO r
 FROM public.census_families f WHERE f.household_id=h.id AND f.canonical_municipality_id=h.canonical_municipality_id AND f.active;
 RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; v_count integer; v_items jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer','acs.territorio.consultar','acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa','acs.cadastro.movimentar','acs.cadastro.obito','acs.cadastro.consultar','acs.esus.complementar');
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_area IS DISTINCT FROM c.microarea_id OR p_assignment IS DISTINCT FROM c.assignment_id
   OR p_versao IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Contexto ou versão cartográfica mudou. Atualize o mapa.' USING ERRCODE='40001'; END IF;
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Não existe versão cartográfica operacional publicada.' USING ERRCODE='55000'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO v_count FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO';
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') INTO v_items FROM (
 SELECT l.id,l.registry_code,coalesce(l.property_type_code,'NAO_CLASSIFICADO') AS tipo,
 territorio_previa.avaliar_uso_acs_lote(l.municipio_id,l.id) AS elegibilidade,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END AS geometria,
 x.version AS vinculo_version,
 -- Apenas contexto de edificação e situação explícita, sem dados pessoais ou números inventados.
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'uso',territorio_previa.avaliar_uso_acs_edificacao(b.municipio_id,b.id),
   'geometria',CASE WHEN bf.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(bf.geometria_wgs84)::jsonb END) ORDER BY b.id)
   FROM public.municipal_building_lot_links bl JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(bl.municipio_id,bl.municipal_building_id)
   LEFT JOIN territorio_previa.versao_cartografica_feicoes bf ON bf.municipio_id=b.municipio_id AND bf.versao_id=c.map_version_id AND bf.municipal_building_id=b.id AND bf.decisao='INCLUIR'
   WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id AND b.registration_status<>'INATIVA'),'[]') AS edificacoes,
 -- Não derivar conclusão pela geometria ou classificação. O Grupo 2
 -- introduzirá o estado cadastral canônico e sua projeção de progresso.
 stage.progress->>'etapa1' AS etapa1,stage.progress->>'etapa2' AS etapa2
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 CROSS JOIN LATERAL (SELECT app_private.acs_lot_progress(c.municipality_id,c.municipio_id,l.id) AS progress) stage
 LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=l.municipio_id AND f.versao_id=c.map_version_id AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO'
 ORDER BY l.registry_code NULLS LAST,l.id LIMIT p_limit OFFSET p_offset) q;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',p_offset,'limit',p_limit,'microarea_id',c.microarea_id,'map_version_id',c.map_version_id);
END $$;
CREATE OR REPLACE FUNCTION app_private.health_acs_building_progress(p_lot uuid,p_building uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer','acs.territorio.consultar','acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa','acs.cadastro.consultar'); SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 RETURN app_private.acs_building_progress(c.municipality_id,c.municipio_id,p_lot,p_building);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_followup_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;BEGIN
 PERFORM app_private.governance_acs_require('acs.acompanhamento.registrar','acs.acompanhamento.consultar'); SELECT * INTO c FROM app_private.health_acs_field_context();RETURN jsonb_build_object(
 'categories',(SELECT jsonb_agg(jsonb_build_object('code',code,'label',label) ORDER BY label) FROM app_private.acs_followup_catalog WHERE active),
 'barriers',(SELECT jsonb_agg(jsonb_build_object('code',code,'label',label) ORDER BY label) FROM app_private.acs_barrier_catalog WHERE active));END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_followup_event(p_operation uuid,p_followup uuid,p_expected integer,p_person uuid,p_action text,p_category text,p_source text,p_barrier text,p_report text,p_guidance text,p_next_action text,p_contact uuid,p_date date,p_days integer,p_close_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;f app_private.acs_followups;e app_private.acs_followup_events;t app_private.acs_field_tasks;h uuid;due date;old date;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.acompanhamento.registrar');
 s:=app_private.acs_contact_subject('PESSOA',p_person);h:=(s->>'municipality_id')::uuid;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_next_action:=nullif(btrim(p_next_action),'');p_close_reason:=nullif(btrim(p_close_reason),'');
 req:=jsonb_build_object('followup',p_followup,'expected',p_expected,'person',p_person,'action',p_action,'category',p_category,'source',p_source,'barrier',p_barrier,'report',p_report,'guidance',p_guidance,'next_action',p_next_action,'contact',p_contact,'date',p_date,'days',p_days,'close_reason',p_close_reason);
 IF p_operation IS NULL OR p_action IS NULL OR p_action NOT IN('ABRIR','OBSERVAR','ENCERRAR') THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_followup_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 SELECT * INTO f FROM app_private.acs_followups WHERE id=e.followup_id AND municipality_id=h AND pessoa_id=p_person;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',f.id,'version',f.version,'status',f.status);END IF;
 IF p_action='ABRIR' THEN
  IF p_followup IS NOT NULL OR p_expected IS NOT NULL OR NOT EXISTS(SELECT 1 FROM app_private.acs_followup_catalog WHERE code=p_category AND active) THEN RAISE EXCEPTION 'Categoria inválida.' USING ERRCODE='22023';END IF;
  INSERT INTO app_private.acs_followups(municipality_id,pessoa_id,category,opened_by,opening_assignment_id)
  VALUES(h,p_person,p_category,auth.uid(),(s->>'assignment_id')::uuid) RETURNING * INTO f;
 ELSE
  SELECT * INTO f FROM app_private.acs_followups WHERE id=p_followup AND municipality_id=h AND pessoa_id=p_person FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
  IF f.version IS DISTINCT FROM p_expected OR f.status<>'ABERTO' OR p_category IS DISTINCT FROM f.category THEN RAISE EXCEPTION 'Acompanhamento alterado.' USING ERRCODE='40001';END IF;
 END IF;
 IF p_action='ENCERRAR' THEN
  IF length(coalesce(p_close_reason,'')) NOT BETWEEN 3 AND 1000 OR p_date IS NOT NULL OR p_days IS NOT NULL OR p_source IS NOT NULL OR p_barrier IS NOT NULL OR p_report IS NOT NULL OR p_guidance IS NOT NULL OR p_next_action IS NOT NULL OR p_contact IS NOT NULL THEN RAISE EXCEPTION 'Encerramento operacional exige justificativa.' USING ERRCODE='22023';END IF;
 ELSE
  IF p_close_reason IS NOT NULL OR p_source IS NULL OR p_source NOT IN('AUTORRELATO','OBSERVACAO') OR NOT EXISTS(SELECT 1 FROM app_private.acs_barrier_catalog WHERE code=p_barrier AND active)
  OR length(coalesce(p_report,'')) NOT BETWEEN 3 AND 2000 OR length(coalesce(p_guidance,''))>2000 OR length(coalesce(p_next_action,''))>1000 THEN RAISE EXCEPTION 'Informe fonte, barreira e relato.' USING ERRCODE='22023';END IF;
  IF p_contact IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_field_contacts v WHERE v.id=p_contact AND v.municipality_id=h AND v.actor_uid=auth.uid() AND v.outcome='REALIZADA'
    AND (v.pessoa_id=p_person OR(v.subject_type='FAMILIA' AND v.family_id=(s->>'family_id')::uuid) OR(v.subject_type='DOMICILIO' AND v.household_id=(s->>'household_id')::uuid)))
  THEN RAISE EXCEPTION 'Contato não pertence a este acompanhamento.' USING ERRCODE='42501';END IF;
  IF p_date IS NOT NULL OR p_days IS NOT NULL THEN due:=app_private.acs_due_date(h,p_date,p_days);IF length(coalesce(p_next_action,''))<3 THEN RAISE EXCEPTION 'Informe o próximo passo.' USING ERRCODE='22023';END IF;END IF;
 END IF;
 IF p_action<>'ABRIR' THEN UPDATE app_private.acs_followups SET version=version+1,updated_at=now(),status=CASE WHEN p_action='ENCERRAR' THEN 'ENCERRADO' ELSE status END,closing_reason=p_close_reason,closed_at=CASE WHEN p_action='ENCERRAR' THEN now() ELSE NULL END WHERE id=f.id RETURNING * INTO f;END IF;
 INSERT INTO app_private.acs_followup_events(followup_id,actor_uid,assignment_id,event_date,operation_id,version,action,source,barrier,report,guidance,next_action,closing_reason,contact_id,request_data)
 VALUES(f.id,auth.uid(),(s->>'assignment_id')::uuid,app_private.health_catalog_today(h),p_operation,f.version,p_action,p_source,p_barrier,p_report,p_guidance,p_next_action,p_close_reason,p_contact,req);
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE origin_followup_id=f.id AND status='ABERTA' FOR UPDATE;
 IF p_action='ENCERRAR' AND t.id IS NOT NULL THEN
 UPDATE app_private.acs_field_tasks SET status='CANCELADA',version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason) VALUES(t.id,t.version,p_operation,auth.uid(),'CANCELADA',t.due_date,t.due_date,p_close_reason);
 ELSIF due IS NOT NULL THEN
  IF t.id IS NULL THEN t:=app_private.acs_new_task(gen_random_uuid(),h,'PESSOA',p_person,'RETORNO',due,p_next_action,p_contact);UPDATE app_private.acs_field_tasks SET origin_followup_id=f.id WHERE id=t.id;
  ELSE old:=t.due_date;UPDATE app_private.acs_field_tasks SET due_date=due,reason=p_next_action,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
  INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason) VALUES(t.id,t.version,p_operation,auth.uid(),'REPROGRAMADA',old,due,p_next_action);END IF;
 END IF;
 RETURN jsonb_build_object('id',f.id,'version',f.version,'status',f.status);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_followups(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL,p_category text DEFAULT NULL,p_search text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;s jsonb;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.acompanhamento.registrar','acs.acompanhamento.consultar'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();IF p_person IS NOT NULL THEN s:=app_private.acs_contact_subject('PESSOA',p_person);END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO r FROM(
 SELECT f.id,f.pessoa_id AS person_id,ctx.s->>'label' AS name,f.category,f.status,f.version,f.opened_at,f.updated_at,
 (SELECT t.due_date FROM app_private.acs_field_tasks t WHERE t.origin_followup_id=f.id AND t.status='ABERTA' LIMIT 1) AS next_due,
 (SELECT e.barrier FROM app_private.acs_followup_events e WHERE e.followup_id=f.id AND e.action<>'ENCERRAR' ORDER BY e.version DESC LIMIT 1) AS barrier
 FROM app_private.acs_followups f CROSS JOIN LATERAL (SELECT app_private.acs_contact_try_subject('PESSOA',f.pessoa_id) AS s) ctx
 WHERE f.municipality_id=c.municipality_id AND(p_person IS NULL OR f.pessoa_id=p_person) AND ctx.s IS NOT NULL  AND (p_filter IS NULL OR f.status=p_filter) AND (p_category IS NULL OR f.category=p_category) AND (p_search IS NULL OR strpos(lower(ctx.s->>'label'),lower(p_search))>0) ORDER BY f.updated_at DESC,f.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_followup_history(p_id uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f app_private.acs_followups;s jsonb;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.acompanhamento.registrar','acs.acompanhamento.consultar'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  SELECT * INTO f FROM app_private.acs_followups WHERE id=p_id;IF NOT FOUND THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',f.pessoa_id);IF f.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO r FROM(
 SELECT id,version,action,event_date,source,barrier,report,guidance,next_action,closing_reason,contact_id,created_at FROM app_private.acs_followup_events WHERE followup_id=f.id ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_open_need(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_category text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject('PESSOA',p_person);m uuid:=(s->>'municipality_id')::uuid;e app_private.health_need_events;n app_private.health_needs;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar');
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'category',p_category,'reason',btrim(p_reason),'days',p_days);
 SELECT * INTO e FROM app_private.health_need_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO n FROM app_private.health_needs WHERE id=e.need_id AND municipality_id=m AND pessoa_id=p_person;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ABRIR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments est ON est.id=t.establishment_id WHERE c.id=p_service AND c.municipality_id=m AND c.revision=p_revision AND r.active AND t.active AND est.active) THEN RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE='40001';END IF;
 RETURN app_private.health_new_need(m,p_person,p_service,p_revision,p_category,'ACS',p_operation::text,auth.uid(),null,null,p_reason,app_private.acs_due_date(m,null,p_days),p_operation,req);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_search_attempt(p_task uuid,p_expected integer,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_search_tasks;n app_private.health_needs;e app_private.acs_search_attempts;s jsonb;due date;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar');
 SELECT * INTO t FROM app_private.acs_search_tasks WHERE id=p_task;
 IF NOT FOUND THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 -- same lock order for all source/operator/ACS mutations
 SELECT * INTO n FROM app_private.health_needs WHERE id=t.need_id FOR UPDATE;
 s:=app_private.acs_contact_subject('PESSOA',n.pessoa_id);
 IF n.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO t FROM app_private.acs_search_tasks WHERE id=p_task FOR UPDATE;
 req:=jsonb_build_object('task',p_task,'expected',p_expected,'mode',p_mode,'action',p_action,'reason',btrim(p_reason),'date',p_date,'days',p_days);
 SELECT * INTO e FROM app_private.acs_search_attempts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',t.id,'version',t.version,'status',t.status);END IF;
 IF t.version IS DISTINCT FROM p_expected OR t.status<>'ABERTA' OR n.status<>'PENDENTE' THEN RAISE EXCEPTION 'Busca alterada.' USING ERRCODE='40001';END IF;
 IF p_operation IS NULL OR p_mode IS NULL OR p_mode NOT IN('PRESENCIAL','TELEFONE','COMUNICADO','OUTRO') OR p_action IS NULL OR p_action NOT IN('RETORNAR','RECUSA','DIVERGENCIA','ORIENTADO') OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe modalidade, resultado e relato.' USING ERRCODE='22023';END IF;
 IF p_action='RETORNAR' THEN due:=app_private.acs_due_date(n.municipality_id,p_date,p_days);
 ELSIF p_date IS NOT NULL OR p_days IS NOT NULL THEN RAISE EXCEPTION 'Prazo só para retorno.' USING ERRCODE='22023';END IF;
 UPDATE app_private.acs_search_tasks SET version=version+1,due_date=coalesce(due,due_date),status=CASE WHEN p_action='RETORNAR' THEN status ELSE 'ENCERRADA' END,closed_reason=CASE WHEN p_action='RETORNAR' THEN null ELSE p_action END,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,assignment_id,operation_id,mode,action,reason,next_due,request_data) VALUES(t.id,t.version,auth.uid(),(s->>'assignment_id')::uuid,p_operation,p_mode,p_action,btrim(p_reason),due,req);
 IF p_action='DIVERGENCIA' THEN
 UPDATE app_private.health_needs SET status='VERIFICACAO',version=version+1,updated_at=now() WHERE id=n.id RETURNING * INTO n;
 INSERT INTO app_private.health_need_events(need_id,version,action,actor_uid,reason,request_data) VALUES(n.id,n.version,'VERIFICAR',auth.uid(),btrim(p_reason),req);
 END IF;
 RETURN jsonb_build_object('id',t.id,'version',t.version,'status',t.status,'need_status',n.status);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_search_list(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_person IS NOT NULL THEN PERFORM app_private.acs_contact_subject('PESSOA',p_person);END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.open_first DESC,x.due_date,x.created_at DESC,x.task_id),'[]') INTO result FROM(
 SELECT n.id AS need_id,n.pessoa_id AS person_id,ctx.s->>'label' AS person_name,n.category,cat.label,cat.question,n.origin,n.reason,n.status AS need_status,n.service_id,sr.label AS service,t.id AS task_id,t.status AS task_status,t.version,t.due_date,t.closed_reason,t.created_at,(t.status='ABERTA') AS open_first
 FROM app_private.health_needs n JOIN app_private.acs_search_tasks t ON t.need_id=n.id
 JOIN app_private.health_need_categories cat ON cat.code=n.category JOIN app_private.health_service_revisions sr ON sr.service_id=n.service_id AND sr.revision=n.service_revision
 CROSS JOIN LATERAL(SELECT app_private.acs_contact_try_subject('PESSOA',n.pessoa_id) s)ctx
 WHERE n.municipality_id=c.municipality_id AND ctx.s IS NOT NULL AND(p_person IS NULL OR n.pessoa_id=p_person)
  AND (p_filter IS NULL OR t.status=p_filter) ORDER BY(t.status='ABERTA') DESC,t.due_date,t.created_at DESC,t.id LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_demand_from_need(p_need uuid,p_operation uuid,p_revision integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;s jsonb;d app_private.health_demands;result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.demanda.criar');
 SELECT * INTO n FROM app_private.health_needs WHERE id=p_need FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',n.pessoa_id);
 IF n.municipality_id<>(s->>'municipality_id')::uuid OR n.status NOT IN('PENDENTE','VERIFICACAO') THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 result:=app_private.health_acs_create_demand(p_operation,n.pessoa_id,n.service_id,p_revision,p_reason,null,null);
 SELECT * INTO d FROM app_private.health_demands WHERE id=(result->>'id')::uuid FOR UPDATE;
 IF d.need_id IS NOT NULL AND d.need_id<>n.id THEN RAISE EXCEPTION 'Solicitação já vinculada.' USING ERRCODE='40001';END IF;
 IF d.need_id IS NULL THEN UPDATE app_private.health_demands SET need_id=n.id WHERE id=d.id;END IF;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_create_demand(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject('PESSOA',p_person);m uuid:=(s->>'municipality_id')::uuid;d app_private.health_demands;e app_private.health_demand_events;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.demanda.criar');
 p_reason:=btrim(p_reason);
 IF p_operation IS NULL OR length(coalesce(p_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe a necessidade de atendimento.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'reason',p_reason,'contact',p_contact,'followup',p_followup);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO d FROM app_private.health_demands WHERE id=e.demand_id AND municipality_id=m AND creator_uid=auth.uid();
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ENVIAR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments es ON es.id=t.establishment_id
 WHERE c.id=p_service AND c.municipality_id=m AND c.revision=p_revision AND r.active AND t.active AND es.active)
 THEN RAISE EXCEPTION 'Serviço alterado ou indisponível.' USING ERRCODE='40001';END IF;
 IF p_contact IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_field_contacts v WHERE v.id=p_contact AND v.municipality_id=m AND v.actor_uid=auth.uid() AND v.outcome='REALIZADA'
 AND(v.pessoa_id=p_person OR(v.subject_type='FAMILIA' AND v.family_id=(s->>'family_id')::uuid) OR(v.subject_type='DOMICILIO' AND v.household_id=(s->>'household_id')::uuid))) THEN RAISE EXCEPTION 'Contato não pertence à pessoa.' USING ERRCODE='42501';END IF;
 IF p_followup IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_followups f WHERE f.id=p_followup AND f.municipality_id=m AND f.pessoa_id=p_person) THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
 INSERT INTO app_private.health_demands(municipality_id,pessoa_id,service_id,service_revision,creator_uid,creator_assignment_id,reason,contact_id,followup_id)
 VALUES(m,p_person,p_service,p_revision,auth.uid(),(s->>'assignment_id')::uuid,p_reason,p_contact,p_followup) RETURNING * INTO d;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,request_data)
 VALUES(d.id,d.version,auth.uid(),p_operation,'ENVIAR',d.status,req);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_esus_read(p_subject_type text,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject(p_subject_type,p_subject);m uuid:=(s->>'municipality_id')::uuid;
BEGIN
 PERFORM app_private.governance_acs_require('acs.esus.complementar');
 IF p_subject_type NOT IN('DOMICILIO','FAMILIA','PESSOA') THEN RAISE EXCEPTION 'Cadastro indisponível.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('questions',(SELECT jsonb_agg(to_jsonb(q) ORDER BY q.block,q.step) FROM app_private.acs_esus_questions q WHERE q.subject_type=p_subject_type AND q.revision=1),
 'blocks',(SELECT coalesce(jsonb_agg(jsonb_build_object('block',c.block,'version',c.version,'revision',c.revision,'answers',c.answers,'updated_at',c.updated_at)),'[]') FROM app_private.acs_esus_complements c WHERE c.municipality_id=m AND c.subject_type=p_subject_type AND c.subject_id=p_subject));
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_esus_save(p_operation uuid,p_subject_type text,p_subject uuid,p_block text,p_revision integer,p_expected integer,p_answers jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject(p_subject_type,p_subject);m uuid:=(s->>'municipality_id')::uuid;c app_private.acs_esus_complements;e app_private.acs_esus_complement_events;q app_private.acs_esus_questions;k text;v text;visible boolean;
BEGIN
 PERFORM app_private.governance_acs_require('acs.esus.complementar');
 IF p_operation IS NULL OR p_subject_type NOT IN('DOMICILIO','FAMILIA','PESSOA') OR p_revision IS DISTINCT FROM 1 OR jsonb_typeof(p_answers) IS DISTINCT FROM 'object' OR octet_length(p_answers::text)>32768 OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 500 OR NOT EXISTS(SELECT 1 FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision) THEN RAISE EXCEPTION 'Complemento inválido.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(m::text||p_subject_type||p_subject::text||p_block,0));
 SELECT * INTO e FROM app_private.acs_esus_complement_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO c FROM app_private.acs_esus_complements WHERE id=e.complement_id AND municipality_id=m AND subject_type=p_subject_type AND subject_id=p_subject AND block=p_block;
 IF NOT FOUND OR c.revision<>p_revision OR e.answers IS DISTINCT FROM p_answers OR e.reason IS DISTINCT FROM btrim(p_reason) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',c.id,'version',c.version);END IF;
 FOR k IN SELECT jsonb_object_keys(p_answers) LOOP
 SELECT * INTO q FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision AND key=k;
 IF NOT FOUND THEN RAISE EXCEPTION 'Campo não previsto.' USING ERRCODE='22023';END IF;
 END LOOP;
 FOR q IN SELECT * FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision ORDER BY step LOOP
 visible:=q.parent_key IS NULL OR coalesce(p_answers->>q.parent_key=q.parent_value,false);
 IF NOT visible THEN IF p_answers ? q.key THEN RAISE EXCEPTION 'Resposta fora da condição.' USING ERRCODE='22023';END IF;CONTINUE;END IF;
 IF NOT(p_answers ? q.key) THEN RAISE EXCEPTION 'Responda ou indique que não foi informado.' USING ERRCODE='22023';END IF;
 IF jsonb_typeof(p_answers->q.key)='null' THEN CONTINUE;END IF;
 IF jsonb_typeof(p_answers->q.key)<>'string' THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023';END IF;
 v:=p_answers->>q.key;
 IF length(btrim(v)) NOT BETWEEN 1 AND 500 OR(q.kind='SELECT' AND NOT(q.options ? v)) OR(q.kind='INTEGER' AND v!~'^[0-9]{1,4}$') OR(q.kind='DATE' AND(v!~'^\d{4}-\d{2}-\d{2}$' OR v::date>app_private.health_catalog_today(m))) THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023';END IF;
 END LOOP;
 SELECT * INTO c FROM app_private.acs_esus_complements WHERE municipality_id=m AND subject_type=p_subject_type AND subject_id=p_subject AND block=p_block FOR UPDATE;
 IF NOT FOUND THEN IF p_expected IS NOT NULL THEN RAISE EXCEPTION 'Complemento alterado.' USING ERRCODE='40001';END IF;
 INSERT INTO app_private.acs_esus_complements(municipality_id,subject_type,subject_id,block,revision,answers,actor_uid,assignment_id) VALUES(m,p_subject_type,p_subject,p_block,p_revision,p_answers,auth.uid(),(s->>'assignment_id')::uuid) RETURNING * INTO c;
 ELSE IF c.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Complemento alterado.' USING ERRCODE='40001';END IF;
 UPDATE app_private.acs_esus_complements SET answers=p_answers,version=version+1,actor_uid=auth.uid(),assignment_id=(s->>'assignment_id')::uuid,updated_at=now() WHERE id=c.id RETURNING * INTO c;END IF;
 INSERT INTO app_private.acs_esus_complement_events(complement_id,version,operation_id,actor_uid,assignment_id,answers,reason) VALUES(c.id,c.version,p_operation,auth.uid(),c.assignment_id,p_answers,btrim(p_reason));
 INSERT INTO app_private.acs_esus_preparation(municipality_id,instrument,source_type,source_id,source_version,header,local_status)
 VALUES(m,CASE WHEN p_subject_type='PESSOA' THEN 'MICI' ELSE 'MICDT' END,'COMPLEMENTO',c.id,c.version,app_private.acs_esus_context_header(m,c.assignment_id,app_private.health_catalog_today(m)),'BLOQUEADO_LAYOUT');
 RETURN jsonb_build_object('id',c.id,'version',c.version);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_reports(p_manage boolean,p_area uuid,p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid;tenant uuid;c record;area uuid;today date;report jsonb;
BEGIN
 IF p_manage IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.relatorio.consultar','acs.relatorio.exportar'); END IF;
 IF p_manage IS TRUE THEN
 m:=public.health_current_municipality_id();
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 tenant:=app_private.current_municipio_id();area:=p_area;
 IF area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas WHERE id=area AND municipality_id=m) THEN RAISE EXCEPTION 'Microárea indisponível.' USING ERRCODE='42501';END IF;
 ELSE
 SELECT * INTO c FROM app_private.health_acs_field_context();m:=c.municipality_id;tenant:=c.municipio_id;area:=c.microarea_id;
 IF p_area IS NOT NULL AND p_area<>area THEN RAISE EXCEPTION 'Microárea indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 today:=app_private.health_catalog_today(m);
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>today OR p_to-p_from>365 THEN RAISE EXCEPTION 'Escolha período de até 366 dias, sem data futura.' USING ERRCODE='22023';END IF;
 WITH lots AS MATERIALIZED(
 SELECT l.id,app_private.acs_lot_progress(m,tenant,l.id) AS stage
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id
 WHERE x.municipality_id=m AND x.municipio_id=tenant AND x.microarea_id IS NOT NULL AND(area IS NULL OR x.microarea_id=area) AND l.registration_status<>'INATIVO'
 ), hh AS MATERIALIZED(SELECT * FROM app_private.acs_current_households h WHERE h.municipality_id=m AND(area IS NULL OR h.microarea_id=area)),
 ff AS MATERIALIZED(SELECT * FROM app_private.acs_current_families f WHERE f.municipality_id=m AND(area IS NULL OR f.microarea_id=area)),
 pp AS MATERIALIZED(SELECT * FROM app_private.acs_current_people p WHERE p.municipality_id=m AND(area IS NULL OR p.microarea_id=area)),
 cc AS MATERIALIZED(SELECT * FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND v.contact_date BETWEEN p_from AND p_to AND(area IS NULL OR v.microarea_id=area) AND(p_manage IS TRUE OR v.actor_uid=auth.uid())),
 tt AS MATERIALIZED(SELECT * FROM app_private.acs_field_tasks t WHERE t.municipality_id=m AND t.status='ABERTA' AND(area IS NULL OR app_private.acs_report_subject_area(m,t.subject_type,t.subject_id)=area)),
 nn AS MATERIALIZED(SELECT * FROM app_private.health_needs n WHERE n.municipality_id=m AND(area IS NULL OR EXISTS(SELECT 1 FROM pp WHERE pp.id=n.pessoa_id))),
 st AS MATERIALIZED(SELECT t.* FROM app_private.acs_search_tasks t JOIN nn ON nn.id=t.need_id WHERE t.status='ABERTA'),
 dd AS MATERIALIZED(SELECT * FROM app_private.health_demands d WHERE d.municipality_id=m AND CASE WHEN p_manage IS TRUE THEN area IS NULL OR EXISTS(SELECT 1 FROM pp WHERE pp.id=d.pessoa_id) ELSE d.creator_uid=auth.uid() END AND d.status IN('ENVIADA','ACEITA_AGUARDANDO','AGENDADA','NAO_COMPARECEU'))
 SELECT jsonb_build_object('from',p_from,'to',p_to,'as_of',today,'area_id',area,
 'scope',CASE WHEN p_manage IS TRUE THEN 'GESTAO' ELSE 'ACS' END,
 'lots',(SELECT count(*) FROM lots),'lot_stages',(SELECT jsonb_build_object('etapa1',jsonb_build_object('CONCLUIDO',count(*) FILTER(WHERE stage->>'etapa1'='CONCLUIDO'),'PARCIAL',count(*) FILTER(WHERE stage->>'etapa1'='PARCIAL'),'NAO_AVALIADO',count(*) FILTER(WHERE stage->>'etapa1'='NAO_AVALIADO'),'NAO_RESIDENCIAL',count(*) FILTER(WHERE stage->>'etapa1'='NAO_RESIDENCIAL')),'etapa2',jsonb_build_object('CONCLUIDO',count(*) FILTER(WHERE stage->>'etapa2'='CONCLUIDO'),'PARCIAL',count(*) FILTER(WHERE stage->>'etapa2'='PARCIAL'),'NAO_AVALIADO',count(*) FILTER(WHERE stage->>'etapa2'='NAO_AVALIADO'),'NAO_RESIDENCIAL',count(*) FILTER(WHERE stage->>'etapa2'='NAO_RESIDENCIAL'))) FROM lots),
 'households',(SELECT count(*) FROM hh),'families',(SELECT count(*) FROM ff),'people',(SELECT count(DISTINCT id) FROM pp),
 'declared_residents',(SELECT coalesce(sum(declared_residents),0) FROM hh),
 'contacts',(SELECT count(*) FROM cc),'contacts_by_mode',(SELECT coalesce(jsonb_object_agg(mode,n),'{}') FROM(SELECT mode,count(*) AS n FROM cc GROUP BY mode)x),
 'contacts_by_outcome',(SELECT coalesce(jsonb_object_agg(outcome,n),'{}') FROM(SELECT outcome,count(*) AS n FROM cc GROUP BY outcome)x),
 'visits_realized',(SELECT count(*) FROM cc WHERE mode='PRESENCIAL' AND outcome='REALIZADA'),
 'returns_open',(SELECT count(*) FROM tt WHERE kind='RETORNO'),'visits_planned',(SELECT count(*) FROM tt WHERE kind='VISITA'),'agenda_overdue',(SELECT count(*) FROM tt WHERE due_date<today),
 'followups_open',(SELECT count(*) FROM app_private.acs_followups f WHERE f.municipality_id=m AND f.status='ABERTO' AND(area IS NULL OR EXISTS(SELECT 1 FROM pp WHERE pp.id=f.pessoa_id))),
 'needs_pending',(SELECT count(*) FROM nn WHERE status='PENDENTE'),'needs_verification',(SELECT count(*) FROM nn WHERE status='VERIFICACAO'),
 'search_open',(SELECT count(*) FROM st),'search_overdue',(SELECT count(*) FROM st WHERE due_date<today),
 'demands_open',(SELECT count(*) FROM dd),'demands_by_status',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM(SELECT status,count(*) n FROM dd GROUP BY status)x),
 'needs_unassigned',CASE WHEN p_manage IS TRUE THEN (SELECT count(*) FROM nn WHERE status IN('PENDENTE','VERIFICACAO') AND NOT app_private.acs_area_operational(m,app_private.acs_report_subject_area(m,'PESSOA',pessoa_id))) ELSE NULL END,
 'agenda_unassigned',CASE WHEN p_manage IS TRUE THEN (SELECT count(*) FROM tt WHERE NOT app_private.acs_area_operational(m,app_private.acs_report_subject_area(m,subject_type,subject_id))) ELSE NULL END,
 'unlinked_households',CASE WHEN p_manage IS TRUE AND area IS NULL THEN (SELECT count(*) FROM hh WHERE microarea_id IS NULL) ELSE NULL END,
 'scope_note','Indicadores operacionais locais; não equivalem a produção e-SUS ou indicadores nacionais.'
 ) INTO report;
 RETURN report;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_services(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;c record;
BEGIN
 IF p_manage IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.criar','acs.busca.registrar'); END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN
 IF NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 ELSE SELECT * INTO c FROM app_private.health_acs_field_context();END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN p_manage IS TRUE THEN to_jsonb(x) ELSE to_jsonb(x)-'team_id'-'recipient_role' END ORDER BY x.label),'[]') INTO result FROM(
 SELECT c0.id,c0.code,c0.revision,r.label,r.description,r.team_id,r.recipient_role,r.active FROM app_private.health_service_catalog c0 JOIN app_private.health_service_revisions r ON r.service_id=c0.id AND r.revision=c0.revision
 JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments e ON e.id=t.establishment_id
 WHERE c0.municipality_id=m AND(p_manage IS TRUE OR(r.active AND t.active AND e.active)))x;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF p_inbox IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar'); END IF; IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
 SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,
 CASE WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
 CASE WHEN p_inbox IS TRUE THEN d.reason ELSE NULL END AS reason,
 EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread
 FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision JOIN public.pessoas p ON p.id=d.pessoa_id
 WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
  AND (p_filter IS NULL OR (d.status IN ('REALIZADA','REPROVADA'))=(p_filter='FINALIZADAS')) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_get_draft(p_id uuid,p_lock boolean DEFAULT false)
RETURNS app_private.acs_field_drafts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;c record;h public.census_households;f public.census_families;
BEGIN
 NULL;
 IF p_lock THEN SELECT * INTO d FROM app_private.acs_field_drafts WHERE id=p_id AND actor_uid=auth.uid() FOR UPDATE;
 ELSE SELECT * INTO d FROM app_private.acs_field_drafts WHERE id=p_id AND actor_uid=auth.uid(); END IF;
 IF NOT FOUND OR d.status<>'RASCUNHO' OR d.expires_at<=now() THEN
   RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(d.lot_id,d.building_id)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 IF (d.municipality_id,d.municipio_id,d.microarea_id,d.assignment_id) IS DISTINCT FROM
    (c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id) THEN
   RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501'; END IF;
 IF d.household_id IS NOT NULL THEN
  h:=app_private.health_acs_household_context(d.household_id,false);
  IF (h.municipal_lot_id,h.municipal_building_id) IS DISTINCT FROM(d.lot_id,d.building_id) THEN RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF d.family_id IS NOT NULL THEN f:=app_private.health_acs_family_context(d.family_id,false);
  IF f.household_id IS DISTINCT FROM d.household_id THEN RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF d.member_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.census_family_members m JOIN public.pessoas p ON p.id=m.pessoa_id
 WHERE m.id=d.member_id AND m.family_id=d.family_id AND m.canonical_municipality_id=d.municipality_id AND m.valid_until IS NULL AND p.situacao_cadastral='ativa') THEN
  RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501';END IF;
 PERFORM app_private.governance_acs_require(CASE WHEN d.flow IN('FAMILIA','PESSOA') THEN 'acs.cadastro.familia_pessoa' WHEN d.flow='DOMICILIO' AND d.household_id IS NULL THEN 'acs.cadastro.domicilio' WHEN d.flow='DOMICILIO' THEN 'acs.cadastro.atualizar_domicilio' END);
 RETURN d;
END $$;
CREATE OR REPLACE FUNCTION app_private.health_acs_list_drafts()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; result jsonb;
BEGIN
 NULL;
 SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC),'[]') INTO result FROM
 (SELECT d.id,d.lot_id,d.building_id,d.flow,d.version,d.updated_at,d.expires_at FROM app_private.acs_field_drafts d
 JOIN public.health_microarea_lot_links l ON (l.municipio_id,l.municipality_id,l.microarea_id,l.municipal_lot_id)=(d.municipio_id,d.municipality_id,d.microarea_id,d.lot_id)
 JOIN public.municipal_building_lot_links b ON (b.municipio_id,b.municipal_lot_id,b.municipal_building_id)=(d.municipio_id,d.lot_id,d.building_id)
 WHERE d.actor_uid=auth.uid() AND d.municipality_id=c.municipality_id AND d.municipio_id=c.municipio_id
 AND d.assignment_id=c.assignment_id AND d.microarea_id=c.microarea_id AND d.status='RASCUNHO' AND d.expires_at>now()
 AND app_private.governance_acs_has_any(CASE WHEN d.flow IN('FAMILIA','PESSOA') THEN 'acs.cadastro.familia_pessoa' WHEN d.flow='DOMICILIO' AND d.household_id IS NULL THEN 'acs.cadastro.domicilio' WHEN d.flow='DOMICILIO' THEN 'acs.cadastro.atualizar_domicilio' END)
 AND c.map_version_id IS NOT NULL AND territorio_previa.avaliar_uso_acs_edificacao(d.municipio_id,d.building_id)='RESIDENCIAL_POTENCIAL'
 ORDER BY d.updated_at DESC LIMIT 100) x;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION app_private.health_demand_history(p_id uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;result jsonb;
BEGIN
 NULL; IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id;
 IF NOT FOUND OR NOT app_private.health_catalog_scope(d.municipality_id) OR(d.creator_uid<>auth.uid() AND NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision)) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 IF d.creator_uid=auth.uid() AND NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar');END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO result FROM(
 SELECT e.version,e.action,e.status,e.appointment,e.reason,e.created_at FROM app_private.health_demand_events e WHERE demand_id=d.id ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;
 UPDATE app_private.health_demand_notifications n SET read_at=now() FROM app_private.health_demand_events e WHERE e.id=n.event_id AND e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_search_attempt_history(p_task uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;s jsonb;result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  SELECT hn.* INTO n FROM app_private.health_needs hn JOIN app_private.acs_search_tasks t ON t.need_id=hn.id WHERE t.id=p_task;
 IF NOT FOUND THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',n.pessoa_id);
 IF n.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO result FROM(SELECT version,action,mode,reason,next_due,created_at FROM app_private.acs_search_attempts WHERE task_id=p_task ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_search_catalog(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c record;
BEGIN
 IF p_manage IS NOT TRUE AND app_private.health_acs_field_profile() THEN PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN IF NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 END IF;
 RETURN jsonb_build_object('categories',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.label) FROM app_private.health_need_categories x),
 'rules',CASE WHEN p_manage IS TRUE THEN (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT r.id,r.code,r.revision,v.service_id,v.category,v.source_contract,v.return_days,v.active FROM app_private.health_search_rules r JOIN app_private.health_search_rule_revisions v ON v.rule_id=r.id AND v.revision=r.revision WHERE r.municipality_id=m)x) ELSE '[]'::jsonb END);
END$$;
CREATE FUNCTION app_private.governance_acs_journey_subjects(p_task text,p_kind text,p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; q text:=lower(btrim(coalesce(p_query,''))); result jsonb;
BEGIN
 IF p_task NOT IN('acs.acompanhamento.registrar','acs.busca.registrar','acs.demanda.criar','acs.esus.complementar','acs.visita.corrigir','acs.visita.consultar') OR p_task IS NULL
 THEN RAISE EXCEPTION 'Jornada de localização inválida.' USING ERRCODE='42501'; END IF;
 IF p_task IN('acs.acompanhamento.registrar','acs.busca.registrar','acs.demanda.criar') AND p_kind IS DISTINCT FROM 'PESSOA' THEN
 RAISE EXCEPTION 'A jornada exige uma pessoa.' USING ERRCODE='22023'; END IF;
 PERFORM app_private.governance_acs_require(p_task);
 IF p_kind NOT IN('DOMICILIO','FAMILIA','PESSOA') OR p_kind IS NULL OR length(q) NOT BETWEEN 3 AND 100
 THEN RAISE EXCEPTION 'Informe pelo menos três caracteres para procurar.' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Mapa operacional indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.id),'[]') INTO result FROM (
 SELECT s.id,s.label,s.context FROM (
  SELECT h.id,h.unit_reference label,h.registry_code context FROM app_private.acs_current_households h
   WHERE p_kind='DOMICILIO' AND h.municipality_id=c.municipality_id AND h.microarea_id=c.microarea_id
  UNION ALL SELECT f.id,f.family_reference,f.unit_reference FROM app_private.acs_current_families f
   WHERE p_kind='FAMILIA' AND f.municipality_id=c.municipality_id AND f.microarea_id=c.microarea_id
  UNION ALL SELECT p.id,p.name,p.family_reference FROM app_private.acs_current_people p
   WHERE p_kind='PESSOA' AND p.municipality_id=c.municipality_id AND p.microarea_id=c.microarea_id
 ) s WHERE strpos(lower(s.label),q)>0 AND app_private.acs_contact_try_subject(p_kind,s.id) IS NOT NULL
 ORDER BY s.label,s.id LIMIT 10)x;
 RETURN result;
END$$;
CREATE FUNCTION public.health_acs_journey_subjects(p_task text,p_kind text,p_query text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_acs_journey_subjects(p_task,p_kind,p_query)
$$;
REVOKE ALL ON FUNCTION app_private.governance_acs_journey_subjects(text,text,text), public.health_acs_journey_subjects(text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.governance_acs_journey_subjects(text,text,text), public.health_acs_journey_subjects(text,text,text) TO authenticated;
-- Exportação é ação própria, revalida a concessão a cada clique e registra
-- somente período/formato/área, sem copiar dados de pessoas ou de saúde.
CREATE FUNCTION app_private.governance_acs_export_report(p_from date,p_to date,p_format text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.relatorio.exportar');
 IF p_format IS NULL OR p_format NOT IN ('CSV','IMPRESSAO') THEN RAISE EXCEPTION 'Formato inválido.' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM app_private.health_acs_field_context();
 result:=app_private.health_acs_reports(false,c.microarea_id,p_from,p_to);
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
 VALUES(c.municipality_id,auth.uid(),'RELATORIO',c.microarea_id,'EXPORTAR_'||p_format,
 jsonb_build_object('from',p_from,'to',p_to,'format',p_format));
 RETURN result;
END$$;
CREATE FUNCTION public.health_acs_export_report(p_from date,p_to date,p_format text)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_acs_export_report(p_from,p_to,p_format)
$$;
REVOKE ALL ON FUNCTION app_private.governance_acs_export_report(date,date,text),public.health_acs_export_report(date,date,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.governance_acs_export_report(date,date,text),public.health_acs_export_report(date,date,text) TO authenticated;
COMMIT;
