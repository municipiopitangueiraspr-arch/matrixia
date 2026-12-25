// Fixture PostgreSQL-compatible in memory. Never connects to remote database.
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {phase12,A,B,UA,UB,UC,hash,square,id,init,actor} from "./fixtures-territorio.mjs";
const load=async(name)=>fs.readFile(new URL("../../supabase/migrations/"+name,import.meta.url),"utf8");
const phase13=await load("20261224135029_20261224000933_territorio_edificacoes_permanentes.sql");
const phase14=await load("20261224135126_20261224004226_territorio_vinculos_lote_edificacao.sql");
const one=async(db,q,p=[]) => (await db.query(q,p)).rows[0];
let passed=0;
const pass=n=>{passed++;console.log("PASS",n);};
async function rejects(fn,code,name) {await assert.rejects(fn,e=>{assert.equal(e.code,code,e.message);return true;});pass(name);}
const origin=(db,tenant,parser,index,layer,wkt)=>db.query(`
INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,original)
VALUES($1,$2,$3,$4,$5,$6,'[]','{}','extraido',extensions.ST_GeomFromText($7,0))`,[tenant,hash,parser,index,layer,String(index),wkt]);
const building=async(db,tenant,index,parser="test") => (await one(db,"SELECT territorio_previa.registrar_edificacao_revisada($1,$2,$3,$4,'fixture','NOVA_EDIFICACAO') AS id",[tenant,hash,parser,index])).id;
const lot=async(db,tenant,index,parser="test") => (await one(db,"SELECT territorio_previa.registrar_lote_revisado($1,$2,$3,$4,'fixture','NOVO_LOTE') AS id",[tenant,hash,parser,index])).id;
const revisao=(db,tenant,op,b,action,l,v=0,bv=1,lv=1,reason="revisão fixture")=>one(db,
  "SELECT territorio_previa.revisar_vinculo_lote_edificacao($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result",[tenant,op,b,action,l,v,bv,lv,reason]);
const cands=(db,tenant,b,parser="test")=>db.query("SELECT * FROM territorio_previa.sugerir_lotes_edificacao($1,$2,$3,$4)",[tenant,b,hash,parser]);
const db=new PGlite({extensions:{postgis}});
try {
  await init(db);await db.exec(phase12);await db.exec(phase13);await db.exec(phase14);
  pass("migration applies after Fases 1.1 to 1.3");
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_building_lot_links")).n,0);
  pass("migration creates no links");
  for(const [tenant,parser] of [[A,"test"],[A,"v2"],[B,"test"]]) {
    await db.query("INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho) VALUES ($1,$2,$3,'fixture.dxf',100)",[tenant,hash,parser]);
  }
  const w1="POLYGON((1 1,1 2,2 2,2 1,1 1))";
  const w2="POLYGON((8 1,8 2,12 2,12 1,8 1))";
  const w3="POLYGON((20 20,20 21,21 21,21 20,20 20))";
  const w4="POLYGON((3 3,3 4,4 4,4 3,3 3))";
  const secondLot="POLYGON((10 0,10 10,20 10,20 0,10 0))";
  const w5="POLYGON((8 3,8 4,10 4,10 3,8 3))";
  await origin(db,A,"test",1,"Lotes_Urbanos",square);
  await origin(db,A,"test",2,"Lotes_Urbanos",secondLot);
  for(const [i,g] of [[3,w1],[4,w2],[5,w3],[6,w4],[7,w5]]) await origin(db,A,"test",i,"Edificacoes",g);
  await origin(db,A,"v2",1,"Lotes_Urbanos",square);
  await origin(db,B,"test",1,"Lotes_Urbanos",square);
  await origin(db,B,"test",2,"Edificacoes",w1);
  const l1=await lot(db,A,1),l2=await lot(db,A,2),lOther=await lot(db,B,1);
  await lot(db,A,1,"v2");
  const b1=await building(db,A,3),b2=await building(db,A,4),b3=await building(db,A,5),b4=await building(db,A,6),b5=await building(db,A,7),bOther=await building(db,B,2);
  const oneC=(await cands(db,A,b1)).rows;
  assert.equal(oneC.length,1);assert.equal(oneC[0].municipal_lot_id,l1);assert.equal(oneC[0].relacao_geometrica,"COBRE");assert.equal(oneC[0].fracao_area_bruta,1);
  pass("candidate cover is same tenant and version only");
  const multi=(await cands(db,A,b2)).rows;
  assert.equal(multi.length,2);assert.ok(multi.every(r=>r.relacao_geometrica==="INTERSECTA"&&r.fracao_area_bruta===0.5));
  pass("cross-lot building produces two ambiguous candidates");
  assert.deepEqual((await cands(db,A,b3)).rows,[]);
  pass("building outside lots has no candidate");
  const touch=(await cands(db,A,b5)).rows;
  assert.equal(touch.length,2);assert.ok(touch.some(r=>r.municipal_lot_id===l2&&r.relacao_geometrica==="TOCA"&&r.fracao_area_bruta===0));
  pass("boundary-only touch is distinguished from coverage");
  assert.deepEqual((await cands(db,B,b1)).rows,[]);
  assert.deepEqual((await cands(db,A,b1,"v2")).rows,[]);
  pass("cross-tenant and cross-version geometry candidates absent");
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_building_lot_links")).n,0);
  pass("suggestion never creates relation");
  let first=(await revisao(db,A,id(100),b1,"VINCULAR",l1)).result;
  assert.deepEqual(first,{operacao_id:id(100),municipal_building_id:b1,municipal_lot_id:l1,version:1});
  pass("explicit reviewed relation created");
  const replay=(await revisao(db,A,id(100),b1,"VINCULAR",l1)).result;
  assert.deepEqual(replay,first);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM territorio_previa.edificacao_lote_revisoes WHERE municipio_id=$1 AND municipal_building_id=$2",[A,b1])).n,1);
  pass("same operation replay does not duplicate history");
  await rejects(()=>revisao(db,A,id(100),b1,"VINCULAR",l2), "23505","operation cannot be reused for different destination");
  await rejects(()=>revisao(db,A,id(100),b2,"VINCULAR",l2), "23505","same tenant operation cannot be reused for another building");
  await rejects(()=>revisao(db,A,id(101),b1,"TRANSFERIR",l2,0), "40001","stale link version rejected");
  await rejects(()=>revisao(db,A,id(102),b1,"VINCULAR",l1,1), "23514","second active link cannot be created as new");
  await rejects(()=>revisao(db,A,id(103),b2,"VINCULAR",lOther), "42501","link to lot of another tenant rejected");
  await rejects(()=>revisao(db,A,id(104),bOther,"VINCULAR",l1), "42501","link to building of another tenant rejected");
  await rejects(()=>revisao(db,A,id(105),b2,"VINCULAR",l1,0,9), "40001","stale building version rejected");
  await rejects(()=>revisao(db,A,id(106),b2,"VINCULAR",l1,0,1,9), "40001","stale lot version rejected");
  await rejects(()=>revisao(db,A,id(107),b2,"VINCULAR",l1,0,1,1," "), "23514","empty justification rejected");
  await rejects(()=>revisao(db,A,id(108),b2,"DESVINCULAR",null,0,1,null), "23514","cannot detach a never-linked building");
  await revisao(db,A,id(109),b4,"VINCULAR",l1);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_building_lot_links WHERE municipio_id=$1 AND municipal_lot_id=$2",[A,l1])).n,2);
  pass("lot can hold multiple distinct buildings");
  await revisao(db,A,id(110),b2,"VINCULAR",l2,0,1,1,"ambiguous geometry; explicit manual review fixture");
  assert.equal((await one(db,"SELECT municipal_lot_id FROM public.municipal_building_lot_links WHERE municipio_id=$1 AND municipal_building_id=$2",[A,b2])).municipal_lot_id,l2);
  pass("ambiguous spatial candidate requires explicit decision");
  await rejects(()=>revisao(db,A,id(111),b1,"TRANSFERIR",l1,1),"23514","transfer to same lot rejected");
  const transfer=(await revisao(db,A,id(112),b1,"TRANSFERIR",l2,1)).result;
  assert.equal(transfer.version,2);assert.equal(transfer.municipal_lot_id,l2);
  assert.equal((await one(db,"SELECT count(*)::int AS n FROM public.municipal_building_lot_links WHERE municipio_id=$1 AND municipal_building_id=$2",[A,b1])).n,1);
  pass("transfer preserves a single operational relation and new version");
  assert.deepEqual((await revisao(db,A,id(100),b1,"VINCULAR",l1)).result,first);
  assert.equal((await one(db,"SELECT municipal_lot_id FROM public.municipal_building_lot_links WHERE municipio_id=$1 AND municipal_building_id=$2",[A,b1])).municipal_lot_id,l2);
  pass("historical replay returns original result without reverting current state");
  await rejects(()=>db.query("UPDATE public.municipal_buildings SET registration_status='INATIVA',version=version+1 WHERE id=$1",[b1]),"23514","attached building cannot be inactivated silently");
  await rejects(()=>db.query("UPDATE public.municipal_lots SET registration_status='INATIVO',version=version+1 WHERE id=$1",[l2]),"23514","lot with active buildings cannot be inactivated silently");
  const detached=(await revisao(db,A,id(113),b1,"DESVINCULAR",null,2,1,null)).result;
  assert.equal(detached.version,3);assert.equal(detached.municipal_lot_id,null);
  const event=(await db.query("SELECT version,acao,lote_anterior_id,lote_novo_id FROM territorio_previa.edificacao_lote_revisoes WHERE municipio_id=$1 AND municipal_building_id=$2 ORDER BY version",[A,b1])).rows;
  assert.deepEqual(event,[
    {version:1,acao:"VINCULAR",lote_anterior_id:null,lote_novo_id:l1},
    {version:2,acao:"TRANSFERIR",lote_anterior_id:l1,lote_novo_id:l2},
    {version:3,acao:"DESVINCULAR",lote_anterior_id:l2,lote_novo_id:null}
  ]);
  pass("detach preserves relation row and immutable ordered history");
  await rejects(()=>db.query("DELETE FROM public.municipal_building_lot_links WHERE municipio_id=$1 AND municipal_building_id=$2",[A,b1]),"23514","current relation cannot be deleted");
  await rejects(()=>db.query("UPDATE territorio_previa.edificacao_lote_revisoes SET justificativa='changed' WHERE municipio_id=$1 AND municipal_building_id=$2",[A,b1]),"23514","historical decision cannot be edited");
  await rejects(()=>db.query("UPDATE public.municipal_building_lot_links SET municipal_lot_id=$1,version=4 WHERE municipio_id=$2 AND municipal_building_id=$3",[l1,A,b1]),"23514","projection requires matching event");
  await revisao(db,A,id(114),b1,"VINCULAR",l1,3);
  pass("explicit relink after detach advances version");
  await revisao(db,A,id(115),b1,"DESVINCULAR",null,4,1,null);
  await db.query("UPDATE public.municipal_buildings SET registration_status='INATIVA',version=version+1 WHERE id=$1",[b1]);
  await rejects(()=>revisao(db,A,id(116),b1,"VINCULAR",l1,5,2,1),"23514","inactive building cannot be linked");
  await revisao(db,A,id(117),b4,"DESVINCULAR",null,1,1,null);
  await db.query("UPDATE public.municipal_lots SET registration_status='INATIVO',version=version+1 WHERE id=$1",[l1]);
  await rejects(()=>revisao(db,A,id(118),b3,"VINCULAR",l1,0,1,2),"23514","inactive lot cannot receive buildings");
  await revisao(db,B,id(100),bOther,"VINCULAR",lOther);
  pass("operation id independently scoped by tenant");
  await actor(db,UA);
  assert.ok((await db.query("SELECT municipio_id FROM public.municipal_building_lot_links")).rows.every(r=>r.municipio_id===A));
  pass("manager RLS reads own links only");
  await actor(db,UB);
  assert.deepEqual((await db.query("SELECT municipio_id FROM public.municipal_building_lot_links")).rows,[{municipio_id:B}]);
  pass("other manager sees own tenant only");
  await actor(db,UC);
  assert.equal((await db.query("SELECT * FROM public.municipal_building_lot_links")).rows.length,0);
  pass("field reader cannot see links before microarea policy");
  for(const role of ["anon","authenticated","service_role"]) {
    await actor(db,role==="authenticated"?UA:null,role);
    await rejects(()=>db.query("INSERT INTO public.municipal_building_lot_links(municipio_id,municipal_building_id,version) VALUES ($1,$2,1)",[A,b3]),"42501",role+" cannot directly write public relation");
    await rejects(()=>db.query("SELECT * FROM territorio_previa.edificacao_lote_revisoes"),"42501",role+" cannot read private revision history");
    await rejects(()=>revisao(db,A,id(130),b3,"VINCULAR",l2),"42501",role+" cannot invoke private review");
    await rejects(()=>cands(db,A,b3),"42501",role+" cannot invoke private suggestion");
  }
  await actor(db,null,"owner");
  const manifestPath=process.argv[2];
  if(manifestPath) {
    const m=JSON.parse(await fs.readFile(manifestPath,"utf8"));assert.equal(m.srid_original,0);
    const params=[A,m.arquivo_sha256,m.parser_versao];
    await db.query("INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho,srid_candidato) VALUES ($1,$2,$3,$4,$5,$6)",[...params,m.arquivo_nome,m.arquivo_tamanho,m.srid_candidato]);
    for(let pos=0;pos<m.contornos.length;pos+=250) {
      await db.query(`INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,motivo_revisao,original)
        SELECT $1,$2,$3,e.entidade_indice,e.camada,e.handle,e.pontos_brutos,e.atributos_brutos,e.status_extracao,e.motivo_revisao,
          CASE WHEN e.original_wkt IS NULL THEN NULL ELSE extensions.ST_GeomFromText(e.original_wkt,0) END
        FROM jsonb_to_recordset($4::jsonb) AS e(entidade_indice integer,camada text,handle text,pontos_brutos jsonb,atributos_brutos jsonb,status_extracao text,motivo_revisao text,original_wkt text)`,[...params,JSON.stringify(m.contornos.slice(pos,pos+250))]);
    }
    // Aggregate raw valid contours with ST_Intersects; no IDs or links materialized.
    const totals=await one(db,`WITH buildings AS MATERIALIZED(
      SELECT entidade_indice,original FROM territorio_previa.contornos WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3 AND camada='Edificacoes' AND original IS NOT NULL AND extensions.ST_IsValid(original)
    ), lots AS MATERIALIZED(
      SELECT entidade_indice,original FROM territorio_previa.contornos WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3 AND camada='Lotes_Urbanos' AND original IS NOT NULL AND extensions.ST_IsValid(original)
    ), counts AS (
      SELECT b.entidade_indice,count(l.entidade_indice)::int AS n,
        count(l.entidade_indice) FILTER(WHERE NOT extensions.ST_Touches(l.original,b.original))::int AS area_n,
        count(l.entidade_indice) FILTER(WHERE extensions.ST_Covers(l.original,b.original))::int AS covers_n
      FROM buildings b LEFT JOIN lots l ON extensions.ST_Intersects(l.original,b.original) GROUP BY b.entidade_indice
    ) SELECT count(*)::int AS valid_buildings,
      count(*) FILTER(WHERE n=0)::int AS zero_candidates,
      count(*) FILTER(WHERE n=1)::int AS one_candidate,
      count(*) FILTER(WHERE n>1)::int AS multiple_candidates,
      count(*) FILTER(WHERE area_n=0)::int AS zero_positive_overlap,
      count(*) FILTER(WHERE area_n=1)::int AS one_positive_overlap,
      count(*) FILTER(WHERE area_n>1)::int AS multiple_positive_overlap,
      count(*) FILTER(WHERE covers_n=0)::int AS zero_cover,
      count(*) FILTER(WHERE covers_n=1)::int AS one_cover,
      count(*) FILTER(WHERE covers_n>1)::int AS multiple_cover FROM counts`,params);
    assert.equal(totals.zero_candidates+totals.one_candidate+totals.multiple_candidates,totals.valid_buildings);
    if(m.arquivo_sha256==='7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1') assert.equal(totals.valid_buildings,2735);
    console.log("DXF_CANDIDATE_COUNTS",JSON.stringify(totals));
    pass("DXF raw intersection aggregate distinguishes zero/one/multiple candidates");
    assert.equal(totals.zero_positive_overlap+totals.one_positive_overlap+totals.multiple_positive_overlap,totals.valid_buildings);
    assert.equal(totals.zero_cover+totals.one_cover+totals.multiple_cover,totals.valid_buildings);
    assert.ok(totals.multiple_positive_overlap<=totals.multiple_candidates);
    pass("touching boundary separated from positive overlap and full cover");
    const operational=await one(db,"SELECT count(*)::int AS n FROM public.municipal_building_lot_links");
    assert.equal(operational.n,4);
    const sourceIds=await one(db,"SELECT count(*)::int AS n FROM territorio_previa.edificacao_origens WHERE municipio_id=$1 AND arquivo_sha256=$2 AND parser_versao=$3",params);
    assert.equal(sourceIds.n,0);
    pass("manifest diagnostic creates neither real identities nor link rows");
  } else console.log("SKIP_DXF_OPTIONAL: sem manifesto privado; 3 verificações adicionais não executadas.");
} finally {await db.close();}
const preflight=new PGlite({extensions:{postgis}});
try {
  await init(preflight);await preflight.exec(phase12);
  await assert.rejects(()=>preflight.exec(phase14),e=>/Fase 1.3/.test(e.message));
  await preflight.exec("ROLLBACK");
  assert.equal((await one(preflight,"SELECT to_regclass('public.municipal_building_lot_links') IS NULL AS absent")).absent,true);
  pass("missing Fase 1.3 rejects atomically");
} finally {await preflight.close();}
console.log("PASS_TOTAL",passed);
