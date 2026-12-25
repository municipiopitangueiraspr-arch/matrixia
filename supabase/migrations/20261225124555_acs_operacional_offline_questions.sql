-- Read-only versioned catalogue; no nominal data or new authority.
BEGIN;
CREATE FUNCTION app_private.health_acs_offline_questions()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tasks text[]; result jsonb;
BEGIN
 PERFORM 1 FROM app_private.health_acs_field_context();
 tasks:=app_private.governance_acs_effective_tasks();
 SELECT coalesce(jsonb_agg(to_jsonb(q)-'step' ORDER BY q.flow,q.step),'[]'::jsonb) INTO result
 FROM app_private.acs_field_questions q
 WHERE q.revision=2 AND ((q.flow='DOMICILIO' AND tasks && ARRAY['acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio']) OR
 (q.flow IN ('FAMILIA','PESSOA') AND 'acs.cadastro.familia_pessoa'=ANY(tasks)));
 RETURN result;
END $$;
CREATE FUNCTION public.health_acs_offline_questions() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_questions()$$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_questions(),public.health_acs_offline_questions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_questions(),public.health_acs_offline_questions() TO authenticated;

-- Existing authoritative start procedures remain unmodified. Validate the
-- version they captured against the offline snapshot in the same transaction.
CREATE FUNCTION app_private.health_acs_offline_start_update(p_operation uuid,p_household uuid,p_map uuid,p_snapshot_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE reply jsonb; d app_private.acs_field_drafts;
BEGIN
 IF NOT ('acs.cadastro.atualizar_domicilio'=ANY(app_private.governance_acs_effective_tasks())) THEN RAISE EXCEPTION 'Sem autorização' USING ERRCODE='42501'; END IF;
 reply:=app_private.health_acs_start_household_update(p_operation,p_household,p_map);
 SELECT * INTO STRICT d FROM app_private.acs_field_drafts WHERE id=(reply->>'id')::uuid AND actor_uid=auth.uid();
 IF d.household_expected_version IS DISTINCT FROM p_snapshot_version OR d.revision<>2 THEN RAISE EXCEPTION 'Domicílio alterado' USING ERRCODE='40001'; END IF;
 RETURN reply;
END $$;
CREATE FUNCTION app_private.health_acs_offline_open_family(p_operation uuid,p_household uuid,p_family uuid,p_flow text,p_map uuid,p_household_version integer,p_family_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE reply jsonb; d app_private.acs_field_drafts;
BEGIN
 IF NOT ('acs.cadastro.familia_pessoa'=ANY(app_private.governance_acs_effective_tasks())) THEN RAISE EXCEPTION 'Sem autorização' USING ERRCODE='42501'; END IF;
 reply:=app_private.health_acs_open_family_person(p_operation,p_household,p_family,NULL,p_flow,p_map);
 SELECT * INTO STRICT d FROM app_private.acs_field_drafts WHERE id=(reply->>'id')::uuid AND actor_uid=auth.uid();
 IF d.household_expected_version IS DISTINCT FROM p_household_version OR d.family_expected_version IS DISTINCT FROM p_family_version OR d.revision<>2 THEN RAISE EXCEPTION 'Cadastro alterado' USING ERRCODE='40001'; END IF;
 RETURN reply;
END $$;
CREATE FUNCTION public.health_acs_offline_start_update(p_operation uuid,p_household uuid,p_map uuid,p_snapshot_version integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_start_update($1,$2,$3,$4)$$;
CREATE FUNCTION public.health_acs_offline_open_family(p_operation uuid,p_household uuid,p_family uuid,p_flow text,p_map uuid,p_household_version integer,p_family_version integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_open_family($1,$2,$3,$4,$5,$6,$7)$$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_start_update(uuid,uuid,uuid,integer),public.health_acs_offline_start_update(uuid,uuid,uuid,integer),app_private.health_acs_offline_open_family(uuid,uuid,uuid,text,uuid,integer,integer),public.health_acs_offline_open_family(uuid,uuid,uuid,text,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_start_update(uuid,uuid,uuid,integer),public.health_acs_offline_start_update(uuid,uuid,uuid,integer),app_private.health_acs_offline_open_family(uuid,uuid,uuid,text,uuid,integer,integer),public.health_acs_offline_open_family(uuid,uuid,uuid,text,uuid,integer,integer) TO authenticated;
COMMIT;
