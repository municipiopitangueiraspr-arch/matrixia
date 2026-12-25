-- Concessões por módulo e secretaria: nunca derivar autoridade de uma
-- atribuição e acesso ao módulo de outra atribuição do gestor.
BEGIN;
CREATE FUNCTION app_private.governance_manages_assignment(p_assignment uuid,p_module text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE actor_units(id) AS (
  SELECT a.org_unit_id FROM public.municipal_user_assignments a
  JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id=p_module
  JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active AND o.unit_type='SECRETARIA'
  JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
  WHERE a.user_id=app_private.current_user_id() AND a.role_id='UNIT_MANAGER' AND a.active
  AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
  UNION SELECT o.id FROM public.municipal_org_units o JOIN actor_units parent ON parent.id=o.parent_id WHERE o.is_active
 )
 SELECT app_private.governance_identity_ready() AND EXISTS(
 SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id=p_module
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active
 JOIN public.usuarios u ON u.id=a.user_id AND u.ativo
 WHERE a.id=p_assignment AND a.active AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
 AND app_private.current_municipio_id() IS NOT NULL
 AND app_private.governance_municipio_for_actor(u.uuid)=app_private.current_municipio_id()
 AND public.municipal_role_module_compatible(a.role_id,p_module)
 AND (p_module<>'census' OR a.role_id IN ('ACS','HEALTH_SUPERVISOR'))
 AND (public.municipal_governance_is_admin() OR
  (a.user_id<>app_private.current_user_id() AND a.role_id NOT IN ('SYSTEM_ADMIN','GOVERNANCE_ADMIN','EXECUTIVE_VIEW','UNIT_MANAGER')
   AND a.org_unit_id IN(SELECT id FROM actor_units)))
 )
$$;

CREATE FUNCTION app_private.governance_scoped_task_context(p_module text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_assignments jsonb; v_catalog jsonb;
BEGIN
 IF NOT app_private.governance_identity_ready() OR app_private.current_municipio_id() IS NULL
 OR NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=p_module)
 THEN RAISE EXCEPTION 'Contexto de acesso inválido' USING ERRCODE='42501'; END IF;
 IF NOT public.municipal_governance_is_admin() AND NOT EXISTS(
 SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id=p_module
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active AND o.unit_type='SECRETARIA'
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 WHERE a.user_id=app_private.current_user_id() AND a.active AND a.role_id='UNIT_MANAGER'
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date))
 THEN RAISE EXCEPTION 'Sem atribuição de gestão neste módulo' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'label',t.label,'description',t.description,
 'surface',t.surface,'group',t.task_group,'active',t.is_active) ORDER BY t.sort_order,t.id),'[]'::jsonb)
 INTO v_catalog FROM public.municipal_module_tasks t WHERE t.module_id=p_module;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'user_id',u.id,'name',coalesce(u.nome,u.email),
 'email',u.email,'unit',o.name,'role',r.label,'pending_first_access',u.primeiro_acesso IS TRUE,
 'task_ids',coalesce((SELECT jsonb_agg(at.task_id ORDER BY at.task_id) FROM public.municipal_assignment_tasks at
 JOIN public.municipal_module_tasks t ON t.id=at.task_id AND t.module_id=p_module AND t.is_active
 WHERE at.assignment_id=a.id AND at.active AND (at.valid_until IS NULL OR at.valid_until>=current_date)),'[]'::jsonb))
 ORDER BY u.nome,u.id,a.id),'[]'::jsonb) INTO v_assignments
 FROM public.municipal_user_assignments a JOIN public.usuarios u ON u.id=a.user_id
 JOIN public.municipal_roles r ON r.id=a.role_id JOIN public.municipal_org_units o ON o.id=a.org_unit_id
 WHERE app_private.governance_manages_assignment(a.id,p_module);
 RETURN jsonb_build_object('module_id',p_module,'catalog',v_catalog,'assignments',v_assignments);
END $$;

CREATE FUNCTION app_private.governance_save_scoped_tasks(p_assignment uuid,p_module text,p_task_ids text[],p_justification text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target integer; v_before jsonb; v_after jsonb; v_ids text[];
BEGIN
 IF p_task_ids IS NULL OR cardinality(p_task_ids)>500 OR length(btrim(coalesce(p_justification,''))) NOT BETWEEN 3 AND 400
 THEN RAISE EXCEPTION 'Informe as tarefas e a justificativa' USING ERRCODE='22023'; END IF;
 SELECT user_id INTO v_target FROM public.municipal_user_assignments WHERE id=p_assignment FOR UPDATE;
 IF NOT FOUND OR NOT app_private.governance_manages_assignment(p_assignment,p_module)
 THEN RAISE EXCEPTION 'Atribuição ou módulo fora do seu escopo' USING ERRCODE='42501'; END IF;
 SELECT coalesce(array_agg(DISTINCT x ORDER BY x),'{}') INTO v_ids FROM unnest(p_task_ids) x;
 IF cardinality(v_ids)<>cardinality(p_task_ids) OR EXISTS(SELECT 1 FROM unnest(v_ids) x WHERE x IS NULL OR NOT EXISTS(
 SELECT 1 FROM public.municipal_module_tasks t WHERE t.id=x AND t.module_id=p_module AND t.is_active))
 THEN RAISE EXCEPTION 'Há tarefas indisponíveis ou de outro módulo' USING ERRCODE='23514'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(at) ORDER BY at.task_id),'[]'::jsonb) INTO v_before
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id
 WHERE at.assignment_id=p_assignment AND t.module_id=p_module;
 -- Revoga somente neste módulo; mantém as concessões dos outros módulos.
 UPDATE public.municipal_assignment_tasks at SET active=false,updated_at=clock_timestamp(),
 granted_by=auth.uid(),justification=btrim(p_justification)
 FROM public.municipal_module_tasks t WHERE t.id=at.task_id AND t.module_id=p_module
 AND at.assignment_id=p_assignment AND at.active AND NOT(at.task_id=ANY(v_ids));
 INSERT INTO public.municipal_assignment_tasks(assignment_id,task_id,active,valid_from,valid_until,justification,granted_by)
 SELECT p_assignment,x,true,current_date,NULL,btrim(p_justification),auth.uid() FROM unnest(v_ids) x
 ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true,valid_from=current_date,valid_until=NULL,
 justification=excluded.justification,granted_by=excluded.granted_by,updated_at=clock_timestamp()
 -- Concessão mantida não perde sua validade ou data; só reativa vencidas/inativas.
 WHERE NOT municipal_assignment_tasks.active OR municipal_assignment_tasks.valid_until<current_date;
 SELECT coalesce(jsonb_agg(to_jsonb(at) ORDER BY at.task_id),'[]'::jsonb) INTO v_after
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id
 WHERE at.assignment_id=p_assignment AND t.module_id=p_module;
 IF v_before IS DISTINCT FROM v_after THEN
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(auth.uid(),v_target,p_assignment,'SCOPED_TASK_GRANTS',jsonb_build_object('municipality_id',app_private.current_municipio_id(),
 'module_id',p_module,'justification',btrim(p_justification),'before',v_before,'after',v_after));
 END IF;
 RETURN jsonb_build_object('assignment_id',p_assignment,'module_id',p_module,'task_ids',to_jsonb(v_ids));
END $$;
CREATE FUNCTION public.municipal_governance_scoped_task_context(p_module_id text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS
$$ SELECT app_private.governance_scoped_task_context(p_module_id) $$;
CREATE FUNCTION public.municipal_governance_save_scoped_tasks(p_assignment_id uuid,p_module_id text,p_task_ids text[],p_justification text)
RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS
$$ SELECT app_private.governance_save_scoped_tasks(p_assignment_id,p_module_id,p_task_ids,p_justification) $$;
-- Compatibilidade Compras: corrige o UUID do ator e limita a revogação ao módulo.
CREATE OR REPLACE FUNCTION public.municipal_governance_save_task_grants(p_assignment_id uuid,p_task_ids text[])
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS
$$ SELECT app_private.governance_save_scoped_tasks(p_assignment_id,'compras',p_task_ids,'Concessão de tarefas pelo painel de Compras') $$;

REVOKE ALL ON FUNCTION app_private.governance_manages_assignment(uuid,text),app_private.governance_scoped_task_context(text),
 app_private.governance_save_scoped_tasks(uuid,text,text[],text),public.municipal_governance_scoped_task_context(text),
 public.municipal_governance_save_scoped_tasks(uuid,text,text[],text),public.municipal_governance_save_task_grants(uuid,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_scoped_task_context(text),app_private.governance_save_scoped_tasks(uuid,text,text[],text),
 public.municipal_governance_scoped_task_context(text),public.municipal_governance_save_scoped_tasks(uuid,text,text[],text),
 public.municipal_governance_save_task_grants(uuid,text[]) TO authenticated;
COMMIT;
