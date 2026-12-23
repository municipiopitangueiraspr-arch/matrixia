-- Executar exclusivamente em instância de homologação após a migration.
-- Nenhum dado operacional é modificado. A sessão de teste é revertida.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_catalog;

SELECT plan(17);

SELECT ok(EXISTS (
  SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
  WHERE e.extname='postgis' AND n.nspname='extensions'
), 'PostGIS está no esquema esperado');

SELECT ok((SELECT relrowsecurity FROM pg_class
  WHERE oid='territorio_previa.importacoes'::regclass), 'RLS de importações');
SELECT ok((SELECT relrowsecurity FROM pg_class
  WHERE oid='territorio_previa.contornos'::regclass), 'RLS de contornos');

SELECT ok(NOT has_schema_privilege('anon','territorio_previa','USAGE'), 'anon não acessa schema');
SELECT ok(NOT has_schema_privilege('authenticated','territorio_previa','USAGE'), 'authenticated não acessa schema');
SELECT ok(NOT has_schema_privilege('service_role','territorio_previa','USAGE'), 'service_role não acessa schema privado diretamente');
SELECT ok(NOT has_table_privilege('anon','territorio_previa.contornos','SELECT,INSERT,UPDATE,DELETE'), 'anon sem leitura/escrita');
SELECT ok(NOT has_table_privilege('authenticated','territorio_previa.contornos','SELECT,INSERT,UPDATE,DELETE'), 'authenticated sem leitura/escrita');
SELECT ok(NOT has_table_privilege('service_role','territorio_previa.contornos','SELECT,INSERT,UPDATE,DELETE'), 'service_role sem leitura/escrita');
SELECT ok(NOT has_table_privilege('authenticated','territorio_previa.validacao_contornos','SELECT'), 'view não exposta');

SELECT ok(COALESCE((SELECT reloptions @> ARRAY['security_invoker=true'] FROM pg_class
  WHERE oid='territorio_previa.validacao_contornos'::regclass), false), 'view não contorna RLS');
SELECT ok(EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='territorio_previa'
  AND indexname='territorio_previa_contornos_gist' AND indexdef ILIKE '%USING gist%'), 'índice espacial existente');

SELECT is(extensions.ST_SRID(extensions.ST_GeomFromText(
  'POLYGON((0 0,10 0,10 10,0 10,0 0))',0)),0,'SRID bruto 0');
SELECT ok(extensions.ST_IsValid(extensions.ST_GeomFromText(
  'POLYGON((0 0,10 0,10 10,0 10,0 0))',0)), 'polígono simples válido');
SELECT ok(NOT extensions.ST_IsValid(extensions.ST_GeomFromText(
  'POLYGON((0 0,10 10,0 10,10 0,0 0))',0)), 'auto-interseção detectada');
SELECT ok(EXISTS(SELECT 1 FROM extensions.spatial_ref_sys WHERE srid=31982),
  'hipótese EPSG:31982 presente no catálogo PostGIS');
SELECT is(extensions.ST_SRID(extensions.ST_Transform(
  extensions.ST_SetSRID(extensions.ST_MakePoint(500000,7500000),31982),4326)),4326,
  'transformação de cópia sintética retorna 4326');

SELECT * FROM finish();
ROLLBACK;
