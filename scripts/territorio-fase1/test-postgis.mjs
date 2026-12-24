// Isolated local test. Uses in-memory PostgreSQL-compatible PGlite ONLY.
// No environment URL, Supabase client, production connection or remote writes.
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const migration = await fs.readFile(new URL("../../supabase/migrations/20261224010533_20261223204621_territorio_postgis.sql", import.meta.url), "utf8");
const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const HASH = "a".repeat(64);
let passed = 0;
function pass(label) {
  passed += 1;
  console.log("PASS", label);
}
async function reject(db, sql, params, label, expectedCode) {
  await assert.rejects(() => db.query(sql, params), (error) => {
    if (expectedCode) assert.equal(error.code, expectedCode, error.message);
    return true;
  });
  pass(label);
}
async function initialize(db) {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.municipios (id uuid PRIMARY KEY, slug text UNIQUE NOT NULL);
    INSERT INTO public.municipios VALUES ('${A}', 'tenant-a'), ('${B}', 'tenant-b');
    -- Existing operational tables are represented by sentinels here. This is
    -- not a replay of the full remote migration history.
    CREATE TABLE public.census_map_lots (id integer PRIMARY KEY, label text);
    INSERT INTO public.census_map_lots VALUES (1, 'published-sentinel');
    CREATE TABLE public.census_map_imports (id integer PRIMARY KEY, status text);
    INSERT INTO public.census_map_imports VALUES (1, 'PUBLISHED');
  `);
}
const db = new PGlite({ extensions: { postgis } });
try {
  await initialize(db);
  await db.exec(migration);
  const version = (await db.query(`
    SELECT current_setting('server_version') AS postgres,
      extensions.postgis_full_version() AS postgis
  `)).rows[0];
  console.log("LOCAL_ENGINE", JSON.stringify(version));
  pass("migration executes in empty private area");

  const relationChecks = (await db.query(`
    SELECT relname, relrowsecurity, relkind
    FROM pg_class WHERE relnamespace = 'territorio_previa'::regnamespace
    AND relname IN ('importacoes','contornos','validacao_contornos')
    ORDER BY relname
  `)).rows;
  assert.deepEqual(relationChecks.filter(r => r.relkind === "r").map(r=>[r.relname, r.relrowsecurity]),
    [["contornos",true],["importacoes",true]]);
  pass("private staging tables enforce RLS");
  for (const role of ["anon", "authenticated", "service_role"]) {
    const grants = (await db.query(`
      SELECT has_schema_privilege($1, 'territorio_previa', 'USAGE') AS schema_access,
       has_table_privilege($1, 'territorio_previa.importacoes', 'SELECT,INSERT,UPDATE,DELETE') AS imports,
       has_table_privilege($1, 'territorio_previa.contornos', 'SELECT,INSERT,UPDATE,DELETE') AS contours,
       has_table_privilege($1, 'territorio_previa.validacao_contornos', 'SELECT') AS view_access
    `, [role])).rows[0];
    assert.deepEqual(grants, {schema_access:false, imports:false, contours:false, view_access:false});
    await db.exec("SET ROLE " + role);
    await reject(db, "SELECT * FROM territorio_previa.validacao_contornos", [], role+" cannot read private validation", "42501");
    await reject(db, "INSERT INTO territorio_previa.importacoes DEFAULT VALUES", [], role+" cannot write staging", "42501");
    await db.exec("RESET ROLE");
  }
  pass("schema/table/view privileges restricted for three roles");
  const projection = (await db.query("SELECT reloptions FROM pg_class WHERE oid='territorio_previa.validacao_contornos'::regclass")).rows[0];
  assert.ok(projection.reloptions.includes("security_invoker=true"));
  const index = (await db.query("SELECT indexdef FROM pg_indexes WHERE schemaname='territorio_previa' AND indexname='territorio_previa_contornos_gist'")).rows[0];
  assert.match(index.indexdef, /USING gist/);
  pass("validation view is invoker-security and geometry GiST exists");

  const createImport = async (tenant, hash, parser="test", candidate=31982) => db.query(`
    INSERT INTO territorio_previa.importacoes
      (municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho,srid_candidato)
    VALUES ($1,$2,$3,'test.dxf',100,$4)
  `, [tenant,hash,parser,candidate]);
  await createImport(A,HASH);
  await createImport(B,HASH);
  await createImport(A,HASH,"another-parser");
  pass("same file can be triaged independently by tenant/parser version");
  await assert.rejects(() => createImport(A,HASH), e=>e.code==="23505");
  pass("duplicate import identity refused");
  await assert.rejects(() => createImport("00000000-0000-4000-8000-000000000099",HASH), e=>e.code==="23503");
  pass("unknown tenant refused");
  await assert.rejects(() => createImport(A,"b".repeat(64),"test",99999999), e=>e.code==="23503");
  pass("unknown CRS hypothesis refused");

  const insert = (tenant, hash, parser, index, layer, handle, wkt, srid=0, status="extraido", reason=null) => db.query(`
    INSERT INTO territorio_previa.contornos
     (municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,motivo_revisao,original)
    VALUES ($1,$2,$3,$4,$5,$6,'[]','{}',$7,$8,
      CASE WHEN $9::text IS NULL THEN NULL ELSE extensions.ST_GeomFromText($9,$10) END)
  `,[tenant,hash,parser,index,layer,handle,status,reason,wkt,srid]);
  const good = "POLYGON((0 0,10 0,10 10,0 10,0 0))";
  const bad = "POLYGON((0 0,10 10,0 10,10 0,0 0))";
  await insert(A,HASH,"test",1,"Lotes_Urbanos","A1",good);
  await insert(A,HASH,"test",2,"Edificacoes","A2",bad);
  await insert(A,HASH,"test",3,"Edificacoes","A3",null,0,"revisao","CONTORNO_ABERTO");
  const results = (await db.query(`
    SELECT entidade_indice, geometria_valida, motivo_validade
    FROM territorio_previa.validacao_contornos WHERE municipio_id=$1 AND parser_versao='test'
    ORDER BY entidade_indice
  `,[A])).rows;
  assert.equal(results[0].geometria_valida,true);
  assert.equal(results[1].geometria_valida,false);
  assert.match(results[1].motivo_validade,/Self-intersection/i);
  assert.equal(results[2].geometria_valida,null);
  pass("valid, invalid and extraction-quarantine contours preserved separately");
  await assert.rejects(() => insert(A,HASH,"test",4,"Edificacoes","a1",good), e=>e.code==="23505");
  pass("duplicate extracted handle rejected case-insensitively");
  await assert.rejects(() => insert(A,"c".repeat(64),"test",4,"Edificacoes","A4",good), e=>e.code==="23503");
  pass("contour cannot exist without same-tenant import");
  await assert.rejects(() => insert(A,HASH,"test",4,"Edificacoes","A4",null), e=>e.code==="23514");
  pass("extracted contour requires original geometry");
  // PostGIS typmod can allow a known SRID into typmod 0; the explicit CHECK
  // must reject it regardless. In both cases no such geometry is stored.
  await assert.rejects(() => insert(A,HASH,"test",4,"Edificacoes","A4",good,31982));
  pass("known SRID cannot enter raw SRID=0 storage");
  await assert.rejects(() => insert(A,HASH,"test",4,"Edificacoes","A4",good,0,"revisao","CONTORNO_ABERTO"), e=>e.code==="23514");
  pass("quarantine cannot masquerade as extracted shape");
  await assert.rejects(() => insert(A,HASH,"test",4,"Outra","A4",good), e=>e.code==="23514");
  pass("irrelevant layer cannot become a contour");

  // The optional manifest is generated locally from the user's DXF; no original
  // file, geometry or coordinates are embedded in the repository or test fixtures.
  const manifestPath = process.argv[2];
  if (manifestPath) {
    const m = JSON.parse(await fs.readFile(manifestPath,"utf8"));
    assert.equal(m.srid_original,0);
    await db.query(`
      INSERT INTO territorio_previa.importacoes
      (municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho,srid_candidato)
      VALUES ($1,$2,$3,$4,$5,$6)
    `,[A,m.arquivo_sha256,m.parser_versao,m.arquivo_nome,m.arquivo_tamanho,m.srid_candidato]);
    // Chunked bound JSON for realistic payload sizes; no dynamic SQL from DXF.
    for(let pos=0;pos<m.contornos.length;pos+=250) {
      await db.query(`
        INSERT INTO territorio_previa.contornos
        (municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,
        pontos_brutos,atributos_brutos,status_extracao,motivo_revisao,original)
        SELECT $1,$2,$3,e.entidade_indice,e.camada,e.handle,e.pontos_brutos,e.atributos_brutos,
          e.status_extracao,e.motivo_revisao,
          CASE WHEN e.original_wkt IS NULL THEN NULL ELSE extensions.ST_GeomFromText(e.original_wkt,0) END
        FROM jsonb_to_recordset($4::jsonb) AS e(entidade_indice integer,camada text,handle text,
          pontos_brutos jsonb,atributos_brutos jsonb,status_extracao text,motivo_revisao text,original_wkt text)
      `,[A,m.arquivo_sha256,m.parser_versao,JSON.stringify(m.contornos.slice(pos,pos+250))]);
    }
    const agg = (await db.query(`
      SELECT camada, count(*)::int AS total,
        count(*) FILTER (WHERE geometria_valida IS TRUE)::int AS validos,
        count(*) FILTER (WHERE geometria_valida IS FALSE)::int AS invalidos,
        count(*) FILTER (WHERE status_extracao='revisao')::int AS revisao_extracao
      FROM territorio_previa.validacao_contornos
      WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3
      GROUP BY camada ORDER BY camada
    `,[A,m.arquivo_sha256,m.parser_versao])).rows;
    console.log("DXF_COUNTS",JSON.stringify(agg));
    assert.equal(agg.reduce((sum,r)=>sum+r.total,0),m.contornos.length);
    // Known original from the Phase 1.1 pilot: expected counts are test
    // evidence, not business configuration or application constants.
    if (m.arquivo_sha256 === '7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1') {
      assert.deepEqual(agg,[
        {camada:"Edificacoes",total:2773,validos:2735,invalidos:38,revisao_extracao:0},
        {camada:"Lotes_Urbanos",total:1567,validos:1567,invalidos:0,revisao_extracao:0}
      ]);
      pass("independent expected geometry counts from original pilot reproduced");
    }
    const rawCheck=(await db.query(`
      SELECT count(*)::int AS wrong
      FROM territorio_previa.contornos WHERE municipio_id=$1 AND arquivo_sha256=$2
      AND original IS NOT NULL AND extensions.ST_SRID(original)<>0
    `,[A,m.arquivo_sha256])).rows[0];
    assert.equal(rawCheck.wrong,0);
    pass("real DXF contour manifest loaded completely; original reference remains unknown");
    if (m.srid_candidato != null) {
      // Transform ONLY a copy in a read query. This is not datum confirmation.
      try {
        const converted=(await db.query(`
          SELECT extensions.ST_AsText(extensions.ST_Transform(
            extensions.ST_SetSRID(extensions.ST_Centroid(original), $3),4326)) AS center
          FROM territorio_previa.contornos WHERE municipio_id=$1 AND arquivo_sha256=$2
            AND original IS NOT NULL AND extensions.ST_IsValid(original)
          LIMIT 1
        `,[A,m.arquivo_sha256,m.srid_candidato])).rows[0];
        assert.match(converted.center,/^POINT\(/);
        console.log("CRS_HYPOTHESIS_TRANSFORM",converted.center);
        const transformValidity=(await db.query(`
          SELECT camada, count(*)::int AS originalmente_validos,
            count(*) FILTER (WHERE NOT extensions.ST_IsValid(
              extensions.ST_Transform(extensions.ST_SetSRID(original,$3),4326)
            ))::int AS invalidos_apos_transformacao
          FROM territorio_previa.contornos WHERE municipio_id=$1 AND arquivo_sha256=$2
             AND original IS NOT NULL AND extensions.ST_IsValid(original)
          GROUP BY camada ORDER BY camada
        `,[A,m.arquivo_sha256,m.srid_candidato])).rows;
        console.log("CRS_HYPOTHESIS_VALIDITY",JSON.stringify(transformValidity));
        pass("provisional CRS transform of a copy, no persistent mutation");
      } catch(error) {
        // Explicit limitation: embedded builds may lack PROJ support. Do not
        // acknowledge this as a passing positional or real-server test.
        console.log("NOT_VERIFIED_CRS_TRANSFORM",error.message);
        process.exitCode=2;
      }
    }
  }
  if (!manifestPath) console.log("SKIP_DXF_OPTIONAL: sem manifesto privado; 24 verificações sintéticas previstas, 3 verificações adicionais dependem do DXF original com hipótese CRS.");
  assert.deepEqual((await db.query("SELECT * FROM public.census_map_lots")).rows,[{id:1,label:"published-sentinel"}]);
  assert.deepEqual((await db.query("SELECT * FROM public.census_map_imports")).rows,[{id:1,status:"PUBLISHED"}]);
  pass("existing map sentinel records unchanged");
} finally {
  await db.close();
}

// Additional upgrade case: PostGIS already in the correct schema is accepted.
const existing = new PGlite({ extensions: { postgis } });
try {
  await initialize(existing);
  await existing.exec("CREATE SCHEMA extensions; CREATE EXTENSION postgis WITH SCHEMA extensions");
  await existing.exec(migration);
  pass("migration works when PostGIS is already correctly installed");
} finally { await existing.close(); }

// An existing extension in another schema must not be moved or silently reused.
const unexpected = new PGlite({ extensions: { postgis } });
try {
  await initialize(unexpected);
  await unexpected.exec("CREATE SCHEMA other_extensions; CREATE EXTENSION postgis WITH SCHEMA other_extensions");
  await assert.rejects(()=>unexpected.exec(migration),/PostGIS deve estar no schema extensions/);
  await unexpected.exec("ROLLBACK");
  const result=(await unexpected.query("SELECT to_regnamespace('territorio_previa') IS NULL AS absent")).rows[0];
  assert.equal(result.absent,true);
  pass("incompatible extension schema fails atomically without moving anything");
} finally { await unexpected.close(); }
console.log("PASS_TOTAL",passed);
