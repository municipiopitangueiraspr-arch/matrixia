-- Additive MIA review guards. Existing save procedures remain authority and
-- retain their audit/RLS/role rules. No broad schema/table grant is introduced.
BEGIN;
CREATE FUNCTION public.municipal_governance_mia_save_assignment(
 p_assignment_id uuid,p_user_id integer,p_org_unit_id text,p_role_id text,
 p_module_ids text[],p_active boolean,p_valid_from date,p_valid_until date,
 p_justification text,p_task_ids text[],p_expected_assignments jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actual jsonb; target_active boolean; pending boolean; existing uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.municipal_governance_is_admin() THEN
  RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501';
 END IF;
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_target(p_user_id) THEN
  RAISE EXCEPTION 'Pessoa fora do contexto' USING ERRCODE='42501';
 END IF;
 SELECT ativo,primeiro_acesso INTO target_active,pending FROM public.usuarios WHERE id=p_user_id AND uuid IS NOT NULL FOR UPDATE;
 IF NOT FOUND OR target_active IS NOT TRUE OR pending IS TRUE THEN
  RAISE EXCEPTION 'Conta não disponível para atribuição' USING ERRCODE='23514';
 END IF;
 -- Validate current catalog within the transaction, not just previously
 -- read UI state. Lock the selected rows against catalog edits.
 IF p_module_ids IS NULL OR cardinality(p_module_ids)=0 OR cardinality(p_module_ids)>200
 OR p_task_ids IS NULL OR cardinality(p_task_ids)>500
 OR length(btrim(coalesce(p_justification,''))) NOT BETWEEN 3 AND 400 OR p_valid_from IS NULL
 OR (p_valid_until IS NOT NULL AND p_valid_until<p_valid_from) THEN
  RAISE EXCEPTION 'Revisão inválida' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM public.municipal_modules WHERE id=ANY(p_module_ids) ORDER BY id FOR SHARE;
 PERFORM 1 FROM public.municipal_module_tasks WHERE id=ANY(p_task_ids) ORDER BY id FOR SHARE;
 IF EXISTS(SELECT 1 FROM unnest(p_module_ids) m WHERE NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=m AND is_ready))
 OR EXISTS(SELECT 1 FROM unnest(p_task_ids) t WHERE NOT EXISTS(SELECT 1 FROM public.municipal_module_tasks WHERE id=t AND is_active AND module_id=ANY(p_module_ids))) THEN
  RAISE EXCEPTION 'Catálogo não está mais disponível' USING ERRCODE='23514';
 END IF;
 -- Serializa também as mutações delegadas, que travam a mesma atribuição.
 PERFORM 1 FROM public.municipal_user_assignments WHERE user_id=p_user_id ORDER BY id FOR UPDATE;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'role_id',a.role_id,'org_unit_id',a.org_unit_id,
   'module_ids',coalesce((SELECT jsonb_agg(am.module_id ORDER BY am.module_id COLLATE "C") FROM public.municipal_assignment_modules am WHERE am.assignment_id=a.id),'[]'::jsonb),
   'task_ids',coalesce((SELECT jsonb_agg(at.task_id ORDER BY at.task_id COLLATE "C") FROM public.municipal_assignment_tasks at WHERE at.assignment_id=a.id AND at.active),'[]'::jsonb),
   'active',a.active,'valid_from',a.valid_from,'valid_until',a.valid_until) ORDER BY a.id),'[]'::jsonb)
 INTO actual FROM public.municipal_user_assignments a WHERE a.user_id=p_user_id;
 IF p_expected_assignments IS NULL OR actual IS DISTINCT FROM p_expected_assignments THEN
  RAISE EXCEPTION 'Atribuição alterada desde a revisão' USING ERRCODE='40001';
 END IF;
 -- Protege clique duplo sem duplicar um vínculo idêntico.
 IF p_assignment_id IS NULL THEN
  SELECT a.id INTO existing FROM public.municipal_user_assignments a WHERE a.user_id=p_user_id
   AND a.org_unit_id=p_org_unit_id AND a.role_id=p_role_id AND a.active IS NOT DISTINCT FROM p_active
   AND a.valid_from=p_valid_from AND a.valid_until IS NOT DISTINCT FROM p_valid_until
   AND ARRAY(SELECT am.module_id FROM public.municipal_assignment_modules am WHERE am.assignment_id=a.id ORDER BY am.module_id COLLATE "C")
     =ARRAY(SELECT DISTINCT x COLLATE "C" FROM unnest(p_module_ids) x ORDER BY x COLLATE "C")
   AND ARRAY(SELECT at.task_id FROM public.municipal_assignment_tasks at WHERE at.assignment_id=a.id AND at.active ORDER BY at.task_id COLLATE "C")
     =ARRAY(SELECT DISTINCT x COLLATE "C" FROM unnest(p_task_ids) x ORDER BY x COLLATE "C")
  ORDER BY a.id LIMIT 1;
  IF existing IS NOT NULL THEN RETURN existing; END IF;
 END IF;
 RETURN public.municipal_governance_save_assignment(p_assignment_id,p_user_id,p_org_unit_id,p_role_id,p_module_ids,p_active,p_valid_from,p_valid_until,p_justification,p_task_ids);
END$$;
CREATE FUNCTION public.municipal_governance_mia_save_scoped_tasks(
 p_assignment_id uuid,p_module_id text,p_task_ids text[],p_justification text,p_expected_task_ids text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actual text[];
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.governance_manages_assignment(p_assignment_id,p_module_id) THEN
  RAISE EXCEPTION 'Atribuição fora do seu escopo' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.municipal_user_assignments WHERE id=p_assignment_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.governance_manages_assignment(p_assignment_id,p_module_id) THEN
  RAISE EXCEPTION 'Atribuição fora do seu escopo' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(array_agg(at.task_id ORDER BY at.task_id COLLATE "C"),'{}') INTO actual
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id
 WHERE at.assignment_id=p_assignment_id AND t.module_id=p_module_id AND t.is_active AND at.active AND (at.valid_until IS NULL OR at.valid_until>=current_date);
 IF p_expected_task_ids IS NULL OR actual IS DISTINCT FROM ARRAY(SELECT DISTINCT x COLLATE "C" FROM unnest(p_expected_task_ids) x ORDER BY x COLLATE "C") THEN
  RAISE EXCEPTION 'Concessões alteradas desde a revisão' USING ERRCODE='40001';
 END IF;
 RETURN app_private.governance_save_scoped_tasks(p_assignment_id,p_module_id,p_task_ids,p_justification);
END$$;
REVOKE ALL ON FUNCTION public.municipal_governance_mia_save_assignment(uuid,integer,text,text,text[],boolean,date,date,text,text[],jsonb),public.municipal_governance_mia_save_scoped_tasks(uuid,text,text[],text,text[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_governance_mia_save_assignment(uuid,integer,text,text,text[],boolean,date,date,text,text[],jsonb),public.municipal_governance_mia_save_scoped_tasks(uuid,text,text[],text,text[]) TO authenticated;
COMMIT;
