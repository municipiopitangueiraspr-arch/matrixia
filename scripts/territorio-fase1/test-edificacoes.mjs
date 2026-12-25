// No remote database, credentials or real registration.
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {phase12,A,B,C,UA,UB,UC,hash,square,init,actor} from "./fixtures-territorio.mjs";
const phase13=await fs.readFile(new URL("../../supabase/migrations/20261224135029_20261224000933_territorio_edificacoes_permanentes.sql",import.meta.url),"utf8");
let passed=0;
const pass=n=>{passed++;console.log("PASS",n);};
const one=async(db,q,p=[]) => (await db.query(q,p)).rows[0];
async function reject(db,query,params,code,label) {
  await assert.rejects(()=>db.query(query,params),e=>{assert.equal(e.code,code,e.message);return true;}); pass(label);
}
const register=(db,tenant,index,parser="test",decision="NOVA_EDIFICACAO",target=null,version=null)=>one(db,
  "SELECT territorio_previa.registrar_edificacao_revisada($1,$2,$3,$4,'fixture revisada',$5,$6,$7) AS id",
  [tenant,hash,parser,index,decision,target,version]);
const contour=(db,tenant,parser,index,layer,wkt)=>db.query(`
INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,original)
VALUES($1,$2,$3,$4,$5,$6,'[]','{}','extraido',extensions.ST_GeomFromText($7,0))`,[tenant,hash,parser,index,layer,String(index),wkt]);
const db=new PGlite({extensions:{postgis}});
try {
  await init(db);await db.exec(phase12);await db.exec(phase13);
  pass("migration applies after Fases 1.1 and 1.2");
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_buildings")).n,0);
  pass("migration creates no actual identities");
  for(const [tenant,parser] of [[A,"test"],[B,"test"],[A,"v2"],[A,"v3"]]) {
    await db.query(`INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho) VALUES ($1,$2,$3,'fixture.dxf',100)`,[tenant,hash,parser]);
  }
  await contour(db,A,"test",1,"Edificacoes",square);
  await contour(db,A,"test",2,"Lotes_Urbanos",square);
  await contour(db,A,"test",3,"Edificacoes","POLYGON((0 0,10 10,0 10,10 0,0 0))");
  await contour(db,A,"v2",1,"Edificacoes",square);
  await contour(db,A,"v2",2,"Edificacoes",square);
  await contour(db,A,"v3",1,"Edificacoes",square);
  await contour(db,B,"test",1,"Edificacoes",square);
  const first=await register(db,A,1), other=await register(db,B,1);
  const firstRow=await one(db,"SELECT * FROM public.municipal_buildings WHERE id=$1",[first.id]);
  assert.equal(firstRow.municipio_id,A);assert.equal(firstRow.version,1);assert.equal(firstRow.registration_status,"PENDENTE");
  assert.notEqual(first.id,other.id);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_lots")).n,0);
  pass("valid building identity pending tenant-scoped, no lot created");
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM territorio_previa.edificacao_historico WHERE municipal_building_id=$1",[first.id])).n,1);
  pass("creation audited");
  assert.deepEqual(await register(db,A,1),first);
  pass("idempotent source replay");
  await assert.rejects(()=>register(db,A,2),e=>e.code==="23514");
  pass("lot contour cannot create building");
  await assert.rejects(()=>register(db,A,3),e=>e.code==="23514");
  pass("invalid building contour cannot create building");
  await assert.rejects(()=>register(db,C,1),e=>e.code==="23503");
  pass("inactive tenant refused");
  await assert.rejects(()=>register(db,A,1,"test","wrong"),e=>e.code==="23514");
  await assert.rejects(()=>register(db,A,1,"v2","NOVA_EDIFICACAO",first.id),e=>e.code==="23514");
  pass("explicit decision and consistent UUID required");
  await assert.rejects(()=>register(db,A,1,"v2","MESMA_EDIFICACAO",other.id,1),e=>e.code==="42501");
  pass("cross-tenant existing building rejected");
  await assert.rejects(()=>register(db,A,1,"v2","MESMA_EDIFICACAO",first.id,2),e=>e.code==="40001");
  pass("stale expected version rejected");
  assert.deepEqual(await register(db,A,1,"v2","MESMA_EDIFICACAO",first.id,1),first);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM territorio_previa.edificacao_origens WHERE municipal_building_id=$1",[first.id])).n,2);
  pass("next version origin preserves identity");
  await assert.rejects(()=>register(db,A,2,"v2","MESMA_EDIFICACAO",first.id,1),e=>e.code==="23505");
  pass("two contours in one version cannot share identity");
  const second=await register(db,A,2,"v2");
  assert.notEqual(second.id,first.id);
  await assert.rejects(()=>register(db,A,1,"v2","MESMA_EDIFICACAO",second.id,1),e=>e.code==="23505");
  pass("origin cannot be reassigned to other identity");
  await reject(db,"UPDATE public.municipal_buildings SET municipio_id=$1,version=2 WHERE id=$2",[B,first.id],"23514","tenant immutable");
  await reject(db,"UPDATE public.municipal_buildings SET version=8 WHERE id=$1",[first.id],"40001","version must advance sequentially");
  await reject(db,"DELETE FROM public.municipal_buildings WHERE id=$1",[first.id],"23514","deletion forbidden");
  await db.query("UPDATE public.municipal_buildings SET registration_status='INATIVA',version=2 WHERE id=$1",[first.id]);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM territorio_previa.edificacao_historico WHERE municipal_building_id=$1",[first.id])).n,2);
  pass("status revision audit retained");
  await assert.rejects(()=>register(db,A,1,"v3","MESMA_EDIFICACAO",first.id,2),e=>e.code==="23514");
  pass("inactive building cannot acquire new origin");
  await reject(db,"UPDATE territorio_previa.edificacao_origens SET justificativa='changed' WHERE municipal_building_id=$1",[first.id],"23514","origin immutable");
  await reject(db,"DELETE FROM territorio_previa.edificacao_historico WHERE municipal_building_id=$1",[first.id],"23514","history immutable");
  await reject(db,"UPDATE territorio_previa.contornos SET handle='changed' WHERE municipio_id=$1 AND parser_versao='test' AND entidade_indice=1",[B],"23514","referenced building contour immutable");
  await reject(db,"UPDATE territorio_previa.importacoes SET arquivo_nome='changed' WHERE municipio_id=$1 AND parser_versao='test'",[B],"23514","referenced building import immutable");
  const lot=(await one(db,"SELECT territorio_previa.registrar_lote_revisado($1,$2,'test',2,'fixture','NOVO_LOTE') AS id",[A,hash])).id;
  assert.notEqual(lot,first.id);
  await reject(db,"UPDATE territorio_previa.contornos SET handle='changed' WHERE municipio_id=$1 AND parser_versao='test' AND entidade_indice=2",[A],"23514","previous lot origin protection retained");
  await actor(db,UA);
  assert.deepEqual((await db.query("SELECT id FROM public.municipal_buildings ORDER BY id")).rows.map(r=>r.id).sort(),[first.id,second.id].sort());
  pass("manager sees only own tenant buildings");
  await actor(db,UB);
  assert.deepEqual((await db.query("SELECT id FROM public.municipal_buildings")).rows,[{id:other.id}]);
  pass("other municipality cannot see building identities");
  await actor(db,UC);
  assert.equal((await db.query("SELECT id FROM public.municipal_buildings")).rows.length,0);
  pass("field reader cannot see as yet unscoped building data");
  for(const role of ["anon","authenticated","service_role"]) {
    await actor(db,role==="authenticated"?UA:null,role);
    await reject(db,"INSERT INTO public.municipal_buildings(municipio_id) VALUES ($1)",[A],"42501",role+" cannot write identities");
    await reject(db,"SELECT * FROM territorio_previa.edificacao_origens",[],"42501",role+" cannot read provenance");
    await reject(db,"SELECT * FROM territorio_previa.edificacao_historico",[],"42501",role+" cannot read history");
    await assert.rejects(()=>register(db,A,1),e=>e.code==="42501");
    pass(role+" cannot execute private register");
  }
  await actor(db,null,"owner");
  const manifestPath=process.argv[2];
  if(manifestPath) {
    const m=JSON.parse(await fs.readFile(manifestPath,"utf8"));
    assert.equal(m.srid_original,0);
    const params=[A,m.arquivo_sha256,m.parser_versao];
    await db.query(`INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho,srid_candidato) VALUES ($1,$2,$3,$4,$5,$6)`,[...params,m.arquivo_nome,m.arquivo_tamanho,m.srid_candidato]);
    for(let pos=0;pos<m.contornos.length;pos+=250) {
      await db.query(`
        INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,motivo_revisao,original)
        SELECT $1,$2,$3,e.entidade_indice,e.camada,e.handle,e.pontos_brutos,e.atributos_brutos,e.status_extracao,e.motivo_revisao,
          CASE WHEN e.original_wkt IS NULL THEN NULL ELSE extensions.ST_GeomFromText(e.original_wkt,0) END
        FROM jsonb_to_recordset($4::jsonb) AS e(entidade_indice integer,camada text,handle text,pontos_brutos jsonb,atributos_brutos jsonb,status_extracao text,motivo_revisao text,original_wkt text)
      `,[...params,JSON.stringify(m.contornos.slice(pos,pos+250))]);
    }
    const counts=await one(db,`SELECT count(*) FILTER(WHERE geometria_valida IS TRUE)::int AS valid, count(*) FILTER(WHERE geometria_valida IS FALSE)::int AS invalid FROM territorio_previa.validacao_contornos WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3 AND camada='Edificacoes'`,params);
    if(m.arquivo_sha256==='7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1') assert.deepEqual(counts,{valid:2735,invalid:38});
    assert.ok(counts.valid>0);
    const all=async()=> (await db.query(`SELECT entidade_indice,territorio_previa.registrar_edificacao_revisada($1,$2,$3,entidade_indice,'fixture em memória, não revisão municipal','NOVA_EDIFICACAO') AS id
      FROM territorio_previa.validacao_contornos WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3 AND camada='Edificacoes' AND geometria_valida ORDER BY entidade_indice`,params)).rows;
    const originals=await all();
    assert.equal(originals.length,counts.valid);
    assert.equal(new Set(originals.map(r=>r.id)).size,counts.valid);
    pass("valid manifest buildings yield distinct pending UUIDs in isolated fixture");
    assert.deepEqual(await all(),originals);
    pass("replaying entire valid manifest keeps identities");
    const state=await one(db,`SELECT count(*)::int AS n,
      count(*) FILTER (WHERE b.registration_status<>'PENDENTE' OR extensions.ST_SRID(c.original)<>0 OR NOT extensions.ST_IsValid(c.original))::int AS unexpected
      FROM territorio_previa.edificacao_origens o JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(o.municipio_id,o.municipal_building_id)
      JOIN territorio_previa.contornos c ON (c.municipio_id,c.arquivo_sha256,c.parser_versao,c.entidade_indice)=(o.municipio_id,o.arquivo_sha256,o.parser_versao,o.entidade_indice)
      WHERE o.municipio_id=$1 AND o.arquivo_sha256=$2 AND o.parser_versao=$3`,params);
    assert.deepEqual(state,{n:counts.valid,unexpected:0});
    assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_lots")).n,1);
    console.log("DXF_BUILDING_COUNTS",JSON.stringify(counts));
    pass("invalid origins preserved without identity, no lot/relationship created");
  } else console.log("SKIP_DXF_OPTIONAL: sem manifesto privado; 3 verificações adicionais não executadas.");
} finally {await db.close();}
const preflight=new PGlite({extensions:{postgis}});
try {
  await init(preflight);
  await assert.rejects(()=>preflight.exec(phase13),e=>/Fase 1.2/.test(e.message));
  await preflight.exec("ROLLBACK");
  assert.equal((await one(preflight,"SELECT to_regclass('public.municipal_buildings') IS NULL AS absent")).absent,true);
  pass("missing Fase 1.2 rejects atomically");
} finally {await preflight.close();}
console.log("PASS_TOTAL",passed);
