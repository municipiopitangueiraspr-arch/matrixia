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
 await db.exec(`CREATE TABLE public.pessoas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipio_id uuid NOT NULL REFERENCES public.municipalities,nome_completo text NOT NULL,nome_social text,data_nascimento date NOT NULL DEFAULT '1990-01-01',sexo_codigo text NOT NULL DEFAULT 'M',nome_mae text,origem_cadastro text NOT NULL DEFAULT 'fixture',version integer NOT NULL DEFAULT 1,updated_at timestamptz DEFAULT now(),situacao_cadastral text NOT NULL DEFAULT 'ativa');
 CREATE TABLE public.pessoa_identificadores(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pessoa_id uuid NOT NULL REFERENCES public.pessoas,tipo text NOT NULL,valor text,fonte text,valor_hash text NOT NULL,situacao text NOT NULL DEFAULT 'ativo');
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

 await db.exec(`CREATE TABLE public.census_families(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),household_id uuid NOT NULL REFERENCES public.census_households,family_reference text NOT NULL,active boolean DEFAULT true,source text,version integer DEFAULT 1,created_by uuid,updated_at timestamptz DEFAULT now());
 CREATE TABLE public.census_family_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),family_id uuid NOT NULL REFERENCES public.census_families,citizen_id uuid NOT NULL,pessoa_id uuid REFERENCES public.pessoas,relationship_code text NOT NULL,is_responsible boolean DEFAULT false,valid_from date NOT NULL DEFAULT CURRENT_DATE,valid_until date,created_by uuid);
 CREATE UNIQUE INDEX fixture_one_responsible ON public.census_family_members(family_id) WHERE is_responsible AND valid_until IS NULL;
 CREATE TABLE public.census_family_relationship_catalog(code text PRIMARY KEY,active boolean DEFAULT true,valid_from date DEFAULT '2020-01-01',valid_until date);
 INSERT INTO public.census_family_relationship_catalog(code) VALUES('RESPONSIBLE'),('SPOUSE'),('CHILD'),('PARENT'),('MEMBER'),('OTHER');
 ALTER TABLE public.census_families ENABLE ROW LEVEL SECURITY;ALTER TABLE public.census_family_members ENABLE ROW LEVEL SECURITY;
 GRANT SELECT,INSERT,UPDATE,DELETE ON public.census_families,public.census_family_members TO authenticated;
 CREATE POLICY old_family ON public.census_families FOR ALL USING(true) WITH CHECK(true);
 CREATE POLICY old_member ON public.census_family_members FOR ALL USING(true) WITH CHECK(true);
 CREATE FUNCTION public.census_family_members_guard() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF TG_OP='DELETE' THEN RAISE EXCEPTION 'legacy immutable';END IF; IF NEW.citizen_id IS NULL THEN RAISE EXCEPTION 'legacy citizen needed';END IF;RETURN NEW;END$$;
 CREATE TRIGGER census_family_members_guard BEFORE INSERT OR UPDATE OR DELETE ON public.census_family_members FOR EACH ROW EXECUTE FUNCTION public.census_family_members_guard();
 CREATE TRIGGER census_families_population_history AFTER INSERT OR UPDATE OR DELETE ON public.census_families FOR EACH ROW EXECUTE FUNCTION public.census_record_population_history();
 CREATE TRIGGER census_family_members_population_history AFTER INSERT OR UPDATE OR DELETE ON public.census_family_members FOR EACH ROW EXECUTE FUNCTION public.census_record_population_history();`);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140404_20261224035730_acs_familias_pessoas_canonicas.sql",import.meta.url),"utf8"));
 const open=(household,family,member,flow,op=id(n++))=>one("SELECT public.health_acs_open_family_person($1,$2,$3,$4,$5,$6) AS x",[op,household,family,member,flow,va]).then(r=>r.x);
 const finish=(d,op=id(n++))=>one("SELECT public.health_acs_commit_family_person($1,$2,$3) AS x",[d.id,d.version,op]).then(r=>r.x);
 const families=h=>one("SELECT public.health_acs_list_families($1) AS x",[h]).then(r=>r.x);
 async function fillFields(d,values){for(const [key,value] of Object.entries(values))d=await answer(d,id(n++),key,value);return d;}

 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140517_20261224040106_acs_movimentacao_obito.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140612_20261224040443_acs_progresso_cadastral.sql",import.meta.url),"utf8"));
 // The second building is reviewed as non-residential in this test.
 await db.exec(`CREATE OR REPLACE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN $2='${ba}' THEN 'RESIDENCIAL_POTENCIAL' WHEN $2='${ba2}' THEN 'NAO_RESIDENCIAL' ELSE 'REVISAR' END::text $$;`);
 const progress=()=>one("SELECT public.health_acs_building_progress($1,$2,$3) AS x",[la,ba,va]).then(r=>r.x);
 const confirm=(units,op=id(n++))=>one("SELECT public.health_acs_confirm_inventory($1,$2,$3,$4,$5) AS x",[op,la,ba,va,units]).then(r=>r.x);
 const lot=async()=>{const c=await ctx();return (await map(c)).x.items.find(x=>x.id===la)};
 await actor(db,CA);assert.equal((await progress()).etapa1,"NAO_AVALIADO");pass("untouched building not evaluated");
 const home=await commit(await fill(await start(id(n++)),{moradores:2}),id(n++));assert.equal((await lot()).etapa1,"PARCIAL");pass("domicile alone not green");
 await fail(()=>confirm(2),"23514","verified inventory count must match actual units");
 const op=id(n++);assert.equal((await confirm(1,op)).inventario_confirmado,true);assert.equal((await confirm(1,op)).etapa1,"PARCIAL");pass("inventory explicit, still needs families");
 const f=await finish(await fillFields(await open(home.id,null,null,"FAMILIA"),{referencia:"Família A",integrantes:2,desde:"2020-01-01"}));
 assert.equal((await lot()).etapa1,"CONCLUIDO");assert.equal((await lot()).etapa2,"PARCIAL");pass("stage 1 complete only declared households/family counts");
 await finish(await fillFields(await open(home.id,f.id,null,"PESSOA"),{nome:"Pessoa sintética A",nascimento:"1990-01-01",sexo:"M",cpf:"52998224725",parentesco:"RESPONSIBLE"}));
 assert.equal((await lot()).etapa2,"PARCIAL");pass("individual stage partial before all people");
 await finish(await fillFields(await open(home.id,f.id,null,"PESSOA"),{nome:"Pessoa sintética nova",nascimento:"2010-01-01",sexo:"F",cpf:"12345678909",parentesco:"CHILD"}));
 assert.equal((await lot()).etapa2,"CONCLUIDO");pass("stage 2 green only all linked and responsible");
 await actor(db,null,"owner");await db.exec("CREATE OR REPLACE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN $2='"+ba+"' THEN 'RESIDENCIAL_POTENCIAL' ELSE 'REVISAR' END::text $$");
 await actor(db,CA);assert.equal((await lot()).etapa1,"PARCIAL");pass("unreviewed second building prevents green lot");
 await commit(await fill(await start(id(n++)),{unidade:"Outra casa",moradores:1}),id(n++));
 assert.equal((await progress()).inventario_confirmado,false);assert.equal((await lot()).etapa2,"PARCIAL");pass("new unit invalidates previous inventory confirmation");
 await actor(db,CB);await fail(()=>confirm(2),"40001","cross tenant inventory denied");
 await actor(db,CA);await fail(()=>db.query("SELECT * FROM app_private.acs_building_inventories"),"42501","inventory audit private");
}finally{await db.close()}
console.log("PASS_TOTAL",passed)
