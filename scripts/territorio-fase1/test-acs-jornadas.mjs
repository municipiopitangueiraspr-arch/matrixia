import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {postgis} from "@electric-sql/pglite-postgis";
import fs from "node:fs/promises";import assert from "node:assert/strict";
import {initHealth,applyHealthPhase2,actor,TA,TB,HA,HB,AA,AB,CA,CB,OUT,id} from "./fixtures-saude.mjs";
const db=new PGlite({extensions:{postgis,pgcrypto}});let passed=0;
const pass=n=>{passed++;console.log("PASS",n)};
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const ctx=()=>one("SELECT * FROM public.health_acs_field_context()");
const map=(c,o=0,l=50)=>one("SELECT public.health_acs_field_map($1,$2,$3,$4,$5) AS x",[c.microarea_id,c.assignment_id,c.map_version_id,o,l]);
async function fail(fn,code,n){await assert.rejects(fn,e=>{assert.equal(e.code,code,e.message);return true});pass(n)}
const a=id(101),b=id(102),ua=id(103),ub=id(104),ta=id(105),tb=id(106),pa=id(107),pb=id(108),la=id(301),lb=id(302),la2=id(303),va=id(401),vb=id(402),ba=id(501),ba2=id(502),bb=id(503);
try {
 await initHealth(db);await applyHealthPhase2(db);
 await db.exec(`CREATE SCHEMA extensions;CREATE EXTENSION postgis SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions;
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
 CREATE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN $2='${ba}' THEN 'RESIDENCIAL_POTENCIAL' ELSE 'REVISAR' END::text $$;`);
 for(const name of ["20261224135916_20261224020046_saude_microareas_lotes_acs.sql","20261224140004_20261224020523_acs_reconhecimento_microarea.sql"]) await db.exec(await fs.readFile(new URL("../../supabase/migrations/"+name,import.meta.url),"utf8"));
 for(const [m,u,t,p,ar,uid] of [[HA,ua,ta,pa,a,3],[HB,ub,tb,pb,b,4]]){
 await db.query("INSERT INTO public.health_establishments(id,municipality_id,name,establishment_type) VALUES($1,$2,'UBS','UBS')",[u,m]);
 await db.query("INSERT INTO public.health_teams(id,municipality_id,establishment_id,name,team_type) VALUES($1,$2,$3,'Equipe','ESF')",[t,m,u]);
 await db.query("INSERT INTO public.health_professionals(id,municipality_id,user_id,full_name,professional_category) VALUES($1,$2,$3,'ACS','ACS')",[p,m,uid]);
 await db.query("INSERT INTO public.health_microareas(id,municipality_id,team_id,code,name) VALUES($1,$2,$3,'01','Área')",[ar,m,t]);}
 await actor(db,AA);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(601),la,a]);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(602),la2,a]);
 const ass=(await one("SELECT public.health_acs_assign_area($1,$2,'2026-01-01',null) AS id",[pa,a])).id;
 await actor(db,AB);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(603),lb,b]);await db.query("SELECT public.health_acs_assign_area($1,$2,'2026-01-01',null)",[pb,b]);

 await actor(db,null,"owner");
 await db.exec(`CREATE TABLE public.pessoas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipio_id uuid NOT NULL REFERENCES public.municipalities,nome_completo text NOT NULL,situacao_cadastral text NOT NULL DEFAULT 'ativa');
 CREATE TABLE public.pessoa_identificadores(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pessoa_id uuid NOT NULL REFERENCES public.pessoas,tipo text NOT NULL,valor_hash text NOT NULL,situacao text NOT NULL DEFAULT 'ativo');
 CREATE UNIQUE INDEX pessoa_identificadores_ativos_uq ON public.pessoa_identificadores(tipo,valor_hash) WHERE situacao='ativo';
 ALTER TABLE public.pessoas ENABLE ROW LEVEL SECURITY; ALTER TABLE public.pessoa_identificadores ENABLE ROW LEVEL SECURITY;
 GRANT SELECT,INSERT,UPDATE,DELETE ON public.pessoas,public.pessoa_identificadores TO authenticated;
 CREATE POLICY broad_people ON public.pessoas FOR ALL TO authenticated USING (true) WITH CHECK (true);
 CREATE POLICY broad_ids ON public.pessoa_identificadores FOR ALL TO authenticated USING (true) WITH CHECK (true);
 CREATE TABLE public.census_acs_journeys(id uuid PRIMARY KEY); INSERT INTO public.census_acs_journeys VALUES ('${id(740)}');
 ALTER TABLE public.census_acs_journeys ENABLE ROW LEVEL SECURITY;
 GRANT SELECT ON public.census_acs_journeys TO authenticated;
 CREATE POLICY old_journey ON public.census_acs_journeys FOR SELECT TO authenticated USING (true);
 CREATE FUNCTION public.acs_start_journey(text) RETURNS boolean LANGUAGE SQL SECURITY DEFINER AS $$SELECT true$$;
 INSERT INTO public.pessoas(id,municipio_id,nome_completo) VALUES ('${id(701)}','${HA}','Pessoa sintética A'),('${id(702)}','${HB}','Pessoa sintética B');
 INSERT INTO public.pessoa_identificadores(pessoa_id,tipo,valor_hash) VALUES ('${id(701)}','CPF',encode(extensions.digest('52998224725','sha256'),'hex'));`);
 const cpfSource=await fs.readFile(new URL("../../supabase/migrations/20261201000520_biblioteca_pessoas_estrutura.sql",import.meta.url),"utf8");
 await db.exec(cpfSource.slice(cpfSource.indexOf("create or replace function app_private.bib_cpf_valido"),cpfSource.indexOf("create or replace function app_private.bib_validar_pessoa_leitor")));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140121_20261224025838_acs_pessoa_mestre_motor_jornadas.sql",import.meta.url),"utf8"));
 const start=(op,l=la,build=ba,m=va)=>one("SELECT public.health_acs_start_draft($1,$2,$3,$4) AS x",[op,l,build,m]).then(r=>r.x);
 const read=(id)=>one("SELECT public.health_acs_read_draft($1) AS x",[id]).then(r=>r.x);
 const list=()=>one("SELECT public.health_acs_list_drafts() AS x").then(r=>r.x);
 const answer=(d,op,key,value,version=d.version)=>one("SELECT public.health_acs_answer_draft($1,$2,$3,$4,$5::jsonb) AS x",[d.id,version,op,key,JSON.stringify(value)]).then(r=>r.x);
 await actor(db,CA);
 assert.equal((await one("SELECT count(*)::integer AS n FROM public.pessoas")).n,0);
 assert.equal((await one("SELECT count(*)::integer AS n FROM public.pessoa_identificadores")).n,0);pass("ACS cannot browse canonical persons or identifiers by CRUD");
 await fail(()=>db.query("SELECT * FROM app_private.health_acs_resolve_identity('52998224725',null)"),"42501","identity resolver not directly executable");
 await fail(()=>db.query("SELECT * FROM app_private.acs_field_drafts"),"42501","draft table not directly readable");
 await fail(()=>db.query("SELECT public.acs_start_journey('legacy')"),"42501","old definer endpoint retired");
 assert.equal((await one("SELECT count(*)::integer n FROM public.census_acs_journeys")).n,0);pass("old journey table not accessible by ACS");
 // Test-only temporary grant for internal helper; final fixture revokes again.
 await actor(db,null,"owner");await db.exec("GRANT EXECUTE ON FUNCTION app_private.health_acs_resolve_identity(text,text) TO authenticated");
 await actor(db,CA);
 const identity=(cpf,cns=null)=>one("SELECT * FROM app_private.health_acs_resolve_identity($1,$2)",[cpf,cns]);
 assert.equal((await identity(null)).outcome,"SEM_DOCUMENTO");pass("missing documents remain unspecified");
 assert.equal((await identity("529.982.247-25")).pessoa_id,id(701));pass("canonical exact normalized match");
 await fail(()=>identity("11111111111"),"22023","invalid CPF blocked");
 assert.equal((await identity("12345678909")).outcome,"NAO_LOCALIZADO");pass("unregistered valid identifier is not auto-created");
 await actor(db,CB);assert.deepEqual(await identity("52998224725"),{outcome:"REVISAO",pessoa_id:null});pass("cross tenant identity returns no ID");
 await actor(db,null,"owner");await db.exec("REVOKE EXECUTE ON FUNCTION app_private.health_acs_resolve_identity(text,text) FROM authenticated");
 await actor(db,CA);
 await fail(()=>start(id(801),lb,bb,va),"42501","cross tenant building denied");
 await fail(()=>start(id(802),la,ba2,va),"42501","unreviewed building denied");
 await fail(()=>start(id(803),la,ba,vb),"40001","stale map denied");
 let d=await start(id(804));assert.equal(d.flow,"DOMICILIO");assert.equal(d.version,1);assert.equal(d.ready,false);assert.equal(d.questions.length,10);pass("server supplies conversation catalogue and empty draft");
 assert.equal((await start(id(804))).id,d.id);pass("idempotent start");
 await fail(()=>answer(d,id(805),"arbitrary","sensitive"),"22023","unknown keys rejected");
 await fail(()=>answer(d,id(806),"moradores",0),"22023","invalid household count rejected");
 await fail(()=>answer(d,id(807),"moradia","OTHER"),"22023","unknown choice rejected");
 d=await answer(d,id(808),"logradouro","Rua sintética");assert.equal(d.version,2);assert.equal(d.answers.logradouro,"Rua sintética");pass("first answer persists");
 assert.equal((await answer(d,id(808),"logradouro","Rua sintética",1)).version,2);pass("retry no duplicate version");
 await fail(()=>answer(d,id(808),"numero","1",1),"40001","operation reuse on different question denied");
 await fail(()=>answer(d,id(809),"numero","1",1),"40001","stale answer denied");
 assert.equal((await read(d.id)).answers.logradouro,"Rua sintética");assert.equal((await list()).length,1);pass("resume and list server state");
 let n=810;for(const [key,value] of Object.entries({numero:"1",bairro:"Bairro sintético",moradia:"PROPRIA",construcao:"ALVENARIA",agua:"REDE",esgoto:"FOSSA",residuos:"COLETA",moradores:2}))d=await answer(d,id(n++),key,value);
 assert.equal(d.ready,true);assert.equal(d.status,"RASCUNHO");pass("all compulsory questions ready but no official effect");
 await actor(db,CB);assert.equal((await list()).length,0);await fail(()=>read(d.id),"42501","different actor cannot read draft");
 await actor(db,CA);await db.query("SELECT public.health_acs_abandon_draft($1,$2,$3)",[d.id,d.version,id(830)]);
 await db.query("SELECT public.health_acs_abandon_draft($1,$2,$3)",[d.id,d.version,id(830)]);
 await fail(()=>read(d.id),"42501","abandoned draft not retrievable");assert.equal((await list()).length,0);
 await actor(db,null,"owner");assert.deepEqual((await one("SELECT answers FROM app_private.acs_field_drafts WHERE id=$1",[d.id])).answers,{});pass("abandon wipes collected answers and operation retry safe");
 assert.equal((await one("SELECT count(*)::integer n FROM public.pessoas")).n,2);pass("draft has no person or domain side effect");
 await actor(db,AA);assert.equal((await one("SELECT count(*)::integer n FROM public.pessoas")).n,2);pass("existing non-ACS policy behavior unchanged");
 await actor(db,CA);d=await start(id(831));
 await actor(db,AA);await db.query("UPDATE public.health_professional_assignments SET active=false,valid_until=CURRENT_DATE WHERE id=$1",[ass]);
 await actor(db,CA);await fail(()=>read(d.id),"42501","revoked assignment loses resume access");
 await actor(db,null,"anon");await fail(()=>read(d.id),"42501","anonymous denied");
}finally{await db.close()}
console.log("PASS_TOTAL",passed)
