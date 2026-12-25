-- Segunda barreira: uma identidade recém-governada não herda, por possuir
-- vínculo municipal, os módulos legados nem os dados nominais fora das RPCs.
BEGIN;
CREATE FUNCTION app_private.governance_is_managed_identity() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app_private.governance_provision_requests q
   WHERE q.auth_user_id=auth.uid())
 OR EXISTS(SELECT 1 FROM auth.users au JOIN app_private.governance_provision_requests q
   ON lower(au.email)=q.email AND au.created_at>=q.created_at
   WHERE au.id=auth.uid() AND q.auth_user_id IS NULL
   AND ((q.mode='CONVITE' AND au.invited_at>=q.created_at)
     OR (q.mode='TEMPORARIA' AND au.raw_app_meta_data->>'governance_provision_id'=q.id::text)))
 OR EXISTS(SELECT 1 FROM public.usuarios u JOIN public.vinculos_acesso_municipais v ON v.user_id=u.id
   WHERE u.uuid=auth.uid() AND v.role='governance_member')
$$;
-- A identificação não depende da vigência: revogar o vínculo não devolve
-- acesso legado. Contas externas antigas sem cadastro continuam sob a RLS original.
CREATE FUNCTION app_private.governance_legacy_identity_gate() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN app_private.governance_is_managed_identity()
   OR EXISTS(SELECT 1 FROM public.usuarios WHERE uuid=auth.uid())
   THEN app_private.governance_identity_ready() ELSE true END
$$;
CREATE FUNCTION app_private.governance_explicit_module(p_modules text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND app_private.current_municipio_id() IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id
 JOIN public.municipal_modules m ON m.id=am.module_id
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active
 WHERE a.user_id=app_private.current_user_id() AND a.active
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
 AND am.module_id=ANY(p_modules) AND public.municipal_role_module_compatible(a.role_id,am.module_id))
$$;
CREATE FUNCTION app_private.governance_legacy_module_gate(p_modules text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_legacy_identity_gate() AND
 (NOT app_private.governance_is_managed_identity() OR app_private.governance_explicit_module(p_modules))
$$;
REVOKE ALL ON FUNCTION app_private.governance_is_managed_identity(),app_private.governance_legacy_identity_gate(),
 app_private.governance_explicit_module(text[]),app_private.governance_legacy_module_gate(text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_is_managed_identity(),app_private.governance_legacy_identity_gate(),
 app_private.governance_explicit_module(text[]),app_private.governance_legacy_module_gate(text[]) TO authenticated;
-- A RLS direta de usuários precisa continuar permitindo leitura do próprio
-- cadastro durante o primeiro acesso, mas não a alteração de identidade/papel.
CREATE OR REPLACE FUNCTION app_private.current_user_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND EXISTS(SELECT 1 FROM public.usuarios
  WHERE uuid=auth.uid() AND ativo AND perfil='ADMIN')
 AND (NOT app_private.governance_is_managed_identity() OR public.municipal_user_has_role('SYSTEM_ADMIN'))
$$;
CREATE OR REPLACE FUNCTION app_private.current_user_perfil() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.perfil::text FROM public.usuarios u WHERE u.id=app_private.current_user_id()
$$;
CREATE OR REPLACE FUNCTION public.fn_proteger_usuario_autogerenciado() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid()=OLD.uuid AND coalesce(auth.role(),'')<>'service_role'
 AND NOT app_private.current_user_is_admin() THEN
  IF (NEW.id,NEW.uuid,NEW.email,NEW.perfil,NEW.perfil_municipal,NEW.ativo,NEW.orgao_id)
   IS DISTINCT FROM (OLD.id,OLD.uuid,OLD.email,OLD.perfil,OLD.perfil_municipal,OLD.ativo,OLD.orgao_id)
  THEN RAISE EXCEPTION 'Alteração de identidade, perfil ou lotação exige gestão autorizada' USING ERRCODE='42501'; END IF;
 END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;
-- Mesmo após encerrar o vínculo de saúde, ACS governado não pode escapar
-- para os fluxos antigos por perda do marcador profissional.
CREATE OR REPLACE FUNCTION app_private.health_acs_field_profile() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND (
 EXISTS(SELECT 1 FROM public.health_professional_assignments a
   JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
   WHERE p.user_id=app_private.current_user_id() AND a.role_id='ACS' AND a.active AND p.active)
 OR EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v
   WHERE v.user_id=app_private.current_user_id() AND upper(v.role::text)='ACS' AND v.ativo)
 OR (app_private.governance_is_managed_identity() AND EXISTS(
   SELECT 1 FROM public.usuarios u JOIN public.municipal_user_assignments a ON a.user_id=u.id
   WHERE u.uuid=auth.uid() AND a.role_id='ACS') OR EXISTS(SELECT 1 FROM app_private.governance_provision_requests q WHERE q.auth_user_id=auth.uid() AND q.role_id='ACS')))
$$;
CREATE OR REPLACE FUNCTION public.municipal_foundation_can_access_municipality(p_municipality_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND (
 public.municipal_foundation_is_admin() OR EXISTS(
 SELECT 1 FROM public.municipal_user_assignments a WHERE a.user_id=app_private.current_user_id() AND a.active
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
 AND (a.org_unit_id='municipality' OR EXISTS(SELECT 1 FROM public.municipal_assignment_scopes s
 WHERE s.assignment_id=a.id AND s.scope_type='municipality' AND s.scope_key=p_municipality_id::text))))
$$;
-- Escopo Saúde: a identidade governada deve ter módulo de Saúde vigente,
-- não basta ganhar vínculo municipal novo.
CREATE OR REPLACE FUNCTION app_private.health_catalog_scope(p_municipality_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND app_private.governance_legacy_module_gate(ARRAY['census','medical-visits'])
 AND coalesce(EXISTS(SELECT 1 FROM public.municipalities m WHERE m.id=p_municipality_id AND m.active IS TRUE
 AND m.tenant_municipio_id=app_private.current_municipio_id()
 AND app_private.has_municipio_access(m.tenant_municipio_id)),false)
$$;
-- Inventário explícito dos contratos existentes. Não modifica políticas
-- permissivas nem papéis de usuários anteriores. Requer também a RLS anterior.
DO $$
DECLARE g record; t text; pred text;
BEGIN
 FOR g IN SELECT * FROM (VALUES
    (ARRAY['alteracoes_dispositivos','anexos_ato','anexos_atos','atos_oficiais','relacionamentos_atos','tipos_ato','versoes_atos'],ARRAY['acts']),
    (ARRAY['ajustes_saldo_itens','atas','atas_favoritas','atas_historico','atas_orgaos_consumidores','consumos','historico_precos','itens_ata'],ARRAY['atas']),
    (ARRAY['compras_acessos_recentes','compras_alertas','compras_artefato_versoes','compras_artefatos','compras_assinaturas','compras_atas_aditivos','compras_atas_aditivos_itens','compras_atas_importacoes','compras_classificacoes','compras_configuracoes_municipais','compras_contrato_eventos','compras_contratos','compras_decisoes','compras_delegacoes','compras_demandas','compras_documento_versoes','compras_documentos','compras_documentos_modulo','compras_escalonamentos','compras_eventos_auditoria','compras_execucoes_contratuais','compras_favoritos','compras_feriados','compras_fluxo_etapas','compras_fluxo_subetapas','compras_fluxo_versoes','compras_fluxos','compras_integracoes','compras_jornadas','compras_lista_pedidos','compras_listas_compra','compras_modelos_artefato','compras_modelos_artefato_versoes','compras_notificacoes','compras_obrigacoes','compras_pca_itens','compras_pesquisa_precos','compras_processos','compras_processos_etapas','compras_processos_fornecedores','compras_processos_itens','compras_processos_subetapas','compras_propostas','compras_publicacoes','compras_recursos','compras_regras_versoes','compras_tarefas','compras_transmissoes','entregas_fracionadas','itens_pedido','pedidos','pedidos_devolucoes','pedidos_devolucoes_itens','pedidos_entregas','pedidos_entregas_itens','pedidos_estornos','pedidos_estornos_itens','pedidos_eventos','pedidos_ocorrencias','pedidos_reservas'],ARRAY['compras']),
    (ARRAY['bib_auditoria','bib_autores','bib_bloqueios','bib_categorias','bib_configuracoes','bib_documentos','bib_editoras','bib_emprestimo_itens','bib_emprestimos','bib_estantes','bib_exemplares','bib_inventario_itens','bib_inventarios','bib_leitores','bib_livro_autores','bib_livro_categorias','bib_livros','bib_notificacoes','bib_prateleiras','bib_reservas'],ARRAY['biblioteca']),
    (ARRAY['fleet_driver_history','fleet_drivers','fleet_fuel_stations','fleet_fuel_types','fleet_fueling_adjustments','fleet_fueling_audit','fleet_fueling_documents','fleet_fueling_policies','fleet_fueling_reviews','fleet_fueling_status_history','fleet_fuelings','fleet_inconsistencies','fleet_monthly_closure_discrepancies','fleet_monthly_closure_documents','fleet_monthly_closure_history','fleet_monthly_closure_messages','fleet_monthly_closure_reviews','fleet_monthly_closure_station_checks','fleet_monthly_closure_transactions','fleet_monthly_closure_versions','fleet_monthly_closures','fleet_roles','fleet_station_access_requests','fleet_station_audit_log','fleet_station_documents','fleet_station_email_notifications','fleet_station_fuel_types','fleet_station_members','fleet_vehicle_authorization_history','fleet_vehicle_authorizations','fleet_vehicle_authorized_drivers','fleet_vehicle_categories','fleet_vehicle_department_history','fleet_vehicle_documents','fleet_vehicle_driver_authorization_history','fleet_vehicle_driver_authorizations','fleet_vehicle_history','fleet_vehicle_restrictions','fleet_vehicles'],ARRAY['fleet']),
    (ARRAY['census_acs','census_acs_audit_log','census_acs_field_days','census_acs_journey_events','census_acs_journeys','census_acs_missions','census_acs_referral_updates','census_acs_referrals','census_acs_sync_batches','census_acs_sync_records','census_acs_territorial_occurrences','census_acs_zone_assignments','census_agenda_tasks','census_attribute_catalog','census_citizens','census_families','census_family_members','census_family_relationship_catalog','census_households','census_lot_indicator_exclusion_history','census_lot_indicator_exclusions','census_map_dxf_entities','census_map_imports','census_map_lots','census_map_zones','census_population_history','census_questionnaire_field_mappings','census_questionnaire_responses','census_questionnaires','census_visit_outcome_catalog','census_visit_reason_catalog','census_visit_reason_links','census_visits','census_zones','municipal_building_lot_links','municipal_building_use_classifications','municipal_buildings','municipal_lot_history','municipal_lot_types','municipal_lots'],ARRAY['census']),
    (ARRAY['census_medical_lot_priorities','census_medical_visits'],ARRAY['medical-visits']),
    (ARRAY['gestao_trabalho_agenda','gestao_trabalho_alertas','gestao_trabalho_automacoes','gestao_trabalho_capacidades','gestao_trabalho_categorias','gestao_trabalho_comentarios','gestao_trabalho_configuracoes','gestao_trabalho_demandas','gestao_trabalho_dependencias','gestao_trabalho_documentos','gestao_trabalho_eventos','gestao_trabalho_indisponibilidades','gestao_trabalho_integracao_eventos','gestao_trabalho_notificacoes','gestao_trabalho_projetos','gestao_trabalho_relatorios_salvos','gestao_trabalho_rotina_ocorrencias','gestao_trabalho_rotinas','gestao_trabalho_solicitacoes','gestao_trabalho_statuses','gestao_trabalho_subtarefas','gestao_trabalho_tarefas','inteligencia_consultas','inteligencia_fontes','inteligencia_importacoes','inteligencia_indicadores','inteligencia_modulo_compartilhamentos','inteligencia_modulos','inteligencia_registros','saude_obrigacoes_auditoria','saude_obrigacoes_catalogo','saude_obrigacoes_catalogo_historico','saude_obrigacoes_configuracoes','saude_obrigacoes_eventos','saude_obrigacoes_evidencias','saude_obrigacoes_instancias','saude_questionario_perguntas','saude_questionario_respostas','saude_questionario_versoes','saude_questionarios','saude_questionarios_historico'],ARRAY[]::text[]),
    (ARRAY['fornecedores','representantes','categorias'],ARRAY['atas','compras','fleet'])
 ) AS v(tables,modules)
 LOOP
  FOREACH t IN ARRAY g.tables LOOP
   IF to_regclass(format('public.%I',t)) IS NULL THEN CONTINUE; END IF;
   pred:=format('app_private.governance_legacy_module_gate(%L::text[])',g.modules);
   IF g.modules=ARRAY['census'] OR g.modules=ARRAY['medical-visits'] THEN
     pred:=pred||' AND (NOT app_private.governance_is_managed_identity() OR NOT app_private.health_acs_field_profile())';
   END IF;
   EXECUTE format('CREATE POLICY governance_legacy_module_boundary ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',t,pred,pred);
  END LOOP;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['historico_deduplicacao_pessoa','pessoa_duplicidade_candidatos','pessoa_identificadores','pessoas'] LOOP
   IF to_regclass(format('public.%I',t)) IS NULL THEN CONTINUE; END IF;
   -- Pessoas canônicas: para contas governadas, dados de domínio somente
   -- por caminhos autorizados; a conta administrativa não vira clínica.
   EXECUTE format('CREATE POLICY governance_nominal_rpc_boundary ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (app_private.governance_legacy_identity_gate() AND NOT app_private.governance_is_managed_identity()) WITH CHECK (app_private.governance_legacy_identity_gate() AND NOT app_private.governance_is_managed_identity())',t);
 END LOOP;
END $$;
-- Views já eram security_invoker, exceto esta visão financeira legada.
-- Preservar resultados para usuários autorizados, mas impedir bypass da RLS.
ALTER VIEW IF EXISTS public.vw_matrixia_atas_saude_itens SET (security_invoker=true);
-- Arquivos públicos permanecem públicos; o cliente governado sem módulo não
-- recebe acesso a buckets privados de outros módulos, nem pode gravar anexos.
CREATE FUNCTION app_private.governance_storage_module_gate(p_bucket text,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE
 WHEN NOT app_private.governance_legacy_identity_gate() THEN false
 WHEN NOT app_private.governance_is_managed_identity() THEN true
 WHEN p_bucket='municipal-informativos' THEN NOT p_write OR public.municipal_governance_is_admin()
 WHEN p_bucket IN ('atos-pdfs','atos-docs','bib-capas') AND NOT p_write THEN true
 WHEN p_bucket IN ('atos-pdfs','atos-docs') THEN app_private.governance_explicit_module(ARRAY['acts']) AND public.municipal_governance_is_admin()
 WHEN p_bucket='bib-capas' THEN app_private.governance_explicit_module(ARRAY['biblioteca'])
 WHEN p_bucket='biblioteca-documentos' THEN app_private.governance_explicit_module(ARRAY['biblioteca'])
 WHEN p_bucket='compras-documentos' THEN app_private.governance_explicit_module(ARRAY['compras'])
 WHEN p_bucket IN ('fleet-documents','fleet-vehicle-documents') THEN app_private.governance_explicit_module(ARRAY['fleet'])
 WHEN p_bucket='census-maps' THEN app_private.governance_explicit_module(ARRAY['census']) AND NOT app_private.health_acs_field_profile()
 ELSE false END
$$;
REVOKE ALL ON FUNCTION app_private.governance_storage_module_gate(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_storage_module_gate(text,boolean) TO authenticated;
CREATE POLICY governance_storage_read_boundary ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
 USING(app_private.governance_storage_module_gate(bucket_id,false));
CREATE POLICY governance_storage_insert_boundary ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(app_private.governance_storage_module_gate(bucket_id,true));
CREATE POLICY governance_storage_update_boundary ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(app_private.governance_storage_module_gate(bucket_id,true)) WITH CHECK(app_private.governance_storage_module_gate(bucket_id,true));
CREATE POLICY governance_storage_delete_boundary ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING(app_private.governance_storage_module_gate(bucket_id,true));
COMMIT;
