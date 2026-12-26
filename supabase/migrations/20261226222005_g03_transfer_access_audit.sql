-- MIA G03: reviewed atomic transfer and authorized paginated consultations.
-- No changes to existing tables' grants or previously applied migrations.
BEGIN;

CREATE FUNCTION public.municipal_governance_mia_transfer_snapshot(p_user_id integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.governance_admin_target(p_user_id)
 THEN RAISE EXCEPTION 'Pessoa fora do contexto' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
  'user_id',u.id,'name',u.nome,'email',u.email,'active',u.ativo,'first_access_pending',u.primeiro_acesso,
  'today',current_date,
  'assignments',coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',a.id,'role_id',a.role_id,'org_unit_id',a.org_unit_id,'active',a.active,
   'valid_from',a.valid_from,'valid_until',a.valid_until,
   'module_ids',coalesce((SELECT jsonb_agg(am.module_id ORDER BY am.module_id COLLATE "C") FROM public.municipal_assignment_modules am WHERE am.assignment_id=a.id),'[]'::jsonb),
   'task_ids',coalesce((SELECT jsonb_agg(at.task_id ORDER BY at.task_id COLLATE "C") FROM public.municipal_assignment_tasks at WHERE at.assignment_id=a.id AND at.active),'[]'::jsonb),
   'task_grants',coalesce((SELECT jsonb_agg(jsonb_build_object('id',at.task_id,'active',at.active,'from',at.valid_from,'until',at.valid_until) ORDER BY at.task_id COLLATE "C") FROM public.municipal_assignment_tasks at WHERE at.assignment_id=a.id),'[]'::jsonb),
   'scopes',coalesce((SELECT jsonb_agg(jsonb_build_object('scope_type',s.scope_type,'scope_key',s.scope_key) ORDER BY s.scope_type COLLATE "C",s.scope_key COLLATE "C") FROM public.municipal_assignment_scopes s WHERE s.assignment_id=a.id),'[]'::jsonb)
  ) ORDER BY a.id) FROM public.municipal_user_assignments a WHERE a.user_id=u.id),'[]'::jsonb))
 INTO result FROM public.usuarios u WHERE u.id=p_user_id AND u.uuid IS NOT NULL;
 IF result IS NULL THEN RAISE EXCEPTION 'Pessoa indisponível' USING ERRCODE='42501'; END IF;
 RETURN result;
END$$;

CREATE FUNCTION public.municipal_governance_mia_transfer(
 p_user_id integer,p_source_id uuid,p_unit_id text,p_role_id text,p_modules text[],p_tasks text[],
 p_valid_from date,p_valid_until date,p_scopes jsonb,p_justification text,p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE before_state jsonb; after_state jsonb; source_row public.municipal_user_assignments%ROWTYPE;
 dest_id uuid; scope_context jsonb; source_end date; reason text:=btrim(coalesce(p_justification,''));
BEGIN
 IF auth.uid() IS NULL OR NOT public.municipal_governance_is_admin() THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501'; END IF;
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_target(p_user_id) THEN RAISE EXCEPTION 'Pessoa fora do contexto' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.usuarios WHERE id=p_user_id AND uuid IS NOT NULL AND ativo AND primeiro_acesso IS NOT TRUE FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta precisa concluir o primeiro acesso e estar ativa' USING ERRCODE='23514'; END IF;

 -- Match the write order/administrative lifecycle guard already used by G01.
 PERFORM 1 FROM public.municipal_user_assignments WHERE user_id=p_user_id ORDER BY id FOR UPDATE;
 PERFORM 1 FROM public.municipal_assignment_scopes s JOIN public.municipal_user_assignments a ON a.id=s.assignment_id WHERE a.user_id=p_user_id ORDER BY s.assignment_id,s.scope_type,s.scope_key FOR UPDATE OF s;
 before_state:=public.municipal_governance_mia_transfer_snapshot(p_user_id);
 IF p_expected IS NULL OR before_state IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Vínculos mudaram depois da revisão' USING ERRCODE='40001'; END IF;
 SELECT * INTO source_row FROM public.municipal_user_assignments WHERE id=p_source_id AND user_id=p_user_id;
 IF NOT FOUND OR source_row.active IS NOT TRUE OR NOT(current_date BETWEEN source_row.valid_from AND coalesce(source_row.valid_until,current_date))
 THEN RAISE EXCEPTION 'Selecione um vínculo vigente da pessoa' USING ERRCODE='23514'; END IF;
 -- Administrative recovery roles require the dedicated lifecycle journey, not an implicit transfer.
 IF source_row.role_id IN ('SYSTEM_ADMIN','GOVERNANCE_ADMIN') OR p_role_id IN ('SYSTEM_ADMIN','GOVERNANCE_ADMIN')
 THEN RAISE EXCEPTION 'Use gestão administrativa específica para esse papel' USING ERRCODE='42501'; END IF;
 IF p_unit_id IS NULL OR p_unit_id=source_row.org_unit_id OR p_role_id IS NULL OR p_valid_from IS NULL OR p_valid_from<current_date
 OR (p_valid_until IS NOT NULL AND p_valid_until<p_valid_from) OR length(reason) NOT BETWEEN 3 AND 400
 OR p_modules IS NULL OR cardinality(p_modules) NOT BETWEEN 1 AND 200 OR p_tasks IS NULL OR cardinality(p_tasks)>500
 OR EXISTS(SELECT 1 FROM unnest(p_modules) x WHERE x IS NULL)
 OR EXISTS(SELECT 1 FROM unnest(p_tasks) x WHERE x IS NULL)
 OR cardinality(p_modules)<>(SELECT count(DISTINCT x) FROM unnest(p_modules) x)
 OR cardinality(p_tasks)<>(SELECT count(DISTINCT x) FROM unnest(p_tasks) x)
 OR p_scopes IS NULL OR jsonb_typeof(p_scopes)<>'array'
 THEN RAISE EXCEPTION 'Destino, vigência, jornadas e escopos devem ser revisados' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.municipal_user_assignments a WHERE a.user_id=p_user_id AND a.active AND a.org_unit_id=p_unit_id AND a.role_id=p_role_id
  AND daterange(a.valid_from,a.valid_until,'[]') && daterange(p_valid_from,p_valid_until,'[]'))
 THEN RAISE EXCEPTION 'Já há vínculo no destino com esse papel e vigência; revise o vínculo existente' USING ERRCODE='23514'; END IF;

 PERFORM 1 FROM public.municipal_org_units WHERE id=p_unit_id AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Destino indisponível' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.municipal_roles WHERE id=p_role_id AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Papel indisponível' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.municipal_modules WHERE id=ANY(p_modules) ORDER BY id FOR SHARE;
 PERFORM 1 FROM public.municipal_module_tasks WHERE id=ANY(p_tasks) ORDER BY id FOR SHARE;
 IF EXISTS(SELECT 1 FROM unnest(p_modules) x WHERE NOT EXISTS(SELECT 1 FROM public.municipal_modules m WHERE m.id=x AND m.is_ready AND public.municipal_role_module_compatible(p_role_id,m.id)))
 OR EXISTS(SELECT 1 FROM unnest(p_tasks) x WHERE NOT EXISTS(SELECT 1 FROM public.municipal_module_tasks t WHERE t.id=x AND t.is_active AND t.module_id=ANY(p_modules)))
 THEN RAISE EXCEPTION 'Catálogo ou compatibilidade mudou' USING ERRCODE='23514'; END IF;

 -- Existing authority creates the destination and records ASSIGNMENT_SAVE.
 -- L05 applies ONLY explicitly chosen scopes to this new assignment within
 -- the same transaction; on any error PostgreSQL rolls back all effects.
 dest_id:=public.municipal_governance_save_assignment(NULL,p_user_id,p_unit_id,p_role_id,p_modules,true,p_valid_from,p_valid_until,reason,p_tasks);
 IF dest_id IS NULL THEN RAISE EXCEPTION 'Destino não confirmado' USING ERRCODE='23514'; END IF;
 scope_context:=public.municipal_governance_mia_scope_context(dest_id);
 PERFORM public.municipal_governance_mia_save_scopes(dest_id,p_scopes,scope_context->'scopes',scope_context->'assignment_signature',reason);

 IF p_valid_from=current_date THEN
  -- The official end routine preserves the source, its scope and revoked task history.
  PERFORM public.municipal_governance_delete_assignment(p_source_id);
 ELSE
  -- Restrict rather than extend the existing validity for a future transfer.
  -- Neither existing task dates nor unrelated assignments are renewed.
  source_end:=least(coalesce(source_row.valid_until,p_valid_from-1),p_valid_from-1);
  UPDATE public.municipal_user_assignments SET valid_until=source_end,updated_at=now() WHERE id=p_source_id;
 END IF;
 after_state:=public.municipal_governance_mia_transfer_snapshot(p_user_id);
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(auth.uid(),p_user_id,dest_id,'ASSIGNMENT_TRANSFER',
  jsonb_build_object('municipality_id',app_private.current_municipio_id(),'justification',reason,
   'source_assignment_id',p_source_id,'destination_assignment_id',dest_id,'from_unit',source_row.org_unit_id,
   'to_unit',p_unit_id,'valid_from',p_valid_from,'valid_until',p_valid_until,'source_end',source_end,
   'before',before_state->'assignments','after',after_state->'assignments'));
 RETURN jsonb_build_object('destination_id',dest_id,'state',after_state);
END$$;

CREATE FUNCTION public.municipal_governance_mia_access_page(p_module_id text,p_org_unit_id text,p_page integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE data jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.municipal_governance_is_admin() OR app_private.current_municipio_id() IS NULL
 THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501'; END IF;
 IF (p_module_id IS NULL AND p_org_unit_id IS NULL) OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
 OR (p_module_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=p_module_id))
 OR (p_org_unit_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.municipal_org_units WHERE id=p_org_unit_id))
 THEN RAISE EXCEPTION 'Filtros inválidos' USING ERRCODE='22023'; END IF;
 WITH RECURSIVE units(id) AS (
   SELECT id FROM public.municipal_org_units WHERE id=p_org_unit_id
   UNION SELECT u.id FROM public.municipal_org_units u JOIN units parent ON parent.id=u.parent_id
 ), filtered AS (
   SELECT DISTINCT a.user_id,a.user_name,a.user_email,a.assignment_id,a.role_label,a.org_unit_name,a.module_label,
    a.module_id,a.task_ids,a.scopes,a.valid_from,a.valid_until
   FROM public.municipal_governance_list_effective_access() a
   WHERE (p_module_id IS NULL OR a.module_id=p_module_id) AND (p_org_unit_id IS NULL OR a.org_unit_id IN (SELECT id FROM units))
 ), page AS (
   SELECT row_number() OVER(ORDER BY user_name,user_id,assignment_id,module_id) AS rn, f.* FROM filtered f
   ORDER BY user_name,user_id,assignment_id,module_id OFFSET (p_page::bigint*p_limit) LIMIT (p_limit+1)
 )
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(page)-'rn' ORDER BY rn)
 FILTER(WHERE rn<=p_page::bigint*p_limit::bigint+p_limit),'[]'::jsonb),'has_more',count(*)>p_limit) INTO data FROM page;
 RETURN data;
END$$;

CREATE FUNCTION public.municipal_governance_mia_audit_page(p_from date,p_until date,p_only_mine boolean,p_search text,p_page integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE since timestamptz; ending timestamptz; data jsonb; search text:=left(btrim(coalesce(p_search,'')),100);
BEGIN
 IF auth.uid() IS NULL OR NOT public.municipal_governance_is_admin() OR app_private.current_municipio_id() IS NULL
 THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501'; END IF;
 IF p_from IS NULL OR p_until IS NULL OR p_until<p_from OR p_until-p_from>30 OR p_only_mine IS NULL
 OR length(coalesce(p_search,''))>100 OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
 THEN RAISE EXCEPTION 'Período ou filtro inválido (máximo de 31 dias)' USING ERRCODE='22023'; END IF;
 since:=p_from::timestamp AT TIME ZONE 'America/Sao_Paulo';
 ending:=(p_until+1)::timestamp AT TIME ZONE 'America/Sao_Paulo';
 WITH events AS (
  SELECT audit.id::text AS id,'legacy'::text AS source,audit.action,audit.created_at,
   actor.nome::text AS actor_name,actor.email::text AS actor_email,target.nome::text AS target_name,target.email::text AS target_email,
   audit.details->>'justification' AS justification
  FROM public.municipal_access_audit audit LEFT JOIN public.usuarios actor ON actor.uuid=audit.actor_user_id
   LEFT JOIN public.usuarios target ON target.id=audit.target_user_id
  WHERE audit.created_at>=since AND audit.created_at<ending AND (NOT p_only_mine OR audit.actor_user_id=auth.uid())
   AND ((audit.target_user_id IS NOT NULL AND app_private.governance_admin_target(audit.target_user_id)
      AND (audit.details->>'municipality_id' IS NULL OR audit.details->>'municipality_id'=app_private.current_municipio_id()::text))
     OR (audit.target_user_id IS NULL AND audit.details->>'municipality_id'=app_private.current_municipio_id()::text))
  UNION ALL
  SELECT canonical.id::text,'canonical',canonical.operacao,canonical.ocorrido_em,
   actor.nome::text,actor.email::text,target.nome::text,target.email::text,canonical.metadados->'details'->>'justification'
  FROM public.auditoria_eventos canonical LEFT JOIN public.usuarios actor ON actor.uuid=canonical.ator_uuid
   LEFT JOIN public.usuarios target ON target.id::text=canonical.metadados->>'target_user_id'
  WHERE canonical.ocorrido_em>=since AND canonical.ocorrido_em<ending AND canonical.municipio_id=app_private.current_municipio_id()
   AND canonical.origem='municipal_governance' AND canonical.entidade IN ('municipal_user_invite_requests','municipal_user_assignments','usuarios','municipal_access_audit')
   AND (NOT p_only_mine OR canonical.ator_uuid=auth.uid())
   AND (canonical.metadados->>'target_user_id' IS NULL OR (target.id IS NOT NULL AND app_private.governance_admin_target(target.id)))
 ), filtered AS (
  SELECT * FROM events WHERE search='' OR strpos(lower(concat_ws(' ',actor_name,actor_email,target_name,target_email,action)),lower(search))>0
 ), page AS (
  SELECT row_number() OVER(ORDER BY created_at DESC,source,id) rn,f.* FROM filtered f
  ORDER BY created_at DESC,source,id OFFSET (p_page::bigint*p_limit) LIMIT(p_limit+1)
 )
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(page)-'rn' ORDER BY rn)
 FILTER(WHERE rn<=p_page::bigint*p_limit::bigint+p_limit),'[]'::jsonb),'has_more',count(*)>p_limit) INTO data FROM page;
 RETURN data;
END$$;

REVOKE ALL ON FUNCTION public.municipal_governance_mia_transfer_snapshot(integer),
 public.municipal_governance_mia_transfer(integer,uuid,text,text,text[],text[],date,date,jsonb,text,jsonb),
 public.municipal_governance_mia_access_page(text,text,integer,integer),
 public.municipal_governance_mia_audit_page(date,date,boolean,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_governance_mia_transfer_snapshot(integer),
 public.municipal_governance_mia_transfer(integer,uuid,text,text,text[],text[],date,date,jsonb,text,jsonb),
 public.municipal_governance_mia_access_page(text,text,integer,integer),
 public.municipal_governance_mia_audit_page(date,date,boolean,text,integer,integer) TO authenticated;
COMMIT;
