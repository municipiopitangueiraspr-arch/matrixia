-- Presence is an optional structured self-report, not official FVD.
BEGIN;
CREATE TABLE app_private.acs_contact_presence(
 contact_id uuid PRIMARY KEY REFERENCES app_private.acs_field_contacts(id),
 present_person_ids uuid[] NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE app_private.acs_contact_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_contact_presence FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_visit_participants(p_kind text,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.registrar');
 s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'label',p.name) ORDER BY p.name,p.id),'[]') INTO r
 FROM app_private.acs_current_people p
 WHERE p.municipality_id=(s->>'municipality_id')::uuid AND p.microarea_id=(s->>'microarea_id')::uuid
 AND CASE p_kind WHEN 'PESSOA' THEN p.id=p_subject WHEN 'FAMILIA' THEN p.family_id=p_subject WHEN 'DOMICILIO' THEN p.household_id=p_subject ELSE false END;
 RETURN r;
END$$;
CREATE FUNCTION public.health_acs_visit_participants(p_kind text,p_subject uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.acs_visit_participants(p_kind,p_subject) $$;
REVOKE ALL ON FUNCTION app_private.acs_visit_participants(text,uuid),public.health_acs_visit_participants(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.acs_visit_participants(text,uuid),public.health_acs_visit_participants(text,uuid) TO authenticated;

CREATE FUNCTION app_private.acs_record_contact_v2(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text,p_present uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old_id uuid;prev uuid[];existing boolean;normalized uuid[];allowed jsonb; result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.registrar');
 PERFORM app_private.acs_contact_subject(p_kind,p_subject);
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação obrigatória' USING ERRCODE='22023';END IF;
 IF p_present IS NOT NULL THEN
  IF p_kind='LOTE' OR p_mode<>'PRESENCIAL' OR p_outcome<>'REALIZADA' OR cardinality(p_present)>500 OR array_position(p_present,NULL) IS NOT NULL
  THEN RAISE EXCEPTION 'Presenças incompatíveis com o contato' USING ERRCODE='22023';END IF;
  SELECT coalesce(array_agg(DISTINCT x ORDER BY x),'{}'::uuid[]) INTO normalized FROM unnest(p_present) x;
  IF cardinality(normalized)<>cardinality(p_present) THEN RAISE EXCEPTION 'Presença duplicada' USING ERRCODE='22023';END IF;
 END IF;
 -- Serialize retries of the same operation. The original RPC retains its
 -- idempotent payload, scope and task/version checks.
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_operation::text,0));
 SELECT id INTO old_id FROM app_private.acs_field_contacts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  SELECT present_person_ids INTO prev FROM app_private.acs_contact_presence WHERE contact_id=old_id;
  existing:=FOUND;
  IF existing<>(normalized IS NOT NULL) OR (existing AND prev IS DISTINCT FROM normalized)
  THEN RAISE EXCEPTION 'Repetição com presenças diferentes' USING ERRCODE='40001';END IF;
 ELSE
  IF normalized IS NOT NULL THEN
   allowed:=app_private.acs_visit_participants(p_kind,p_subject);
   IF EXISTS(SELECT 1 FROM unnest(normalized) x WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(allowed) a WHERE a->>'id'=x::text))
   THEN RAISE EXCEPTION 'Morador fora do domicílio ou família autorizada' USING ERRCODE='42501';END IF;
  END IF;
 END IF;
 result:=app_private.health_acs_record_contact(p_operation,p_kind,p_subject,p_task,p_task_version,p_date,p_time,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes,p_return_date,p_return_days,p_return_reason);
 IF old_id IS NULL AND normalized IS NOT NULL THEN
  INSERT INTO app_private.acs_contact_presence(contact_id,present_person_ids) VALUES((result->>'id')::uuid,normalized);
 END IF;
 RETURN result;
END$$;
CREATE FUNCTION public.health_acs_record_contact_v2(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text,p_present uuid[])
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
SELECT app_private.acs_record_contact_v2(p_operation,p_kind,p_subject,p_task,p_task_version,p_date,p_time,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes,p_return_date,p_return_days,p_return_reason,p_present)
$$;
REVOKE ALL ON FUNCTION app_private.acs_record_contact_v2(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text,uuid[]),public.health_acs_record_contact_v2(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.acs_record_contact_v2(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text,uuid[]),public.health_acs_record_contact_v2(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text,uuid[]) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.health_acs_agenda(p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.consultar','acs.visita.registrar','acs.visita.reprogramar'); IF p_offset IS NULL OR p_offset<0 OR (p_filter IS NOT NULL AND p_filter NOT IN('ATRASADO','HOJE','PROXIMO','SEMANA')) THEN RAISE EXCEPTION 'Filtro ou página inválidos.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.due_date,x.id),'[]') INTO r FROM(
 SELECT t.id,t.kind,t.subject_type,t.subject_id,t.due_date,t.reason,t.status,t.version,sc.s->>'label' AS label,
 CASE WHEN t.due_date<app_private.health_catalog_today(c.municipality_id) THEN 'ATRASADO' WHEN t.due_date=app_private.health_catalog_today(c.municipality_id) THEN 'HOJE' ELSE 'PROXIMO' END AS urgency
 FROM app_private.acs_field_tasks t CROSS JOIN LATERAL (SELECT app_private.acs_contact_try_subject(t.subject_type,t.subject_id) AS s) sc
 WHERE t.municipality_id=c.municipality_id AND t.status='ABERTA' AND sc.s IS NOT NULL  AND (p_filter IS NULL OR (p_filter='SEMANA' AND t.due_date BETWEEN app_private.health_catalog_today(c.municipality_id) AND app_private.health_catalog_today(c.municipality_id)+6) OR p_filter=CASE WHEN t.due_date<app_private.health_catalog_today(c.municipality_id) THEN 'ATRASADO' WHEN t.due_date=app_private.health_catalog_today(c.municipality_id) THEN 'HOJE' ELSE 'PROXIMO' END) ORDER BY t.due_date,t.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_contact_history(p_kind text,p_subject uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.consultar','acs.visita.corrigir'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.contact_date DESC,x.created_at DESC,x.id),'[]') INTO r FROM(
 SELECT e.id,e.contact_date,e.contact_time,e.mode,e.outcome,e.reason_codes,e.report_source,e.report,e.guidance,e.notes,e.version,e.export_status,e.created_at,(SELECT cardinality(cp.present_person_ids) FROM app_private.acs_contact_presence cp WHERE cp.contact_id=e.id) AS present_count,e.actor_uid=auth.uid() AS can_correct
 FROM app_private.acs_field_contacts e WHERE e.municipality_id=(s->>'municipality_id')::uuid AND e.subject_type=p_kind AND e.subject_id=p_subject ORDER BY e.contact_date DESC,e.created_at DESC,e.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
COMMIT;
