-- Fase 2 (ajuste F2.4): criador habilitado sem a tarefa ACS de consulta pode
-- listar apenas as próprias demandas (o filtro creator_uid já restringe).
-- Incremental: substitui somente o gate inicial de health_demands_list.
BEGIN;
CREATE OR REPLACE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF p_inbox IS NOT TRUE AND NOT app_private.governance_acs_has_any('acs.demanda.consultar') THEN
  IF NOT EXISTS(SELECT 1 FROM app_private.health_demands d0 WHERE d0.creator_uid=auth.uid() AND d0.municipality_id=m)
  THEN RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
  SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,r.priority,r.acceptance_mode,r.nature,
   (r.team_id IS NULL) AS awaiting_route,(SELECT e.action FROM app_private.health_demand_events e WHERE e.demand_id=d.id ORDER BY e.version DESC LIMIT 1) AS last_action,
   CASE WHEN d.pessoa_id IS NULL THEN NULL WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
   CASE WHEN p_inbox IS TRUE AND r.team_id IS NOT NULL THEN d.reason ELSE NULL END AS reason,
   (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= r.sla_business_days) AS sla_overdue,
   EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread
  FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision
  LEFT JOIN public.pessoas p ON p.id=d.pessoa_id
  WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
   AND (p_filter IS NULL OR (p_filter='FINALIZADAS' AND d.status IN ('REALIZADA','REPROVADA')) OR (p_filter='ATIVAS' AND d.status NOT IN ('REALIZADA','REPROVADA')) OR d.status=p_filter OR (p_filter='REAGENDADAS' AND d.status='AGENDADA' AND EXISTS(SELECT 1 FROM app_private.health_demand_events e WHERE e.demand_id=d.id AND e.version=d.version AND e.action='REAGENDAR'))) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;
COMMIT;
