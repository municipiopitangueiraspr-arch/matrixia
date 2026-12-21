CREATE OR REPLACE FUNCTION public.health_territory_operational_summary(p_municipality_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH active_units AS (
    SELECT e.id
    FROM public.health_establishments e
    WHERE e.municipality_id = p_municipality_id
      AND e.active = true
  ),
  active_teams AS (
    SELECT t.id
    FROM public.health_teams t
    WHERE t.municipality_id = p_municipality_id
      AND t.active = true
  ),
  active_professionals AS (
    SELECT p.id
    FROM public.health_professionals p
    WHERE p.municipality_id = p_municipality_id
      AND p.active = true
  ),
  active_microareas AS (
    SELECT m.id
    FROM public.health_microareas m
    WHERE m.municipality_id = p_municipality_id
      AND m.active = true
  ),
  recent_transfers AS (
    SELECT a.id, a.entity_id, a.created_at
    FROM public.municipal_audit_events a
    WHERE a.municipality_id = p_municipality_id
      AND a.entity_type = 'health_microareas'
      AND a.action = 'UPDATE'
      AND a.created_at >= now() - interval '30 days'
      AND a.before_data->>'team_id' IS DISTINCT FROM a.after_data->>'team_id'
    ORDER BY a.created_at DESC, a.id DESC
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM active_units) AS active_units,
      (SELECT count(*) FROM active_units u WHERE NOT EXISTS (
        SELECT 1 FROM public.health_teams t
        WHERE t.establishment_id = u.id AND t.municipality_id = p_municipality_id AND t.active = true
      )) AS units_without_team,
      (SELECT count(*) FROM active_teams) AS active_teams,
      (SELECT count(*) FROM active_teams t WHERE NOT EXISTS (
        SELECT 1 FROM public.health_professional_assignments a
        WHERE a.team_id = t.id AND a.municipality_id = p_municipality_id AND a.active = true
      )) AS teams_without_professionals,
      (SELECT count(*) FROM active_professionals) AS active_professionals,
      (SELECT count(*) FROM active_professionals p WHERE NOT EXISTS (
        SELECT 1 FROM public.health_professional_assignments a
        WHERE a.professional_id = p.id AND a.municipality_id = p_municipality_id AND a.active = true
      )) AS professionals_without_team,
      (SELECT count(*) FROM active_microareas) AS active_microareas,
      (SELECT count(*) FROM active_microareas m WHERE NOT EXISTS (
        SELECT 1 FROM public.health_teams t
        WHERE t.id = (SELECT hm.team_id FROM public.health_microareas hm WHERE hm.id = m.id)
          AND t.municipality_id = p_municipality_id AND t.active = true
      )) AS microareas_without_team,
      (SELECT count(*) FROM public.health_professional_assignments a
       WHERE a.municipality_id = p_municipality_id AND a.active = true AND a.valid_until IS NOT NULL AND a.valid_until < current_date) AS expired_assignments,
      (SELECT count(*) FROM recent_transfers) AS recent_transfers
  )
  SELECT jsonb_build_object(
    'active_units', counts.active_units,
    'units_without_team', counts.units_without_team,
    'active_teams', counts.active_teams,
    'teams_without_professionals', counts.teams_without_professionals,
    'active_professionals', counts.active_professionals,
    'professionals_without_team', counts.professionals_without_team,
    'active_microareas', counts.active_microareas,
    'microareas_without_team', counts.microareas_without_team,
    'expired_assignments', counts.expired_assignments,
    'critical_pending', counts.units_without_team + counts.teams_without_professionals + counts.professionals_without_team + counts.microareas_without_team + counts.expired_assignments,
    'recent_transfers', counts.recent_transfers,
    'recent_transfer_samples', COALESCE((SELECT jsonb_agg(to_jsonb(sample) ORDER BY sample.created_at DESC) FROM (SELECT id, entity_id, created_at FROM recent_transfers LIMIT 5) sample), '[]'::jsonb)
  )
  FROM counts;
$$;

GRANT EXECUTE ON FUNCTION public.health_territory_operational_summary(uuid) TO authenticated;
