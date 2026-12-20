-- RECONSTRUÇÃO EQUIVALENTE (não é o SQL original).
-- Proveniência: inspeção read-only do schema remoto Supabase em 2026-12-19.
-- Evidência: policy municipal_audit_events_read observada no schema remoto.

ALTER TABLE public.municipal_audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS municipal_audit_events_read
  ON public.municipal_audit_events;

CREATE POLICY municipal_audit_events_read
  ON public.municipal_audit_events
  FOR SELECT
  TO authenticated
  USING (
    public.municipal_governance_is_admin()
    OR public.municipal_user_has_role('HEALTH_MANAGER')
    OR (
      entity_type = 'health_microareas'
      AND public.municipal_health_territory_can_manage()
    )
  );
