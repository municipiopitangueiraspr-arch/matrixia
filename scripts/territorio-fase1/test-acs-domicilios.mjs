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
 CREATE TABLE public.municipal_lots(id uuid PRIMARY KEY,municipio_id uuid NOT NULL REFERENCES public.municipios,registry_code text,registration_status text,property_type_code text,map_lot_id uuid,UNIQUE(municipio_id,id));
 INSERT INTO public.municipal_lots(id,municipio_id,registry_code,registration_status,property_type_code) VALUES ('${la}','${TA}','A-01','CONFIRMADO','RESIDENCIAL'),('${la2}','${TA}','A-02','CONFIRMADO','COMERCIAL'),('${lb}','${TB}','B-01','CONFIRMADO','RESIDENCIAL');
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

 await db.exec(`CREATE TABLE public.census_households(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),lot_id uuid NOT NULL,label text NOT NULL DEFAULT 'Domicílio',active boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES auth.users,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),
 address_line text,address_number text,address_complement text,neighborhood text,postal_code text,locality text,source text DEFAULT 'municipal_collection',
 version integer NOT NULL DEFAULT 1,property_type text,occupancy_status text,construction_material text,water_supply text,water_treatment text,
 sewage_disposal text,toilet_available text,electricity_access text,garbage_disposal text,municipal_lot_id uuid REFERENCES public.municipal_lots);
 ALTER TABLE public.census_households ENABLE ROW LEVEL SECURITY;
 GRANT SELECT,INSERT,UPDATE,DELETE ON public.census_households TO authenticated;
 CREATE POLICY legacy_household ON public.census_households FOR ALL TO authenticated USING(true) WITH CHECK(true);
 -- Subset of observed active catalogue domains; exercise canonical values
 -- through the same kind of pre-existing structured validation.
 CREATE FUNCTION public.fixture_household_structured() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.occupancy_status IS NOT NULL AND NEW.occupancy_status NOT IN ('PROPRIO','ALUGADO','CEDIDO','OCUPACAO','NAO_INFORMADO','VAGO') THEN RAISE EXCEPTION 'invalid occupancy' USING ERRCODE='23514'; END IF;
 IF NEW.sewage_disposal IS NOT NULL AND NEW.sewage_disposal NOT IN ('REDE_COLETORA','FOSSA_SEPTICA','FOSSA_RUDIMENTAR','CEU_ABERTO','OUTRO','NAO_INFORMADO') THEN RAISE EXCEPTION 'invalid sewage' USING ERRCODE='23514'; END IF;
 RETURN NEW;END$$;
 CREATE TRIGGER fixture_validate_household BEFORE INSERT OR UPDATE ON public.census_households FOR EACH ROW EXECUTE FUNCTION public.fixture_household_structured();
 CREATE TABLE public.census_population_history(id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,entity_id uuid);
 CREATE FUNCTION public.census_record_population_history() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN INSERT INTO public.census_population_history(entity_id) VALUES(CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END);RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;END$$;
 CREATE TRIGGER census_households_population_history AFTER INSERT OR UPDATE OR DELETE ON public.census_households FOR EACH ROW EXECUTE FUNCTION public.census_record_population_history();
 CREATE FUNCTION app_private.census_households_link_municipal_lot() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.lot_id IS NULL THEN RAISE EXCEPTION 'legacy lot required'; END IF; RETURN NEW; END$$;
 CREATE TRIGGER census_households_link_municipal_lot BEFORE INSERT OR UPDATE OF lot_id,municipal_lot_id ON public.census_households FOR EACH ROW EXECUTE FUNCTION app_private.census_households_link_municipal_lot();`);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140236_20261224030532_acs_cadastro_domiciliar_canonico.sql",import.meta.url),"utf8"));
 const start=(op,l=la,build=ba,m=va)=>one("SELECT public.health_acs_start_draft($1,$2,$3,$4) AS x",[op,l,build,m]).then(r=>r.x);
 const answer=(d,op,key,value)=>one("SELECT public.health_acs_answer_draft($1,$2,$3,$4,$5::jsonb) AS x",[d.id,d.version,op,key,JSON.stringify(value)]).then(r=>r.x);
 const commit=(d,op)=>one("SELECT public.health_acs_commit_household($1,$2,$3) AS x",[d.id,d.version,op]).then(r=>r.x);
 const update=(op,h)=>one("SELECT public.health_acs_start_household_update($1,$2,$3) AS x",[op,h,va]).then(r=>r.x);
 const list=(l=la,b=ba,v=va)=>one("SELECT public.health_acs_list_households($1,$2,$3) AS x",[l,b,v]).then(r=>r.x);
 let n=900;
 const responses={unidade:"Casa A",logradouro:"Rua sintética",numero:"1",bairro:"Bairro A",tipo:"URBANA",moradia:"PROPRIO",construcao:"ALVENARIA",agua:"REDE_PUBLICA",tratamento:"FILTRADA",esgoto:"FOSSA_SEPTICA",sanitario:"SIM",energia:"REDE_PUBLICA",residuos:"COLETA_PUBLICA",moradores:3};
 async function fill(d,overrides={}){for(const [key,value] of Object.entries({...responses,...overrides}))d=await answer(d,id(n++),key,value);return d;}
 await actor(db,CA);assert.deepEqual(await list(),[]);pass("map linked building starts without households");
 let d=await start(id(n++));assert.equal(d.revision,2);assert.equal(d.questions.length,16);pass("new draft uses revision 2 catalogue");
 await fail(()=>commit(d,id(n++)),"23514","incomplete draft cannot commit");
 d=await fill(d);const op=id(n++);const h=await commit(d,op);assert.equal(h.status,"EFETIVADO");assert.equal(h.version,1);pass("canonical shared household committed");
 assert.equal((await commit(d,op)).id,h.id);assert.equal((await list()).length,1);pass("commit retry not duplicated");
 await fail(()=>one("SELECT public.health_acs_read_draft($1)",[d.id]),"42501","completed draft closed");
 assert.equal((await one("SELECT count(*)::int AS n FROM public.census_households")).n,0);pass("ACS cannot list direct household table");
 await actor(db,null,"owner");let row=await one("SELECT lot_id,municipal_lot_id,municipal_building_id,declared_residents,canonical_municipality_id FROM public.census_households WHERE id=$1",[h.id]);
 assert.deepEqual(row,{lot_id:null,municipal_lot_id:la,municipal_building_id:ba,declared_residents:3,canonical_municipality_id:HA});pass("shared row uses stable building and lot, no fictional legacy ID");
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_registration_audit")).n,1);
 assert.equal((await one("SELECT count(*)::int n FROM public.census_population_history")).n,0);pass("canonical audit private, no copy to legacy history");
 await actor(db,CA);let duplicate=await fill(await start(id(n++)));
 await fail(()=>commit(duplicate,id(n++)),"23505","duplicate active unit blocked");
 let other=await fill(await start(id(n++)),{unidade:"Casa B"});const h2=await commit(other,id(n++));assert.notEqual(h.id,h2.id);assert.equal((await list()).length,2);pass("separate dwelling units in same building");
 const xop=id(n++);const x=await update(xop,h.id);await fail(()=>start(xop),"40001","new start cannot replay an update operation");assert.equal(x.answers.moradores,3);assert.equal(x.ready,true);pass("update prefilled canonical server data");
 const y=await update(id(n++),h.id);const x2=await answer(x,id(n++),"moradores",4);const res=await commit(x2,id(n++));assert.equal(res.version,2);
 await fail(()=>commit(y,id(n++)),"40001","concurrent household update version protected");
 assert.equal((await list()).find(x=>x.id===h.id).declared_residents,4);pass("same shared household updated");
 await actor(db,CB);await fail(()=>list(),"40001","cross tenant list map rejected");await fail(()=>update(id(n++),h.id),"42501","cross tenant household update denied");
 await actor(db,AA);assert.equal((await one("SELECT count(*)::int n FROM public.census_households")).n,0);pass("canonical rows are RPC only even for manager");
 await actor(db,null,"owner");await db.query("INSERT INTO public.census_households(lot_id,label,municipal_lot_id) VALUES($1,'Legado',$2)",[id(9990),la]);
 await actor(db,CA);let legacy=await fill(await start(id(n++)),{unidade:"Casa C"});
 await fail(()=>commit(legacy,id(n++)),"23514","unreconciled legacy household blocks new duplicate");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM public.census_population_history")).n,1);pass("old history trigger preserved");
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_registration_audit")).n,3);
}finally{await db.close()}
console.log("PASS_TOTAL",passed)
