-- Fase 1.1: prepara uma área privada de validação geoespacial.
-- Revisão da migration experimental fornecida no pacote Matrixia-Fase-1.1.zip.
-- Não importa, publica ou modifica a cartografia operacional.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

-- Não mover uma extensão instalada em outro schema: isso exigiria outra decisão
-- arquitetural e poderia quebrar consumidores. Falhar sem mudanças parciais.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'postgis' AND n.nspname = 'extensions'
  ) THEN
    RAISE EXCEPTION 'PostGIS deve estar no schema extensions; revise antes de aplicar.';
  END IF;
END
$$;

-- O UUID canônico de tenant é public.municipios.id. A identidade municipal de
-- Saúde em public.municipalities referencia essa tabela via tenant_municipio_id.
-- A área privada não usa identificadores do mapa legado como identidade cadastral.
CREATE SCHEMA territorio_previa;
REVOKE ALL ON SCHEMA territorio_previa FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE territorio_previa.importacoes (
  municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
  arquivo_sha256 text NOT NULL CHECK (arquivo_sha256 ~ '^[0-9a-f]{64}$'),
  parser_versao text NOT NULL CHECK (length(btrim(parser_versao)) BETWEEN 1 AND 80),
  arquivo_nome text NOT NULL CHECK (length(btrim(arquivo_nome)) BETWEEN 1 AND 512),
  arquivo_tamanho bigint NOT NULL CHECK (arquivo_tamanho > 0),
  -- Hipótese para comparação; ausente se desconhecida. Nunca confirmação de datum.
  srid_candidato integer REFERENCES extensions.spatial_ref_sys(srid),
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (municipio_id, arquivo_sha256, parser_versao),
  CHECK (srid_candidato IS NULL OR srid_candidato > 0)
);

CREATE TABLE territorio_previa.contornos (
  municipio_id uuid NOT NULL,
  arquivo_sha256 text NOT NULL,
  parser_versao text NOT NULL,
  -- Índice sequencial do modelspace; handle DXF apenas informação de origem.
  entidade_indice integer NOT NULL CHECK (entidade_indice >= 0),
  camada text NOT NULL CHECK (camada IN ('Lotes_Urbanos', 'Edificacoes')),
  handle text,
  pontos_brutos jsonb NOT NULL CHECK (jsonb_typeof(pontos_brutos) = 'array'),
  atributos_brutos jsonb NOT NULL CHECK (jsonb_typeof(atributos_brutos) = 'object'),
  status_extracao text NOT NULL CHECK (status_extracao IN ('extraido', 'revisao')),
  motivo_revisao text,
  -- SRID 0 preserva a referência indeterminada. Um polígono inválido pode entrar
  -- na área privada, mas nunca equivale a um imóvel publicado.
  original extensions.geometry(Polygon, 0),
  PRIMARY KEY (municipio_id, arquivo_sha256, parser_versao, entidade_indice),
  FOREIGN KEY (municipio_id, arquivo_sha256, parser_versao)
    REFERENCES territorio_previa.importacoes(municipio_id, arquivo_sha256, parser_versao)
    ON DELETE RESTRICT,
  CHECK (
    (status_extracao = 'extraido' AND original IS NOT NULL
      AND NOT extensions.ST_IsEmpty(original) AND extensions.ST_SRID(original) = 0
      AND handle IS NOT NULL AND length(btrim(handle)) > 0 AND motivo_revisao IS NULL)
    OR
    (status_extracao = 'revisao' AND original IS NULL
      AND motivo_revisao IS NOT NULL AND length(btrim(motivo_revisao)) > 0)
  )
);

CREATE INDEX territorio_previa_contornos_gist ON territorio_previa.contornos
  USING gist (original) WHERE original IS NOT NULL;
CREATE INDEX territorio_previa_contornos_camada ON territorio_previa.contornos
  (municipio_id, arquivo_sha256, parser_versao, camada);
CREATE UNIQUE INDEX territorio_previa_contornos_handle_extraido ON territorio_previa.contornos
  (municipio_id, arquivo_sha256, parser_versao, upper(handle))
  WHERE status_extracao = 'extraido';

-- Sem policies/grants para clientes. A revisão é exclusivamente administrativa,
-- via processo/role permitido em ambiente isolado. Não criar APIs nesta fase.
ALTER TABLE territorio_previa.importacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE territorio_previa.contornos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA territorio_previa FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA territorio_previa
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA territorio_previa
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Projeção interna, não exposta; validade calculada pelo PostGIS na referência
-- original, não pelo frontend nem pelos rótulos da cartografia.
CREATE VIEW territorio_previa.validacao_contornos
WITH (security_invoker = true) AS
SELECT c.municipio_id, c.arquivo_sha256, c.parser_versao, c.entidade_indice,
       c.camada, c.handle, c.status_extracao, c.motivo_revisao,
       CASE WHEN c.original IS NOT NULL THEN extensions.ST_IsValid(c.original) END AS geometria_valida,
       CASE WHEN c.original IS NOT NULL THEN extensions.ST_IsValidReason(c.original) END AS motivo_validade,
       CASE WHEN c.original IS NOT NULL THEN extensions.ST_NPoints(c.original) END AS total_pontos
FROM territorio_previa.contornos c;
REVOKE ALL ON territorio_previa.validacao_contornos FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
