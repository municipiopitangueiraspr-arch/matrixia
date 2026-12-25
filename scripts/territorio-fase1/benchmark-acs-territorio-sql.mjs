// Measures actual old/new SQL map functions with synthetic data and an instrumented
// building-progress helper. No production DB, claims or coordinates.
import {PGlite} from "@electric-sql/pglite";
import {postgis} from "@electric-sql/pglite-postgis";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const db=new PGlite({extensions:{postgis}});const load=name=>fs.readFile(new URL("../../supabase/migrations/"+name,import.meta.url),"utf8");
const [m,t,a,ass,v]=Array.from({length:5},(_,i)=>"00000000-0000-4000-8000-"+String(i+1).padStart(12,"0"));
const med=x=>x.slice().sort((a,b)=>a-b)[Math.floor(x.length/2)];const total=1567;
try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA app_private;CREATE SCHEMA territorio_previa;CREATE SCHEMA extensions;CREATE EXTENSION postgis SCHEMA extensions;
 CREATE TABLE public.municipal_lots(id uuid,municipio_id uuid,registry_code text,street_name text,address_number text,neighborhood_name text,property_type_code text,registration_status text,PRIMARY KEY(municipio_id,id));
 CREATE TABLE public.health_microarea_lot_links(municipio_id uuid,municipality_id uuid,microarea_id uuid,municipal_lot_id uuid,version integer,PRIMARY KEY(municipio_id,municipal_lot_id));
 CREATE INDEX bench_area_idx ON public.health_microarea_lot_links(municipio_id,microarea_id,municipal_lot_id);
 CREATE TABLE public.municipal_buildings(id uuid,municipio_id uuid,registration_status text,PRIMARY KEY(municipio_id,id));
 CREATE TABLE public.municipal_building_lot_links(municipio_id uuid,municipal_lot_id uuid,municipal_building_id uuid,PRIMARY KEY(municipio_id,municipal_building_id));
 CREATE INDEX bench_building_lot_idx ON public.municipal_building_lot_links(municipio_id,municipal_lot_id);
 CREATE TABLE territorio_previa.versao_cartografica_feicoes(municipio_id uuid,versao_id uuid,municipal_lot_id uuid,municipal_building_id uuid,decisao text,geometria_wgs84 extensions.geometry(Polygon,4326));
 CREATE INDEX bench_map_lot_idx ON territorio_previa.versao_cartografica_feicoes(municipio_id,versao_id,municipal_lot_id) WHERE municipal_lot_id IS NOT NULL;
 CREATE INDEX bench_map_building_idx ON territorio_previa.versao_cartografica_feicoes(municipio_id,versao_id,municipal_building_id) WHERE municipal_building_id IS NOT NULL;
 CREATE TABLE app_private.acs_territory_observations(municipio_id uuid,microarea_id uuid,lot_id uuid,revision integer,observed_use text,PRIMARY KEY(municipio_id,microarea_id,lot_id,revision));
 CREATE TABLE public.census_households(canonical_municipality_id uuid,canonical_municipio_id uuid,municipal_lot_id uuid,municipal_building_id uuid,id uuid,active boolean);
 CREATE TABLE public.census_families(canonical_municipality_id uuid,household_id uuid,id uuid,active boolean);
 CREATE TABLE app_private.acs_identity_reviews(family_id uuid,status text);
 CREATE TABLE app_private.acs_member_movements(source_family_id uuid,status text);
 CREATE FUNCTION app_private.governance_acs_require(VARIADIC ts text[]) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF current_setting('fixture.allow',true) IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501';END IF;END$$;
 CREATE FUNCTION app_private.health_acs_field_context() RETURNS TABLE(municipality_id uuid,municipio_id uuid,microarea_id uuid,assignment_id uuid,map_version_id uuid) LANGUAGE sql STABLE AS $$ SELECT '${m}'::uuid,'${t}'::uuid,'${a}'::uuid,'${ass}'::uuid,'${v}'::uuid $$;
 CREATE FUNCTION territorio_previa.avaliar_uso_acs_lote(uuid,uuid) RETURNS text LANGUAGE sql STABLE AS $$SELECT 'RESIDENCIAL_POTENCIAL'::text$$;
 CREATE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) RETURNS text LANGUAGE sql STABLE AS $$SELECT 'RESIDENCIAL_POTENCIAL'::text$$;
 CREATE FUNCTION app_private.acs_building_progress(uuid,uuid,uuid,uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$BEGIN RAISE NOTICE 'bench-progress-building';RETURN jsonb_build_object('etapa1','PARCIAL','etapa2','NAO_AVALIADO');END$$;
 INSERT INTO public.municipal_lots SELECT md5('lot'||i)::uuid,'${t}',lpad(i::text,5,'0'),'Rua sintética','10','Bairro sintético','DOMICILIO','CONFIRMADO' FROM generate_series(1,${total})g(i);
 INSERT INTO public.health_microarea_lot_links SELECT '${t}','${m}','${a}',id,1 FROM public.municipal_lots;
 INSERT INTO public.municipal_buildings SELECT md5('building'||i||':'||j)::uuid,'${t}','CONFIRMADA' FROM generate_series(1,${total})g(i) CROSS JOIN generate_series(1,2)h(j);
 INSERT INTO public.municipal_building_lot_links SELECT '${t}',md5('lot'||i)::uuid,md5('building'||i||':'||j)::uuid FROM generate_series(1,${total})g(i) CROSS JOIN generate_series(1,2)h(j);
 INSERT INTO territorio_previa.versao_cartografica_feicoes SELECT '${t}','${v}',id,null,'INCLUIR',extensions.ST_MakeEnvelope(0,0,1,1,4326) FROM public.municipal_lots;
 INSERT INTO territorio_previa.versao_cartografica_feicoes SELECT '${t}','${v}',null,id,'INCLUIR',extensions.ST_MakeEnvelope(.1,.1,.2,.2,4326) FROM public.municipal_buildings;
 SET fixture.allow='yes'; ANALYZE;
 `);
 const oldProgress=await load("20261224140612_20261224040443_acs_progresso_cadastral.sql");
 await db.exec(oldProgress.slice(oldProgress.indexOf("CREATE FUNCTION app_private.acs_lot_progress("),oldProgress.indexOf("CREATE FUNCTION app_private.health_acs_building_progress(")));
 const oldMap=await load("20261225124018_acs_operacional_reconhecimento.sql");
 await db.exec(oldMap.slice(oldMap.indexOf("CREATE OR REPLACE FUNCTION app_private.health_acs_field_map("),oldMap.indexOf("-- Gestão de lotes permanentes")));
 async function sample(){
   let notices=0;const start=performance.now();
   const res=await db.query("SELECT app_private.health_acs_field_map($1,$2,$3,700,100) x",[a,ass,v],{onNotice:n=>{if(n.message==="bench-progress-building")notices++;}});
   return {ms:performance.now()-start,buildingProgressCalls:notices,payload:res.rows[0].x};
 }
 const before=[];for(let i=0;i<4;i++)before.push(await sample());
 await db.exec(await load("20261225140834_acs_operacional_mapas_desempenho.sql"));
 const after=[];for(let i=0;i<4;i++)after.push(await sample());
 const {scope_revision,...payload}=after[0].payload;assert.deepEqual(payload,before[0].payload);
 assert.ok(scope_revision);assert.equal(after[0].buildingProgressCalls,200);
 assert.ok(before[0].buildingProgressCalls>after[0].buildingProgressCalls);
 const stats=r=>({warmMedianMs:med(r.slice(1).map(x=>x.ms)),buildingProgressCalls:r[0].buildingProgressCalls,rawMs:r.map(x=>x.ms)});
 console.log("SQL_BENCHMARK",JSON.stringify({syntheticLots:total,syntheticBuildings:total*2,pageOffset:700,pageLimit:100,before:stats(before),after:stats(after),payloadParity:true}));
}finally{await db.close()}
