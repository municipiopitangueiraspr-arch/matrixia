BEGIN;

-- municipal_access_audit possui ações de domínio (por exemplo,
-- INVITED_ASSIGNMENT_CREATE), enquanto a auditoria canônica aceita somente
-- operações CRUD. Preserve a ação de domínio nos metadados e normalize a
-- operação gravada para INSERT/UPDATE/DELETE.
CREATE OR REPLACE FUNCTION app_private.redirect_municipal_access_audit_to_canonical()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, app_private, extensions
AS $function$
DECLARE
  v_actor_uuid uuid;
  v_actor_id integer;
  v_actor_municipio uuid;
  v_municipio uuid;
  v_entity text;
  v_entity_id text;
  v_request_id text;
  v_correlation_id text;
  v_occurred_at timestamptz;
  v_before jsonb;
  v_after jsonb;
  v_changed jsonb;
  v_metadata jsonb;
  v_previous_hash text;
  v_payload jsonb;
  v_hash text;
  v_operation text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  v_actor_uuid := COALESCE(NULLIF(NEW.details->>'actor_user_id', '')::uuid, NEW.actor_user_id, auth.uid());
  v_actor_municipio := app_private.governance_municipio_for_actor(v_actor_uuid);
  v_municipio := COALESCE(
    NULLIF(NEW.details->>'municipality_id', '')::uuid,
    NULLIF(NEW.details->>'municipio_id', '')::uuid,
    v_actor_municipio
  );
  IF v_actor_uuid IS NULL OR v_actor_municipio IS NULL OR v_municipio IS DISTINCT FROM v_actor_municipio THEN
    RAISE EXCEPTION 'Auditoria canônica recusada: ator e município não possuem contexto municipal único e correspondente' USING ERRCODE = '23514';
  END IF;
  SELECT u.id INTO v_actor_id FROM public.usuarios u WHERE u.uuid = v_actor_uuid AND u.ativo IS TRUE;
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Auditoria canônica recusada: ator municipal ativo não encontrado' USING ERRCODE = '23514';
  END IF;

  v_request_id := NULLIF(NEW.details->>'request_id', '');
  v_correlation_id := COALESCE(NULLIF(NEW.details->>'correlation_id', ''), v_request_id, 'municipal-access-audit:' || NEW.id::text);
  v_occurred_at := COALESCE(NEW.created_at, clock_timestamp());
  v_entity := CASE
    WHEN v_request_id IS NOT NULL THEN 'municipal_user_invite_requests'
    WHEN NEW.assignment_id IS NOT NULL THEN 'municipal_user_assignments'
    WHEN NEW.target_user_id IS NOT NULL THEN 'usuarios'
    ELSE 'municipal_access_audit'
  END;
  v_entity_id := COALESCE(v_request_id, NEW.assignment_id::text, NEW.target_user_id::text, NEW.id::text);
  v_operation := CASE NEW.action
    WHEN 'INSERT' THEN 'INSERT'
    WHEN 'UPDATE' THEN 'UPDATE'
    WHEN 'DELETE' THEN 'DELETE'
    ELSE 'INSERT'
  END;
  v_before := NEW.details->'before';
  v_after := COALESCE(NEW.details->'after', jsonb_build_object(
    'event_id', NEW.id,
    'action', NEW.action,
    'actor_user_id', v_actor_uuid,
    'target_user_id', NEW.target_user_id,
    'assignment_id', NEW.assignment_id,
    'details', NEW.details
  ));
  v_changed := CASE
    WHEN jsonb_typeof(NEW.details->'changed_fields') = 'array' THEN NEW.details->'changed_fields'
    ELSE '[]'::jsonb
  END;
  v_metadata := jsonb_build_object(
    'record_source', 'municipal_access_audit',
    'legacy_event_id', NEW.id,
    'action', NEW.action,
    'canonical_operation', v_operation,
    'actor_user_id', v_actor_uuid,
    'target_user_id', NEW.target_user_id,
    'assignment_id', NEW.assignment_id,
    'details', NEW.details
  );

  PERFORM pg_advisory_xact_lock(hashtextextended(v_municipio::text, 0));
  SELECT audit.hash_evento INTO v_previous_hash
  FROM public.auditoria_eventos audit
  WHERE audit.municipio_id = v_municipio
  ORDER BY audit.id DESC
  LIMIT 1
  FOR UPDATE;

  v_payload := jsonb_build_object(
    'municipio_id', v_municipio,
    'entidade', v_entity,
    'entidade_id', v_entity_id,
    'operacao', v_operation,
    'ator_id', v_actor_id,
    'ator_uuid', v_actor_uuid,
    'unidade_organizacional_id', NULL,
    'ocorrido_em', v_occurred_at,
    'request_id', v_request_id,
    'correlacao_id', v_correlation_id,
    'registro_anterior', v_before,
    'registro_novo', v_after,
    'campos_alterados', v_changed,
    'hash_anterior', v_previous_hash
  );
  v_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.auditoria_eventos(
    municipio_id, entidade, entidade_id, operacao, ator_id, ator_uuid,
    ocorrido_em, origem, request_id, correlacao_id,
    registro_anterior, registro_novo, campos_alterados, metadados,
    hash_anterior, hash_evento, unidade_organizacional_id
  ) VALUES (
    v_municipio, v_entity, v_entity_id, v_operation, v_actor_id, v_actor_uuid,
    v_occurred_at, 'municipal_governance', v_request_id, v_correlation_id,
    v_before, v_after, v_changed, v_metadata,
    v_previous_hash, v_hash, NULL
  );

  -- Single-write path: the event is now in the canonical append-only log.
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.redirect_municipal_access_audit_to_canonical() FROM PUBLIC, anon, authenticated;

COMMIT;
