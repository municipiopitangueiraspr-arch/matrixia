-- Defesa complementar de APIs legadas SECURITY DEFINER. Inventário fechado
-- das assinaturas e hashes dos corpos observados no banco autorizado 24/12.
-- Não aceita mudanças silenciosas de contrato. Preserva atributos, OID,
-- aliases, argumentos/defaults, GRANTs e implementação original.
BEGIN;
SET LOCAL search_path=pg_catalog,public,app_private;
CREATE FUNCTION app_private.governance_rpc_gate(p_modules text[],p_legacy_acs boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT app_private.governance_is_managed_identity()
 OR (app_private.governance_explicit_module(p_modules)
 AND (NOT p_legacy_acs OR NOT app_private.health_acs_field_profile()))
$$;
CREATE FUNCTION app_private.governance_assert_rpc_gate(p_modules text[],p_legacy_acs boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app_private.governance_rpc_gate(p_modules,p_legacy_acs) THEN
  RAISE EXCEPTION 'Módulo ou superfície não concedida à identidade governada' USING ERRCODE='42501';
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION app_private.governance_rpc_gate(text[],boolean), app_private.governance_assert_rpc_gate(text[],boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION app_private.governance_assert_bib_tenant(p_municipio uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role'
  AND (p_municipio IS NULL OR p_municipio IS DISTINCT FROM app_private.current_municipio_id()
   OR NOT app_private.bib_cultura_gestor())
 THEN RAISE EXCEPTION 'Operação fora do município ou papel da Biblioteca' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION app_private.governance_assert_bib_tenant(uuid) FROM PUBLIC,anon,authenticated;
-- SECURITY DEFINER chama o helper como proprietário. Expor somente para a
-- identidade authenticated seria dispensável; RLS não depende destes helpers.

DO $install$
DECLARE g record; f record; v_id oid; v_body text; v_new text; v_def text; v_gate text; v_decl text; v_tag text;
BEGIN
 FOR g IN SELECT * FROM (VALUES
-- manifest-begin
('app_private.bib_cultura_gestor()','c06c7fd5d90eaeec32516ada231eb8bd','BOOL_SQL',ARRAY['biblioteca']::text[],false,'bib_cultura_gestor'),
('app_private.bib_municipality_id(uuid)','6b54b5634d9c91767a5bdc3c1348214c','SCALAR_SQL',ARRAY['biblioteca']::text[],false,'bib_municipality_id'),
('app_private.gestao_trabalho_admin(uuid)','bf3c3c3391a32c737599e16b3adaa513','BOOL_SQL',ARRAY[]::text[],false,'gestao_trabalho_admin'),
('app_private.gestao_trabalho_tarefa_editavel(uuid, uuid)','274beb429f4a1650bd662370140f139a','BOOL_SQL',ARRAY[]::text[],false,'gestao_trabalho_tarefa_editavel'),
('app_private.gestao_trabalho_tarefa_visivel(uuid, uuid)','ee3e398c254843fd98caa7a2bf67eacf','BOOL_SQL',ARRAY[]::text[],false,'gestao_trabalho_tarefa_visivel'),
('public.bib_alterar_status_catalogo(text, integer, boolean)','f8b0a45fd26ee09087d28f85d716d4aa','PL',ARRAY['biblioteca']::text[],false,'bib_alterar_status_catalogo'),
('public.bib_alterar_status_leitor(integer, text)','05b52684cc56e8bd8114e94475116406','PL',ARRAY['biblioteca']::text[],false,'bib_alterar_status_leitor'),
('public.bib_atualizar_leitor(integer, text, text, text, text, text, text)','248ee17ef3813260d0dda0c2a04a95ed','PL',ARRAY['biblioteca']::text[],false,'bib_atualizar_leitor'),
('public.bib_buscar_pessoas(text, integer, integer)','6715c4081d23fed0982944f368bcbe2f','PL',ARRAY['biblioteca']::text[],false,'bib_buscar_pessoas'),
('public.bib_cancelar_inventario(bigint, text)','0427650f8d78860b7bf51d1b2a480db5','PL',ARRAY['biblioteca']::text[],false,'bib_cancelar_inventario'),
('public.bib_cancelar_inventario_legacy(bigint, text)','554567126d185d1af7de3c2499c811fc','PL',ARRAY['biblioteca']::text[],false,'bib_cancelar_inventario_legacy'),
('public.bib_cancelar_reserva(integer, text)','85357cf8f06e0c4c8e6830e005f4bdb6','PL',ARRAY['biblioteca']::text[],false,'bib_cancelar_reserva'),
('public.bib_concluir_inventario(bigint, text)','170bd604b1801a1aedd1f53ffd9edf66','PL',ARRAY['biblioteca']::text[],false,'bib_concluir_inventario'),
('public.bib_concluir_inventario_legacy(bigint, text)','e86ea3f96560b2e6ba89e1c53df6e935','PL',ARRAY['biblioteca']::text[],false,'bib_concluir_inventario_legacy'),
('public.bib_criar_leitor(uuid, text, text, text, integer, text, text, text)','85261231803561e8b326d9f0c0a2c3a7','PL',ARRAY['biblioteca']::text[],false,'bib_criar_leitor'),
('public.bib_criar_pessoa(text, date, text, text, text, text, text)','a5dc17c86380ba9df28adca450182d9a','PL',ARRAY['biblioteca']::text[],false,'bib_criar_pessoa'),
('public.bib_detalhar_leitor(integer)','a61e72d0d3d502babf2b6024db5bf5c8','PL',ARRAY['biblioteca']::text[],false,'bib_detalhar_leitor'),
('public.bib_expirar_reservas()','2f4a7679f7e782248478cf945fc1e250','PL',ARRAY['biblioteca']::text[],false,'bib_expirar_reservas'),
('public.bib_fase3_catalogo_guard()','84088c9d865ad1fd77720e9080be01ce','PL',ARRAY['biblioteca']::text[],false,'bib_fase3_catalogo_guard'),
('public.bib_fase3_catalogo_task_guard(text)','ef25f0d5aa4f7ba40d8958ad275b5abf','PL',ARRAY['biblioteca']::text[],false,'bib_fase3_catalogo_task_guard'),
('public.bib_iniciar_inventario(text, jsonb)','1fd0f6bc803dd8d68ef19c06807077b8','PL',ARRAY['biblioteca']::text[],false,'bib_iniciar_inventario'),
('public.bib_iniciar_inventario_legacy(text, jsonb)','1651c5d1c99ee2be85491ac9b8ce93c4','PL',ARRAY['biblioteca']::text[],false,'bib_iniciar_inventario_legacy'),
('public.bib_liberar_proxima_reserva_automatica(uuid, integer, integer)','0f00e3375c872d5260d67466954adc41','PL',ARRAY['biblioteca']::text[],false,'bib_liberar_proxima_reserva_automatica'),
('public.bib_liberar_reserva(integer, integer)','76ae7464f07aa802b3d6a0a398fd7dc9','PL',ARRAY['biblioteca']::text[],false,'bib_liberar_reserva'),
('public.bib_listar_catalogo(text, integer, integer)','10f305042d16838299ada2c151b15369','PL',ARRAY['biblioteca']::text[],false,'bib_listar_catalogo'),
('public.bib_listar_leitores(text, text, integer, integer)','b642289d3bf959fc8401af610f5573ab','PL',ARRAY['biblioteca']::text[],false,'bib_listar_leitores'),
('public.bib_notificar_equipe_reserva(uuid, text, text, text, text, text, text)','99847c7fe0b8086cca57b0cd08d6d638','PL',ARRAY['biblioteca']::text[],false,'bib_notificar_equipe_reserva'),
('public.bib_obter_prefixo_storage_biblioteca()','9e2255e137a25e4021e76371389a77b3','PL',ARRAY['biblioteca']::text[],false,'bib_obter_prefixo_storage_biblioteca'),
('public.bib_pode_acessar()','437f2dc536850eb55de7d031ebc731cd','BOOL_SQL',ARRAY['biblioteca']::text[],false,'bib_pode_acessar'),
('public.bib_processar_fila_livro_automatica(uuid, integer)','eff422868a5a0ddca5be3f04bdb815b0','PL',ARRAY['biblioteca']::text[],false,'bib_processar_fila_livro_automatica'),
('public.bib_processar_reservas(integer)','ec4b972c8d4cab70220e3a4248174497','PL',ARRAY['biblioteca']::text[],false,'bib_processar_reservas'),
('public.bib_registrar_auditoria(text, text, text, jsonb)','73c7a53ddd8812ba29a2111d28c0a685','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_auditoria'),
('public.bib_registrar_bloqueio(integer, text, timestamp with time zone)','99fa2ab09c71aa9a32a5cb340e7958f7','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_bloqueio'),
('public.bib_registrar_bloqueio_legacy(integer, text, timestamp with time zone)','10b9a62ab68647f5e29f70cfb2cba602','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_bloqueio_legacy'),
('public.bib_registrar_devolucao(integer, integer[])','f1fb11fe6d84a724f0b06bf26828c359','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_devolucao'),
('public.bib_registrar_documento(text, text, text, text, text, bigint)','e10325ed565b62225d479fb8ac1eab63','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_documento'),
('public.bib_registrar_documento_legacy(text, text, text, text, text, bigint)','c4e33aefc4d3e0144e746750bc79bfb4','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_documento_legacy'),
('public.bib_registrar_emprestimo(integer, integer[], integer)','e35d52017d8a1b8c17c9753d1c2e2468','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_emprestimo'),
('public.bib_registrar_leitura_inventario(bigint, text, text)','c60a7bd3516e4ea2ffeb4a9292a99055','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_leitura_inventario'),
('public.bib_registrar_leitura_inventario_legacy(bigint, text, text)','07fe5951500f10736a552f5d1ef5b03e','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_leitura_inventario_legacy'),
('public.bib_registrar_reserva(integer, integer, text)','114bafd363e5ee96b1cc1cb529f9afb7','PL',ARRAY['biblioteca']::text[],false,'bib_registrar_reserva'),
('public.bib_renovar_emprestimo(integer, integer)','dd3d25d498540b9040d7e909764fdf7b','PL',ARRAY['biblioteca']::text[],false,'bib_renovar_emprestimo'),
('public.bib_reservas_rotina_diaria()','e86f95fd1c7e5ace219c33e5cb640fe6','PL',ARRAY['biblioteca']::text[],false,'bib_reservas_rotina_diaria'),
('public.bib_resolver_bloqueio(bigint, text)','34310b1449d699923dea369ce1f39d1e','PL',ARRAY['biblioteca']::text[],false,'bib_resolver_bloqueio'),
('public.bib_resolver_bloqueio_legacy(bigint, text)','9ca54a7c7004254c0a17a4813e612af9','PL',ARRAY['biblioteca']::text[],false,'bib_resolver_bloqueio_legacy'),
('public.bib_resolver_nomes_leitores(integer[])','5e06b666335ec5bb041ebb90b35d191a','PL',ARRAY['biblioteca']::text[],false,'bib_resolver_nomes_leitores'),
('public.bib_retirar_reserva(integer, integer, integer)','e8cfe74334ba9f0fad7c44c153aaf94f','PL',ARRAY['biblioteca']::text[],false,'bib_retirar_reserva'),
('public.bib_salvar_autor(integer, text, text, text, boolean)','e43e4a220dba9cb51b774e1be2499345','PL',ARRAY['biblioteca']::text[],false,'bib_salvar_autor'),
('public.bib_salvar_categoria(integer, text, text, text, boolean)','c6a17f983d9716cc4a054dfd879005c4','PL',ARRAY['biblioteca']::text[],false,'bib_salvar_categoria'),
('public.bib_salvar_configuracao(text, integer, integer, integer, integer, integer, boolean)','ac59f2a5e25cd7b1a919bd5c4744cff2','PL',ARRAY['biblioteca']::text[],false,'bib_salvar_configuracao'),
('public.bib_salvar_editora(integer, text, text, text, boolean)','843fd6586eb698f5aaf3ec2bdadf5fe2','PL',ARRAY['biblioteca']::text[],false,'bib_salvar_editora'),
('public.bib_salvar_exemplar(integer, text, integer, text, text, text, boolean)','232c085e8bd64e1034a4926fa81e06e1','PL',ARRAY['biblioteca']::text[],false,'bib_salvar_exemplar'),
('public.bib_salvar_livro(integer, text, text, text, integer, integer, text, text, integer, text, boolean, integer[], integer[])','70d0eb3ad1b9bdbe8e791540264a6346','PL',ARRAY['biblioteca']::text[],false,'bib_salvar_livro'),
('public.compras_ajustar_itens_pedido(integer, jsonb, text)','c2a82d68963f48ee7d4b1ee64e31698c','PL',ARRAY['compras']::text[],false,'compras_ajustar_itens_pedido'),
('public.compras_ajustar_itens_pedido_idempotente(uuid, integer, jsonb, text)','4ea66df9e6f328bc202897eda06130f8','PL',ARRAY['compras']::text[],false,'compras_ajustar_itens_pedido_idempotente'),
('public.compras_analisar_publicacao_ata_importacao(uuid)','9b683734213919de6c15049180c88778','PL',ARRAY['compras']::text[],false,'compras_analisar_publicacao_ata_importacao'),
('public.compras_aplicar_aditivo(bigint, integer)','409d2dcff50dd278355feec2246615ab','PL',ARRAY['compras']::text[],false,'compras_aplicar_aditivo'),
('public.compras_aprovar_estorno(bigint, boolean, text)','764508d43634e36bf03bf2af2167416a','PL',ARRAY['compras']::text[],false,'compras_aprovar_estorno'),
('public.compras_aprovar_estorno_idempotente(uuid, bigint, boolean, text)','4c1a6f9805d30857b7613f36aa03fc3e','PL',ARRAY['compras']::text[],false,'compras_aprovar_estorno_idempotente'),
('public.compras_aprovar_pedido(integer)','b9161bcc19eaf5af2a84919128878c76','PL',ARRAY['compras']::text[],false,'compras_aprovar_pedido'),
('public.compras_atualizar_ata_com_itens(integer, jsonb, jsonb)','87a572d3c855ce3152dd649994d39a69','PL',ARRAY['compras']::text[],false,'compras_atualizar_ata_com_itens'),
('public.compras_cancelar_aditivo(bigint, text, integer)','b967fd9d6d11900d1ac3ea5e7da3f4c8','PL',ARRAY['compras']::text[],false,'compras_cancelar_aditivo'),
('public.compras_cancelar_jornada(text, text)','885997f7174629111e188041dc8a54d3','PL',ARRAY['compras']::text[],false,'compras_cancelar_jornada'),
('public.compras_cancelar_upload_documento(uuid)','de961d0ffc1a0e4755d6d8086d906341','PL',ARRAY['compras']::text[],false,'compras_cancelar_upload_documento'),
('public.compras_cancelar_upload_documento_por_caminho(text)','dfd37a4bc2f7de3fd9b8d48af0ba8cd9','PL',ARRAY['compras']::text[],false,'compras_cancelar_upload_documento_por_caminho'),
('public.compras_conciliar_consumo_pedido_idempotente(uuid, integer, jsonb, text, date)','1b73a0e2badd6b3de59c77342ecb56d7','PL',ARRAY['compras']::text[],false,'compras_conciliar_consumo_pedido_idempotente'),
('public.compras_confirmar_upload_documento(uuid)','77fb44ee332102e935da20af5c217590','PL',ARRAY['compras']::text[],false,'compras_confirmar_upload_documento'),
('public.compras_criar_ata_com_itens(jsonb, jsonb)','7ad74d0cc06f879d09462eb87b2489df','PL',ARRAY['compras']::text[],false,'compras_criar_ata_com_itens'),
('public.compras_criar_pedido_rascunho(text, integer, integer, integer, date, uuid, uuid, text, text, text, text)','b151734dd3d38af09271ba228e50dcff','PL',ARRAY['compras']::text[],false,'compras_criar_pedido_rascunho'),
('public.compras_criar_rascunho_ata_importacao_idempotente(uuid, uuid, integer, jsonb, jsonb, jsonb)','b47f759cea0813948a7ec683431b5807','PL',ARRAY['compras']::text[],false,'compras_criar_rascunho_ata_importacao_idempotente'),
('public.compras_criar_rascunho_nova_ata_idempotente(uuid, text, jsonb, jsonb, jsonb, jsonb, text)','85f035bdfd3f2921525d6d9b36182f4f','PL',ARRAY['compras']::text[],false,'compras_criar_rascunho_nova_ata_idempotente'),
('public.compras_devolver_pedido(integer, jsonb, text)','21fbbc1fd96aca260aa3b59efadd6664','PL',ARRAY['compras']::text[],false,'compras_devolver_pedido'),
('public.compras_devolver_pedido_idempotente(uuid, integer, jsonb, text)','bc2d8d937561f0361400c2d1253b7c93','PL',ARRAY['compras']::text[],false,'compras_devolver_pedido_idempotente'),
('public.compras_documento_storage_autorizado(text, text, text)','61566cc3453805d09b663087384307e4','BOOL_SQL',ARRAY['compras']::text[],false,'compras_documento_storage_autorizado'),
('public.compras_encerrar_pedido_idempotente(uuid, integer, text)','9a6d4f806a9bd7a0071b0e76c5ee36d3','PL',ARRAY['compras']::text[],false,'compras_encerrar_pedido_idempotente'),
('public.compras_enviar_pedido_aprovacao(integer)','9ff6f2942e64eb8e6dd1759be8afa22c','PL',ARRAY['compras']::text[],false,'compras_enviar_pedido_aprovacao'),
('public.compras_finalizar_exportacao_auditada(uuid, text)','d62ff34cdb61883232e07617a7138ecc','PL',ARRAY['compras']::text[],false,'compras_finalizar_exportacao_auditada'),
('public.compras_finalizar_lista_compra_idempotente(uuid, text, integer, uuid, uuid, text, date, jsonb)','5b5e6e512a2af3052b57b4b5912c16e4','PL',ARRAY['compras']::text[],false,'compras_finalizar_lista_compra_idempotente'),
('public.compras_gerar_ata(uuid, text, integer, date, date, date)','cac607f72ae3adb443537f4b4688599f','PL',ARRAY['compras']::text[],false,'compras_gerar_ata'),
('public.compras_iniciar_exportacao_auditada(text, text, date, date, jsonb, integer, text, uuid)','74a1422c5d4bc6faf37888643007e44b','PL',ARRAY['compras']::text[],false,'compras_iniciar_exportacao_auditada'),
('public.compras_liberar_reserva(uuid, text)','5fd557e1df94fc464c2a6e75e55076ad','PL',ARRAY['compras']::text[],false,'compras_liberar_reserva'),
('public.compras_liberar_reserva_idempotente(uuid, uuid, text)','58cd774e03910632d7f71d07f4478977','PL',ARRAY['compras']::text[],false,'compras_liberar_reserva_idempotente'),
('public.compras_marcar_alerta_lida(uuid)','9316780635bc3091613cd16fc6d2c41b','PL',ARRAY['compras']::text[],false,'compras_marcar_alerta_lida'),
('public.compras_mesa_resumo()','1b7fa58901c33f929ddde60271dd09bb','PL',ARRAY['compras']::text[],false,'compras_mesa_resumo'),
('public.compras_obter_configuracao_municipio()','1edb6840b1a70d100330fd90286e0d0b','PL',ARRAY['compras']::text[],false,'compras_obter_configuracao_municipio'),
('public.compras_obter_jornada(text)','713db2a7dddfbbfe577ee6c4de52bcc6','PL',ARRAY['compras']::text[],false,'compras_obter_jornada'),
('public.compras_obter_jornada_ativa()','7a9ef990c4b353ec0bba4458287ca67f','PL',ARRAY['compras']::text[],false,'compras_obter_jornada_ativa'),
('public.compras_onda3_detalhe_pedido(integer)','5cfb89a50d7310aa724508158d32fe64','PL',ARRAY['compras']::text[],false,'compras_onda3_detalhe_pedido'),
('public.compras_onda3_pagina(text, integer, integer, text, text, boolean)','fad775d76ee2a4561a51a2d370208050','PL',ARRAY['compras']::text[],false,'compras_onda3_pagina'),
('public.compras_onda3_pagina(text, integer, integer, text, text, boolean, integer, boolean, boolean)','8644e532576ebe19b2af839dc7bd677b','PL',ARRAY['compras']::text[],false,'compras_onda3_pagina'),
('public.compras_onda4_atas_pagina(integer, integer, text, text)','76ddf8d46ba1c51d7d1e8c4c3c4291ee','PL',ARRAY['atas','compras']::text[],false,'compras_onda4_atas_pagina'),
('public.compras_onda4_resumo()','57de17c64e2818b95155b0c824368c47','PL',ARRAY['compras']::text[],false,'compras_onda4_resumo'),
('public.compras_onda4_saldos_pagina(integer, integer, text, integer)','98aa633f66dfe114713f94498469295d','PL',ARRAY['atas','compras']::text[],false,'compras_onda4_saldos_pagina'),
('public.compras_pedidos_aprovaveis(integer[])','351e6696bc45082107998335e0b57ee6','PL',ARRAY['compras']::text[],false,'compras_pedidos_aprovaveis'),
('public.compras_previa_aditivo(integer, text, date, date, date, numeric, jsonb, text, text, bigint)','923b300f3b3b6f96d53f6333225f8ef0','PL',ARRAY['compras']::text[],false,'compras_previa_aditivo'),
('public.compras_processar_fila_alertas()','67dc74f4081febc980c57d0c15be58a7','PL',ARRAY['compras']::text[],false,'compras_processar_fila_alertas'),
('public.compras_publicar_ata_importacao(uuid, boolean, jsonb)','3e6bcb59c08bbcbbdb3dce25164856b5','PL',ARRAY['compras']::text[],false,'compras_publicar_ata_importacao'),
('public.compras_publicar_ata_importacao_idempotente(uuid, uuid, boolean, jsonb)','91a81fe4554c7d644d34aec593bdfc51','PL',ARRAY['compras']::text[],false,'compras_publicar_ata_importacao_idempotente'),
('public.compras_recebimento_fila_pagina(integer, integer, text, text)','a28cfb56677040d15c1fcb28e0658dd8','PL',ARRAY['compras']::text[],false,'compras_recebimento_fila_pagina'),
('public.compras_recebimento_pedidos_pagina(integer, integer, text)','34c259444f7feb204232c970e3b255b2','PL',ARRAY['compras']::text[],false,'compras_recebimento_pedidos_pagina'),
('public.compras_recebimento_retaguarda_pagina(text, integer, integer, text, integer, text)','2f2a5d19d96a452edac58ff07d2911c8','PL',ARRAY['compras']::text[],false,'compras_recebimento_retaguarda_pagina'),
('public.compras_registrar_documento(text, text, text, text, text, bigint)','a23838e8e6f94a09e6a7b58c5596c51c','PL',ARRAY['compras']::text[],false,'compras_registrar_documento'),
('public.compras_registrar_documento_importacao(text, text, text, text, bigint)','4365279a9ab4adf35bf14ba90de2f591','PL',ARRAY['compras']::text[],false,'compras_registrar_documento_importacao'),
('public.compras_registrar_entrega_idempotente(uuid, integer, jsonb, text, date, text, text, jsonb)','0a3040adedf8d39505b445d60066ab82','PL',ARRAY['compras']::text[],false,'compras_registrar_entrega_idempotente'),
('public.compras_registrar_ocorrencia(integer, text, text, text, uuid)','878b4175bbcfacd494f602fe76dfd02a','PL',ARRAY['compras']::text[],false,'compras_registrar_ocorrencia'),
('public.compras_resolver_alerta(uuid, text)','8cc0f313e1a385d4231912a6c4fcd28f','PL',ARRAY['compras']::text[],false,'compras_resolver_alerta'),
('public.compras_resolver_ocorrencia(bigint, text)','8bd346b595f7460e16b22f7742312acf','PL',ARRAY['compras']::text[],false,'compras_resolver_ocorrencia'),
('public.compras_responder_devolucao(integer, boolean, text)','f8ca36a78bd08ba1064e149f5e511600','PL',ARRAY['compras']::text[],false,'compras_responder_devolucao'),
('public.compras_responder_devolucao_idempotente(uuid, integer, boolean, text)','65f6f5083cf1a1c15c934884b47b615d','PL',ARRAY['compras']::text[],false,'compras_responder_devolucao_idempotente'),
('public.compras_salvar_aditivo(integer, text, text, date, text, jsonb, text, text, date, date, numeric, bigint, integer)','913651e5eb42b5ec081ad7a96af95b35','PL',ARRAY['compras']::text[],false,'compras_salvar_aditivo'),
('public.compras_salvar_configuracao_municipio(jsonb, boolean)','82144bfa799fc4e4c079ee72031368e9','PL',ARRAY['compras']::text[],false,'compras_salvar_configuracao_municipio'),
('public.compras_salvar_jornada(text, text, text, text, jsonb, jsonb, text, timestamp with time zone, jsonb, jsonb)','30b0cca9a6cec2f72029327f7578c16e','PL',ARRAY['compras']::text[],false,'compras_salvar_jornada'),
('public.compras_salvar_modelo_artefato(uuid, text, text, text, text, jsonb, boolean)','9083d15a2b060a5c36f6d2730a4dee34','PL',ARRAY['compras']::text[],false,'compras_salvar_modelo_artefato'),
('public.compras_salvar_rascunho_ata_importacao_idempotente(uuid, uuid, jsonb, jsonb, jsonb, text)','4a15294fa51ed14e13d7f46de2d2bcf5','PL',ARRAY['compras']::text[],false,'compras_salvar_rascunho_ata_importacao_idempotente'),
('public.compras_solicitar_estorno(integer, jsonb, text)','0b196f72d9d0e5ea7965995221a6ab1e','PL',ARRAY['compras']::text[],false,'compras_solicitar_estorno'),
('public.compras_solicitar_estorno_idempotente(uuid, integer, jsonb, text)','7209d09bd0baf82a7fcf17ab6aab8323','PL',ARRAY['compras']::text[],false,'compras_solicitar_estorno_idempotente'),
('public.compras_substituir_itens_pedido(integer, jsonb)','ca7a9538414f969c7f66fdb81fdd978b','PL',ARRAY['compras']::text[],false,'compras_substituir_itens_pedido'),
('public.compras_substituir_itens_pedido_idempotente(uuid, integer, jsonb)','3a0f281b8ec9bfe0295fedba32139e04','PL',ARRAY['compras']::text[],false,'compras_substituir_itens_pedido_idempotente'),
('public.compras_vincular_documento_importacao(uuid, uuid)','f39653863898eef1d9ec58bf173070b9','PL',ARRAY['compras']::text[],false,'compras_vincular_documento_importacao'),
('public.fleet_can_manage_vehicle_document_path(text)','758aa175db560cb95b5a5fe0361493e9','BOOL_PL',ARRAY['fleet']::text[],false,'fleet_can_manage_vehicle_document_path'),
('public.fleet_can_read_monthly_closures()','5ed19feb5b9752a9ded44c6500803963','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_can_read_monthly_closures'),
('public.fleet_cancel_fueling(uuid, text)','f3193b6a8eb52ba62f004d5b05195174','PL',ARRAY['fleet']::text[],false,'fleet_cancel_fueling'),
('public.fleet_close_month(uuid)','c938075d46b9b5d7bcbe4659cf3392ac','PL',ARRAY['fleet']::text[],false,'fleet_close_month'),
('public.fleet_confirm_monthly_closure_station(uuid, uuid, text, boolean)','09e22069d500309f131c185957435d33','PL',ARRAY['fleet']::text[],false,'fleet_confirm_monthly_closure_station'),
('public.fleet_create_vehicle_driver_authorization(uuid, uuid, date, date, text)','60b1bf1b8f299e21b1e99e6b3b14ef39','PL',ARRAY['fleet']::text[],false,'fleet_create_vehicle_driver_authorization'),
('public.fleet_current_municipio_id()','3912eaf5b7de71da0822c8925c340559','SCALAR_SQL',ARRAY['fleet']::text[],false,'fleet_current_municipio_id'),
('public.fleet_current_usuario_id()','29316bfaa8c241b0e47c87793a75e340','SCALAR_SQL',ARRAY['fleet']::text[],false,'fleet_current_usuario_id'),
('public.fleet_dashboard_access()','ecdeb18f3d68d0771b97d652d78fc1ed','PL',ARRAY['fleet']::text[],false,'fleet_dashboard_access'),
('public.fleet_dashboard_detail(date, date, text, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, integer, integer)','7de315c9f0b7306ec6062fd6b3b6a385','PL',ARRAY['fleet']::text[],false,'fleet_dashboard_detail'),
('public.fleet_dashboard_overview(date, date, uuid, uuid, uuid, uuid, uuid, uuid, text, text, integer)','94419ad88f07184697e07a85ea373bad','PL',ARRAY['fleet']::text[],false,'fleet_dashboard_overview'),
('public.fleet_decide_fueling_adjustment(uuid, text, text)','2811606210820717927995c64643c149','PL',ARRAY['fleet']::text[],false,'fleet_decide_fueling_adjustment'),
('public.fleet_driver_summary()','6e71d32ac1dc4f267152a64763c40183','PL',ARRAY['fleet']::text[],false,'fleet_driver_summary'),
('public.fleet_end_vehicle_driver_authorization(uuid, date, text)','0bcfd5b20d47eabf594549b93f7db201','PL',ARRAY['fleet']::text[],false,'fleet_end_vehicle_driver_authorization'),
('public.fleet_fuel_report(date, date, uuid, uuid, uuid, uuid, uuid, uuid, text, text, integer)','dbdc92bbc4ed01625356e057b0a7660e','PL',ARRAY['fleet']::text[],false,'fleet_fuel_report'),
('public.fleet_get_driver(uuid)','b55bbf327661b104b2cd9c55383a2b59','PL',ARRAY['fleet']::text[],false,'fleet_get_driver'),
('public.fleet_has_role(fleet_user_role)','9ffede1497fae152ba65ac6e12f308b7','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_has_role'),
('public.fleet_is_closure_manager()','3c188222132148ef2696e9f8ca6781f3','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_is_closure_manager'),
('public.fleet_is_manager()','ccdf583cca432d7ee37f772a053bba38','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_is_manager'),
('public.fleet_is_mayor_or_manager()','9633f4dcb223bd4fdbf78a05f26cd308','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_is_mayor_or_manager'),
('public.fleet_is_station_member(uuid, uuid)','d00caa8e1cbc8d743d24936702105185','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_is_station_member'),
('public.fleet_is_station_representative(uuid)','401a7ed13d135137426c201d5431dbe2','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_is_station_representative'),
('public.fleet_is_supplier_user()','a3018bd2753cbf30638dc34d146f059a','BOOL_SQL',ARRAY['fleet']::text[],false,'fleet_is_supplier_user'),
('public.fleet_manager_vehicle_driver_options(uuid, timestamp with time zone, boolean)','a2414e931b104b6d518ce7faa52ffa63','PL',ARRAY['fleet']::text[],false,'fleet_manager_vehicle_driver_options'),
('public.fleet_monthly_closure_municipal_summary(smallint, smallint)','5ee681d9d9e2f0ffc6f323f3ba75247e','PL',ARRAY['fleet']::text[],false,'fleet_monthly_closure_municipal_summary'),
('public.fleet_prepare_monthly_closure(smallint, smallint, text)','d4797ca41721f155a1250e42b77496a2','PL',ARRAY['fleet']::text[],false,'fleet_prepare_monthly_closure'),
('public.fleet_public_municipio_id()','5e7751b93b6461283a0d7b28740ce611','SCALAR_SQL',ARRAY['fleet']::text[],false,'fleet_public_municipio_id'),
('public.fleet_record_monthly_closure_discrepancy(uuid, uuid, uuid, text, text, text, numeric, timestamp with time zone)','18d05290580c0b2cf4eea1035e0b382f','PL',ARRAY['fleet']::text[],false,'fleet_record_monthly_closure_discrepancy'),
('public.fleet_refresh_monthly_closure(uuid)','d8a2771fe8cff38d0385b3c43cee7e22','PL',ARRAY['fleet']::text[],false,'fleet_refresh_monthly_closure'),
('public.fleet_register_fueling_document(uuid, text, text, text, bigint, text, text, uuid)','b0d795223c837fdf2c18eb0d870e11e7','PL',ARRAY['fleet']::text[],false,'fleet_register_fueling_document'),
('public.fleet_register_monthly_closure_document(uuid, uuid, text, text, text, text, date, text, numeric, text, text, text, bigint, text, uuid)','4b8c05476f740297583d2eb25591aad9','PL',ARRAY['fleet']::text[],false,'fleet_register_monthly_closure_document'),
('public.fleet_register_station_document(uuid, text, text, text, bigint, text, text)','fce483b88c7d8a71f950100616e1e0fe','PL',ARRAY['fleet']::text[],false,'fleet_register_station_document'),
('public.fleet_reopen_monthly_closure(uuid, text)','27cf239fa98ab99e07f94179eb5d4623','PL',ARRAY['fleet']::text[],false,'fleet_reopen_monthly_closure'),
('public.fleet_request_fueling_adjustment(uuid, text, jsonb)','fdc4bc6c27e7ab6fdcfaa9309d1dedf4','PL',ARRAY['fleet']::text[],false,'fleet_request_fueling_adjustment'),
('public.fleet_request_monthly_closure(uuid, uuid, boolean)','dfc164f79a6c30bf27c432fe0d2a98e2','PL',ARRAY['fleet']::text[],false,'fleet_request_monthly_closure'),
('public.fleet_resolve_fueling_alert(uuid, text)','c27b753bcfb1c9b9eb0da4c079d8df52','PL',ARRAY['fleet']::text[],false,'fleet_resolve_fueling_alert'),
('public.fleet_resolve_monthly_closure_discrepancy(uuid, text, text)','b37ccc4072870058c51514c09e69bbc4','PL',ARRAY['fleet']::text[],false,'fleet_resolve_monthly_closure_discrepancy'),
('public.fleet_review_fueling(uuid, text, text, text)','4af863327c0331a3a5cb386765953bf4','PL',ARRAY['fleet']::text[],false,'fleet_review_fueling'),
('public.fleet_review_fueling_document(uuid, text, text)','03e357ed60c029ca2da77ae78e4d89d0','PL',ARRAY['fleet']::text[],false,'fleet_review_fueling_document'),
('public.fleet_review_monthly_closure_document(uuid, fleet_document_status, text)','fa49718b848f0619b585efd2e3b8dcf9','PL',ARRAY['fleet']::text[],false,'fleet_review_monthly_closure_document'),
('public.fleet_review_monthly_closure_fueling(uuid, uuid, text)','3bf54c266508228a11e78186f3aab99e','PL',ARRAY['fleet']::text[],false,'fleet_review_monthly_closure_fueling'),
('public.fleet_review_station_access_request(uuid, text, uuid, fleet_station_member_role, text)','79cb078076b2fffd603106f64c31e2b3','PL',ARRAY['fleet']::text[],false,'fleet_review_station_access_request'),
('public.fleet_save_driver(uuid, text, text, text, text, text, text, date, uuid, boolean, text)','96c9a94169fa89bd6adc0b852850f75b','PL',ARRAY['fleet']::text[],false,'fleet_save_driver'),
('public.fleet_search_drivers(text, text, text, integer, integer)','bdb41e08d1ce606b986ea7486698cfac','PL',ARRAY['fleet']::text[],false,'fleet_search_drivers'),
('public.fleet_send_monthly_closure_message(uuid, uuid, uuid, text, text)','cde4870d54a7fa977ddd83d68aac38a8','PL',ARRAY['fleet']::text[],false,'fleet_send_monthly_closure_message'),
('public.fleet_start_monthly_closure_station_review(uuid, uuid, text)','c2c17b89e3ece4f05aeff37e9f1adb52','PL',ARRAY['fleet']::text[],false,'fleet_start_monthly_closure_station_review'),
('public.fleet_station_member_directory(uuid)','3bf156cef7e950325fbbfb5ab04d94ac','PL',ARRAY['fleet']::text[],false,'fleet_station_member_directory'),
('public.fleet_station_user_candidates()','507381d83045447ae143d643c5cba4c0','SET_SQL',ARRAY['fleet']::text[],false,'fleet_station_user_candidates'),
('public.fleet_submit_fueling(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid, timestamp with time zone, numeric, numeric, numeric, text, text, text, text)','5f7632560fe33aab02bdb9ebb2b51164','PL',ARRAY['fleet']::text[],false,'fleet_submit_fueling'),
('public.fleet_submit_fueling_supplier_v2(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid, timestamp with time zone, numeric, numeric, numeric, text, text, text, text)','2cecba07c5e08c15089f5afff70d1e53','PL',ARRAY['fleet']::text[],false,'fleet_submit_fueling_supplier_v2'),
('public.fleet_submit_station_access_request(text, text, text, text, text, text)','ccc630afb53e6e5f2ac7da73857270b9','PL',ARRAY['fleet']::text[],false,'fleet_submit_station_access_request'),
('public.fleet_supplier_access_context()','dfaaaa74ebe57dd865f6dd4a397d3686','SCALAR_SQL',ARRAY['fleet']::text[],false,'fleet_supplier_access_context'),
('public.fleet_supplier_authorization_options(uuid, uuid, timestamp with time zone)','0b18f665dcd7a91b10fc1ea58e850b2c','PL',ARRAY['fleet']::text[],false,'fleet_supplier_authorization_options'),
('public.fleet_supplier_complete_first_access()','fc5c8df36fcba9a84bec51a9a6edc1e3','PL',ARRAY['fleet']::text[],false,'fleet_supplier_complete_first_access'),
('public.fleet_supplier_dashboard_summary(uuid)','e948bf051cbf178f08e0e4658670a5f7','PL',ARRAY['fleet']::text[],false,'fleet_supplier_dashboard_summary'),
('public.fleet_supplier_driver_options(uuid, uuid, timestamp with time zone)','4dd1a37ed4802404acbb974399fe8a26','PL',ARRAY['fleet']::text[],false,'fleet_supplier_driver_options'),
('public.fleet_supplier_first_access_status()','23d86f32c8b2a92640e6c2775d016f51','SET_SQL',ARRAY['fleet']::text[],false,'fleet_supplier_first_access_status'),
('public.fleet_supplier_fuel_options(uuid, uuid, timestamp with time zone)','853f96a18b147989805edc02846af1ef','PL',ARRAY['fleet']::text[],false,'fleet_supplier_fuel_options'),
('public.fleet_supplier_fueling_page(uuid, integer, integer)','73e299756548e9004d3c2803ffaf9a55','PL',ARRAY['fleet']::text[],false,'fleet_supplier_fueling_page'),
('public.fleet_supplier_fueling_summary(uuid)','6e9d21ec344c4bd0f9fe229b9f3cf779','PL',ARRAY['fleet']::text[],false,'fleet_supplier_fueling_summary'),
('public.fleet_supplier_monthly_closure(uuid, smallint, smallint)','a76a1e58ab766b90332bd9831bafc23d','PL',ARRAY['fleet']::text[],false,'fleet_supplier_monthly_closure'),
('public.fleet_supplier_vehicle_options_v2(uuid)','fd2c6bbbbc4f25809f69b7e80b9a2a9c','PL',ARRAY['fleet']::text[],false,'fleet_supplier_vehicle_options_v2'),
('public.fleet_supplier_vehicle_unit_at(uuid, uuid, timestamp with time zone)','1b5205fbbbc96800bdb5ad1053d87e48','PL',ARRAY['fleet']::text[],false,'fleet_supplier_vehicle_unit_at'),
('public.fleet_update_vehicle(uuid, jsonb, text)','a7d08b27db54760147f7468340a125c1','PL',ARRAY['fleet']::text[],false,'fleet_update_vehicle'),
('public.inteligencia_importar_registros(uuid, jsonb)','9e611bdcc6fd8b7479861d66d74e644d','PL',ARRAY[]::text[],false,'inteligencia_importar_registros'),
('public.inteligencia_registrar_importacao(text, text, text, text, text, bigint, text, date, date, text)','d2ccbfd42c4f735f0b4662ab43668d1b','PL',ARRAY[]::text[],false,'inteligencia_registrar_importacao'),
('public.inteligencia_usuario_pode_modulo(uuid)','6072f25c18a10ee50b54825cc531db32','BOOL_PL',ARRAY[]::text[],false,'inteligencia_usuario_pode_modulo'),
('public.saude_obrigacoes_contexto()','1c65ecd318b2712ae8db81ec06bac0af','SET_SQL',ARRAY[]::text[],false,'saude_obrigacoes_contexto'),
('public.saude_questionarios_contexto()','6ff4413597bd16d0f34afac8a5930909','SET_SQL',ARRAY[]::text[],false,'saude_questionarios_contexto'),
('public.saude_questionarios_tem_acesso(uuid)','14ecd3da3cee518b1682f90a83ec0254','BOOL_SQL',ARRAY[]::text[],false,'saude_questionarios_tem_acesso'),
('public.census_assign_acs_to_lot(uuid, uuid)','fd9d0a562b63a055bbf09234ef28f38d','SCALAR_SQL',ARRAY['census']::text[],true,'census_assign_acs_to_lot'),
('public.census_assign_professional_to_lot(uuid, uuid)','4ee6cf298b99cea2f05e198a21696ebc','PL',ARRAY['census']::text[],true,'census_assign_professional_to_lot'),
('public.census_attach_task_subject(uuid, uuid, uuid)','ea869fcd7955fd7a3e428530c53065b8','PL',ARRAY['census']::text[],true,'census_attach_task_subject'),
('public.census_can_manage_lot_acs()','368cb810e303d069cc57d9b75dfb04a4','BOOL_SQL',ARRAY['census']::text[],true,'census_can_manage_lot_acs'),
('public.census_current_professional_id()','fc6b6147bfeeb597cd167121acd951c7','SCALAR_SQL',ARRAY['census']::text[],true,'census_current_professional_id'),
('public.census_get_lot_acs(uuid)','665fcff219f55d3ce51ed8d5093737cc','PL',ARRAY['census']::text[],true,'census_get_lot_acs'),
('public.census_lot_registration_overview(uuid, date, date)','5c1f22908c0162704d6e1d8aedd93904','PL',ARRAY['census']::text[],true,'census_lot_registration_overview'),
('public.census_manager_lot_assignments()','697b8d4c05dc860b76aa8ca10c91deed','SET_SQL',ARRAY['census']::text[],true,'census_manager_lot_assignments'),
('public.census_manager_monitoring_context()','aaaf4d7a88c93d7e8229460820d2c3c6','SET_SQL',ARRAY['census']::text[],true,'census_manager_monitoring_context'),
('public.census_map_discard_draft(uuid)','9eb8248151f57601136eb117f7a60fb4','PL',ARRAY['census']::text[],true,'census_map_discard_draft'),
('public.census_map_publish_draft(uuid)','1b012361191ea6394d1696ad7b468213','PL',ARRAY['census']::text[],true,'census_map_publish_draft'),
('public.census_map_save_draft_lot_zone_assignment(uuid, uuid[], uuid, text, text)','8fff435af086271094989f6cd67840a4','PL',ARRAY['census']::text[],true,'census_map_save_draft_lot_zone_assignment'),
('public.census_professional_has_microarea(uuid, uuid)','6dbd89bb656f480ae39a3cdbbe427be0','BOOL_SQL',ARRAY['census']::text[],true,'census_professional_has_microarea'),
('public.census_restore_lot_to_indicators(uuid)','c84993be106acac8fce79fa80f09cd0d','PL',ARRAY['census']::text[],true,'census_restore_lot_to_indicators'),
('public.census_set_lot_indicator_exclusion(uuid, text)','b4d352813bcb4a6f8fa7e153b9930cb6','PL',ARRAY['census']::text[],true,'census_set_lot_indicator_exclusion'),
('public.census_transfer_family_member(uuid, uuid, text, boolean, date, uuid)','6fe2639ccfb0916c70d3ca00e29c4b46','PL',ARRAY['census']::text[],true,'census_transfer_family_member'),
('public.census_user_can_access_household(uuid)','cf029fb655f046cbbe62a8915878dabc','BOOL_SQL',ARRAY['census']::text[],true,'census_user_can_access_household'),
('public.census_user_can_access_import(uuid)','5cb15355d5e9b8305b0312fbdc4ee56b','BOOL_SQL',ARRAY['census']::text[],true,'census_user_can_access_import'),
('public.census_user_can_access_lot(uuid)','3181068dd6eafdaf11f9934cb5a359c2','BOOL_SQL',ARRAY['census']::text[],true,'census_user_can_access_lot')
-- manifest-end
 ) AS x(signature,body_md5,mode,modules,legacy_acs,name)
 LOOP
  v_id:=to_regprocedure(g.signature);
  IF v_id IS NULL THEN
   -- Não há superfície exposta quando função não existe neste schema.
   RAISE NOTICE 'Contrato legado ausente: %',g.signature; CONTINUE;
  END IF;
  SELECT p.prosrc,p.prosecdef,l.lanname INTO STRICT f FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang WHERE p.oid=v_id;
  IF NOT f.prosecdef OR md5(f.prosrc)<>g.body_md5 OR
    (g.mode IN ('PL','BOOL_PL') AND f.lanname<>'plpgsql') OR
    (g.mode NOT IN ('PL','BOOL_PL') AND f.lanname<>'sql')
  THEN RAISE EXCEPTION 'Contrato de RPC alterado; revise sem sobrescrever: %',g.signature USING ERRCODE='55000'; END IF;
  v_body:=f.prosrc;
  v_gate:=format('app_private.governance_rpc_gate(%L::text[],%L::boolean)',g.modules,g.legacy_acs);
  IF g.mode='PL' THEN
   -- Inicialização antes de quaisquer declarações anteriores (inclusive as
   -- que consultam dados). Não remove validações da implementação preexistente.
   v_decl:=format(' governance_managed_gate_20261224 boolean := app_private.governance_assert_rpc_gate(%L::text[],%L::boolean);',g.modules,g.legacy_acs);
   IF g.name IN ('bib_liberar_proxima_reserva_automatica','bib_notificar_equipe_reserva','bib_processar_fila_livro_automatica') THEN
    v_decl:=v_decl||' governance_tenant_gate_20261224 boolean := app_private.governance_assert_bib_tenant(p_municipio_id);';
   END IF;
   IF v_body~*'^\s*declare\M' THEN
     v_new:=regexp_replace(v_body,'(?i)^\s*declare\M','DECLARE'||E'\n'||v_decl||E'\n');
   ELSIF v_body~*'^\s*begin\M' THEN
     v_new:='DECLARE'||E'\n'||v_decl||E'\n'||v_body;
   ELSE RAISE EXCEPTION 'Declaração não reconhecida: %',g.signature; END IF;
  ELSIF g.mode='BOOL_PL' THEN
   -- Helper de política deve devolver falso, não erro, quando sem módulo.
   v_new:=regexp_replace(v_body,'(?i)\mBEGIN\M','BEGIN IF NOT '||v_gate||' THEN RETURN FALSE; END IF; ');
   IF v_new=v_body THEN RAISE EXCEPTION 'Corpo de helper não reconhecido: %',g.signature;END IF;
  ELSE
   v_body:=regexp_replace(trim(v_body),'[;\s]+$','');
   IF g.mode='BOOL_SQL' THEN
    v_new:='SELECT CASE WHEN '||v_gate||' THEN ('||v_body||') ELSE FALSE END';
   ELSIF g.mode='SET_SQL' THEN
    v_new:='SELECT * FROM ('||v_body||') AS scoped_legacy_result WHERE '||v_gate;
   ELSIF g.name='fleet_current_municipio_id' THEN
    -- Somente a identidade governada perde o fallback histórico para o
    -- primeiro município. Fornecedor legado mantém o contrato anterior.
    v_new:='SELECT CASE WHEN app_private.governance_is_managed_identity() THEN CASE WHEN '||v_gate||
      ' THEN app_private.current_municipio_id() ELSE NULL END ELSE ('||v_body||') END';
   ELSIF g.name='fleet_current_usuario_id' THEN
    v_new:='SELECT CASE WHEN app_private.governance_is_managed_identity() THEN CASE WHEN '||v_gate||
      ' THEN app_private.current_user_id() ELSE NULL END ELSE ('||v_body||') END';
   ELSE
    v_new:='SELECT CASE WHEN '||v_gate||' THEN ('||v_body||') ELSE NULL END';
   END IF;
  END IF;
  v_def:=pg_get_functiondef(v_id);
  -- pg_get_functiondef gera o corpo entre delimitadores $function$;
  -- valida o segmento exato antes de alterar, e não faz substituição cega.
  v_tag:='$function$'||f.prosrc||'$function$';
  IF position(v_tag IN v_def)=0 THEN RAISE EXCEPTION 'Delimitador inesperado: %',g.signature; END IF;
  EXECUTE replace(v_def,v_tag,'$function$'||E'\n'||v_new||E'\n'||'$function$');
 END LOOP;
END $install$;
-- Rotinas globais de manutenção são chamadas por agendador/serviço, jamais
-- por uma sessão de aplicativo. Não há chamadas no frontend publicado.
DO $maintenance$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['public.bib_reservas_rotina_diaria()','public.compras_processar_fila_alertas()'] LOOP
  IF to_regprocedure(f) IS NOT NULL THEN
   EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,anon,authenticated',f);
  END IF;
 END LOOP;
END $maintenance$;

-- Gestor de Saúde administrativo pode gerir organização; atuar como
-- profissional não decorre de cargo global, nem de outro vínculo.
CREATE OR REPLACE FUNCTION app_private.health_service_operator(p_m uuid,p_service uuid,p_rev integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE ancestry(origin,id) AS (
  SELECT o.id,o.id FROM public.municipal_org_units o WHERE o.is_active
  UNION
  SELECT a.origin,p.id FROM ancestry a JOIN public.municipal_org_units c ON c.id=a.id
  JOIN public.municipal_org_units p ON p.id=c.parent_id AND p.is_active
 )
 SELECT app_private.health_catalog_scope(p_m) AND EXISTS(
 SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id
 JOIN public.health_professional_assignments a ON a.municipality_id=c.municipality_id AND a.team_id=r.team_id AND a.role_id=r.recipient_role
 JOIN public.health_teams t ON t.id=a.team_id AND t.municipality_id=a.municipality_id
 JOIN public.health_establishments es ON es.id=t.establishment_id AND es.municipality_id=t.municipality_id
 JOIN public.municipal_roles mr ON mr.id=a.role_id
 WHERE c.municipality_id=p_m AND c.id=p_service AND r.revision=p_rev AND a.active AND t.active AND es.active AND mr.is_active
 AND a.establishment_id=t.establishment_id AND a.valid_from<=app_private.health_catalog_today(p_m)
 AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(p_m))
 AND app_private.health_professional_self(p_m,a.professional_id)
 AND (NOT app_private.governance_is_managed_identity() OR EXISTS(
   SELECT 1 FROM public.municipal_user_assignments ma
   JOIN public.municipal_assignment_modules mm ON mm.assignment_id=ma.id AND mm.module_id IN ('census','medical-visits')
   JOIN public.municipal_roles roles ON roles.id=ma.role_id AND roles.is_active
   JOIN public.municipal_org_units ou ON ou.id=ma.org_unit_id AND ou.is_active
   WHERE ma.user_id=app_private.current_user_id() AND ma.role_id=a.role_id AND ma.active
   AND current_date BETWEEN ma.valid_from AND coalesce(ma.valid_until,current_date)
   AND public.municipal_role_module_compatible(ma.role_id,mm.module_id)
   AND EXISTS(SELECT 1 FROM ancestry ax WHERE ax.origin=coalesce(t.org_unit_id,es.org_unit_id,'ssvs') AND ax.id=ma.org_unit_id)
  )))
$$;
REVOKE ALL ON FUNCTION app_private.health_service_operator(uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
-- Escrita institucional compartilhada não é efeito colateral de login.
DO $shared$
DECLARE t text; pred text:='(NOT app_private.governance_is_managed_identity() OR public.municipal_governance_is_admin())';
BEGIN
 FOREACH t IN ARRAY ARRAY['orgaos','gestores_orgaos','gestores_unidades'] LOOP
  IF to_regclass(format('public.%I',t)) IS NULL THEN CONTINUE;END IF;
  EXECUTE format('CREATE POLICY governance_shared_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)',t,pred);
  EXECUTE format('CREATE POLICY governance_shared_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',t,pred,pred);
  EXECUTE format('CREATE POLICY governance_shared_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (%s)',t,pred);
 END LOOP;
END $shared$;
COMMIT;
