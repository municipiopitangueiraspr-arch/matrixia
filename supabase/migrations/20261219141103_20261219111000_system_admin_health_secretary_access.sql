-- Replace the former governance administrator identity with the general system
-- administrator, while keeping the Secretary of Health scoped to Health teams,
-- professional assignments, and official microarea-team links only.

CREATE OR REPLACE FUNCTION public.municipal_governance_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
  SELECT public.municipal_user_has_role('SYSTEM_ADMIN')
$function$;

COMMENT ON FUNCTION public.municipal_governance_is_admin() IS
  'Compatibility helper for global administrative checks; true for a valid SYSTEM_ADMIN assignment.';

CREATE OR REPLACE FUNCTION public.municipal_health_territory_can_manage()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    public.municipal_governance_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.municipal_user_assignments a
      JOIN public.usuarios u ON u.id = a.user_id
      JOIN public.municipal_roles r ON r.id = a.role_id
      JOIN public.municipal_org_units o ON o.id = a.org_unit_id
      WHERE u.uuid = auth.uid()
        AND u.ativo IS TRUE
        AND a.active IS TRUE
        AND a.role_id = 'UNIT_MANAGER'
        AND a.org_unit_id = 'ssvs'
        AND r.is_active IS TRUE
        AND o.is_active IS TRUE
        AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date)
    )
  )
$function$;

COMMENT ON FUNCTION public.municipal_health_territory_can_manage() IS
  'Allows SYSTEM_ADMIN globally and UNIT_MANAGER assigned specifically to the active SSVS secretariat to manage Health teams, professional assignments, and microarea links.';

REVOKE EXECUTE ON FUNCTION public.municipal_health_territory_can_manage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_health_territory_can_manage() TO authenticated;

-- Keep the Health Secretary out of general foundation-wide permissions.
DROP POLICY IF EXISTS health_teams_manage ON public.health_teams;
CREATE POLICY health_teams_manage
  ON public.health_teams
  FOR ALL
  TO authenticated
  USING (public.municipal_health_territory_can_manage())
  WITH CHECK (public.municipal_health_territory_can_manage());

DROP POLICY IF EXISTS health_assignments_manage ON public.health_professional_assignments;
CREATE POLICY health_assignments_manage
  ON public.health_professional_assignments
  FOR ALL
  TO authenticated
  USING (public.municipal_health_territory_can_manage())
  WITH CHECK (public.municipal_health_territory_can_manage());

DROP POLICY IF EXISTS health_microareas_manage ON public.health_microareas;
CREATE POLICY health_microareas_manage
  ON public.health_microareas
  FOR ALL
  TO authenticated
  USING (public.municipal_health_territory_can_manage())
  WITH CHECK (public.municipal_health_territory_can_manage());

-- Replace direct role-ID checks in context/role-list/invitation RPCs, preserving
-- their current signatures, grants, and bodies otherwise.
DO $migration$
DECLARE
  v_function record;
  v_definition text;
  v_replacement text;
  v_updated_count integer := 0;
BEGIN
  FOR v_function IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'municipal_governance_get_my_context',
        'municipal_governance_list_roles',
        'municipal_governance_register_invited_assignment'
      )
      AND p.prosrc ILIKE '%GOVERNANCE_ADMIN%'
    ORDER BY p.proname, p.oid
    LIMIT 20
  LOOP
    v_definition := pg_get_functiondef(v_function.oid);
    v_replacement := replace(v_definition, '''GOVERNANCE_ADMIN''', '''SYSTEM_ADMIN''');
    IF v_replacement = v_definition THEN
      RAISE EXCEPTION 'Expected a GOVERNANCE_ADMIN literal in function OID %', v_function.oid;
    END IF;
    EXECUTE v_replacement;
    v_updated_count := v_updated_count + 1;
  END LOOP;

  IF v_updated_count <> 3 THEN
    RAISE EXCEPTION 'Expected to update 3 direct administrator checks, updated %', v_updated_count;
  END IF;
END;
$migration$;
