-- Local preparation only. Reuse existing Q&A revision and authoritative save.
BEGIN;
CREATE FUNCTION app_private.health_acs_offline_esus_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.esus.complementar');
 PERFORM 1 FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.subject_type,q.block,q.step),'[]'::jsonb) INTO result
 FROM app_private.acs_esus_questions q WHERE q.revision=1;
 RETURN result;
END $$;
CREATE FUNCTION public.health_acs_offline_esus_catalog() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_esus_catalog()$$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_esus_catalog(),public.health_acs_offline_esus_catalog() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_esus_catalog(),public.health_acs_offline_esus_catalog() TO authenticated;
-- On new canonical person commit, the existing RPC returns membership UUID,
-- not person UUID. Add the latter ONLY after exact authoritative confirmation.
-- A pending identity review never returns a person UUID.
CREATE OR REPLACE FUNCTION app_private.health_acs_offline_commit(p_id uuid,p_expected integer,p_operation uuid,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE reply jsonb; saved app_private.acs_offline_commit_receipts; d app_private.acs_field_drafts; person_id uuid;
BEGIN
 IF p_kind='DOMICILIO' THEN reply:=app_private.health_acs_commit_household(p_id,p_expected,p_operation);
 ELSIF p_kind='FAMILIA_PESSOA' THEN reply:=app_private.health_acs_commit_family_person(p_id,p_expected,p_operation);
 ELSE RAISE EXCEPTION 'Jornada inválida' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT d FROM app_private.acs_field_drafts WHERE id=p_id AND actor_uid=auth.uid();
 IF d.committed_kind='PESSOA' AND reply->>'status'='EFETIVADO' THEN
 SELECT m.pessoa_id INTO person_id FROM public.census_family_members m WHERE m.id=d.committed_entity_id AND m.canonical_municipality_id=d.municipality_id;
 IF person_id IS NOT NULL THEN reply:=reply||jsonb_build_object('person_id',person_id);END IF;
 END IF;
 INSERT INTO app_private.acs_offline_commit_receipts(actor_uid,operation_id,draft_id,operation_kind,result)
 VALUES(auth.uid(),p_operation,p_id,p_kind,reply) ON CONFLICT(actor_uid,operation_id) DO NOTHING;
 SELECT * INTO STRICT saved FROM app_private.acs_offline_commit_receipts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF saved.draft_id IS DISTINCT FROM p_id OR saved.operation_kind IS DISTINCT FROM p_kind THEN RAISE EXCEPTION 'Operação já utilizada' USING ERRCODE='40001';END IF;
 RETURN saved.result;
END $$;
COMMIT;
