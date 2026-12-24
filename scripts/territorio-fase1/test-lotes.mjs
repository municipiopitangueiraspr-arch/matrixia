// Local isolated PostgreSQL-compatible test; no remote Supabase credentials.
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { phase12, id, A, B, C, UA, UB, UC, IA, IB, IC, MA, MB, MC, hash, square, init, actor } from "./fixtures-territorio.mjs";
let passed=0;
const pass = name => { passed++; console.log("PASS",name); };
async function reject(db, sql, args, code, name) {
  await assert.rejects(()=>db.query(sql,args),e=>{assert.equal(e.code,code,e.message);return true;});
  pass(name);
}
const one = async (db,sql,args=[]) => (await db.query(sql,args)).rows[0];
const save = (db,params=[]) => one(db,"SELECT public.municipal_lot_registry_save(p_lot_id=>$1,p_map_lot_id=>$2,p_registry_code=>$3,p_expected_version=>$4) AS lot", params);
const register = (db,tenant,index,parser="test",decision="NOVO_LOTE",lot=null,version=null) => one(db,"SELECT territorio_previa.registrar_lote_revisado($1,$2,$3,$4,'fixture revisada',$5,$6,$7) AS id",[tenant,hash,parser,index,decision,lot,version]);
const setupContour = (db,tenant,parser,index,layer,wkt) => db.query(`
INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,original)
VALUES($1,$2,$3,$4,$5,$6,'[]','{}','extraido',extensions.ST_GeomFromText($7,0))
`,[tenant,hash,parser,index,layer,String(index),wkt]);
const db = new PGlite({extensions:{postgis}});
try {
  await init(db);
  await db.exec(phase12);
  pass("migration real legacy + fase 1.1 + fase 1.2 executed");
  await actor(db,UA);
  const la=(await save(db,[null,null,"CAD-001",null])).lot;
  assert.equal(la.municipio_id,A);
  pass("manager creates explicit tenant identity");
  await assert.rejects(()=>save(db,[null,null,"cad-001",null]),e=>e.code==="23505");
  pass("duplicate registry code within same tenant rejected");
  await actor(db,UB);
  const lb=(await save(db,[null,null,"CAD-001",null])).lot;
  assert.equal(lb.municipio_id,B);
  assert.notEqual(lb.id,la.id);
  pass("same code distinct municipalities");
  assert.deepEqual((await db.query("SELECT id FROM public.municipal_lots")).rows,[{id:lb.id}]);
  assert.deepEqual((await db.query("SELECT municipal_lot_id FROM public.municipal_lot_history")).rows,[{municipal_lot_id:lb.id}]);
  pass("RLS tenant isolation on identities and audit history");
  await assert.rejects(()=>save(db,[la.id,null,"BAD",la.version]),e=>e.code==="P0002");
  pass("privileged RPC cannot update other tenant");
  await actor(db,UC);
  assert.deepEqual((await db.query("SELECT id FROM public.municipal_lots")).rows,[{id:la.id}]);
  assert.equal((await db.query("SELECT * FROM public.municipal_lot_history")).rows.length,0);
  await assert.rejects(()=>save(db,[null,null,"X",null]),e=>e.code==="42501");
  pass("reader can see own lot but cannot manage or view audit");
  await actor(db,UA);
  await assert.rejects(()=>save(db,[la.id,MA,"CAD-001",la.version]),e=>e.code==="23514");
  pass("legacy map requires explicit attribution");
  await actor(db,null,"owner");
  await db.query("INSERT INTO territorio_previa.importacoes_legado_municipios(importacao_legado_id,municipio_id,justificativa) VALUES ($1,$2,'fixture'),($3,$4,'fixture')",[IA,A,IB,B]);
  await actor(db,UA);
  await assert.rejects(()=>save(db,[la.id,MB,"CAD-001",la.version]),e=>e.code==="23514");
  pass("legacy map of different municipality refused");
  const linked=(await save(db,[la.id,MA,"CAD-001",la.version])).lot;
  assert.equal(linked.map_lot_id,MA);
  assert.equal(linked.version,2);
  pass("reviewed legacy mapping retains permanent UUID");
  await assert.rejects(()=>save(db,[la.id,MA,"CAD-001",la.version]),e=>e.code==="40001");
  pass("optimistic locking prevents stale updates");
  await db.query("INSERT INTO public.census_households(id,lot_id,municipal_lot_id) VALUES ($1,$2,$3)",[id(51),MA,la.id]);
  await assert.rejects(()=>db.query("INSERT INTO public.census_households(id,lot_id,municipal_lot_id) VALUES ($1,$2,$3)",[id(52),MB,lb.id]),e=>e.code==="42501");
  pass("household link respects tenant");
  await assert.rejects(()=>save(db,[la.id,null,"CAD-001",linked.version]),e=>e.code==="23514");
  pass("existing household link blocks geometry detachment");
  await actor(db,null,"owner");
  await reject(db,"UPDATE public.census_map_lots SET import_id=$1 WHERE id=$2",[IB,MA],"23514","moving linked map across tenant refused");
  await reject(db,"UPDATE public.census_map_lots SET import_id=$1 WHERE id=$2",[IC,MA],"23514","moving linked map to unreviewed import refused");
  await reject(db,"UPDATE public.municipal_lots SET municipio_id=$1 WHERE id=$2",[B,la.id],"23514","tenant immutable");
  await reject(db,"DELETE FROM public.municipal_lots WHERE id=$1",[lb.id],"23514","deletion forbidden");
  for(const role of ["anon","authenticated","service_role"]) {
    await actor(db,role==="authenticated"?UA:null,role);
    await reject(db,"SELECT * FROM territorio_previa.lote_origens",[],"42501",role+" cannot read origins");
    await assert.rejects(()=>register(db,A,1),e=>e.code==="42501");
    pass(role+" cannot create private identity");
  }
  await actor(db,null,"owner");
  for(const [tenant,parser] of [[A,"test"],[B,"test"],[A,"v2"]]) {
    await db.query(`INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho) VALUES ($1,$2,$3,'fixture.dxf',100)`,[tenant,hash,parser]);
  }
  await setupContour(db,A,"test",1,"Lotes_Urbanos",square);
  await setupContour(db,A,"test",2,"Edificacoes",square);
  await setupContour(db,A,"test",3,"Lotes_Urbanos","POLYGON((0 0,10 10,0 10,10 0,0 0))");
  await setupContour(db,A,"v2",1,"Lotes_Urbanos",square);
  await setupContour(db,B,"test",1,"Lotes_Urbanos",square);
  const first=await register(db,A,1);
  const row=await one(db,"SELECT * FROM public.municipal_lots WHERE id=$1",[first.id]);
  assert.equal(row.municipio_id,A);assert.equal(row.registration_status,"PENDENTE");assert.equal(row.map_lot_id,null);
  pass("reviewed valid original lot creates pending permanent identity only");
  assert.deepEqual(await register(db,A,1),first);
  pass("idempotent replay of same contour");
  await assert.rejects(()=>register(db,A,2),e=>e.code==="23514");
  await assert.rejects(()=>register(db,A,3),e=>e.code==="23514");
  pass("building and invalid original cannot create lot");
  await assert.rejects(()=>register(db,A,1,"test","",null),e=>e.code==="23514");
  pass("explicit review decision required");
  await assert.rejects(()=>register(db,A,1,"v2","MESMO_LOTE",lb.id,1),e=>e.code==="42501");
  await assert.rejects(()=>register(db,A,1,"v2","MESMO_LOTE",first.id,2),e=>e.code==="40001");
  pass("prior UUID must belong to tenant and match expected version");
  assert.deepEqual(await register(db,A,1,"v2","MESMO_LOTE",first.id,1),first);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM territorio_previa.lote_origens WHERE municipal_lot_id=$1",[first.id])).n,2);
  pass("versioned origin preserves UUID and provenance");
  await assert.rejects(()=>register(db,A,1,"test","MESMO_LOTE",la.id,2),e=>e.code==="23505");
  pass("existing origin cannot be reassigned");
  const other=await register(db,B,1);
  assert.notEqual(other.id,first.id);
  pass("same contour identity in distinct tenant creates different lot");
  await reject(db,"UPDATE territorio_previa.contornos SET handle='changed' WHERE municipio_id=$1 AND parser_versao='test' AND entidade_indice=1",[A],"23514","referenced original contour immutable");
  await reject(db,"DELETE FROM territorio_previa.lote_origens WHERE municipal_lot_id=$1",[first.id],"23514","review provenance immutable");
  await reject(db,"UPDATE territorio_previa.importacoes_legado_municipios SET municipio_id=$1 WHERE importacao_legado_id=$2",[B,IA],"23514","legacy mapping immutable");
  await reject(db,"UPDATE territorio_previa.importacoes SET arquivo_nome='modified' WHERE municipio_id=$1 AND parser_versao='test'",[A],"23514","referenced import metadata immutable");
  const manifestPath=process.argv[2];
  if (manifestPath) {
    const m=JSON.parse(await fs.readFile(manifestPath,"utf8"));
    assert.equal(m.srid_original,0);
    await db.query(`
      INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho,srid_candidato)
      VALUES ($1,$2,$3,$4,$5,$6)
    `,[A,m.arquivo_sha256,m.parser_versao,m.arquivo_nome,m.arquivo_tamanho,m.srid_candidato]);
    for(let pos=0;pos<m.contornos.length;pos+=250) {
      await db.query(`
        INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,motivo_revisao,original)
        SELECT $1,$2,$3,e.entidade_indice,e.camada,e.handle,e.pontos_brutos,e.atributos_brutos,e.status_extracao,e.motivo_revisao,
          CASE WHEN e.original_wkt IS NULL THEN NULL ELSE extensions.ST_GeomFromText(e.original_wkt,0) END
        FROM jsonb_to_recordset($4::jsonb) AS e(entidade_indice integer,camada text,handle text,pontos_brutos jsonb,atributos_brutos jsonb,status_extracao text,motivo_revisao text,original_wkt text)
      `,[A,m.arquivo_sha256,m.parser_versao,JSON.stringify(m.contornos.slice(pos,pos+250))]);
    }
    const params=[A,m.arquivo_sha256,m.parser_versao];
    const candidateCount=(await one(db,`SELECT count(*)::int AS n FROM territorio_previa.validacao_contornos WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3 AND camada='Lotes_Urbanos' AND geometria_valida`,params)).n;
    assert.ok(candidateCount>0);
    if(m.arquivo_sha256==='7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1') assert.equal(candidateCount,1567);
    const registerAll=async()=> (await db.query(`SELECT entidade_indice,territorio_previa.registrar_lote_revisado($1,$2,$3,entidade_indice,'fixture em memória; não é revisão municipal real','NOVO_LOTE') AS id
      FROM territorio_previa.validacao_contornos
      WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3 AND camada='Lotes_Urbanos' AND geometria_valida
      ORDER BY entidade_indice`,params)).rows;
    const originals=await registerAll();
    assert.equal(originals.length,candidateCount);
    assert.equal(new Set(originals.map(r=>r.id)).size,candidateCount);
    pass("manifest valid lot candidates create distinct pending UUIDs in synthetic municipality");
    assert.deepEqual(await registerAll(),originals);
    pass("replay of entire manifest keeps same identities");
    const state=await one(db,`SELECT count(*)::int AS n,
      count(*) FILTER(WHERE l.registration_status<>'PENDENTE' OR l.map_lot_id IS NOT NULL OR extensions.ST_SRID(c.original)<>0)::int AS unexpected
      FROM territorio_previa.lote_origens o JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(o.municipio_id,o.municipal_lot_id)
      JOIN territorio_previa.contornos c ON (c.municipio_id,c.arquivo_sha256,c.parser_versao,c.entidade_indice)=(o.municipio_id,o.arquivo_sha256,o.parser_versao,o.entidade_indice)
      WHERE o.municipio_id=$1 AND o.arquivo_sha256=$2 AND o.parser_versao=$3`,params);
    assert.deepEqual(state,{n:candidateCount,unexpected:0});
    console.log("DXF_VALID_LOTS",candidateCount);
    pass("manifest origins remain provisional, no map association or projection");
  } else {
    console.log("SKIP_DXF_OPTIONAL: sem manifesto privado; 3 verificações adicionais não executadas.");
  }

} finally {
  await db.close();
}
const preflight = new PGlite({extensions:{postgis}});
try {
  await init(preflight);
  await actor(preflight,UA);
  await one(preflight,"SELECT public.municipal_lot_registry_save(p_registry_code=>'existing') AS lot");
  await actor(preflight,null,"owner");
  await assert.rejects(()=>preflight.exec(phase12),e=>/legados/.test(e.message));
  await preflight.exec("ROLLBACK");
  assert.equal((await one(preflight,"SELECT count(*)::int AS n FROM public.municipal_lots")).n,1);
  assert.equal((await one(preflight,"SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema='public' AND table_name='municipal_lots' AND column_name='municipio_id'")).n,0);
  pass("nonempty legacy data preflight rejects atomically without data loss");
} finally {
  await preflight.close();
}
console.log("PASS_TOTAL",passed);
