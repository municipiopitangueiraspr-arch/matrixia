#!/usr/bin/env bash
# Runs only in a new, disposable, network-isolated Docker container.
# No linked Supabase CLI, remote DB URL, secrets, dumps or real records.
set -euo pipefail
ROOT="$(cd "${1:-.}" && pwd)"
MIG="$ROOT/supabase/migrations/20261224010533_20261223204621_territorio_postgis.sql"
TAP="$ROOT/supabase/tests/territorio_postgis_fase1.test.sql"
[[ -f "$MIG" && -f "$TAP" ]] || { echo "Fase 1.1 ausente no checkout. Use o repositório da MatrixIA como argumento." >&2; exit 2; }
command -v docker >/dev/null || { echo "Docker não disponível. Execute em ambiente isolado com Docker." >&2; exit 2; }
docker info >/dev/null
IMAGE="supabase/postgres:17.6.1.063"
NAME="matrixia-fase11-local-$(date +%s)-$$"
# Random credentials are scoped exclusively to this disposable container.
PASSWORD="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
created=false
cleanup() { if [[ "$created" == true ]]; then docker rm -f "$NAME" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT
docker pull "$IMAGE"
docker image inspect --format='IMAGE_ID={{.Id}} REPO_DIGESTS={{json .RepoDigests}}' "$IMAGE"
docker run -d --network none --name "$NAME" -e POSTGRES_PASSWORD="$PASSWORD" "$IMAGE" >/dev/null
created=true
unset PASSWORD
ready=false
for i in $(seq 1 90); do
  if [[ "$(docker inspect --format '{{.State.Running}}' "$NAME")" != true ]]; then
    docker logs --tail 30 "$NAME" >&2; exit 2
  fi
  if docker exec "$NAME" pg_isready -U postgres -d postgres >/dev/null 2>&1; then
    # Wait for final server, not initdb's temporary socket-only server.
    sleep 2
    if docker exec "$NAME" psql -X -qAt -U postgres -d postgres -c 'SELECT 1' | grep -qx 1; then ready=true; break; fi
  fi
  sleep 2
done
[[ "$ready" == true ]] || { echo "Container não ficou disponível." >&2; exit 2; }
psql_local() { docker exec -i "$NAME" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
psql_local -qAt <<'SQL'
SELECT 'PG=' || current_setting('server_version');
SELECT 'POSTGIS_DEFAULT=' || default_version FROM pg_available_extensions WHERE name='postgis';
DO $$
BEGIN
  IF current_setting('server_version_num')::integer <> 170006 THEN
    RAISE EXCEPTION 'Servidor não é PostgreSQL 17.6; gate não concluído';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='postgis' AND default_version='3.3.7') THEN
    RAISE EXCEPTION 'PostGIS padrão não é 3.3.7; gate não concluído';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pgtap') THEN
    RAISE EXCEPTION 'pgTAP indisponível';
  END IF;
  IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='postgis') THEN
    RAISE EXCEPTION 'Fixture esperava PostGIS disponível, mas ainda não instalado';
  END IF;
  IF to_regnamespace('territorio_previa') IS NOT NULL OR to_regclass('public.municipios') IS NOT NULL
    OR to_regclass('public.census_map_lots') IS NOT NULL OR to_regclass('public.census_map_imports') IS NOT NULL THEN
    RAISE EXCEPTION 'Fixture não vazia; não sobrescrever';
  END IF;
  IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role'))<>3 THEN
    RAISE EXCEPTION 'Papéis do Supabase ausentes; imagem/contexto incorreto';
  END IF;
END $$;
CREATE TABLE public.municipios (id uuid PRIMARY KEY, slug text UNIQUE NOT NULL);
INSERT INTO public.municipios VALUES
('00000000-0000-4000-8000-000000000001','fixture-a'),
('00000000-0000-4000-8000-000000000002','fixture-b');
CREATE TABLE public.census_map_imports(id integer PRIMARY KEY,status text);
CREATE TABLE public.census_map_lots(id integer PRIMARY KEY,label text);
INSERT INTO public.census_map_imports VALUES(1,'PUBLISHED');
INSERT INTO public.census_map_lots VALUES(1,'sentinel');
SQL
psql_local < "$MIG"
psql_local -qAt -c "SELECT 'POSTGIS_INSTALLED=' || extversion FROM pg_extension WHERE extname='postgis'"
out="$(mktemp)"
trap 'rm -f "$out"; cleanup' EXIT
psql_local -qAt < "$TAP" | tee "$out"
grep -qx '1\.\.17' "$out"
if grep -Eq '(^not ok|^Bail out!|# Looks like you failed)' "$out"; then
  echo "pgTAP falhou." >&2; exit 1
fi
[[ "$(grep -Ec '^ok [0-9]+ - ' "$out")" == 17 ]] || { echo "Não foram verificados 17 ok do pgTAP." >&2; exit 1; }
psql_local -qAt <<'SQL'
DO $$
BEGIN
  IF (SELECT count(*) FROM public.census_map_imports)<>1
    OR NOT EXISTS(SELECT 1 FROM public.census_map_imports WHERE id=1 AND status='PUBLISHED')
    OR (SELECT count(*) FROM public.census_map_lots)<>1
    OR NOT EXISTS(SELECT 1 FROM public.census_map_lots WHERE id=1 AND label='sentinel') THEN
    RAISE EXCEPTION 'Sentinelas alteradas';
  END IF;
  IF (SELECT extversion FROM pg_extension WHERE extname='postgis') IS DISTINCT FROM '3.3.7' THEN
    RAISE EXCEPTION 'Versão PostGIS instalada divergente';
  END IF;
END $$;
SQL
echo "PASS_PGTAP=17; PASS_SENTINELAS=1; PG=17.6; POSTGIS=3.3.7"
echo "Somente fixture mínima em contêiner descartável. Ainda não substitui a homologação no schema municipal completo."
