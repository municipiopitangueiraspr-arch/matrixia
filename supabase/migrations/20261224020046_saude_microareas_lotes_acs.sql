-- Fase 3: atribuição territorial Saúde por identidade estável e vigência.
-- Não migrar zonas legadas implicitamente, nem publicar o mapa.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.health_microareas') IS NULL OR to_regclass('public.municipal_lots') IS NULL OR
 to_regprocedure('app_private.health_catalog_scope(uuid)') IS NULL THEN
 RAISE EXCEPTION 'Pré-requisitos das fases territoriais e saúde ausentes.'; END IF;
 IF EXISTS(SELECT 1 FROM public.health_microareas GROUP BY municipality_id,lower(btrim(code)) HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Códigos de microáreas duplicados por município; reconciliar antes de promover.'; END IF;
 IF EXISTS(SELECT 1 FROM public.health_professional_assignments a JOIN public.health_professional_assignments b
   ON b.municipality_id=a.municipality_id AND b.professional_id=a.professional_id AND b.id>a.id
   WHERE a.role_id='ACS' AND b.role_id='ACS' AND a.active AND b.active
     AND a.microarea_id IS NOT NULL AND b.microarea_id IS NOT NULL
     AND daterange(a.valid_from,a.valid_until,'[]') && daterange(b.valid_from,b.valid_until,'[]'))
 THEN RAISE EXCEPTION 'Atribuições ACS explícitas sobrepostas existentes; reconciliar sem exclusão.'; END IF;
END $$;
CREATE UNIQUE INDEX health_microarea_code_tenant_uq ON public.health_microareas(municipality_id,lower(btrim(code)));
ALTER TABLE public.municipalities ADD CONSTRAINT municipalities_tenant_pair_uq UNIQUE(id,tenant_municipio_id);

-- Escopo efetivo de campo: papel de atuação ACS no vínculo, não metadata
-- editável pelo cliente. Acesso exige profissional/conta/equipe/unidade/área ativos.
CREATE FUNCTION app_private.health_acs_can_access_microarea(p_municipality_id uuid,p_microarea_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND app_private.health_catalog_scope(p_municipality_id) AND EXISTS(
   SELECT 1 FROM public.health_professional_assignments a
   JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
   JOIN public.health_microareas ma ON (ma.municipality_id,ma.id)=(a.municipality_id,a.microarea_id)
   JOIN public.health_teams t ON (t.municipality_id,t.id)=(a.municipality_id,a.team_id)
   JOIN public.health_establishments e ON (e.municipality_id,e.id)=(a.municipality_id,a.establishment_id)
   JOIN public.municipal_roles r ON r.id=a.role_id
   WHERE a.municipality_id=p_municipality_id AND a.microarea_id=p_microarea_id
     AND a.role_id='ACS' AND r.is_active AND a.active AND p.active AND ma.active AND t.active AND e.active
     AND ma.team_id=t.id AND t.establishment_id=e.id AND p.user_id=app_private.current_user_id()
     AND a.valid_from<=app_private.health_catalog_today(a.municipality_id)
     AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(a.municipality_id))
 )
$$;
REVOKE ALL ON FUNCTION app_private.health_acs_can_access_microarea(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_can_access_microarea(uuid,uuid) TO authenticated;

-- O perfil de gestão conserva sua visão municipal; profissionais de campo
-- não podem conhecer todas as microáreas por acesso direto.
CREATE POLICY health_microareas_field_scope_phase3 ON public.health_microareas AS RESTRICTIVE FOR SELECT TO authenticated
 USING(app_private.health_catalog_manager() OR app_private.health_acs_can_access_microarea(municipality_id,id));

CREATE TABLE territorio_previa.microarea_lote_revisoes(
 municipality_id uuid NOT NULL,
 municipio_id uuid NOT NULL,
 municipal_lot_id uuid NOT NULL,
 operacao_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>0),
 microarea_anterior_id uuid,
 microarea_nova_id uuid,
 justificativa text NOT NULL CHECK(length(btrim(justificativa))>0),
 usuario_auth_id uuid NOT NULL,
 registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,operacao_id),
 UNIQUE(municipio_id,municipal_lot_id,version),
 FOREIGN KEY(municipality_id,municipio_id) REFERENCES public.municipalities(id,tenant_municipio_id),
 FOREIGN KEY(municipio_id,municipal_lot_id) REFERENCES public.municipal_lots(municipio_id,id),
 FOREIGN KEY(municipality_id,microarea_anterior_id) REFERENCES public.health_microareas(municipality_id,id),
 FOREIGN KEY(municipality_id,microarea_nova_id) REFERENCES public.health_microareas(municipality_id,id),
 CHECK(microarea_anterior_id IS DISTINCT FROM microarea_nova_id)
);
ALTER TABLE territorio_previa.microarea_lote_revisoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.microarea_lote_revisoes FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER microarea_lote_revisoes_preservar BEFORE UPDATE OR DELETE ON territorio_previa.microarea_lote_revisoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE TABLE public.health_microarea_lot_links(
 municipality_id uuid NOT NULL,
 municipio_id uuid NOT NULL,
 municipal_lot_id uuid NOT NULL,
 microarea_id uuid,
 version integer NOT NULL CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,municipal_lot_id),
 FOREIGN KEY(municipality_id,municipio_id) REFERENCES public.municipalities(id,tenant_municipio_id),
 FOREIGN KEY(municipio_id,municipal_lot_id) REFERENCES public.municipal_lots(municipio_id,id),
 FOREIGN KEY(municipality_id,microarea_id) REFERENCES public.health_microareas(municipality_id,id),
 FOREIGN KEY(municipio_id,municipal_lot_id,version) REFERENCES territorio_previa.microarea_lote_revisoes(municipio_id,municipal_lot_id,version)
);
CREATE INDEX health_microarea_lot_links_area_idx ON public.health_microarea_lot_links(municipio_id,microarea_id,municipal_lot_id) WHERE microarea_id IS NOT NULL;
ALTER TABLE public.health_microarea_lot_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.health_microarea_lot_links FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.health_microarea_lot_links TO authenticated;
CREATE POLICY health_microarea_lot_links_read ON public.health_microarea_lot_links FOR SELECT TO authenticated USING(
 app_private.health_catalog_scope(municipality_id)
 AND (app_private.health_catalog_manager() OR app_private.health_acs_can_access_microarea(municipality_id,microarea_id))
);
CREATE FUNCTION app_private.health_microarea_lote_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Desvincule mediante revisão explícita.' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NEW.version<>1 THEN RAISE EXCEPTION 'Projeção deve iniciar na revisão 1.' USING ERRCODE='40001'; END IF;
 IF TG_OP='UPDATE' THEN
   IF (NEW.municipality_id,NEW.municipio_id,NEW.municipal_lot_id) IS DISTINCT FROM (OLD.municipality_id,OLD.municipio_id,OLD.municipal_lot_id)
     OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Identidade fixa e revisão sequencial.' USING ERRCODE='40001'; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM territorio_previa.microarea_lote_revisoes r WHERE
  (r.municipality_id,r.municipio_id,r.municipal_lot_id,r.version)=(NEW.municipality_id,NEW.municipio_id,NEW.municipal_lot_id,NEW.version)
  AND r.microarea_nova_id IS NOT DISTINCT FROM NEW.microarea_id) THEN
    RAISE EXCEPTION 'Projeção exige decisão registrada.' USING ERRCODE='23514';
 END IF;
 NEW.updated_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.health_microarea_lote_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER health_microarea_lot_links_guard BEFORE INSERT OR UPDATE OR DELETE ON public.health_microarea_lot_links
 FOR EACH ROW EXECUTE FUNCTION app_private.health_microarea_lote_guard();

CREATE FUNCTION app_private.health_territory_admin_municipality()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE m uuid;
BEGIN
 IF auth.uid() IS NULL OR current_setting('role',true) IS DISTINCT FROM 'authenticated' OR NOT app_private.health_catalog_manager() THEN
   RAISE EXCEPTION 'Gestão territorial exige gestor de Saúde autenticado.' USING ERRCODE='42501';
 END IF;
 m:=public.health_current_municipality_id();
 IF m IS NULL OR NOT app_private.health_catalog_scope(m) THEN RAISE EXCEPTION 'Contexto municipal não autorizado.' USING ERRCODE='42501'; END IF;
 RETURN m;
END $$;
REVOKE ALL ON FUNCTION app_private.health_territory_admin_municipality() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_review_lot_area(p_operacao uuid,p_lote uuid,p_area uuid,p_versao integer,p_justificativa text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; t uuid; l public.municipal_lots%ROWTYPE; v_area public.health_microareas%ROWTYPE;
 r territorio_previa.microarea_lote_revisoes%ROWTYPE; old_area uuid; old_version integer;
BEGIN
 hm:=app_private.health_territory_admin_municipality();t:=app_private.current_municipio_id();
 IF p_operacao IS NULL OR p_lote IS NULL OR p_versao IS NULL OR p_versao<0 OR p_justificativa IS NULL OR btrim(p_justificativa)='' THEN
    RAISE EXCEPTION 'Operação, lote, versão esperada e justificativa obrigatórios.' USING ERRCODE='23514'; END IF;
 SELECT * INTO l FROM public.municipal_lots WHERE municipio_id=t AND id=p_lote FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lote fora do município.' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM territorio_previa.microarea_lote_revisoes WHERE municipio_id=t AND operacao_id=p_operacao;
 IF FOUND THEN
   IF r.municipal_lot_id IS DISTINCT FROM p_lote OR r.microarea_nova_id IS DISTINCT FROM p_area
     OR r.version-1 IS DISTINCT FROM p_versao OR r.justificativa IS DISTINCT FROM btrim(p_justificativa)
     OR r.usuario_auth_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Operação já utilizada com outra decisão.' USING ERRCODE='23505'; END IF;
   RETURN jsonb_build_object('lote_id',p_lote,'microarea_id',r.microarea_nova_id,'version',r.version,'replay',true);
 END IF;
 SELECT microarea_id,version INTO old_area,old_version FROM public.health_microarea_lot_links WHERE municipio_id=t AND municipal_lot_id=p_lote;
 IF coalesce(old_version,0)<>p_versao THEN RAISE EXCEPTION 'Vínculo mudou; recarregue a área.' USING ERRCODE='40001'; END IF;
 IF old_area IS NOT DISTINCT FROM p_area THEN RAISE EXCEPTION 'Decisão sem alteração.' USING ERRCODE='23514'; END IF;
 IF p_area IS NOT NULL THEN
   SELECT * INTO v_area FROM public.health_microareas WHERE municipality_id=hm AND id=p_area FOR SHARE;
   IF NOT FOUND OR NOT v_area.active OR l.registration_status='INATIVO' THEN RAISE EXCEPTION 'Lote e área devem estar ativos e no mesmo município.' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO territorio_previa.microarea_lote_revisoes(municipality_id,municipio_id,municipal_lot_id,operacao_id,version,microarea_anterior_id,microarea_nova_id,justificativa,usuario_auth_id)
 VALUES(hm,t,p_lote,p_operacao,p_versao+1,old_area,p_area,btrim(p_justificativa),auth.uid());
 IF old_version IS NULL THEN
   INSERT INTO public.health_microarea_lot_links(municipality_id,municipio_id,municipal_lot_id,microarea_id,version) VALUES(hm,t,p_lote,p_area,1);
 ELSE
   UPDATE public.health_microarea_lot_links SET microarea_id=p_area,version=p_versao+1 WHERE municipio_id=t AND municipal_lot_id=p_lote;
 END IF;
 RETURN jsonb_build_object('lote_id',p_lote,'microarea_id',p_area,'version',p_versao+1,'replay',false);
END $$;
REVOKE ALL ON FUNCTION app_private.health_review_lot_area(uuid,uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_review_lot_area(uuid,uuid,uuid,integer,text) TO authenticated;
CREATE FUNCTION public.health_review_lot_area(p_operacao uuid,p_lote uuid,p_area uuid,p_versao integer,p_justificativa text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_review_lot_area(p_operacao,p_lote,p_area,p_versao,p_justificativa)$$;
REVOKE ALL ON FUNCTION public.health_review_lot_area(uuid,uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_review_lot_area(uuid,uuid,uuid,integer,text) TO authenticated;

-- Prevent silent invalidation of current territory and active/future assignments.
CREATE FUNCTION app_private.health_guard_microarea_phase3()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF btrim(NEW.code)='' OR btrim(NEW.name)='' THEN RAISE EXCEPTION 'Código e nome da microárea obrigatórios.' USING ERRCODE='23514'; END IF;
 IF NEW.active AND NEW.team_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.health_teams t WHERE t.municipality_id=NEW.municipality_id AND t.id=NEW.team_id AND t.active
 ) THEN RAISE EXCEPTION 'Microárea ativa requer equipe ativa quando vinculada.' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND ((OLD.active AND NOT NEW.active) OR OLD.team_id IS DISTINCT FROM NEW.team_id) THEN
   IF EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=OLD.municipality_id AND a.microarea_id=OLD.id AND a.active AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(a.municipality_id))) THEN
     RAISE EXCEPTION 'Encerre os vínculos vigentes/futuros antes da transferência de equipe ou inativação da área.' USING ERRCODE='23514'; END IF;
   IF OLD.active AND NOT NEW.active AND EXISTS(SELECT 1 FROM public.health_microarea_lot_links x WHERE x.municipality_id=OLD.municipality_id AND x.microarea_id=OLD.id) THEN
     RAISE EXCEPTION 'Revise os lotes da área antes de inativar.' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.health_guard_microarea_phase3() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER health_microareas_guard_phase3 BEFORE INSERT OR UPDATE ON public.health_microareas FOR EACH ROW EXECUTE FUNCTION app_private.health_guard_microarea_phase3();
CREATE FUNCTION app_private.health_guard_lot_area_phase3()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.registration_status='INATIVO' AND OLD.registration_status IS DISTINCT FROM NEW.registration_status AND EXISTS(
    SELECT 1 FROM public.health_microarea_lot_links x WHERE x.municipio_id=OLD.municipio_id AND x.municipal_lot_id=OLD.id AND x.microarea_id IS NOT NULL
 ) THEN RAISE EXCEPTION 'Desvincule o lote da microárea por revisão antes de inativá-lo.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.health_guard_lot_area_phase3() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER municipal_lots_guard_area_phase3 BEFORE UPDATE OF registration_status ON public.municipal_lots FOR EACH ROW EXECUTE FUNCTION app_private.health_guard_lot_area_phase3();

-- ACS ativos novos requerem área explícita. Pré-vínculos legados sem
-- microárea continuam preservados, mas nunca concedem acesso de campo.
CREATE FUNCTION app_private.health_guard_acs_assignment_phase3()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d date;
BEGIN
 IF NEW.role_id<>'ACS' OR NOT NEW.active THEN RETURN NEW; END IF;
 d:=app_private.health_catalog_today(NEW.municipality_id);
 IF NEW.valid_until IS NOT NULL AND NEW.valid_until<d THEN RETURN NEW; END IF;
 IF NEW.microarea_id IS NULL OR NEW.team_id IS NULL OR NEW.establishment_id IS NULL OR NOT EXISTS(
   SELECT 1 FROM public.health_microareas ma JOIN public.health_teams t ON (t.municipality_id,t.id)=(ma.municipality_id,ma.team_id)
   WHERE ma.id=NEW.microarea_id AND ma.municipality_id=NEW.municipality_id AND ma.active AND t.active AND t.id=NEW.team_id AND t.establishment_id=NEW.establishment_id
 ) THEN RAISE EXCEPTION 'Atribuição ACS exige microárea, equipe e unidade correspondentes.' USING ERRCODE='23514'; END IF;
 -- Serializa atribuições concorrentes ao mesmo profissional.
 PERFORM 1 FROM public.health_professionals p WHERE p.id=NEW.professional_id AND p.municipality_id=NEW.municipality_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.health_professional_assignments a
    WHERE a.municipality_id=NEW.municipality_id AND a.professional_id=NEW.professional_id AND a.role_id='ACS' AND a.active
    AND a.microarea_id IS NOT NULL AND a.id IS DISTINCT FROM NEW.id
    AND daterange(a.valid_from,a.valid_until,'[]') && daterange(NEW.valid_from,NEW.valid_until,'[]')
 ) THEN RAISE EXCEPTION 'Profissional ACS já tem atribuição de área com vigência sobreposta.' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.health_guard_acs_assignment_phase3() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER health_assignments_acs_scope_phase3 BEFORE INSERT OR UPDATE ON public.health_professional_assignments FOR EACH ROW EXECUTE FUNCTION app_private.health_guard_acs_assignment_phase3();

-- API administrativa: seleção paginada estável e sem dados de pessoas.
CREATE FUNCTION app_private.health_acs_admin_lots(p_offset integer DEFAULT 0,p_limit integer DEFAULT 100,p_area uuid DEFAULT NULL,p_search text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; t uuid; v_items jsonb; v_count bigint;
BEGIN
 hm:=app_private.health_territory_admin_municipality();t:=app_private.current_municipio_id();
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR length(coalesce(p_search,''))>200 THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 IF p_area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas ma WHERE ma.municipality_id=hm AND ma.id=p_area) THEN RAISE EXCEPTION 'Área fora do município.' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO v_count FROM public.municipal_lots l LEFT JOIN public.health_microarea_lot_links x ON (x.municipio_id,x.municipal_lot_id)=(l.municipio_id,l.id)
 WHERE l.municipio_id=t AND (p_area IS NULL OR x.microarea_id=p_area) AND (nullif(btrim(p_search),'') IS NULL OR l.id::text ILIKE '%'||btrim(p_search)||'%' OR coalesce(l.registry_code,'') ILIKE '%'||btrim(p_search)||'%');
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') INTO v_items FROM (
 SELECT l.id,l.registry_code,l.registration_status,x.microarea_id,coalesce(x.version,0) AS version
 FROM public.municipal_lots l LEFT JOIN public.health_microarea_lot_links x ON (x.municipio_id,x.municipal_lot_id)=(l.municipio_id,l.id)
 WHERE l.municipio_id=t AND (p_area IS NULL OR x.microarea_id=p_area) AND (nullif(btrim(p_search),'') IS NULL OR l.id::text ILIKE '%'||btrim(p_search)||'%' OR coalesce(l.registry_code,'') ILIKE '%'||btrim(p_search)||'%')
 ORDER BY l.registry_code NULLS LAST,l.id LIMIT p_limit OFFSET p_offset) q;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',p_offset,'limit',p_limit);
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_admin_lots(integer,integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_admin_lots(integer,integer,uuid,text) TO authenticated;
CREATE FUNCTION public.health_acs_admin_lots(p_offset integer DEFAULT 0,p_limit integer DEFAULT 100,p_area uuid DEFAULT NULL,p_search text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_admin_lots(p_offset,p_limit,p_area,p_search)$$;
REVOKE ALL ON FUNCTION public.health_acs_admin_lots(integer,integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_admin_lots(integer,integer,uuid,text) TO authenticated;

CREATE FUNCTION app_private.health_acs_assign_area(p_profissional uuid,p_microarea uuid,p_valid_from date,p_valid_until date DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; ma public.health_microareas%ROWTYPE; v_unidade uuid; result uuid;
BEGIN
 hm:=app_private.health_territory_admin_municipality();
 SELECT * INTO ma FROM public.health_microareas WHERE municipality_id=hm AND id=p_microarea;
 IF NOT FOUND OR NOT ma.active OR ma.team_id IS NULL THEN RAISE EXCEPTION 'Área ativa vinculada a equipe obrigatória.' USING ERRCODE='23514'; END IF;
 SELECT establishment_id INTO v_unidade FROM public.health_teams WHERE municipality_id=hm AND id=ma.team_id AND active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Equipe ativa obrigatória.' USING ERRCODE='23514'; END IF;
 INSERT INTO public.health_professional_assignments(municipality_id,professional_id,establishment_id,team_id,microarea_id,role_id,active,valid_from,valid_until,created_by)
 VALUES(hm,p_profissional,v_unidade,ma.team_id,p_microarea,'ACS',true,p_valid_from,p_valid_until,auth.uid()) RETURNING id INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_assign_area(uuid,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_assign_area(uuid,uuid,date,date) TO authenticated;
CREATE FUNCTION public.health_acs_assign_area(p_profissional uuid,p_microarea uuid,p_valid_from date,p_valid_until date DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_assign_area(p_profissional,p_microarea,p_valid_from,p_valid_until)$$;
REVOKE ALL ON FUNCTION public.health_acs_assign_area(uuid,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_assign_area(uuid,uuid,date,date) TO authenticated;
COMMIT;
