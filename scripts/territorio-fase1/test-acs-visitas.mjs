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
 await actor(db,CA);
 let home=await commit(await fill(await start(id(n++))),id(n++));
 const fvalues={referencia:"Família A",integrantes:2,desde:"2020-01-01"};
 let fd=await open(home.id,null,null,"FAMILIA");await fail(()=>finish(fd),"40001","incomplete family draft denied");
 fd=await fillFields(fd,fvalues);const fop=id(n++);const f=await finish(fd,fop);assert.equal((await finish(fd,fop)).id,f.id);pass("family created once from scoped interview");
 let fd2=await fillFields(await open(home.id,null,null,"FAMILIA"),{...fvalues,referencia:"Família B",integrantes:1});
 const f2=await finish(fd2);assert.equal((await families(home.id)).length,2);pass("two families share same canonical household");
 const personA={nome:"Pessoa sintética A",nascimento:"1990-01-01",sexo:"M",cpf:"52998224725",parentesco:"RESPONSIBLE"};
 let person=await fillFields(await open(home.id,f.id,null,"PESSOA"),personA);const linked=await finish(person);assert.equal(linked.status,"EFETIVADO");
 let listA=await families(home.id);assert.equal(listA.find(x=>x.id===f.id).members[0].person_id,id(701));pass("existing canonical person reused, no legacy citizen fabricated");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::integer n FROM public.pessoas")).n,2);assert.equal((await one("SELECT citizen_id FROM public.census_family_members WHERE id=$1",[linked.id])).citizen_id,null);pass("person master unchanged and membership references canonical ID");
 await actor(db,CA);
 let dup=await fillFields(await open(home.id,f2.id,null,"PESSOA"),personA);const pending=await finish(dup);assert.equal(pending.status,"REVISAO_PENDENTE");pass("existing active person not duplicated in another family");
 let noDoc=await fillFields(await open(home.id,f2.id,null,"PESSOA"),{nome:"Sem documento sintético",nascimento:"2000-01-01",sexo:"F",parentesco:"RESPONSIBLE"});const noDocResult=await finish(noDoc);assert.equal(noDocResult.status,"REVISAO_PENDENTE");pass("no document leads to private review, not invented identifier");
 let newP=await fillFields(await open(home.id,f.id,null,"PESSOA"),{nome:"Pessoa sintética nova",nascimento:"2010-01-01",sexo:"F",cpf:"12345678909",parentesco:"CHILD"});const newLink=await finish(newP);assert.equal(newLink.status,"EFETIVADO");pass("new canonical person created atomically");
 assert.equal((await families(home.id)).find(x=>x.id===f.id).members.length,2);pass("scoped family reads real members");
 let extra=await fillFields(await open(home.id,f.id,null,"PESSOA"),{nome:"Outra",nascimento:"2010-01-01",sexo:"F",parentesco:"MEMBER"});await fail(()=>finish(extra),"23514","declared membership capacity checked");
 let edit=await open(home.id,f.id,newLink.id,"PESSOA");assert.equal(edit.answers.cpf,null);pass("update does not expose stored document");
 await fail(()=>finish(edit),"23514","person correction requires reason");edit=await fillFields(edit,{nome_social:"Nome social sintético",motivo:"Informado pela pessoa"});await finish(edit);pass("scoped person correction with reason");
 assert.equal((await one("SELECT count(*)::int n FROM public.census_families")).n,0);
 assert.equal((await one("SELECT count(*)::int n FROM public.census_family_members")).n,0);pass("direct family/member access blocked");
 await fail(()=>db.query("SELECT * FROM app_private.acs_identity_reviews"),"42501","review payload private");

 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140517_20261224040106_acs_movimentacao_obito.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224140612_20261224040443_acs_progresso_cadastral.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224145251_20261224040635_acs_revisao_identidade_transferencia.sql",import.meta.url),"utf8"));
 const reviews=()=>one("SELECT public.health_acs_manager_identity_reviews() AS x").then(r=>r.x);
 const decision=(review,accept,replacement=null,op=id(n++))=>one("SELECT public.health_acs_decide_identity($1,$2,$3,$4,'Decisão sintética após revisão') AS x",[review,op,accept,replacement]).then(r=>r.x);
 const notices=()=>one("SELECT public.health_acs_my_notifications() AS x").then(r=>r.x);
 await actor(db,CA);await fail(reviews,"42501","ACS cannot view managerial identity queue");
 await actor(db,AB);assert.equal((await reviews()).length,0);await fail(()=>decision(pending.id,true,newLink.id),"42501","other municipality manager cannot decide");
 await actor(db,AA);const queue=await reviews();assert.equal(queue.length,2);assert.equal(queue.find(x=>x.id===pending.id).approval,"TRANSFERIR");
 assert.ok(queue.find(x=>x.id===pending.id).replacement_options.some(x=>x.id===newLink.id));pass("manager receives scoped identity review and replacement options");
 await fail(()=>decision(pending.id,true),"23514","cross-family transfer requires replacement when responsible");
 const transferId=id(n++);assert.equal((await decision(pending.id,true,newLink.id,transferId)).status,"RESOLVIDA");assert.equal((await decision(pending.id,true,newLink.id,transferId)).status,"RESOLVIDA");pass("manager transfer resolved idempotently");
 await actor(db,CA);let now=await families(home.id);assert.equal(now.find(x=>x.id===f2.id).members[0].person_id,id(701));assert.equal(now.find(x=>x.id===f.id).members[0].responsible,true);pass("same canonical identity transferred, replacement assigned");
 const info=await notices();assert.ok(info.some(x=>x.kind==="TRANSFERENCIA_ENCERRADA"));assert.ok(info.some(x=>x.kind==="IDENTIDADE_RESOLVIDA"));assert.ok(info.every(x=>Object.keys(x).sort().join(",")==="created_at,id,kind"));pass("old ACS and requester receive status without destination");
 await actor(db,AA);assert.equal((await decision(noDocResult.id,false)).status,"REJEITADA");pass("rejection preserves canonical identities");
 // Need capacity for provisional: create a new household with one family.
 await actor(db,CA);const homeB=await commit(await fill(await start(id(n++)),{unidade:"Casa provisória",moradores:1}),id(n++));
 const familyB=await finish(await fillFields(await open(homeB.id,null,null,"FAMILIA"),{referencia:"Nova família",integrantes:1,desde:"2020-01-01"}));
 const reviewB=await finish(await fillFields(await open(homeB.id,familyB.id,null,"PESSOA"),{nome:"Pessoa provisória sintética",nascimento:"2001-01-01",sexo:"F",parentesco:"RESPONSIBLE"}));
 await actor(db,AA);assert.equal((await decision(reviewB.id,true)).status,"RESOLVIDA");pass("manager explicitly resolves provisional without inventing document");
 await actor(db,null,"owner");const pp=await one("SELECT id FROM public.pessoas WHERE origem_cadastro='matrixia_acs_provisorio'");
 assert.ok(pp.id);assert.equal((await one("SELECT count(*)::int n FROM public.pessoa_identificadores WHERE pessoa_id=$1",[pp.id])).n,0);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_identity_reviews WHERE status<>'PENDENTE' AND submitted<>'{}'::jsonb")).n,0);pass("resolved review clears raw answers, provisional has no fabricated identifier");
 // Independent ACS in a different microarea of the SAME municipality.
 const area2=id(1101),prof2=id(1102),lot2=id(1103),build2=id(1104);
 await db.query("INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo) VALUES($1,5,'ACS',true)",[TA]);
 await db.query("INSERT INTO public.health_professionals(id,municipality_id,user_id,full_name,professional_category) VALUES($1,$2,5,'ACS segundo','ACS')",[prof2,HA]);
 await db.query("INSERT INTO public.health_microareas(id,municipality_id,team_id,code,name) VALUES($1,$2,$3,'02','Segunda área')",[area2,HA,ta]);
 await db.query("INSERT INTO public.municipal_lots(id,municipio_id,registry_code,registration_status,property_type_code) VALUES($1,$2,'A-3','CONFIRMADO','RESIDENCIAL')",[lot2,TA]);
 await db.query("INSERT INTO public.municipal_buildings VALUES($1,$2,'CONFIRMADA')",[build2,TA]);
 await db.query("INSERT INTO public.municipal_building_lot_links VALUES($1,$2,$3)",[TA,lot2,build2]);
 await db.exec("CREATE OR REPLACE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN $2 IN ('"+ba+"','"+build2+"') THEN 'RESIDENCIAL_POTENCIAL' ELSE 'REVISAR' END::text $$");
 await actor(db,AA);await db.query("SELECT public.health_review_lot_area($1,$2,$3,0,'fixture')",[id(1105),lot2,area2]);await db.query("SELECT public.health_acs_assign_area($1,$2,'2026-01-01',null)",[prof2,area2]);
 await actor(db,OUT);const destHome=await commit(await fill(await start(id(n++),lot2,build2,va),{unidade:"Casa outra área",moradores:1}),id(n++));
 const destFamily=await finish(await fillFields(await open(destHome.id,null,null,"FAMILIA"),{referencia:"Destino",integrantes:1,desde:"2020-01-01"}));
 const cross=await finish(await fillFields(await open(destHome.id,destFamily.id,null,"PESSOA"),{nome:"Pessoa sintética nova",nascimento:"2010-01-01",sexo:"F",cpf:"12345678909",parentesco:"RESPONSIBLE"}));
 assert.equal(cross.status,"REVISAO_PENDENTE");await fail(()=>families(home.id),"42501","destination ACS cannot inspect source household");
 await actor(db,AA);assert.equal((await decision(cross.id,true)).status,"RESOLVIDA");
 await actor(db,OUT);assert.equal((await families(destHome.id))[0].members.length,1);
 await actor(db,CA);await fail(()=>families(destHome.id),"42501","source ACS cannot inspect destination");
 assert.ok((await notices()).some(x=>x.kind==="TRANSFERENCIA_ENCERRADA"));pass("different microarea transfer verified with distinct ACS and scoped notifications");

 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224145357_20261224045855_acs_mudanca_familiar.sql",import.meta.url),"utf8"));

 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224145538_20261224050144_acs_visitas_agenda_retornos.sql",import.meta.url),"utf8"));
 const plan=(kind,subject,days=0,op=id(n++))=>one("SELECT public.health_acs_plan_visit($1,$2,$3,null,$4,'Visita sintética planejada') AS x",[op,kind,subject,days]).then(r=>r.x);
 const agenda=()=>one("SELECT public.health_acs_agenda() AS x").then(r=>r.x);
 const hist=(k,s)=>one("SELECT public.health_acs_contact_history($1,$2) AS x",[k,s]).then(r=>r.x);
 const record=(kind,subject,mode,outcome,reasons,options={})=>one("SELECT public.health_acs_record_contact($1,$2,$3,$4,$5,CURRENT_DATE,null,$6,$7,$8,$9,$10,$11,$12,null,$13,$14) AS x",[
 options.op??id(n++),kind,subject,options.task?.id??null,options.task?.version??null,mode,outcome,reasons,options.source??null,options.report??null,options.guidance??null,options.notes??null,options.days??null,options.returnReason??null]).then(r=>r.x);
 const replan=(t,days,op=id(n++))=>one("SELECT public.health_acs_change_task($1,$2,$3,'REPROGRAMADA',null,$4,'Reprogramação sintética') AS x",[t.id,t.version,op,days]).then(r=>r.x);
 await actor(db,CA);
 const catalog=(await one("SELECT public.health_acs_contact_catalog('FAMILIA') AS x")).x;assert.ok(catalog.some(x=>x.code==='ROTINA'));assert.ok(!catalog.some(x=>x.code==='ACOMPANHAMENTO'));pass("internal reason catalog scoped to subject");
 const fvisit=await record('FAMILIA',f2.id,'PRESENCIAL','REALIZADA',['ROTINA'],{source:"AUTORRELATO",report:"Relato sintético",guidance:"Orientação sintética",days:7,returnReason:"Retorno combinado"});
 assert.equal(fvisit.export_status,'NAO_HOMOLOGADO');assert.equal((await hist('FAMILIA',f2.id))[0].outcome,'REALIZADA');pass("family visit persists without official FVD");
 let tasks=await agenda();assert.equal(tasks.length,1);assert.equal(tasks[0].kind,'RETORNO');assert.equal(tasks[0].urgency,'PROXIMO');pass("seven-day return appears in agenda");
 const rtask=tasks[0],op1=id(n++);const resched=await replan(rtask,1,op1);assert.equal(resched.version,2);assert.equal((await replan(rtask,1,op1)).version,2);pass("return reprogramming idempotent");
 await fail(()=>replan(rtask,2),"40001","stale task version rejected");
 const aus=await record('FAMILIA',f2.id,'PRESENCIAL','AUSENTE',['ROTINA'],{task:{...rtask,version:2},days:2,returnReason:"Nova tentativa"});assert.equal((await agenda())[0].version,3);pass("absence keeps same return task and reprograms");
 await fail(()=>record('FAMILIA',f2.id,'PRESENCIAL','AUSENTE',['ROTINA'],{guidance:"Não ocorreu"}),"23514","absence cannot claim orientation");
 await fail(()=>record('FAMILIA',f2.id,'PRESENCIAL','REALIZADA',['ACOMPANHAMENTO']),"22023","person-specific reason denied on family");
 await fail(()=>record('PESSOA',id(701),'TELEFONE','AUSENTE',['ROTINA']),"22023","phone never codes household absence");
 const op2=id(n++);const phone=await record('PESSOA',id(701),'TELEFONE','REALIZADA',['ORIENTACAO'],{op:op2,guidance:"Orientação sintética"});assert.equal(phone.export_status,"SOMENTE_LOCAL");assert.equal((await record('PESSOA',id(701),'TELEFONE','REALIZADA',['ORIENTACAO'],{op:op2,guidance:"Orientação sintética"})).id,phone.id);pass("phone local only and retry not duplicated");
 await fail(()=>record('PESSOA',id(701),'TELEFONE','REALIZADA',['ORIENTACAO'],{op:op2,guidance:"Diferente"}),"40001","retry changed payload rejected");
 await record('LOTE',la2,'PRESENCIAL','REALIZADA',['TERRITORIO']);assert.equal((await hist('LOTE',la2)).length,1);pass("non-residential territorial contact allowed");
 const correction=await one("SELECT public.health_acs_correct_contact($1,1,$2,'Correção sintética',ARRAY['ORIENTACAO'],null,null,'Orientação corrigida',null) AS x",[phone.id,id(n++)]);assert.equal(correction.x.version,2);assert.equal((await hist('PESSOA',id(701)))[0].guidance,'Orientação corrigida');pass("correction append-only version");
 const remaining=(await agenda())[0];await record('FAMILIA',f2.id,'PRESENCIAL','REALIZADA',['ROTINA'],{task:remaining});assert.equal((await agenda()).length,0);pass("completed contact fulfills existing task");
 const planned=await plan('PESSOA',id(701),0);assert.equal((await agenda())[0].urgency,"HOJE");pass("planned visit shows today");
 await actor(db,OUT);await fail(()=>hist('PESSOA',id(701)),"42501","other microarea cannot read person contact");assert.equal((await agenda()).length,0);
 await actor(db,CB);await fail(()=>record('FAMILIA',f2.id,'PRESENCIAL','REALIZADA',['ROTINA']),"42501","cross municipality contact blocked");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_contact_revisions WHERE contact_id=$1",[phone.id])).n,2);pass("original correction history preserved");
 // Simulate an overdue scheduled item in SQL fixture only, not remote or user data.
 await db.query("UPDATE app_private.acs_field_tasks SET due_date=CURRENT_DATE-1 WHERE id=$1",[planned.id]);
 await actor(db,CA);assert.equal((await agenda())[0].urgency,"ATRASADO");pass("overdue task indicated");
 // Manager moves family to OUT's area; pending personal task follows subject.
 await actor(db,OUT);const hdest=await commit(await fill(await start(id(n++),lot2,build2,va),{unidade:"Destino visitas",moradores:1}),id(n++));
 await actor(db,CA);const fm=(await one("SELECT public.health_acs_record_family_move($1,$2,'GESTAO',null,'Mudança sintética') AS x",[id(n++),f2.id])).x;
 await actor(db,AA);await one("SELECT public.health_acs_decide_family_move($1,$2,true,$3,'Decisão sintética') AS x",[fm.id,id(n++),hdest.id]);
 await actor(db,CA);assert.equal((await agenda()).length,0);await fail(()=>hist('PESSOA',id(701)),"42501","former ACS no longer authorized after movement");
 await actor(db,OUT);assert.equal((await agenda())[0].id,planned.id);assert.equal((await hist('PESSOA',id(701)))[0].can_correct,false);pass("pending task follows current person, history not editable by other ACS");
 await fail(()=>db.query("SELECT * FROM app_private.acs_field_contacts"),"42501","contact table private");
 // Incremental operational visit: real domain scope with a synthetic grant helper.
 // The integrated ACS security suite separately verifies real Governance.
 await actor(db,null,"owner");
 const projections=await fs.readFile(new URL("../../supabase/migrations/20261224150958_acs_relatorios_operacionais.sql",import.meta.url),"utf8");
 await db.exec(projections.slice(projections.indexOf("CREATE VIEW app_private.acs_current_households"),projections.indexOf("CREATE FUNCTION app_private.acs_report_subject_area")));
 await db.exec(`CREATE FUNCTION app_private.governance_acs_require(VARIADIC p text[]) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF auth.uid() NOT IN ('${CA}','${CB}','${OUT}') OR auth.uid() IS NULL THEN RAISE EXCEPTION 'synthetic grant denied' USING ERRCODE='42501'; END IF;END$$;`);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124014_acs_operacional_visitas.sql",import.meta.url),"utf8"));
 const participants=(kind,subject)=>one("SELECT public.health_acs_visit_participants($1,$2) AS x",[kind,subject]).then(r=>r.x);
 await actor(db,OUT);assert.ok((await participants("PESSOA",id(701))).some(p=>p.id===id(701)));pass("minimal scoped participant selection");
 await actor(db,CA);await fail(()=>participants("PESSOA",id(701)),"42501","former ACS denied participant selection");
 await actor(db,OUT);
 const op3=id(n++);
 const presenceRecord=(op,people,mode="PRESENCIAL",outcome="REALIZADA")=>one("SELECT public.health_acs_record_contact_v2($1,'PESSOA',$2,null,null,CURRENT_DATE,null,$3,$4,ARRAY['ROTINA'],null,null,null,null,null,null,null,$5::uuid[]) AS x",[op,id(701),mode,outcome,people]).then(r=>r.x);
 await fail(()=>presenceRecord(id(n++),[id(987654)]),"42501","cannot record unrelated resident");
 await fail(()=>presenceRecord(id(n++),[id(701),id(701)]),"22023","duplicate presence rejected");
 await fail(()=>presenceRecord(id(n++),[id(701)],"TELEFONE"),"22023","telephone cannot claim physical presence");
 const pres=await presenceRecord(op3,[id(701)]);assert.equal((await presenceRecord(op3,[id(701)])).id,pres.id);pass("presence persisted atomically and retry idempotent");
 await fail(()=>presenceRecord(op3,[]),"40001","same operation with changed presence rejected");
 assert.equal((await hist("PESSOA",id(701)))[0].present_count,1);pass("history returns structured presence count");
 await plan("PESSOA",id(701),5);const longReturn=await plan("PESSOA",id(701),45);assert.equal(longReturn.due_date,(await one("SELECT (CURRENT_DATE+45)::text AS due")).due);pass("45-day agenda uses calendar date");
 const week=(await one("SELECT public.health_acs_agenda(0,'SEMANA') AS x")).x;
 assert.equal(week.length,1);pass("seven-day agenda filters upcoming and excludes overdue and far-future return");
 await fail(()=>db.query("SELECT * FROM app_private.acs_contact_presence"),"42501","presence table private");
 await actor(db,AA);await fail(()=>participants("PESSOA",id(701)),"42501","admin cannot read participant list without field grant");
 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124357_acs_operacional_cadastros.sql",import.meta.url),"utf8"));
 await actor(db,CA);
 const hResp=await commit(await fill(await start(id(n++)),{unidade:"Casa responsável",moradores:2}),id(n++));
 const fResp=await finish(await fillFields(await open(hResp.id,null,null,"FAMILIA"),{referencia:"Família responsável",integrantes:2,desde:"2020-01-01"}));
 // Synthetic documents: generated only for fixture, never sent to external APIs.
 function fixtureCPF(base){let v=base;for(let len of [9,10]){let sum=Array.from(v).reduce((t,x,i)=>t+Number(x)*(len+1-i),0);v+=String(11-(sum%11)>9?0:11-(sum%11))}return v;}
 await finish(await fillFields(await open(hResp.id,fResp.id,null,"PESSOA"),{nome:"Responsável sintético",nascimento:"1990-01-01",sexo:"F",cpf:fixtureCPF("123789456"),parentesco:"RESPONSIBLE"}));
 await finish(await fillFields(await open(hResp.id,fResp.id,null,"PESSOA"),{nome:"Outro sintético",nascimento:"1990-01-02",sexo:"M",cpf:fixtureCPF("987654320"),parentesco:"SPOUSE"}));
 const orig=(await families(hResp.id))[0];const oldResp=orig.members.find(m=>m.responsible),newResp=orig.members.find(m=>!m.responsible);
 const opR=id(n++),responsibility=(op,rels,expected=orig.version)=>one("SELECT public.health_acs_change_family_responsibility($1,$2,$3,$4::jsonb,'Mudança informada pela família') AS x",[op,fResp.id,expected,JSON.stringify(rels)]).then(r=>r.x);
 await fail(()=>responsibility(id(n++),{[newResp.id]:"RESPONSIBLE"}),"40001","responsibility update must include every current member");
 await fail(()=>responsibility(id(n++),{[newResp.id]:"RESPONSIBLE",[oldResp.id]:"RESPONSIBLE"}),"23514","only one responsible allowed");
 const rels={[oldResp.id]:"SPOUSE",[newResp.id]:"RESPONSIBLE"};assert.equal((await responsibility(opR,rels)).status,"EFETIVADO");assert.equal((await responsibility(opR,rels)).status,"EFETIVADO");
 const revised=(await families(hResp.id))[0];assert.equal(revised.members.find(m=>m.responsible).person_id,newResp.person_id);assert.equal(revised.members.length,2);assert.equal(revised.version,orig.version+1);pass("responsibility change preserves both identities and retry is safe");
 await fail(()=>responsibility(id(n++),rels),"40001","stale family version blocks a second change");
 await actor(db,OUT);await fail(()=>responsibility(id(n++),rels),"42501","other microarea cannot change family responsibility");
 await actor(db,null,"owner");assert.equal(await one("SELECT count(*)::int n FROM public.census_family_members WHERE family_id=$1 AND valid_until IS NOT NULL",[fResp.id]).then(x=>x.n),2);
 assert.equal(await one("SELECT count(*)::int n FROM app_private.acs_family_responsibility_events WHERE family_id=$1",[fResp.id]).then(x=>x.n),1);pass("closed links and single operation event preserved");

 // Synthetic compatible historic identity using real ACS domain relations.
 await db.exec(`ALTER TABLE public.pessoa_identificadores ADD COLUMN IF NOT EXISTS version int DEFAULT 1, ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
 CREATE TABLE public.pessoa_duplicidade_candidatos(pessoa_id uuid REFERENCES pessoas,candidata_id uuid REFERENCES pessoas,status text,analisada_por uuid,analisada_em timestamptz);
 CREATE TABLE public.historico_deduplicacao_pessoa(pessoa_mantida_id uuid REFERENCES pessoas,pessoa_fundida_id uuid REFERENCES pessoas,motivo text,evidencias jsonb,valores_anteriores jsonb,executada_por uuid);
 CREATE TABLE app_private.acs_esus_complements(subject_type text,subject_id uuid);
 CREATE TABLE public.external_person_reference(pessoa_id uuid REFERENCES pessoas);
 CREATE FUNCTION app_private.governance_health_clinical_manager() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid()='${AA}'::uuid$$;`);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225125703_acs_operacional_fusao_historica.sql",import.meta.url),"utf8"));
 const aliasSource=oldResp.person_id;
 await actor(db,CA);
 const sourceContact=await record("PESSOA",aliasSource,"PRESENCIAL","REALIZADA",["ROTINA"],{guidance:"Orientação original sintética"});
 const sourceTask=await plan("PESSOA",aliasSource,45);
 const hKeep=await commit(await fill(await start(id(n++)),{unidade:"Casa canônica histórica",moradores:1}),id(n++));
 const fKeep=await finish(await fillFields(await open(hKeep.id,null,null,"FAMILIA"),{referencia:"Família canônica histórica",integrantes:1,desde:"2020-01-01"}));
 let cns="";for(let i=0;i<100;i++){const candidate="7000000000010"+String(i).padStart(2,"0");if(Array.from(candidate).reduce((sum,x,j)=>sum+Number(x)*(15-j),0)%11===0){cns=candidate;break}}
 assert.equal(cns.length,15);
 await finish(await fillFields(await open(hKeep.id,fKeep.id,null,"PESSOA"),{nome:"Responsável sintético",nascimento:"1990-01-01",sexo:"F",cns,parentesco:"RESPONSIBLE"}));
 const aliasKeep=(await families(hKeep.id))[0].members[0].person_id;
 const diagnose=()=>one("SELECT public.health_acs_merge_diagnosis($1,$2) AS x",[aliasKeep,aliasSource]).then(r=>r.x);
 await fail(diagnose,"42501","field user cannot diagnose historical identity");
 await actor(db,AA);const blockedHistory=await diagnose();assert.equal(blockedHistory.eligible,false);assert.ok(blockedHistory.blockers.includes("VINCULO_FAMILIAR_ATIVO"));assert.ok(blockedHistory.blockers.includes("TAREFA_ABERTA"));pass("two active identities and open tasks block consolidation");
 await actor(db,CA);
 const sourceMember=revised.members.find(m=>m.person_id===aliasSource);
 await one("SELECT public.health_acs_change_task($1,$2,$3,'CANCELADA',null,null,'Atividade já encerrada') AS x",[sourceTask.id,sourceTask.version,id(n++)]);
 await one("SELECT public.health_acs_record_movement($1,$2,'SAIDA',null,null,null,CURRENT_DATE,'Saída histórica informada') AS x",[id(n++),sourceMember.id]);
 await actor(db,AA);assert.deepEqual((await diagnose()).blockers,[]);assert.equal((await diagnose()).historical,true);pass("compatible closed history explicitly eligible");
 await actor(db,null,"owner");await db.query("INSERT INTO public.external_person_reference VALUES($1)",[aliasSource]);await actor(db,AA);assert.ok((await diagnose()).blockers.includes("REFERENCIA_SEM_POLITICA"));pass("unknown module reference prevents historical alias");
 await actor(db,null,"owner");await db.query("DELETE FROM public.external_person_reference WHERE pessoa_id=$1",[aliasSource]);
 const versions=(await db.query("SELECT id,version FROM public.pessoas WHERE id IN($1,$2)",[aliasKeep,aliasSource])).rows;
 const mergeHistoryOp=id(n++),mergeHistorical=(op=mergeHistoryOp)=>one("SELECT public.health_acs_merge_unlinked_identity($1,$2,$3,$4,$5,'Documentos conferidos institucionalmente') AS x",[op,aliasKeep,aliasSource,versions.find(x=>x.id===aliasKeep).version,versions.find(x=>x.id===aliasSource).version]).then(r=>r.x);
 await actor(db,AA);assert.equal((await mergeHistorical()).status,"FUNDIDA");assert.equal((await mergeHistorical()).id,aliasKeep);pass("historical identity consolidation atomic and idempotent");
 await actor(db,CA);const combined=await hist("PESSOA",aliasKeep);assert.ok(combined.some(x=>x.id===sourceContact.id&&x.historical_alias===true&&!x.can_correct&&x.guidance==="Orientação original sintética"));pass("canonical person shows original historical contact without edit");
 await fail(()=>hist("PESSOA",aliasSource),"42501","archived identity cannot be queried directly");
 await fail(()=>one("SELECT public.health_acs_correct_contact($1,1,$2,'Tentativa indevida',ARRAY['ROTINA'],null,null,null,null) AS x",[sourceContact.id,id(n++)]),"42501","aliased original contact cannot be corrected");
 await actor(db,OUT);await fail(()=>hist("PESSOA",aliasKeep),"42501","alias history remains scoped to current microarea");
 await fail(()=>db.query("SELECT * FROM app_private.acs_identity_history_aliases"),"42501","alias table private");
 await actor(db,null,"owner");assert.equal((await one("SELECT subject_id FROM app_private.acs_field_contacts WHERE id=$1",[sourceContact.id])).subject_id,aliasSource);assert.equal((await one("SELECT pessoa_id FROM public.census_family_members WHERE id=$1",[sourceMember.id])).pessoa_id,aliasSource);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_identity_history_aliases WHERE source_id=$1 AND canonical_id=$2",[aliasSource,aliasKeep])).n,1);pass("original historical references immutable and exactly one alias");

 // Minimal map selection without registration grant. Actual domain scope;
 // exact synthetic grant policy independently mirrors authorization behavior.
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225125957_acs_operacional_visitas_mapa.sql",import.meta.url),"utf8"));
 await db.exec(`CREATE OR REPLACE FUNCTION app_private.governance_acs_require(VARIADIC p text[]) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF auth.uid() NOT IN ('${CA}','${CB}','${OUT}') OR auth.uid() IS NULL OR NOT(current_setting('fixture.grant',true)=ANY(p)) THEN RAISE EXCEPTION 'synthetic exact grant denied' USING ERRCODE='42501';END IF;END$$;`);
 const mapPick=(kind="PESSOA",l=la,b=ba,m=va,q="",page=0)=>one("SELECT public.health_acs_map_visit_subjects($1,$2,$3,$4,$5,$6) AS x",[l,b,m,kind,q,page]).then(r=>r.x);
 const grant=task=>db.query("SELECT set_config('fixture.grant',$1,false)",[task]);
 await actor(db,CA);await grant("acs.visita.agendar");const mapPeople=await mapPick();assert.ok(mapPeople.some(x=>x.id===aliasKeep));assert.ok(mapPeople.every(x=>Object.keys(x).sort().join(",")==="context,id,label"));assert.ok(mapPeople.every(x=>x.id!==aliasSource));pass("schedule-only role sees minimal canonical visit targets on selected building");
 assert.ok((await mapPick("DOMICILIO")).some(x=>x.id===hKeep.id));assert.ok((await mapPick("FAMILIA")).some(x=>x.id===fKeep.id));assert.equal((await mapPick("LOTE",la,null))[0].id,la);pass("map visits cover lot, domicile, family and person");
 await fail(()=>mapPick("PESSOA",lot2,build2),"42501","map lookup cannot reach another microarea");
 await fail(()=>mapPick("PESSOA",la,build2),"42501","map cannot combine a lot and unrelated building");
 await fail(()=>mapPick("PESSOA",la,ba,vb),"40001","map version mismatch fails closed");
 await grant("acs.visita.registrar");assert.ok((await mapPick()).some(x=>x.id===aliasKeep));await grant("acs.visita.consultar");assert.ok((await mapPick()).some(x=>x.id===aliasKeep));await grant("acs.visita.corrigir");assert.ok((await mapPick()).some(x=>x.id===aliasKeep));pass("each individual visit grant independently enables contextual lookup");
 await grant("acs.cadastro.consultar");await fail(()=>mapPick(),"42501","registration-only grant cannot use visit contextual picker");
 await grant("acs.visita.agendar");await actor(db,AA);await fail(()=>mapPick(),"42501","admin without field operational grant denied");
 await actor(db,null,"anon");await fail(()=>mapPick(),"42501","anonymous map visit lookup denied");
}finally{await db.close()}
console.log("PASS_TOTAL",passed)
