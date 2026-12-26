-- Fase 4 (F4.1–F4.3): avisos ao criador com leitura revalidada, contagens de
-- pendências, visão gerencial com escopo único e espelho de auditoria na
-- trilha municipal existente. Incremental: preserva Fases 1–3.
BEGIN;

-- F4.1 — eventos pertinentes ao criador (sem dados clínicos: serviço, ação,
-- situação, data informada e justificativa administrativa do setor).
CREATE OR REPLACE FUNCTION app_private.health_demand_my_notices(p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF m IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Contexto inválido.' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;
 -- Revalida o vínculo do criador (mesma regra de health_demand_history).
 IF NOT EXISTS(SELECT 1 FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m)
 THEN RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m
   AND app_private.health_service_operator(m,d.service_id,d.service_revision))
 THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar');END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.event_id DESC),'[]') INTO result FROM(
  SELECT e.id AS notification_id,e.id AS event_id,e.demand_id,e.action,e.status,e.version,
   e.appointment,e.reason AS justification,e.created_at,n.read_at,r.label AS service
  FROM app_private.health_demand_notifications n
  JOIN app_private.health_demand_events e ON e.id=n.event_id
  JOIN app_private.health_demands d ON d.id=e.demand_id
  JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision
  WHERE n.recipient_uid=auth.uid() AND n.municipality_id=m AND d.creator_uid=auth.uid()
   AND e.action IN ('RECEBER','ACEITAR','DEVOLVER','REPROVAR','AGENDAR','REAGENDAR','FALTA','REALIZAR','CONCLUIR','ENCAMINHAR','ASSUMIR','ATRIBUIR','REENVIAR')
  ORDER BY e.created_at DESC,e.id DESC LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_my_notices(p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_my_notices(p_offset)$$;
REVOKE ALL ON FUNCTION public.health_demand_my_notices(integer),app_private.health_demand_my_notices(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_my_notices(integer),app_private.health_demand_my_notices(integer) TO authenticated;

-- F4.1 — marcar como lido: idempotente, só o próprio aviso do criador.
-- A chave do aviso é o event_id (health_demand_notifications não tem id próprio).
CREATE OR REPLACE FUNCTION app_private.health_demand_mark_read(p_notification uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_demand_notifications;
BEGIN
 SELECT * INTO n FROM app_private.health_demand_notifications WHERE event_id=p_notification FOR UPDATE;
 IF NOT FOUND OR n.recipient_uid IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Aviso indisponível.' USING ERRCODE='42501';END IF;
 IF n.read_at IS NULL THEN UPDATE app_private.health_demand_notifications SET read_at=now() WHERE event_id=p_notification RETURNING * INTO n;END IF;
 RETURN jsonb_build_object('id',n.event_id,'read_at',n.read_at);
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_mark_read(p_notification uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_mark_read(p_notification)$$;
REVOKE ALL ON FUNCTION public.health_demand_mark_read(uuid),app_private.health_demand_mark_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_mark_read(uuid),app_private.health_demand_mark_read(uuid) TO authenticated;

-- F4.1 — contagens do criador (mesma fonte da lista): ativas, aguardando
-- ação (DEVOLVIDA), não lidas e finalizadas. Sem dados de outros usuários.
CREATE OR REPLACE FUNCTION app_private.health_demand_pending_counts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF m IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Contexto inválido.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m)
 THEN RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m
   AND app_private.health_service_operator(m,d.service_id,d.service_revision))
 THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar');END IF;
 SELECT jsonb_build_object(
  'active',(SELECT count(*)::integer FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA')),
  'awaiting_action',(SELECT count(*)::integer FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m AND d.status='DEVOLVIDA'),
  'finalized',(SELECT count(*)::integer FROM app_private.health_demands d WHERE d.creator_uid=auth.uid() AND d.municipality_id=m AND d.status IN ('REALIZADA','REPROVADA','CONCLUIDA')),
  'unread',(SELECT count(*)::integer FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id JOIN app_private.health_demands d ON d.id=e.demand_id WHERE n.recipient_uid=auth.uid() AND n.municipality_id=m AND n.read_at IS NULL AND d.creator_uid=auth.uid()
    AND e.action IN ('RECEBER','ACEITAR','DEVOLVER','REPROVAR','AGENDAR','REAGENDAR','FALTA','REALIZAR','CONCLUIR','ENCAMINHAR','ASSUMIR','ATRIBUIR','REENVIAR'))
 ) INTO result;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_pending_counts()
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_pending_counts()$$;
REVOKE ALL ON FUNCTION public.health_demand_pending_counts(),app_private.health_demand_pending_counts() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_pending_counts(),app_private.health_demand_pending_counts() TO authenticated;

-- F4.2 — visão gerencial: mesmo escopo para totais e detalhes.
-- Definições: período por created_at para ativas; concluídas medidas pelo
-- evento final no período; espera = dias corridos desde a criação (ativas)
-- ou até o evento final (concluídas); SLA em dias úteis como na Fase 2;
-- reenvio após devolução é a mesma demanda (conta uma vez). Autorização:
-- gestor municipal (admin/HEALTH_MANAGER) vê o município; operador do setor
-- vê somente os serviços que opera; demais recusados.
CREATE OR REPLACE FUNCTION app_private.health_demand_manager_summary(p_from date DEFAULT NULL,p_to date DEFAULT NULL,p_service uuid DEFAULT NULL,p_team uuid DEFAULT NULL,p_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;manager boolean;
BEGIN
 IF m IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Contexto inválido.' USING ERRCODE='42501';END IF;
 manager:=public.municipal_governance_is_admin() OR public.municipal_user_has_role('HEALTH_MANAGER') OR public.municipal_user_has_role('SECRETARIO') OR public.municipal_user_has_role('UNIT_MANAGER');
 IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_to<p_from THEN RAISE EXCEPTION 'Período inválido.' USING ERRCODE='22023';END IF;
 IF NOT manager AND NOT EXISTS(SELECT 1 FROM app_private.health_demands d WHERE d.municipality_id=m AND app_private.health_service_operator(m,d.service_id,d.service_revision))
 THEN RAISE EXCEPTION 'Visão gerencial não autorizada.' USING ERRCODE='42501';END IF;
 WITH base AS (
  SELECT d.id,d.status,d.created_at,d.updated_at,r.label AS service,r.priority,r.sla_business_days,
   coalesce(t.name,'Triagem administrativa') AS sector,t.id AS team_id,es.name AS unit_name,d.service_id,
   (SELECT e.created_at FROM app_private.health_demand_events e WHERE e.demand_id=d.id AND e.action IN ('REALIZAR','REPROVAR','CONCLUIR') ORDER BY e.version DESC LIMIT 1) AS finished_at,
   (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= r.sla_business_days) AS sla_overdue,
   (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= greatest(r.sla_business_days-2,0) AND NOT (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= r.sla_business_days)) AS sla_due_soon
  FROM app_private.health_demands d
  JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision
  LEFT JOIN public.health_teams t ON t.id=r.team_id
  LEFT JOIN public.health_establishments es ON es.id=t.establishment_id
  WHERE d.municipality_id=m
   AND (manager OR app_private.health_service_operator(m,d.service_id,d.service_revision))
   AND (p_service IS NULL OR d.service_id=p_service)
   AND (p_team IS NULL OR r.team_id=p_team)
   AND (p_status IS NULL OR d.status=p_status)
   AND (p_from IS NULL OR d.created_at::date>=p_from)
   AND (p_to IS NULL OR d.created_at::date<=p_to)
 ), in_period AS (
  SELECT * FROM base WHERE finished_at IS NULL OR p_from IS NULL OR finished_at::date>=p_from
 ), agg AS (
  SELECT count(*)::integer AS total,
   coalesce((SELECT jsonb_object_agg(s,c) FROM (SELECT status s,count(*)::integer c FROM in_period GROUP BY status)x),'{}'::jsonb) AS by_status,
   (SELECT count(*)::integer FROM in_period WHERE status IN ('REALIZADA','REPROVADA','CONCLUIDA') AND (p_from IS NULL OR finished_at::date>=p_from) AND (p_to IS NULL OR finished_at::date<=p_to)) AS completed_in_period,
   (SELECT count(*)::integer FROM in_period WHERE sla_overdue) AS overdue,
   (SELECT count(*)::integer FROM in_period WHERE sla_due_soon) AS due_soon,
   (SELECT round(avg(extract(epoch FROM (coalesce(finished_at,now())-created_at))/86400)::numeric,1) FROM in_period) AS avg_wait_days
 )
 SELECT jsonb_build_object(
  'total',(SELECT count(*)::integer FROM in_period),'by_status',(SELECT by_status FROM agg),
  'completed_in_period',(SELECT completed_in_period FROM agg),'overdue',(SELECT overdue FROM agg),'due_soon',(SELECT due_soon FROM agg),
  'avg_wait_days',(SELECT avg_wait_days FROM agg),
  'by_sector',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.total DESC,x.sector) FROM(
    SELECT sector,coalesce(unit_name,'') AS unit_name,count(*)::integer AS total,
     count(*) FILTER(WHERE status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA'))::integer AS active,
     count(*) FILTER(WHERE sla_overdue)::integer AS overdue
    FROM in_period GROUP BY sector,unit_name)x),'[]'::jsonb),
  'by_service',coalesce((SELECT jsonb_agg(to_jsonb(y) ORDER BY y.total DESC,y.service) FROM(
    SELECT service,count(*)::integer AS total,
     count(*) FILTER(WHERE status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA'))::integer AS active,
     count(*) FILTER(WHERE sla_overdue)::integer AS overdue
    FROM in_period GROUP BY service)y),'[]'::jsonb),
  'definitions',jsonb_build_object('period','created_at para ativas; evento final para concluídas','wait_days','dias corridos desde a criação até o encerramento ou hoje','sla','dias úteis conforme revisão do serviço; devido em breve = até 2 dias úteis do vencimento','resubmission','reenvio após devolução conta como a mesma demanda')
 ) INTO result;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_manager_summary(p_from date DEFAULT NULL,p_to date DEFAULT NULL,p_service uuid DEFAULT NULL,p_team uuid DEFAULT NULL,p_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_manager_summary(p_from,p_to,p_service,p_team,p_status)$$;
REVOKE ALL ON FUNCTION public.health_demand_manager_summary(date,date,uuid,uuid,text),app_private.health_demand_manager_summary(date,date,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_manager_summary(date,date,uuid,uuid,text),app_private.health_demand_manager_summary(date,date,uuid,uuid,text) TO authenticated;

-- F4.3 — espelho de auditoria na trilha municipal existente (municipal_audit_events),
-- apenas campos de controle (sem motivo/pessoa): ação, situação, versão e
-- agendamento informado. A função canônica registrar_auditoria_canonica exige
-- municipio_id/id e não se aplica a app_private.health_demands; por isso o
-- espelho é uma função própria, append-only via trigger AFTER INSERT.
CREATE OR REPLACE FUNCTION app_private.health_demand_audit_mirror()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=NEW.demand_id;
 IF NOT FOUND THEN RETURN NEW;END IF;
 INSERT INTO public.municipal_audit_events(municipality_id,actor_user_id,entity_type,entity_id,action,before_data,after_data,metadata,reason)
 VALUES(d.municipality_id,NEW.actor_uid,'health_demands',NEW.demand_id::text,CASE WHEN NEW.action='ENVIAR' THEN 'INSERT' ELSE 'UPDATE' END,
  jsonb_build_object('version',NEW.version-1),
  jsonb_build_object('status',NEW.status,'version',NEW.version,'action',NEW.action,'appointment',NEW.appointment,'service_id',d.service_id,'service_revision',d.service_revision),
  jsonb_build_object('event_id',NEW.id,'operation_id',NEW.operation_id,'audit_origin',coalesce(NEW.audit_origin,'ONLINE')),
  NULLIF(NEW.reason,''));
 -- Origem já marcada pelo trigger acs_mark_event_origin (ONLINE/SISTEMA/FILA_OFFLINE);
 -- nenhum UPDATE de retorno: o CHECK de audit_origin rejeita valores livres e
 -- audit_sync_at pertence à sincronização existente.
 RETURN NEW;
END$$;
DROP TRIGGER IF EXISTS health_demand_audit_mirror_trg ON app_private.health_demand_events;
CREATE TRIGGER health_demand_audit_mirror_trg AFTER INSERT ON app_private.health_demand_events
 FOR EACH ROW EXECUTE FUNCTION app_private.health_demand_audit_mirror();

-- F4.3 — leitura controlada da trilha de demandas: somente gestor municipal;
-- antes/depois apenas de controle (o motivo permanece no histórico autorizado).
CREATE OR REPLACE FUNCTION app_private.health_demand_audit_list(p_from timestamptz DEFAULT NULL,p_to timestamptz DEFAULT NULL,p_demand uuid DEFAULT NULL,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF m IS NULL OR NOT (public.municipal_governance_is_admin() OR public.municipal_user_has_role('HEALTH_MANAGER') OR public.municipal_user_has_role('SECRETARIO') OR public.municipal_user_has_role('UNIT_MANAGER'))
 THEN RAISE EXCEPTION 'Auditoria não autorizada.' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id DESC),'[]') INTO result FROM(
  SELECT a.id,a.created_at,a.actor_user_id,a.entity_id,a.action,a.before_data,a.after_data,a.reason
  FROM public.municipal_audit_events a
  WHERE a.municipality_id=m AND a.entity_type='health_demands'
   AND (p_from IS NULL OR a.created_at>=p_from) AND (p_to IS NULL OR a.created_at<=p_to)
   AND (p_demand IS NULL OR a.entity_id=p_demand::text)
  ORDER BY a.created_at DESC,a.id DESC LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_audit_list(p_from timestamptz DEFAULT NULL,p_to timestamptz DEFAULT NULL,p_demand uuid DEFAULT NULL,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_audit_list(p_from,p_to,p_demand,p_offset)$$;
REVOKE ALL ON FUNCTION public.health_demand_audit_list(timestamptz,timestamptz,uuid,integer),app_private.health_demand_audit_list(timestamptz,timestamptz,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_audit_list(timestamptz,timestamptz,uuid,integer),app_private.health_demand_audit_list(timestamptz,timestamptz,uuid,integer) TO authenticated;

COMMIT;
