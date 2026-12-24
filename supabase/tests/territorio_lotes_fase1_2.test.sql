-- Reproduzir no schema completo em homologação, não em produção.
-- Testes de catálogo; os cenários comportamentais estão em test-lotes.mjs.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_catalog;
SELECT plan(19);
SELECT ok((SELECT attnotnull FROM pg_attribute
  WHERE attrelid='public.municipal_lots'::regclass AND attname='municipio_id'), 'tenant obrigatório');
SELECT ok(EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.municipal_lots'::regclass
  AND contype='f' AND confrelid='public.municipios'::regclass), 'FK município canônico');
SELECT ok(EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.municipal_lots'::regclass
  AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (municipio_id, id)'), 'chave composta do lote');
SELECT ok(EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='municipal_lots_registry_code_uidx'
  AND indexdef ILIKE '%municipio_id%lower%registry_code%'), 'inscrição cadastral por município');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.municipal_lots'::regclass), 'RLS cadastro');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.municipal_lot_history'::regclass), 'RLS histórico');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='territorio_previa.lote_origens'::regclass), 'RLS origens');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='territorio_previa.importacoes_legado_municipios'::regclass), 'RLS atribuição legado');
SELECT ok(NOT has_table_privilege('anon','territorio_previa.lote_origens','SELECT,INSERT,UPDATE,DELETE'), 'anon bloqueado');
SELECT ok(NOT has_table_privilege('authenticated','territorio_previa.lote_origens','SELECT,INSERT,UPDATE,DELETE'), 'authenticated bloqueado');
SELECT ok(NOT has_table_privilege('service_role','territorio_previa.lote_origens','SELECT,INSERT,UPDATE,DELETE'), 'service_role bloqueado');
SELECT ok(NOT has_function_privilege('anon','territorio_previa.registrar_lote_revisado(uuid,text,text,integer,text,text,uuid,integer)','EXECUTE'), 'RPC privada anon bloqueado');
SELECT ok(NOT has_function_privilege('authenticated','territorio_previa.registrar_lote_revisado(uuid,text,text,integer,text,text,uuid,integer)','EXECUTE'), 'RPC privada authenticated bloqueado');
SELECT ok(NOT has_function_privilege('service_role','territorio_previa.registrar_lote_revisado(uuid,text,text,integer,text,text,uuid,integer)','EXECUTE'), 'RPC privada service_role bloqueado');
SELECT ok(EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='territorio_previa.lote_origens'::regclass
  AND contype='f' AND confrelid='public.municipal_lots'::regclass AND cardinality(conkey)=2), 'origem exige identidade no mesmo tenant');
SELECT ok(EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='territorio_previa.lote_origens'::regclass
  AND contype='f' AND confrelid='territorio_previa.contornos'::regclass AND cardinality(conkey)=4), 'origem exige contorno versionado');
SELECT ok(EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='territorio_previa.lote_origens'::regclass
  AND tgname='lote_origens_preservar' AND NOT tgisinternal AND tgenabled<>'D'), 'trigger de histórico ativo');
SELECT ok(EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='territorio_previa.contornos'::regclass
  AND tgname='contornos_preservar_origem_lote' AND NOT tgisinternal AND tgenabled<>'D'), 'contorno de origem protegido');
SELECT ok(EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='territorio_previa.importacoes'::regclass
  AND tgname='importacoes_preservar_origem_lote' AND NOT tgisinternal AND tgenabled<>'D'), 'metadata de origem protegida');
SELECT * FROM finish();
ROLLBACK;
