-- Uma única regra de efetividade para ACS, usada tanto na execução como na
-- ficha administrativa. Nunca se troca a identidade JWT para simular acesso.
BEGIN;
CREATE FUNCTION app_private.governance_acs_assignment_diagnosis(p_assignment uuid,p_city uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a record; h record; hm uuid; n integer; eligible text[]; base jsonb:='{"task_ids":[]}'::jsonb;
BEGIN
 SELECT x.*,u.uuid AS auth_uuid,u.ativo AS account_active,u.primeiro_acesso AS onboarding,
        r.is_active AS role_active,o.is_active AS unit_active
 INTO a FROM public.municipal_user_assignments x JOIN public.usuarios u ON u.id=x.user_id
 JOIN public.municipal_roles r ON r.id=x.role_id JOIN public.municipal_org_units o ON o.id=x.org_unit_id
 WHERE x.id=p_assignment;
 IF NOT FOUND OR p_city IS NULL THEN RETURN base||jsonb_build_object('reason','CONTEXTO_INDEFINIDO'); END IF;
 IF a.role_id<>'ACS' THEN RETURN base||jsonb_build_object('reason','PAPEL_NAO_ACS'); END IF;
 IF NOT a.account_active THEN RETURN base||jsonb_build_object('reason','CONTA_SUSPENSA');END IF;
 IF a.onboarding IS TRUE THEN RETURN base||jsonb_build_object('reason','PRIMEIRO_ACESSO');END IF;
 IF app_private.governance_municipio_for_actor(a.auth_uuid) IS DISTINCT FROM p_city THEN
  RETURN base||jsonb_build_object('reason','MUNICIPIO_INDEFINIDO');
 END IF;
 IF NOT a.active OR NOT a.role_active OR NOT a.unit_active OR NOT(current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date))
 THEN RETURN base||jsonb_build_object('reason','ATRIBUICAO_SEM_VIGENCIA');END IF;
 IF NOT EXISTS(SELECT 1 FROM public.municipal_assignment_modules am JOIN public.municipal_modules m ON m.id=am.module_id AND m.is_ready
 WHERE am.assignment_id=a.id AND am.module_id='census')
 THEN RETURN base||jsonb_build_object('reason','MODULO_INDISPONIVEL');END IF;
 SELECT count(*),(array_agg(m.id ORDER BY m.id))[1] INTO n,hm FROM public.municipalities m WHERE m.active AND m.tenant_municipio_id=p_city;
 IF n<>1 THEN RETURN base||jsonb_build_object('reason','MUNICIPIO_SAUDE_INDEFINIDO');END IF;
 IF NOT EXISTS(SELECT 1 FROM public.health_professionals pr WHERE pr.user_id=a.user_id AND pr.municipality_id=hm AND pr.active)
 THEN RETURN base||jsonb_build_object('reason','PROFISSIONAL_NAO_VINCULADO');END IF;
 SELECT count(*) INTO n FROM public.health_professional_assignments x JOIN public.health_professionals pr
 ON (pr.municipality_id,pr.id)=(x.municipality_id,x.professional_id)
 WHERE x.municipality_id=hm AND pr.user_id=a.user_id AND pr.active AND x.role_id='ACS' AND x.active
 AND x.valid_from<=app_private.health_catalog_today(hm) AND (x.valid_until IS NULL OR x.valid_until>=app_private.health_catalog_today(hm))
 AND x.microarea_id IS NOT NULL;
 IF n=0 THEN
  IF EXISTS(SELECT 1 FROM public.health_professional_assignments x JOIN public.health_professionals pr
   ON (pr.municipality_id,pr.id)=(x.municipality_id,x.professional_id)
   WHERE x.municipality_id=hm AND pr.user_id=a.user_id AND pr.active AND x.role_id='ACS' AND x.active
   AND app_private.health_catalog_today(hm) BETWEEN x.valid_from AND coalesce(x.valid_until,app_private.health_catalog_today(hm)))
  THEN RETURN base||jsonb_build_object('reason','MICROAREA_NAO_VINCULADA');END IF;
  RETURN base||jsonb_build_object('reason','LOTACAO_SEM_VIGENCIA');
 ELSIF n<>1 THEN RETURN base||jsonb_build_object('reason','LOTACAO_AMBIGUA');END IF;
 SELECT ma.name AS microarea,ma.code AS microarea_code,t.name AS team,e.name AS establishment,
        coalesce(t.org_unit_id,e.org_unit_id,'ssvs') AS org_id
 INTO h FROM public.health_professional_assignments x JOIN public.health_professionals pr
 ON (pr.municipality_id,pr.id)=(x.municipality_id,x.professional_id)
 JOIN public.health_microareas ma ON (ma.municipality_id,ma.id)=(x.municipality_id,x.microarea_id) AND ma.active
 JOIN public.health_teams t ON (t.municipality_id,t.id)=(x.municipality_id,x.team_id) AND t.active AND ma.team_id=t.id
 JOIN public.health_establishments e ON (e.municipality_id,e.id)=(x.municipality_id,x.establishment_id) AND e.active AND t.establishment_id=e.id
 WHERE x.municipality_id=hm AND pr.user_id=a.user_id AND pr.active AND x.role_id='ACS' AND x.active
 AND app_private.health_catalog_today(hm) BETWEEN x.valid_from AND coalesce(x.valid_until,app_private.health_catalog_today(hm));
 IF NOT FOUND THEN RETURN base||jsonb_build_object('reason','ESTRUTURA_SAUDE_INATIVA');END IF;
 -- Do not reveal another UBS's names through the assignment diagnosis of a
 -- delegated manager. Names are returned only when the actual ancestry fits.
 IF NOT EXISTS(
 WITH RECURSIVE ancestry(id) AS (
   SELECT o.id FROM public.municipal_org_units o WHERE o.id=h.org_id AND o.is_active
   UNION SELECT parent.id FROM public.municipal_org_units parent JOIN public.municipal_org_units child ON child.parent_id=parent.id
    JOIN ancestry c ON c.id=child.id WHERE parent.is_active
 )
 SELECT 1 FROM ancestry WHERE id=a.org_unit_id AND EXISTS(SELECT 1 FROM ancestry WHERE id='ssvs')
 ) THEN RETURN base||jsonb_build_object('reason','LOTACAO_DIVERGENTE');END IF;
 base:=base||jsonb_build_object('microarea',h.microarea,'microarea_code',h.microarea_code,'team',h.team,'establishment',h.establishment,
 'map_available',EXISTS(SELECT 1 FROM territorio_previa.versoes_cartograficas v WHERE v.municipio_id=p_city AND v.estado='PUBLICADA'));
 SELECT coalesce(array_agg(DISTINCT t.id ORDER BY t.id),'{}'::text[]) INTO eligible
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id AND t.is_active AND t.module_id='census'
 WHERE at.assignment_id=a.id AND at.active AND t.id LIKE 'acs.%'
 AND current_date BETWEEN coalesce(at.valid_from,a.valid_from) AND coalesce(at.valid_until,current_date);
 RETURN base||jsonb_build_object('task_ids',to_jsonb(eligible),'reason',CASE WHEN cardinality(eligible)=0 THEN 'SEM_JORNADAS' ELSE 'OPERACIONAL' END);
END$$;
REVOKE ALL ON FUNCTION app_private.governance_acs_assignment_diagnosis(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Reutilizar a regra alvo no runtime, com as verificações adicionais da sessão.
CREATE OR REPLACE FUNCTION app_private.governance_acs_task_ids()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(array_agg(DISTINCT task ORDER BY task),'{}'::text[])
 FROM public.municipal_user_assignments a
 CROSS JOIN LATERAL jsonb_array_elements_text(app_private.governance_acs_assignment_diagnosis(a.id,app_private.current_municipio_id())->'task_ids') task
 WHERE a.user_id=app_private.current_user_id() AND a.role_id='ACS' AND a.active
 AND app_private.governance_identity_ready() AND app_private.current_municipio_id() IS NOT NULL
 AND app_private.governance_municipio_for_actor(auth.uid())=app_private.current_municipio_id()
$$;
CREATE FUNCTION app_private.governance_acs_diagnose(p_assignment uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app_private.governance_identity_ready() OR app_private.current_municipio_id() IS NULL
 OR NOT (app_private.governance_admin_assignment(p_assignment) OR app_private.governance_manages_assignment(p_assignment,'census'))
 THEN RAISE EXCEPTION 'Atribuição fora da sua gestão.' USING ERRCODE='42501'; END IF;
 RETURN app_private.governance_acs_assignment_diagnosis(p_assignment,app_private.current_municipio_id());
END$$;
CREATE FUNCTION public.municipal_governance_acs_diagnose(p_assignment_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_acs_diagnose(p_assignment_id)
$$;
REVOKE ALL ON FUNCTION app_private.governance_acs_diagnose(uuid),public.municipal_governance_acs_diagnose(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.governance_acs_diagnose(uuid),public.municipal_governance_acs_diagnose(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.municipal_governance_list_effective_access()
 RETURNS TABLE(user_id integer, user_uuid uuid, user_name text, user_email text, assignment_id uuid, role_id text, role_label text, org_unit_id text, org_unit_name text, module_id text, module_label text, module_is_ready boolean, valid_from date, valid_until date, scopes jsonb, task_ids jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.uuid,
    COALESCE(u.nome, '')::text,
    u.email::text,
    a.id,
    r.id,
    r.label::text,
    ou.id,
    ou.name::text,
    m.id,
    m.label::text,
    m.is_ready,
    a.valid_from,
    a.valid_until,
    COALESCE(
      jsonb_agg(
        jsonb_build_object('scope_type', s.scope_type, 'scope_key', s.scope_key)
        ORDER BY s.scope_type, s.scope_key
      ) FILTER (WHERE s.assignment_id IS NOT NULL),
      '[]'::jsonb
    ),
    COALESCE(
      jsonb_agg(DISTINCT at.task_id ORDER BY at.task_id)
        FILTER (WHERE at.task_id IS NOT NULL),
      '[]'::jsonb
    )
  FROM public.usuarios u
  JOIN public.municipal_user_assignments a ON a.user_id = u.id
  JOIN public.municipal_assignment_modules am ON am.assignment_id = a.id
  JOIN public.municipal_roles r ON r.id = a.role_id
  JOIN public.municipal_org_units ou ON ou.id = a.org_unit_id
  JOIN public.municipal_modules m ON m.id = am.module_id
  LEFT JOIN public.municipal_assignment_scopes s ON s.assignment_id = a.id
  LEFT JOIN public.municipal_assignment_tasks at
    ON at.assignment_id = a.id
   AND at.task_id IN (
     SELECT t.id
     FROM public.municipal_module_tasks t
     WHERE t.module_id = am.module_id
       AND t.is_active IS TRUE
   )
   AND (at.task_id NOT LIKE 'acs.%' OR (app_private.governance_acs_assignment_diagnosis(a.id,app_private.current_municipio_id())->'task_ids') ? at.task_id)
   AND at.active IS TRUE
   AND current_date BETWEEN COALESCE(at.valid_from, a.valid_from)
                       AND COALESCE(at.valid_until, a.valid_until, current_date)
  WHERE app_private.governance_admin_target(u.id) AND u.primeiro_acesso IS NOT TRUE AND m.is_ready AND public.municipal_role_module_compatible(a.role_id,m.id) AND u.uuid IS NOT NULL
    AND u.ativo IS TRUE
    AND COALESCE(u.perfil, '') NOT LIKE 'POSTO%'
    AND a.active IS TRUE
    AND r.is_active IS TRUE
    AND ou.is_active IS TRUE
    AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date)
  GROUP BY
    u.id, u.uuid, u.nome, u.email,
    a.id, r.id, r.label, ou.id, ou.name,
    m.id, m.label, m.is_ready, m.sort_order, a.valid_from, a.valid_until
  ORDER BY u.nome NULLS LAST, u.email, a.valid_from DESC, m.sort_order, m.label;
END;
$function$;

COMMIT;
