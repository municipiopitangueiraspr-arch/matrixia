import {PGlite} from "@electric-sql/pglite";
import {postgis} from "@electric-sql/pglite-postgis";
import fs from "node:fs/promises";import assert from "node:assert/strict";
import {initHealth,applyHealthPhase2,actor,TA,TB,HA,HB,AA,AB,CA,CB,OUT,id} from "./fixtures-saude.mjs";
const db=new PGlite({extensions:{postgis}});let passed=0;
const pass=n=>{passed++;console.log("PASS",n)};
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const ctx=()=>one("SELECT * FROM public.health_acs_field_context()");
const map=(c,o=0,l=50)=>one("SELECT public.health_acs_field_map($1,$2,$3,$4,$5) AS x",[c.microarea_id,c.assignment_id,c.map_version_id,o,l]);
async function fail(fn,code,n){await assert.rejects(fn,e=>{assert.equal(e.code,code,e.message);return true});pass(n)}
const a=id(101),b=id(102),ua=id(103),ub=id(104),ta=id(105),tb=id(106),pa=id(107),pb=id(108),la=id(301),lb=id(302),la2=id(303),va=id(401),vb=id(402),ba=id(501),ba2=id(502),bb=id(503);
try {
 await initHealth(db);await applyHealthPhase2(db);
 await db.exec(`CREATE SCHEMA extensions;CREATE EXTENSION postgis SCHEMA extensions;
 CREATE TABLE public.municipal_lots(id uuid PRIMARY KEY,municipio_id uuid NOT NULL REFERENCES public.municipios,registry_code text,registration_status text,property_type_code text,UNIQUE(municipio_id,id));
 INSERT INTO public.municipal_lots VALUES ('${la}','${TA}','A-01','CONFIRMADO','RESIDENCIAL'),('${la2}','${TA}','A-02','CONFIRMADO','COMERCIAL'),('${lb}','${TB}','B-01','CONFIRMADO','RESIDENCIAL');
 CREATE FUNCTION territorio_previa.bloquear_reescrita_origem() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'imutável' USING ERRCODE='23514'; END$$;
 CREATE TABLE public.municipal_buildings(id uuid,municipio_id uuid,registration_status text,PRIMARY KEY(municipio_id,id));
 INSERT INTO public.municipal_buildings VALUES ('${ba}','${TA}','CONFIRMADA'),('${ba2}','${TA}','PENDENTE'),('${bb}','${TB}','CONFIRMADA');
 CREATE TABLE public.municipal_building_lot_links(municipio_id uuid,municipal_lot_id uuid,municipal_building_id uuid);
 INSERT INTO public.municipal_building_lot_links VALUES ('${TA}','${la}','${ba}'),('${TA}','${la}','${ba2}'),('${TB}','${lb}','${bb}');
 CREATE TABLE territorio_previa.versoes_cartograficas(municipio_id uuid,id uuid,estado text,PRIMARY KEY(municipio_id,id));
 INSERT INTO territorio_previa.versoes_cartograficas VALUES ('${TA}','${va}','PUBLICADA'),('${TB}','${vb}','PUBLICADA');
 CREATE TABLE territorio_previa.versao_cartografica_feicoes(municipio_id uuid,versao_id uuid,municipal_lot_id uuid,municipal_building_id uuid,decisao text,geometria_wgs84 extensions.geometry(Polygon,4326));
 INSERT INTO territorio_previa.versao_cartografica_feicoes VALUES
 ('${TA}','${va}','${la}',null,'INCLUIR',extensions.ST_GeomFromText('POLYGON((0 0,0 1,1 1,1 0,0 0))',4326)),
 ('${TA}','${va}','${la2}',null,'INCLUIR',extensions.ST_GeomFromText('POLYGON((1 0,1 1,2 1,2 0,1 0))',4326)),
 ('${TA}','${va}',null,'${ba}','INCLUIR',extensions.ST_GeomFromText('POLYGON((0.1 0.1,0.1 0.2,0.2 0.2,0.2 0.1,0.1 0.1))',4326)),
 ('${TB}','${vb}','${lb}',null,'INCLUIR',extensions.ST_GeomFromText('POLYGON((2 0,2 1,3 1,3 0,2 0))',4326));
 CREATE FUNCTION territorio_previa.avaliar_uso_acs_lote(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN $2='${la2}' THEN 'NAO_RESIDENCIAL' ELSE 'RESIDENCIAL_POTENCIAL' END $$;
 CREATE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'REVISAR'::text $$;`);
 for(const name of ["20261224135916_20261224020046_saude_microareas_lotes_acs.sql","20261224140004_20261224020523_acs_reconhecimento_microarea.sql"]) await db.exec(await fs.readFile(new URL("../../supabase/migrations/"+name,import.meta.url),"utf8"));
 for(const [m,u,t,p,ar,uid] of [[HA,ua,ta,pa,a,3],[HB,ub,tb,pb,b,4]]){
 await db.query("INSERT INTO public.health_establishments(id,municipality_id,name,establishment_type) VALUES($1,$2,'UBS','UBS')",[u,m]);
 await db.query("INSERT INTO public.health_teams(id,municipality_id,establishment_id,name,team_type) VALUES($1,$2,$3,'Equipe','ESF')",[t,m,u]);
 await db.query("INSERT INTO public.health_professionals(id,municipality_id,user_id,full_name,professional_category) VALUES($1,$2,$3,'ACS','ACS')",[p,m,uid]);
 await db.query("INSERT INTO public.health_microareas(id,municipality_id,team_id,code,name) VALUES($1,$2,$3,'01','Área')",[ar,m,t]);}
 await actor(db,AA);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(601),la,a]);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(602),la2,a]);
 const ass=(await one("SELECT public.health_acs_assign_area($1,$2,'2026-01-01',null) AS id",[pa,a])).id;
 await fail(ctx,"42501","manager cannot masquerade as field ACS");
 await actor(db,AB);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(603),lb,b]);await db.query("SELECT public.health_acs_assign_area($1,$2,'2026-01-01',null)",[pb,b]);
 await actor(db,CA);const c=await ctx();assert.equal(c.microarea_id,a);assert.equal(c.map_version_id,va);assert.equal(c.assignment_id,ass);pass("current area and published version derived from real session");
 const p=(await map(c)).x;assert.equal(p.total,2);assert.equal(p.items.length,2);assert.equal(p.items[0].id,la);assert.equal(p.items[0].edificacoes.length,2);assert.equal(p.items[0].edificacoes[0].geometria.type,"Polygon");assert.equal(p.items[0].edificacoes[1].geometria,null);assert.equal(p.items[1].edificacoes.length,0);pass("two distinct building identities and missing geometry represented without invention");
 assert.equal(p.items[1].elegibilidade,"NAO_RESIDENCIAL");assert.equal(p.items[0].etapa1,"NAO_AVALIADO");assert.equal(p.items[0].etapa2,"NAO_AVALIADO");pass("non-residential and not-yet-verified stages differentiated");
 assert.equal((await map(c,1,1)).x.items[0].id,la2);pass("bounded stable pagination");
 await fail(()=>map({...c,microarea_id:b}),"40001","cannot query another area");
 await fail(()=>map({...c,map_version_id:vb}),"40001","cannot query other version");
 await fail(()=>map({...c,assignment_id:id(999)}),"40001","cannot impersonate assignment");
 await fail(()=>map(c,0,101),"23514","page is bounded");
 await actor(db,CB);const c2=await ctx();assert.equal((await map(c2)).x.items[0].id,lb);pass("other ACS gets exclusively own area");
 await actor(db,OUT);await fail(ctx,"42501","unassigned user denied context");
 await actor(db,AA);await db.query("UPDATE public.health_professional_assignments SET active=false,valid_until=CURRENT_DATE WHERE id=$1",[ass]);
 await actor(db,CA);await fail(()=>map(c),"42501","revoked assignment cannot reload previously authorized map");
 await actor(db,null,"anon");await fail(ctx,"42501","anonymous client denied");
 await actor(db,null,"service_role");await fail(ctx,"42501","service role denied field endpoint");
}finally{await db.close()}
console.log("PASS_TOTAL",passed)
