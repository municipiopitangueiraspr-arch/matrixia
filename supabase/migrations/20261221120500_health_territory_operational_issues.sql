CREATE OR REPLACE FUNCTION public.health_territory_operational_issues(p_municipality_id uuid, p_issue_type text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH issue_rows AS (
    SELECT 'unit_without_team:' || e.id::text AS id, 'UNIT_WITHOUT_TEAM' AS issue_type, 'warning' AS severity,
      'Unidade sem equipe ativa' AS title, 'A unidade ativa não possui equipe ativa vinculada.' AS detail,
      'unit' AS entity_type, e.id::text AS entity_id, 'units' AS destination, 'unidade_ativa_sem_equipe_ativa' AS rule
    FROM public.health_establishments e
    WHERE e.municipality_id = p_municipality_id AND e.active = true
      AND NOT EXISTS (SELECT 1 FROM public.health_teams t WHERE t.establishment_id = e.id AND t.municipality_id = p_municipality_id AND t.active = true)
      AND (p_issue_type IS NULL OR p_issue_type = 'UNIT_WITHOUT_TEAM')

    UNION ALL
    SELECT 'team_without_professional:' || t.id::text, 'TEAM_WITHOUT_PROFESSIONAL', 'warning',
      'Equipe sem profissional ativo', 'A equipe ativa não possui vínculo profissional ativo.',
      'team', t.id::text, 'teams', 'equipe_ativa_sem_vinculo_profissional'
    FROM public.health_teams t
    WHERE t.municipality_id = p_municipality_id AND t.active = true
      AND NOT EXISTS (SELECT 1 FROM public.health_professional_assignments a WHERE a.team_id = t.id AND a.municipality_id = p_municipality_id AND a.active = true)
      AND (p_issue_type IS NULL OR p_issue_type = 'TEAM_WITHOUT_PROFESSIONAL')

    UNION ALL
    SELECT 'professional_without_team:' || p.id::text, 'PROFESSIONAL_WITHOUT_TEAM', 'warning',
      'Profissional sem equipe', 'O profissional ativo não possui vínculo ativo com uma equipe.',
      'professional', p.id::text, 'professionals', 'profissional_ativo_sem_equipe'
    FROM public.health_professionals p
    WHERE p.municipality_id = p_municipality_id AND p.active = true
      AND NOT EXISTS (SELECT 1 FROM public.health_professional_assignments a WHERE a.professional_id = p.id AND a.municipality_id = p_municipality_id AND a.active = true)
      AND (p_issue_type IS NULL OR p_issue_type = 'PROFESSIONAL_WITHOUT_TEAM')

    UNION ALL
    SELECT 'microarea_without_team:' || m.id::text, 'MICROAREA_WITHOUT_TEAM', 'error',
      'Microárea sem equipe', 'A microárea ativa precisa de uma equipe responsável ou de encaminhamento definido.',
      'microarea', m.id::text, 'areas', 'microarea_ativa_sem_equipe'
    FROM public.health_microareas m
    WHERE m.municipality_id = p_municipality_id AND m.active = true AND m.team_id IS NULL
      AND (p_issue_type IS NULL OR p_issue_type = 'MICROAREA_WITHOUT_TEAM')

    UNION ALL
    SELECT 'microarea_inactive_team:' || m.id::text, 'MICROAREA_INACTIVE_TEAM', 'error',
      'Microárea vinculada a equipe inativa', 'A microárea ativa aponta para uma equipe que não está ativa.',
      'microarea', m.id::text, 'areas', 'microarea_ativa_com_equipe_inativa'
    FROM public.health_microareas m
    JOIN public.health_teams t ON t.id = m.team_id
    WHERE m.municipality_id = p_municipality_id AND m.active = true AND t.active = false
      AND (p_issue_type IS NULL OR p_issue_type = 'MICROAREA_INACTIVE_TEAM')

    UNION ALL
    SELECT 'expired_assignment:' || a.id::text, 'EXPIRED_ASSIGNMENT', 'error',
      'Vínculo profissional vencido', 'O vínculo está marcado como ativo, mas sua vigência final já passou.',
      'assignment', a.id::text, 'teams', 'vinculo_ativo_com_valid_until_vencido'
    FROM public.health_professional_assignments a
    WHERE a.municipality_id = p_municipality_id AND a.active = true AND a.valid_until IS NOT NULL AND a.valid_until < current_date
      AND (p_issue_type IS NULL OR p_issue_type = 'EXPIRED_ASSIGNMENT')

    UNION ALL
    SELECT 'assignment_without_role:' || a.id::text, 'ASSIGNMENT_WITHOUT_ROLE', 'error',
      'Vínculo sem função', 'O vínculo profissional não possui função informada.',
      'assignment', a.id::text, 'teams', 'vinculo_ativo_sem_role_id'
    FROM public.health_professional_assignments a
    WHERE a.municipality_id = p_municipality_id AND a.active = true AND NULLIF(trim(a.role_id), '') IS NULL
      AND (p_issue_type IS NULL OR p_issue_type = 'ASSIGNMENT_WITHOUT_ROLE')

    UNION ALL
    SELECT 'missing_cnes:' || e.id::text, 'MISSING_CNES', 'warning',
      'Unidade sem CNES', 'A unidade ativa não possui CNES informado.',
      'unit', e.id::text, 'units', 'unidade_ativa_sem_cnes'
    FROM public.health_establishments e
    WHERE e.municipality_id = p_municipality_id AND e.active = true AND NULLIF(trim(e.cnes), '') IS NULL
      AND (p_issue_type IS NULL OR p_issue_type = 'MISSING_CNES')

    UNION ALL
    SELECT 'missing_ine:' || t.id::text, 'MISSING_INE', 'warning',
      'Equipe sem INE', 'A equipe ativa não possui INE informado.',
      'team', t.id::text, 'teams', 'equipe_ativa_sem_ine'
    FROM public.health_teams t
    WHERE t.municipality_id = p_municipality_id AND t.active = true AND NULLIF(trim(t.ine), '') IS NULL
      AND (p_issue_type IS NULL OR p_issue_type = 'MISSING_INE')

    UNION ALL
    SELECT 'missing_population_reference:' || m.id::text, 'MISSING_POPULATION_REFERENCE', 'warning',
      'Microárea sem população de referência', 'A microárea ativa não possui população de referência informada.',
      'microarea', m.id::text, 'areas', 'microarea_ativa_sem_population_reference'
    FROM public.health_microareas m
    WHERE m.municipality_id = p_municipality_id AND m.active = true AND m.population_reference IS NULL
      AND (p_issue_type IS NULL OR p_issue_type = 'MISSING_POPULATION_REFERENCE')

    UNION ALL
    SELECT 'team_without_establishment:' || t.id::text, 'TEAM_WITHOUT_ESTABLISHMENT', 'error',
      'Equipe sem estabelecimento', 'A equipe não possui estabelecimento responsável informado.',
      'team', t.id::text, 'teams', 'equipe_sem_establishment_id'
    FROM public.health_teams t
    WHERE t.municipality_id = p_municipality_id AND t.active = true AND t.establishment_id IS NULL
      AND (p_issue_type IS NULL OR p_issue_type = 'TEAM_WITHOUT_ESTABLISHMENT')

    UNION ALL
    SELECT 'municipality_inconsistency:' || t.id::text, 'MUNICIPALITY_INCONSISTENCY', 'error',
      'Inconsistência de município', 'A equipe e o estabelecimento relacionado pertencem a municípios diferentes.',
      'team', t.id::text, 'teams', 'equipe_establishment_municipalities_different'
    FROM public.health_teams t
    JOIN public.health_establishments e ON e.id = t.establishment_id
    WHERE t.municipality_id = p_municipality_id AND e.municipality_id IS DISTINCT FROM t.municipality_id
      AND (p_issue_type IS NULL OR p_issue_type = 'MUNICIPALITY_INCONSISTENCY')
  ), limited AS (
    SELECT * FROM issue_rows ORDER BY CASE WHEN severity = 'error' THEN 0 ELSE 1 END, title, id LIMIT 500
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(limited) ORDER BY CASE WHEN limited.severity = 'error' THEN 0 ELSE 1 END, limited.title, limited.id), '[]'::jsonb)
  FROM limited;
$$;

GRANT EXECUTE ON FUNCTION public.health_territory_operational_issues(uuid, text) TO authenticated;
