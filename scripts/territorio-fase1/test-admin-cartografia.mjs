// Isolated actual SQL API fixture. No URL, token, DXF or municipal data.
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {phase12,A,B,UA,UB,UC,id,init,actor} from "./fixtures-territorio.mjs";
const load=n=>fs.readFile(new URL("../../supabase/migrations/"+n,import.meta.url),"utf8");
const phases=await Promise.all(["20261224135029_20261224000933_territorio_edificacoes_permanentes.sql","20261224135126_20261224004226_territorio_vinculos_lote_edificacao.sql","20261224135224_20261224005408_territorio_classificacao_uso_acs.sql","20261224135342_20261224005827_territorio_versionamento_cartografico.sql","20261224135516_20261224010349_territorio_admin_cartografia.sql"].map(load));
const db=new PGlite({extensions:{postgis}});
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
let passed=0;const pass=n=>{passed++;console.log("PASS",n);};
async function rejects(fn,code,n){await assert.rejects(fn,e=>{assert.equal(e.code,code,e.message);return true;});pass(n);}
const read=async(tipo,f={})=>(await one("SELECT public.territorio_admin_consultar($1,$2::jsonb) AS r",[tipo,JSON.stringify(f)])).r;
const cmd=async(acao,p={})=>(await one("SELECT public.territorio_admin_comando($1,$2::jsonb) AS r",[acao,JSON.stringify(p)])).r;
const hash="e".repeat(64),hash2="f".repeat(64),parser="1.1.0";
const poly="POLYGON((-52 -23,-52 -22.9,-51.9 -22.9,-51.9 -23,-52 -23))";
const building="POLYGON((-51.99 -22.99,-51.99 -22.98,-51.98 -22.98,-51.98 -22.99,-51.99 -22.99))";
const contour=(entidade_indice,camada,original_wkt)=>({entidade_indice,camada,handle:String(entidade_indice),pontos_brutos:[],atributos_brutos:{},status_extracao:"extraido",motivo_revisao:null,original_wkt});
const manifest={arquivo_sha256:hash,arquivo_nome:"synthetic-fixture.dxf",arquivo_tamanho:100,parser_versao:parser,srid_candidato:4326,srid_original:0,contornos:[contour(1,"Lotes_Urbanos",poly),contour(2,"Edificacoes",building)]};
try{
 await init(db);await db.exec(phase12);for(const p of phases)await db.exec(p);
 pass("admin migration applies after previous phases");
 await db.exec(await load("20261225131806_acs_operacional_referencias_auxiliares_dxf.sql"));
 const opSQL=await load("20261225124018_acs_operacional_reconhecimento.sql");
 await db.exec("BEGIN;"+opSQL.split("-- Registro em lote continua exigindo seleção e decisão humana para cada contorno.")[1]);
 const batch=async(items,conf="NOVAS_IDENTIDADES_REVISADAS")=>(await one("SELECT public.territorio_admin_registrar_identidades_selecionadas($1,$2,$3::jsonb,$4,$5) AS r",[hash,parser,JSON.stringify(items),"Conferência fixture",conf])).r;

 await actor(db,UA);
 assert.deepEqual((await read("RESUMO")).importacoes,[]);
 pass("manager reads own empty context");
 await rejects(()=>read("RESUMO",{municipio_id:B}),"23514","tenant cannot be supplied by browser");
 await rejects(()=>cmd("IMPORTAR_MANIFESTO",{manifesto:manifest}),"23514","explicit import confirmation required");
 await rejects(()=>cmd("IMPORTAR_MANIFESTO",{manifesto:{...manifest,arquivo_sha256:hash2,contornos:[...manifest.contornos,contour(2,"Edificacoes",building)]},confirmacao:"IMPORTAR_ORIGEM"}),"23505","invalid duplicate import rows rollback atomically");
 assert.deepEqual((await read("RESUMO")).importacoes,[]);
 pass("failed import left no manifest or contour rows");
 const result=await cmd("IMPORTAR_MANIFESTO",{manifesto:manifest,confirmacao:"IMPORTAR_ORIGEM"});assert.equal(result.contornos,2);
 assert.equal((await read("RESUMO")).importacoes[0].total,2);pass("valid manifest imported solely into manager tenant");
 const aux=[{entidade_indice:3,camada:"Sistema_Viario",tipo:"LWPOLYLINE",handle:"road",fechado:false,rotulo:null,pontos_brutos:[[1,1,0,0,0],[2,2,0,0,0]],geometria:{type:"LineString",coordinates:[[1,1],[2,2]]},status_extracao:"extraido",motivo_revisao:null},{entidade_indice:4,camada:"Sistema_Viario",tipo:"MTEXT",handle:"label",fechado:false,rotulo:"Rua sintética",pontos_brutos:[[2,2,0]],geometria:{type:"Point",coordinates:[2,2]},status_extracao:"extraido",motivo_revisao:null},{entidade_indice:5,camada:"Perimetro_Urbano_2025",tipo:"LWPOLYLINE",handle:"bound",fechado:true,rotulo:null,pontos_brutos:[[0,0,0,0,0],[2,0,0,0,0],[2,2,0,0,0]],geometria:{type:"LineString",coordinates:[[0,0],[2,0],[2,2],[0,0]]},status_extracao:"extraido",motivo_revisao:null}];
 const auxImport=(items=aux,confirm="REFERENCIAS_NAO_AUTORITATIVAS")=>one("SELECT public.territorio_aux_importar($1,$2,'1.0.0',100,0,$3,$4) x",[hash,parser,JSON.stringify(items),confirm]);
 const auxList=async()=> (await one("SELECT public.territorio_aux_listar($1,$2) x",[hash,parser])).x;
 await rejects(()=>auxImport(aux,"NAO"),"23514","auxiliary import needs separate explicit confirmation");
 await rejects(()=>auxImport([aux[0],{...aux[1],geometria:{type:"Point",coordinates:[9,9]}}]),"23514","tampered preview rolls back entire auxiliary import");
 assert.deepEqual(await auxList(),[]);pass("auxiliary failed import leaves no references");
 assert.equal((await auxImport()).x,3);const refs=await auxList();assert.equal(refs.length,3);assert.equal(refs[1].rotulo,"Rua sintética");assert.equal(refs[2].geometria.type,"LineString");pass("road, independent label and raw perimeter preview imported");
 await rejects(()=>auxImport(),"23505","auxiliary origin cannot be overwritten");
 const reviewAux=(revision=0,operation=id(910),reason="Conferida visualmente")=>one("SELECT public.territorio_aux_revisar($1,$2,4,$3,$4,'CONFERIDA',$5) x",[hash,parser,revision,operation,reason]);
 assert.equal((await reviewAux()).x.revision,1);assert.equal((await reviewAux()).x.replay,true);await rejects(()=>reviewAux(0,id(911)),"40001","auxiliary revision conflict");assert.equal((await auxList())[1].revisao,1);pass("auxiliary review immutable and idempotent");

 await rejects(()=>cmd("IMPORTAR_MANIFESTO",{manifesto:manifest,confirmacao:"IMPORTAR_ORIGEM"}),"23505","duplicate import cannot overwrite raw");
 const raw=await read("FEICOES",{arquivo_sha256:hash,parser_versao:parser});
 assert.equal(raw.total,2);assert.equal(raw.items[0].valida,true);assert.equal(raw.items[0].geometria_bruta.type,"Polygon");
 pass("scoped raw review page exposes geometric preview");
 const items=[{entidade_indice:1,tipo:"LOTE"},{entidade_indice:2,tipo:"EDIFICACAO"}];
 await rejects(()=>batch(items,"NAO"),"23514","new identities batch needs explicit review");
 await rejects(()=>batch([items[0],{entidade_indice:2,tipo:"WRONG"}]),"23514","new identities batch rollback if invalid item");
 assert.equal((await read("FEICOES",{arquivo_sha256:hash,parser_versao:parser})).items[0].lote_id,null);pass("rollback leaves contour identity unchanged");
 const ids=await batch(items);const l=ids[0].id,b=ids[1].id;

 assert.ok(l&&b);pass("manager can explicitly register stable lot and building identities");
 await cmd("CLASSIFICAR_LOTE",{lote_id:l,versao_lote:1,property_type_code:"DOMICILIO",justificativa:"fixture"});
 const cand=await read("EDIFICACAO",{edificacao_id:b,arquivo_sha256:hash,parser_versao:parser});
 assert.deepEqual(cand.candidatos.map(x=>x.municipal_lot_id),[l]);
 pass("private spatial suggestion exposed only through scoped review DTO");
 await cmd("REVISAR_VINCULO",{operacao_id:id(900),edificacao_id:b,lote_id:l,decisao:"VINCULAR",versao_vinculo:0,versao_edificacao:1,versao_lote:2,justificativa:"fixture"});
 await cmd("REVISAR_USO_EDIFICACAO",{operacao_id:id(901),edificacao_id:b,property_type_code:"DOMICILIO",ocupacao:"OCUPADA",versao_uso:0,versao_edificacao:1,justificativa:"fixture"});
 assert.equal((await read("EDIFICACAO",{edificacao_id:b,arquivo_sha256:hash,parser_versao:parser})).elegibilidade,"RESIDENCIAL_POTENCIAL");
 pass("authorized lot/building classification and reviewed relation");
 const v=id(801);await cmd("ABRIR_VERSAO",{versao_id:v,arquivo_sha256:hash,parser_versao:parser,justificativa:"fixture"});
 await rejects(()=>cmd("CONFIRMAR_CRS",{versao_id:v,versao_estado:1,srid:4326,evidencia:"fixture"}),"23514","explicit CRS confirmation required");
 await cmd("CONFIRMAR_CRS",{versao_id:v,versao_estado:1,srid:4326,evidencia:"fixture degrees",confirmacao:"CONFIRMO_CRS"});
 await rejects(()=>cmd("REVISAR_FEICOES_EM_LOTE",{versao_id:v,confirmacao:"REVISAR_SELECAO",decisoes:[{entidade_indice:1,decisao:"INCLUIR",lote_id:l,justificativa:"fixture"},{entidade_indice:2,decisao:"INCLUIR",lote_id:l,justificativa:"wrong identity"}]}),"23514","batch review rejects mismatch atomically");
 assert.equal((await read("FEICOES",{arquivo_sha256:hash,parser_versao:parser,versao_id:v})).items[0].decisao,null);
 await cmd("REVISAR_FEICOES_EM_LOTE",{versao_id:v,confirmacao:"REVISAR_SELECAO",decisoes:[{entidade_indice:1,decisao:"INCLUIR",lote_id:l,justificativa:"fixture"},{entidade_indice:2,decisao:"INCLUIR",edificacao_id:b,justificativa:"fixture"}]});
 pass("explicit reviewed batch selection applies successfully");
 assert.equal((await read("FEICOES",{arquivo_sha256:hash,parser_versao:parser,versao_id:v})).items[0].decisao,"INCLUIR");
 pass("authorized version review explicit and visible");
 assert.ok((await read("COMPARAR",{versao_id:v})).comparacao.every(x=>x.mudanca==="ADICIONADA"));
 pass("comparison scoped to current municipality and baseline");
 await cmd("APROVAR_VERSAO",{versao_id:v,versao_estado:2,justificativa:"fixture",confirmacao:"APROVAR_VERSAO"});
 await rejects(()=>cmd("PUBLICAR_VERSAO",{versao_id:v,versao_estado:3,publicada_esperada:null,justificativa:"fixture"}),"23514","publish requires explicit confirmation");
 await cmd("PUBLICAR_VERSAO",{versao_id:v,versao_estado:3,publicada_esperada:null,justificativa:"fixture",confirmacao:"PUBLICAR_VERSAO"});
 const p=await read("PUBLICADA");assert.equal(p.total,2);assert.equal(p.versao_id,v);assert.ok(p.items.every(x=>x.geometria_wgs84.type==="Polygon"));
 pass("manager sees governed published map, not raw staging");
 await actor(db,UB);
 await rejects(auxList,"42501","other municipality cannot inspect auxiliary references");
 assert.deepEqual((await read("RESUMO")).importacoes,[]);
 assert.equal((await read("PUBLICADA")).total,0);
 await rejects(()=>read("EDIFICACAO",{edificacao_id:b,arquivo_sha256:hash,parser_versao:parser}),"42501","other municipality cannot inspect building");
 await rejects(()=>cmd("APROVAR_VERSAO",{versao_id:v,versao_estado:4,justificativa:"fixture",confirmacao:"APROVAR_VERSAO"}),"40001","other municipality cannot change version");
 pass("other tenant cannot list or view first manager map");
 await actor(db,UC);
 await rejects(auxList,"42501","nonmanager cannot inspect auxiliary references");
 await rejects(()=>read("RESUMO"),"42501","nonmanager denied query");
 await rejects(()=>cmd("IMPORTAR_MANIFESTO",{manifesto:manifest,confirmacao:"IMPORTAR_ORIGEM"}),"42501","nonmanager denied write");
 for(const role of ["anon","service_role"]) {
   await actor(db,null,role);
   await rejects(auxList,"42501",role+" denied auxiliary references");
   await rejects(()=>read("RESUMO"),"42501",role+" denied admin query");
   await rejects(()=>cmd("IMPORTAR_MANIFESTO",{manifesto:manifest,confirmacao:"IMPORTAR_ORIGEM"}),"42501",role+" denied admin command");
 }
 await actor(db,UA);
 await rejects(()=>db.query("SELECT * FROM territorio_previa.contornos"),"42501","staging not directly accessible");
 await rejects(()=>db.query("SELECT territorio_previa.abrir_versao_cartografica($1,$2,$3,$4,'fixture')",[A,id(999),hash,parser]),"42501","private function still inaccessible");
 if(process.argv[2]){
   const realManifest=JSON.parse(await fs.readFile(process.argv[2],"utf8"));
   if(!Array.isArray(realManifest.referencias_auxiliares)){console.log("SKIP manifesto sem referências auxiliares; gere novamente com extrator atualizado.");}else{
   assert.equal(realManifest.srid_original,0);assert.equal(realManifest.auxiliares_versao,"1.0.0");
   await cmd("IMPORTAR_MANIFESTO",{manifesto:realManifest,confirmacao:"IMPORTAR_ORIGEM"});
   const result=(await one("SELECT public.territorio_aux_importar($1,$2,$3,$4,0,$5,'REFERENCIAS_NAO_AUTORITATIVAS') x",[realManifest.arquivo_sha256,realManifest.parser_versao,realManifest.auxiliares_versao,realManifest.arquivo_tamanho,JSON.stringify(realManifest.referencias_auxiliares)])).x;
   assert.equal(result,227);
   const stored=(await one("SELECT public.territorio_aux_listar($1,$2) x",[realManifest.arquivo_sha256,realManifest.parser_versao])).x;
   assert.equal(stored.filter(x=>x.camada==="Sistema_Viario"&&x.tipo==="LWPOLYLINE").length,71);
   assert.equal(stored.filter(x=>x.camada==="Sistema_Viario"&&x.tipo==="MTEXT").length,55);
   assert.equal(stored.filter(x=>x.camada==="Perimetro_Urbano_2025").length,4);
   assert.equal(stored.filter(x=>x.camada==="Meio_Fio").length,97);
   assert.ok(stored.every(x=>x.revisao===0));pass("private DXF 227 auxiliary references validated unreviewed in isolated fixture");
 } }
 await actor(db,null,"owner");
 const audit=await one("SELECT count(*)::int AS n FROM territorio_previa.operacoes_admin_cartografia WHERE municipio_id=$1 AND usuario_auth_id=$2",[A,UA]);
 assert.ok(audit.n>=10);
 pass("successful administrative actions record actual authenticated actor");
 assert.equal((await one("SELECT count(*)::int AS n FROM public.census_households")).n,0);
 assert.equal((await one("SELECT count(*)::int AS n FROM public.census_map_lots")).n,3);
 pass("admin fixture leaves legacy sentinels and households untouched");
}finally{await db.close();}
console.log("PASS_TOTAL",passed);
