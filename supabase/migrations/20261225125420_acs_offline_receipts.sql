-- Stable receipts for interrupted offline commits: preserve the underlying
-- authoritative RPC and its task/scope checks, then return the original result.
BEGIN;
CREATE TABLE app_private.acs_offline_commit_receipts(
 actor_uid uuid NOT NULL REFERENCES auth.users,
 operation_id uuid NOT NULL,
 draft_id uuid NOT NULL REFERENCES app_private.acs_field_drafts(id),
 operation_kind text NOT NULL CHECK(operation_kind IN ('DOMICILIO','FAMILIA_PESSOA')),
 result jsonb NOT NULL,
 PRIMARY KEY(actor_uid,operation_id)
);
ALTER TABLE app_private.acs_offline_commit_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_offline_commit_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_acs_offline_commit(p_id uuid,p_expected integer,p_operation uuid,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE reply jsonb; saved app_private.acs_offline_commit_receipts;
BEGIN
 IF p_kind='DOMICILIO' THEN reply:=app_private.health_acs_commit_household(p_id,p_expected,p_operation);
 ELSIF p_kind='FAMILIA_PESSOA' THEN reply:=app_private.health_acs_commit_family_person(p_id,p_expected,p_operation);
 ELSE RAISE EXCEPTION 'Jornada inválida' USING ERRCODE='22023'; END IF;
 INSERT INTO app_private.acs_offline_commit_receipts(actor_uid,operation_id,draft_id,operation_kind,result)
 VALUES(auth.uid(),p_operation,p_id,p_kind,reply) ON CONFLICT(actor_uid,operation_id) DO NOTHING;
 SELECT * INTO STRICT saved FROM app_private.acs_offline_commit_receipts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF saved.draft_id IS DISTINCT FROM p_id OR saved.operation_kind IS DISTINCT FROM p_kind THEN RAISE EXCEPTION 'Operação já utilizada' USING ERRCODE='40001';END IF;
 RETURN saved.result;
END $$;
CREATE FUNCTION public.health_acs_offline_commit_household(p_id uuid,p_expected integer,p_operation uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_commit($1,$2,$3,'DOMICILIO')$$;
CREATE FUNCTION public.health_acs_offline_commit_family_person(p_id uuid,p_expected integer,p_operation uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_commit($1,$2,$3,'FAMILIA_PESSOA')$$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_commit(uuid,integer,uuid,text),public.health_acs_offline_commit_household(uuid,integer,uuid),public.health_acs_offline_commit_family_person(uuid,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_commit(uuid,integer,uuid,text),public.health_acs_offline_commit_household(uuid,integer,uuid),public.health_acs_offline_commit_family_person(uuid,integer,uuid) TO authenticated;

CREATE FUNCTION app_private.health_acs_offline_observation_revisions()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer');
 SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_object_agg(q.lot_id::text,q.revision),'{}'::jsonb) INTO r FROM(
 SELECT o.lot_id,max(o.revision) AS revision FROM app_private.acs_territory_observations o
 JOIN public.health_microarea_lot_links x ON x.municipio_id=o.municipio_id AND x.municipality_id=o.municipality_id AND x.microarea_id=o.microarea_id AND x.municipal_lot_id=o.lot_id
 WHERE o.municipio_id=c.municipio_id AND o.municipality_id=c.municipality_id AND o.microarea_id=c.microarea_id GROUP BY o.lot_id) q;
 RETURN r;
END $$;
CREATE FUNCTION public.health_acs_offline_observation_revisions() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_observation_revisions()$$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_observation_revisions(),public.health_acs_offline_observation_revisions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_observation_revisions(),public.health_acs_offline_observation_revisions() TO authenticated;
COMMIT;
