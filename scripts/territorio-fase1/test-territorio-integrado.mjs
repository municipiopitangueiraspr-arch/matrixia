// Fase 1.8: exercise end-to-end admin import and pagination in a disposable
// database. Optional real DXF manifest remains private; no identities,
// CRS confirmation or map publication from the optional manifest.
import { PGlite } from "@electric-sql/pglite";
import {postgis} from "@electric-sql/pglite-postgis";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {performance} from "node:perf_hooks";
import {phase12,A,B,UA,UB,UC,init,actor} from "./fixtures-territorio.mjs";
const load=n=>fs.readFile(new URL("../../supabase/migrations/"+n,import.meta.url),"utf8");
const migrations=["20261224135029_20261224000933_territorio_edificacoes_permanentes.sql","20261224135126_20261224004226_territorio_vinculos_lote_edificacao.sql","20261224135224_20261224005408_territorio_classificacao_uso_acs.sql","20261224135342_20261224005827_territorio_versionamento_cartografico.sql","20261224135516_20261224010349_territorio_admin_cartografia.sql"];
let passed=0;const pass=n=>{passed++;console.log("PASS",n);};
const db=new PGlite({extensions:{postgis}});
const read=async(t,p={})=>(await db.query("SELECT public.territorio_admin_consultar($1,$2::jsonb) AS r",[t,JSON.stringify(p)])).rows[0].r;
const cmd=async(t,p={})=>(await db.query("SELECT public.territorio_admin_comando($1,$2::jsonb) AS r",[t,JSON.stringify(p)])).rows[0].r;
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const hash="d".repeat(64),parser="1.1.0";
const testManifest={arquivo_sha256:hash,arquivo_nome:"fixture-grande.dxf",arquivo_tamanho:1000,srid_original:0,srid_candidato:null,parser_versao:parser,
 contornos:Array.from({length:251},(_,i)=>({entidade_indice:i+1,camada:i<150?"Lotes_Urbanos":"Edificacoes",handle:String(i+1),pontos_brutos:[],atributos_brutos:{},status_extracao:"extraido",motivo_revisao:null,original_wkt:`POLYGON((${i} 0,${i} 0.5,${i+0.5} 0.5,${i+0.5} 0,${i} 0))`}))};
async function inspectManifest(m){
 await actor(db,UA);
 const t0=performance.now();const result=await cmd("IMPORTAR_MANIFESTO",{manifesto:m,confirmacao:"IMPORTAR_ORIGEM"});
 const msImport=Math.round(performance.now()-t0);
 assert.equal(result.contornos,m.contornos.length);
 const all=new Map();let pages=0,elapsed=0;
 for(let offset=0;offset<m.contornos.length;offset+=100){
  const t=performance.now();const data=await read("FEICOES",{arquivo_sha256:m.arquivo_sha256,parser_versao:m.parser_versao,offset});
  elapsed+=performance.now()-t;pages++;
  assert.equal(data.total,m.contornos.length);assert.ok(data.items.length<=100);
  for(const row of data.items){
   assert.ok(!all.has(row.entidade_indice),"duplicate contour over pages");
   assert.equal(row.lote_id,null);assert.equal(row.edificacao_id,null);assert.equal(row.decisao,null);
   all.set(row.entidade_indice,{camada:row.camada,valida:row.valida});
  }
 }
 assert.equal(all.size,m.contornos.length);
 assert.deepEqual([...all.keys()],m.contornos.map(c=>c.entidade_indice).slice().sort((a,b)=>a-b));
 console.log("INTEGRATED_PAGING",JSON.stringify({contornos:all.size,pages,import_ms:msImport,read_ms:Math.round(elapsed)}));
 const counts={lotsValid:0,buildingsValid:0,buildingsInvalid:0,lotsInvalid:0,review:0};
 for(const r of all.values()){
  if(r.valida===null)counts.review++;
  else if(r.camada==="Lotes_Urbanos")counts[r.valida?"lotsValid":"lotsInvalid"]++;
  else if(r.camada==="Edificacoes")counts[r.valida?"buildingsValid":"buildingsInvalid"]++;
 }
 assert.equal((await read("PUBLICADA")).total,0);
 await actor(db,UB);
 assert.equal((await read("FEICOES",{arquivo_sha256:m.arquivo_sha256,parser_versao:m.parser_versao})).total,0);
 await actor(db,UC);
 await assert.rejects(()=>read("FEICOES",{arquivo_sha256:m.arquivo_sha256,parser_versao:m.parser_versao}),e=>e.code==="42501");
 await actor(db,null,"owner");
 assert.equal((await one("SELECT count(*)::int AS n FROM public.municipal_lots")).n,0);
 assert.equal((await one("SELECT count(*)::int AS n FROM public.municipal_buildings")).n,0);
 assert.equal((await one("SELECT count(*)::int AS n FROM public.municipal_building_lot_links")).n,0);
 assert.equal((await one("SELECT count(*)::int AS n FROM territorio_previa.versoes_cartograficas")).n,0);
 assert.equal((await one("SELECT count(*)::int AS n FROM public.census_households")).n,0);
 return counts;
}
try{
 await init(db);await db.exec(phase12);
 for(const p of migrations)await db.exec(await load(p));
 pass("full real migration chain 1.1–1.7 applies to isolated synthetic legacy fixture");
 const c=await inspectManifest(testManifest);
 assert.deepEqual(c,{lotsValid:150,buildingsValid:101,buildingsInvalid:0,lotsInvalid:0,review:0});
 pass("251 contours imported transactionally with paging and no missing/duplicate entity");
 pass("other municipality and nonmanager cannot inspect staged manifest");
 pass("no permanent cadastral identities or publications created by import");
 if(process.argv[2]){
  const m=JSON.parse(await fs.readFile(process.argv[2],"utf8"));
  assert.equal(m.srid_original,0);
  const counts=await inspectManifest(m);
  console.log("DXF_INTEGRATED_COUNTS",JSON.stringify(counts));
  if(m.arquivo_sha256==="7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1")assert.deepEqual(counts,{lotsValid:1567,buildingsValid:2735,buildingsInvalid:38,lotsInvalid:0,review:0});
  pass("private DXF manifest loaded and paginated across admin command contract");
  pass("DXF valid/invalid contours preserved, no identities, links, households or published version");
 }else console.log("SKIP_DXF_OPTIONAL: sem manifesto privado; 2 verificações adicionais não executadas.");
 assert.equal((await one("SELECT count(*)::int AS n FROM public.census_map_imports")).n,3);
 assert.equal((await one("SELECT count(*)::int AS n FROM public.census_map_lots")).n,3);
 pass("legacy map sentinels unchanged throughout");
} finally{await db.close();}
console.log("PASS_TOTAL",passed);
