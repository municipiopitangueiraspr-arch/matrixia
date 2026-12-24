-- Fase 2: consolidar catálogo de Saúde existente sem tabelas paralelas.
-- Tenant canônico public.municipios via municipalities.tenant_municipio_id.
BEGIN;
DO $$
BEGIN
 IF to_regclass('territorio_previa.operacoes_admin_cartografia') IS NULL
   OR to_regclass('public.health_establishments') IS NULL OR to_regclass('public.health_professional_assignments') IS NULL
   OR NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='municipalities' AND column_name='tenant_municipio_id') THEN
   RAISE EXCEPTION 'Pré-requisitos de organização/território ausentes.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.municipalities m WHERE m.active AND m.tenant_municipio_id IS NULL) THEN
   RAISE EXCEPTION 'Município ativo de Saúde sem associação explícita ao tenant; revisar antes de migrar.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.health_professionals p JOIN public.municipalities m ON m.id=p.municipality_id
   WHERE p.active AND NOT EXISTS(SELECT 1 FROM public.usuarios u JOIN public.vinculos_acesso_municipais v ON v.user_id=u.id
     WHERE u.id=p.user_id AND u.ativo IS TRUE AND v.municipio_id=m.tenant_municipio_id AND v.ativo IS TRUE)) THEN
   RAISE EXCEPTION 'Profissional ativo sem acesso municipal correspondente; revisar sem excluir dados.';
 END IF;
END $$;

CREATE FUNCTION app_private.health_catalog_scope(p_municipality_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND coalesce(EXISTS(
   SELECT 1 FROM public.municipalities m WHERE m.id=p_municipality_id AND m.active IS TRUE
    AND m.tenant_municipio_id=app_private.current_municipio_id()
    AND app_private.has_municipio_access(m.tenant_municipio_id)
 ),false)
$$;
REVOKE ALL ON FUNCTION app_private.health_catalog_scope(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_catalog_scope(uuid) TO authenticated;
CREATE FUNCTION app_private.health_catalog_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND (coalesce(public.municipal_health_territory_can_manage(),false) OR coalesce(public.municipal_foundation_is_admin(),false))
$$;
REVOKE ALL ON FUNCTION app_private.health_catalog_manager() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_catalog_manager() TO authenticated;
CREATE FUNCTION app_private.health_professional_self(p_municipality_id uuid,p_professional_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.health_catalog_scope(p_municipality_id) AND EXISTS(
   SELECT 1 FROM public.health_professionals p JOIN public.usuarios u ON u.id=p.user_id
   WHERE p.municipality_id=p_municipality_id AND p.id=p_professional_id AND p.active IS TRUE
     AND u.uuid=auth.uid() AND u.ativo IS TRUE)
$$;
REVOKE ALL ON FUNCTION app_private.health_professional_self(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_professional_self(uuid,uuid) TO authenticated;

-- Remover fallback implícito ao único município ativo; administrador global
-- deve atuar no contexto municipal explicitamente autorizado.
CREATE OR REPLACE FUNCTION public.health_current_municipality_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (array_agg(m.id ORDER BY m.id))[1] FROM public.municipalities m
 WHERE app_private.health_catalog_scope(m.id)
 HAVING count(*)=1
$$;
REVOKE ALL ON FUNCTION public.health_current_municipality_id() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_current_municipality_id() TO authenticated;

-- Preservar as políticas permissivas existentes (papéis) e acrescentar
-- fronteira RESTRICTIVE; uma policy ALL de gestor não pode contornar tenant.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['health_establishments','health_teams','health_professionals','health_professional_assignments','health_microareas']
 LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (app_private.health_catalog_scope(municipality_id)) WITH CHECK (app_private.health_catalog_scope(municipality_id))',t||'_tenant_phase2',t);
   EXECUTE format('REVOKE DELETE ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 END LOOP;
END $$;
ALTER TABLE public.municipalities ENABLE ROW LEVEL SECURITY;
CREATE POLICY municipalities_tenant_phase2 ON public.municipalities AS RESTRICTIVE FOR ALL TO authenticated
 USING(tenant_municipio_id=app_private.current_municipio_id() AND app_private.has_municipio_access(tenant_municipio_id))
 WITH CHECK(tenant_municipio_id=app_private.current_municipio_id() AND app_private.has_municipio_access(tenant_municipio_id));
REVOKE DELETE ON public.municipalities FROM PUBLIC,anon,authenticated,service_role;
-- A tabela profissional contém identificadores pessoais; trabalhador de
-- campo só lê seu próprio registro/vínculos até existir projeção específica.
CREATE POLICY health_professionals_sensitive_read_phase2 ON public.health_professionals AS RESTRICTIVE FOR SELECT TO authenticated
 USING(app_private.health_catalog_manager() OR app_private.health_professional_self(municipality_id,id));
CREATE POLICY health_assignments_sensitive_read_phase2 ON public.health_professional_assignments AS RESTRICTIVE FOR SELECT TO authenticated
 USING(app_private.health_catalog_manager() OR app_private.health_professional_self(municipality_id,professional_id));

-- O histórico central contém snapshots de registros profissionais. Manter
-- outras entidades intactas, restringindo somente as entidades de Saúde atuais.
ALTER TABLE public.municipal_audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY municipal_audit_health_tenant_phase2 ON public.municipal_audit_events AS RESTRICTIVE FOR SELECT TO authenticated
 USING(entity_type NOT IN ('health_establishments','health_teams','health_professionals','health_professional_assignments','health_microareas')
   OR (app_private.health_catalog_scope(municipality_id) AND app_private.health_catalog_manager()));

-- Integridade física além dos triggers existentes: o vínculo multitenant
-- deve permanecer correto mesmo que uma tabela-pai seja editada.
ALTER TABLE public.health_establishments ADD CONSTRAINT health_establishments_municipality_id_id_uq UNIQUE(municipality_id,id);
ALTER TABLE public.health_teams ADD CONSTRAINT health_teams_municipality_id_id_uq UNIQUE(municipality_id,id);
ALTER TABLE public.health_professionals ADD CONSTRAINT health_professionals_municipality_id_id_uq UNIQUE(municipality_id,id);
ALTER TABLE public.health_microareas ADD CONSTRAINT health_microareas_municipality_id_id_uq UNIQUE(municipality_id,id);
ALTER TABLE public.health_teams ADD CONSTRAINT health_teams_establishment_scope_fk FOREIGN KEY(municipality_id,establishment_id)
 REFERENCES public.health_establishments(municipality_id,id) ON DELETE RESTRICT;
ALTER TABLE public.health_microareas ADD CONSTRAINT health_microareas_team_scope_fk FOREIGN KEY(municipality_id,team_id)
 REFERENCES public.health_teams(municipality_id,id) ON DELETE RESTRICT;
ALTER TABLE public.health_professional_assignments
 ADD CONSTRAINT health_assignments_professional_scope_fk FOREIGN KEY(municipality_id,professional_id) REFERENCES public.health_professionals(municipality_id,id) ON DELETE RESTRICT,
 ADD CONSTRAINT health_assignments_establishment_scope_fk FOREIGN KEY(municipality_id,establishment_id) REFERENCES public.health_establishments(municipality_id,id) ON DELETE RESTRICT,
 ADD CONSTRAINT health_assignments_team_scope_fk FOREIGN KEY(municipality_id,team_id) REFERENCES public.health_teams(municipality_id,id) ON DELETE RESTRICT,
 ADD CONSTRAINT health_assignments_microarea_scope_fk FOREIGN KEY(municipality_id,microarea_id) REFERENCES public.health_microareas(municipality_id,id) ON DELETE RESTRICT;
CREATE INDEX health_assignments_professional_period_idx ON public.health_professional_assignments(municipality_id,professional_id,valid_from,valid_until) WHERE active IS TRUE;
CREATE INDEX health_teams_establishment_phase2_idx ON public.health_teams(municipality_id,establishment_id);

CREATE FUNCTION app_private.guardar_identidade_organizacao_saude()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Não apagar identidade ou vínculo de Saúde; inative/encerre com histórico.' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
   IF NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'Identidade de Saúde é permanente.' USING ERRCODE='23514'; END IF;
   IF TG_TABLE_NAME='municipalities' THEN
     IF OLD.tenant_municipio_id IS NOT NULL AND NEW.tenant_municipio_id IS DISTINCT FROM OLD.tenant_municipio_id THEN
       RAISE EXCEPTION 'Mapeamento de município já estabelecido é imutável.' USING ERRCODE='23514';
     END IF;
   ELSE
     IF NEW.municipality_id IS DISTINCT FROM OLD.municipality_id THEN RAISE EXCEPTION 'Município do registro de Saúde é imutável.' USING ERRCODE='23514'; END IF;
     IF TG_TABLE_NAME='health_professionals' THEN
       IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Não reatribuir identidade profissional a outra conta.' USING ERRCODE='23514'; END IF;
     ELSIF TG_TABLE_NAME='health_professional_assignments' THEN
       IF (NEW.professional_id,NEW.establishment_id,NEW.team_id,NEW.microarea_id,NEW.role_id,NEW.valid_from)
          IS DISTINCT FROM (OLD.professional_id,OLD.establishment_id,OLD.team_id,OLD.microarea_id,OLD.role_id,OLD.valid_from) THEN
         RAISE EXCEPTION 'Encerre o vínculo e crie outro; não reescreva escopo/vigência histórica.' USING ERRCODE='23514';
       END IF;
       IF NEW.created_by IS DISTINCT FROM OLD.created_by OR (OLD.active IS FALSE AND NEW.valid_until IS DISTINCT FROM OLD.valid_until) THEN
         RAISE EXCEPTION 'Responsável e período encerrado não podem ser reescritos.' USING ERRCODE='23514';
       END IF;
       IF OLD.active IS FALSE AND NEW.active IS TRUE THEN
         RAISE EXCEPTION 'Vínculo encerrado não deve ser reativado; registre novo período.' USING ERRCODE='23514';
       END IF;
     END IF;
   END IF;
 END IF;
 IF TG_OP='UPDATE' AND TG_TABLE_NAME<>'municipalities' THEN
   IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'Data de criação imutável.' USING ERRCODE='23514'; END IF;
   NEW.updated_at:=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.guardar_identidade_organizacao_saude() FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['municipalities','health_establishments','health_teams','health_professionals','health_professional_assignments','health_microareas']
 LOOP
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.guardar_identidade_organizacao_saude()',t||'_identidade_phase2',t);
 END LOOP;
END $$;

CREATE FUNCTION app_private.health_catalog_today(p_municipality_id uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT timezone(m.timezone,now())::date FROM public.municipalities m WHERE m.id=p_municipality_id
$$;
REVOKE ALL ON FUNCTION app_private.health_catalog_today(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Validar vivacidade e vinculação da organização existente; segregar
-- papéis de atuação Saúde de privilégios administrativos do sistema.
CREATE FUNCTION app_private.validar_organizacao_saude_phase2()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d date; tenant uuid; v_tenant uuid; v_active boolean;
BEGIN
 SELECT m.tenant_municipio_id INTO tenant FROM public.municipalities m WHERE m.id=NEW.municipality_id AND m.active IS TRUE;
 IF tenant IS NULL THEN RAISE EXCEPTION 'Município de Saúde ativo e mapeado obrigatório.' USING ERRCODE='23514'; END IF;
 d:=app_private.health_catalog_today(NEW.municipality_id);
 IF d IS NULL THEN RAISE EXCEPTION 'Não foi possível determinar data local do município.' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='health_establishments' THEN
   IF btrim(NEW.name)='' OR btrim(NEW.establishment_type)='' THEN RAISE EXCEPTION 'Nome e tipo da unidade obrigatórios.' USING ERRCODE='23514'; END IF;
   IF TG_OP='UPDATE' AND OLD.active AND NOT NEW.active AND(
      EXISTS(SELECT 1 FROM public.health_teams t WHERE t.municipality_id=NEW.municipality_id AND t.establishment_id=NEW.id AND t.active)
      OR EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=NEW.municipality_id AND a.establishment_id=NEW.id AND a.active AND (a.valid_until IS NULL OR a.valid_until>=d))
   ) THEN RAISE EXCEPTION 'Unidade tem equipe ou vínculo vigente/futuro; encerre antes de inativar.' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='health_teams' THEN
   IF btrim(NEW.name)='' OR btrim(NEW.team_type)='' THEN RAISE EXCEPTION 'Nome e tipo da equipe obrigatórios.' USING ERRCODE='23514'; END IF;
   IF NEW.active THEN
      PERFORM 1 FROM public.health_establishments e WHERE e.id=NEW.establishment_id AND e.municipality_id=NEW.municipality_id AND e.active IS TRUE FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Equipe ativa exige unidade ativa do município.' USING ERRCODE='23514'; END IF;
   END IF;
   IF TG_OP='UPDATE' THEN
     IF OLD.establishment_id IS DISTINCT FROM NEW.establishment_id AND EXISTS(SELECT 1 FROM public.health_professional_assignments a
        WHERE a.municipality_id=NEW.municipality_id AND a.team_id=NEW.id AND a.active AND (a.valid_until IS NULL OR a.valid_until>=d)
          AND a.establishment_id IS DISTINCT FROM NEW.establishment_id) THEN
          RAISE EXCEPTION 'Revise vínculos vigentes/futuros antes de transferir a equipe.' USING ERRCODE='23514';
     END IF;
     IF OLD.active AND NOT NEW.active AND(
       EXISTS(SELECT 1 FROM public.health_microareas a WHERE a.municipality_id=NEW.municipality_id AND a.team_id=NEW.id AND a.active)
       OR EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=NEW.municipality_id AND a.team_id=NEW.id AND a.active AND (a.valid_until IS NULL OR a.valid_until>=d))
     ) THEN RAISE EXCEPTION 'Equipe tem área ou vínculo vigente/futuro; revise antes de inativar.' USING ERRCODE='23514'; END IF;
   END IF;
 ELSIF TG_TABLE_NAME='health_professionals' THEN
   IF btrim(NEW.full_name)='' OR btrim(NEW.professional_category)='' THEN RAISE EXCEPTION 'Nome e categoria do profissional obrigatórios.' USING ERRCODE='23514'; END IF;
   IF NEW.active AND NOT EXISTS(
      SELECT 1 FROM public.usuarios u JOIN public.vinculos_acesso_municipais v ON v.user_id=u.id
      WHERE u.id=NEW.user_id AND u.ativo IS TRUE AND v.municipio_id=tenant AND v.ativo IS TRUE
   ) THEN RAISE EXCEPTION 'Conta profissional precisa ter acesso ativo ao mesmo município.' USING ERRCODE='23514'; END IF;
   IF TG_OP='UPDATE' AND OLD.active AND NOT NEW.active AND EXISTS(
      SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=NEW.municipality_id AND a.professional_id=NEW.id
       AND a.active AND (a.valid_until IS NULL OR a.valid_until>=d)
   ) THEN RAISE EXCEPTION 'Profissional possui vínculo vigente/futuro; encerre antes de inativar.' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='health_professional_assignments' THEN
   IF TG_OP='INSERT' AND auth.uid() IS NOT NULL THEN NEW.created_by:=auth.uid(); END IF;
   IF NOT NEW.active THEN
     IF TG_OP='UPDATE' AND OLD.active AND NEW.valid_until IS NULL THEN RAISE EXCEPTION 'Informe data de encerramento.' USING ERRCODE='23514'; END IF;
     RETURN NEW;
   END IF;
   PERFORM 1 FROM public.health_professionals p JOIN public.usuarios u ON u.id=p.user_id
     WHERE p.id=NEW.professional_id AND p.municipality_id=NEW.municipality_id AND p.active AND u.ativo
       AND EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=p.user_id AND v.municipio_id=tenant AND v.ativo) FOR UPDATE OF p;
   IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo exige profissional e acesso municipal ativos.' USING ERRCODE='23514'; END IF;
   IF NEW.role_id NOT IN ('ACS','ACE','NURSE','PHYSICIAN','HEALTH_PROFESSIONAL','HEALTH_SUPERVISOR','HEALTH_MANAGER')
    OR NOT EXISTS(SELECT 1 FROM public.municipal_roles r WHERE r.id=NEW.role_id AND r.is_active) THEN
      RAISE EXCEPTION 'Papel de atuação de Saúde ativo obrigatório; não concede administração geral.' USING ERRCODE='23514';
   END IF;
   IF NEW.establishment_id IS NOT NULL THEN
     PERFORM 1 FROM public.health_establishments e WHERE e.id=NEW.establishment_id AND e.municipality_id=NEW.municipality_id AND e.active FOR SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Unidade do vínculo deve estar ativa no município.' USING ERRCODE='23514'; END IF;
   END IF;
   IF NEW.team_id IS NOT NULL THEN
     PERFORM 1 FROM public.health_teams t WHERE t.id=NEW.team_id AND t.municipality_id=NEW.municipality_id AND t.active
       AND t.establishment_id=NEW.establishment_id FOR SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo em equipe exige sua unidade ativa e correspondente.' USING ERRCODE='23514'; END IF;
   END IF;
   IF NEW.microarea_id IS NOT NULL THEN
     PERFORM 1 FROM public.health_microareas m WHERE m.id=NEW.microarea_id AND m.municipality_id=NEW.municipality_id AND m.active
       AND (NEW.team_id IS NULL OR m.team_id=NEW.team_id) FOR SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Microárea do vínculo não corresponde ao escopo ativo.' USING ERRCODE='23514'; END IF;
   END IF;
   IF EXISTS(SELECT 1 FROM public.health_professional_assignments a
     WHERE a.municipality_id=NEW.municipality_id AND a.professional_id=NEW.professional_id
       AND a.id IS DISTINCT FROM NEW.id AND a.active AND a.role_id=NEW.role_id
       AND a.establishment_id IS NOT DISTINCT FROM NEW.establishment_id
       AND a.team_id IS NOT DISTINCT FROM NEW.team_id AND a.microarea_id IS NOT DISTINCT FROM NEW.microarea_id
       AND daterange(a.valid_from,a.valid_until,'[]') && daterange(NEW.valid_from,NEW.valid_until,'[]')
   ) THEN RAISE EXCEPTION 'Já existe vínculo ativo sobreposto para profissional, papel e escopo.' USING ERRCODE='23505'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.validar_organizacao_saude_phase2() FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['health_establishments','health_teams','health_professionals','health_professional_assignments']
 LOOP
   EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.validar_organizacao_saude_phase2()',t||'_validar_phase2',t);
 END LOOP;
END $$;

-- Diretório mínimo, apenas gestores de Saúde no município corrente; não
-- concede criação de contas ao secretário nem consulta geral a usuarios.
CREATE FUNCTION app_private.health_assignable_users()
RETURNS TABLE(id integer,nome text,email text,ativo boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid; hm uuid;
BEGIN
 IF NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Somente gestão de Saúde.' USING ERRCODE='42501'; END IF;
 hm:=public.health_current_municipality_id();
 IF hm IS NULL THEN RAISE EXCEPTION 'Município de Saúde não identificado.' USING ERRCODE='42501'; END IF;
 SELECT tenant_municipio_id INTO t FROM public.municipalities WHERE municipalities.id=hm;
 RETURN QUERY SELECT u.id,u.nome::text,u.email::text,u.ativo
  FROM public.usuarios u WHERE u.ativo IS TRUE AND EXISTS(
   SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=u.id AND v.municipio_id=t AND v.ativo IS TRUE
  ) ORDER BY u.nome,u.id LIMIT 1000;
END $$;
REVOKE ALL ON FUNCTION app_private.health_assignable_users() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_assignable_users() TO authenticated;
CREATE FUNCTION public.health_assignable_users()
RETURNS TABLE(id integer,nome text,email text,ativo boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT * FROM app_private.health_assignable_users() $$;
REVOKE ALL ON FUNCTION public.health_assignable_users() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_assignable_users() TO authenticated;
COMMIT;
