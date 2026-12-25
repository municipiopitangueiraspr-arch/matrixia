BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id='census') THEN RAISE EXCEPTION 'Módulo ACS obrigatório'; END IF;
 IF EXISTS(SELECT 1 FROM public.municipal_module_tasks WHERE id LIKE 'acs.%') THEN RAISE EXCEPTION 'Catálogo ACS já existe; comparar contratos'; END IF;
END $$;
ALTER TABLE public.municipal_module_tasks ADD COLUMN IF NOT EXISTS surface text NOT NULL DEFAULT 'LEGADO', ADD COLUMN IF NOT EXISTS task_group text;
ALTER TABLE public.municipal_module_tasks ADD CONSTRAINT municipal_module_tasks_surface_ck CHECK(surface IN ('LEGADO','JORNADA','RETAGUARDA'));
INSERT INTO public.municipal_module_tasks(id,module_id,label,description,operation,risk,surface,task_group,is_active,sort_order) VALUES
('acs.territorio.reconhecer','census','Reconhecer minha microárea','Identificar lotes e edificações da área atribuída.','read','consulta','JORNADA','territorio',false,10),
('acs.territorio.consultar','census','Consultar o mapa territorial','Consultar o mapa da microárea de atuação.','read','consulta','RETAGUARDA','territorio',false,20),
('acs.cadastro.domicilio','census','Cadastrar domicílio','Iniciar e concluir o cadastro domiciliar da própria microárea.','sensitive','sensivel','JORNADA','cadastros',false,30),
('acs.cadastro.atualizar_domicilio','census','Atualizar domicílio','Atualizar o registro domiciliar existente.','sensitive','sensivel','JORNADA','cadastros',false,40),
('acs.cadastro.familia_pessoa','census','Cadastrar ou atualizar família e pessoas','Gerenciar a composição familiar e o cadastro individual autorizado.','sensitive','sensivel','JORNADA','cadastros',false,50),
('acs.cadastro.movimentar','census','Registrar movimentação de família ou pessoa','Registrar entrada, saída ou mudança conforme as regras de transferência.','sensitive','sensivel','JORNADA','cadastros',false,60),
('acs.cadastro.obito','census','Comunicar óbito','Comunicar à instância de revisão, sem confirmação automática.','sensitive','sensivel','JORNADA','cadastros',false,70),
('acs.cadastro.consultar','census','Consultar domicílios, famílias e pessoas','Consultar diretório da área de atuação.','read','consulta','RETAGUARDA','cadastros',false,80),
('acs.visita.agendar','census','Agendar visita','Programar visita ou contato futuro, sem registrá-lo como realizado.','write','gravacao','JORNADA','visitas',false,90),
('acs.visita.registrar','census','Registrar visita ou contato','Registrar o contato efetivamente realizado ou tentado.','sensitive','sensivel','JORNADA','visitas',false,100),
('acs.visita.reprogramar','census','Reagendar ou cancelar visita e retorno','Alterar tarefa aberta com justificativa.','status','status','JORNADA','visitas',false,110),
('acs.visita.corrigir','census','Corrigir registro de contato','Registrar correção autorizada e auditada.','sensitive','sensivel','RETAGUARDA','visitas',false,120),
('acs.visita.consultar','census','Consultar agenda e histórico de contatos','Consultar agenda e histórico próprios dentro da área.','read','consulta','RETAGUARDA','visitas',false,130),
('acs.acompanhamento.registrar','census','Registrar acompanhamento e barreiras','Iniciar ou atualizar acompanhamento e orientação.','sensitive','sensivel','JORNADA','acompanhamentos',false,140),
('acs.acompanhamento.consultar','census','Consultar meus acompanhamentos','Consultar acompanhamentos e pendências da área.','read','consulta','RETAGUARDA','acompanhamentos',false,150),
('acs.busca.registrar','census','Tratar busca ativa','Registrar tentativa, recusa, retorno ou reprogramação.','sensitive','sensivel','JORNADA','busca',false,160),
('acs.busca.consultar','census','Consultar missões de busca ativa','Acompanhar tarefas da própria microárea.','read','consulta','RETAGUARDA','busca',false,170),
('acs.demanda.criar','census','Solicitar serviço de Saúde','Abrir demanda para serviço publicado por gestor.','sensitive','sensivel','JORNADA','busca',false,180),
('acs.demanda.consultar','census','Acompanhar minhas solicitações','Consultar protocolos próprios e seus estados autorizados.','read','consulta','RETAGUARDA','busca',false,190),
('acs.relatorio.consultar','census','Consultar relatórios operacionais','Consultar indicadores da área, conforme escopo.','read','consulta','RETAGUARDA','relatorios',false,200),
('acs.relatorio.exportar','census','Exportar relatório operacional','Exportar relatório autorizado; não é transmissão ao e-SUS.','export','saida_dados','RETAGUARDA','relatorios',false,210),
('acs.esus.complementar','census','Completar dados de preparação e-SUS','Completar atributos preparatórios, sem transmissão oficial.','sensitive','sensivel','JORNADA','cadastros',false,220);
CREATE FUNCTION public.municipal_governance_list_task_catalog_v2(p_module_id text DEFAULT NULL)
RETURNS TABLE(id text,module_id text,label text,description text,operation text,risk text,is_active boolean,sort_order integer,version integer,surface text,task_group text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT c.id,c.module_id,c.label,c.description,c.operation,c.risk,c.is_active,c.sort_order,c.version,t.surface,t.task_group
 FROM public.municipal_governance_list_task_catalog(p_module_id) c JOIN public.municipal_module_tasks t ON t.id=c.id
 WHERE auth.uid() IS NOT NULL ORDER BY c.module_id,c.sort_order,c.id
$$;
REVOKE ALL ON FUNCTION public.municipal_governance_list_task_catalog_v2(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_task_catalog_v2(text) TO authenticated;
COMMIT;
