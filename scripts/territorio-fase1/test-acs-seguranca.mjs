import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {postgis} from "@electric-sql/pglite-postgis";
import fs from "node:fs/promises";import assert from "node:assert/strict";
import {initHealth,applyHealthPhase2,actor,TA,TB,HA,HB,AA,AB,CA,CB,OUT,MULTI,id} from "./fixtures-saude.mjs";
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
 for(const name of ["20261224020046_saude_microareas_lotes_acs.sql","20261224020523_acs_reconhecimento_microarea.sql"]) await db.exec(await fs.readFile(new URL("../../supabase/migrations/"+name,import.meta.url),"utf8"));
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
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224025838_acs_pessoa_mestre_motor_jornadas.sql",import.meta.url),"utf8"));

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
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224030532_acs_cadastro_domiciliar_canonico.sql",import.meta.url),"utf8"));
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
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224035730_acs_familias_pessoas_canonicas.sql",import.meta.url),"utf8"));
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
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224040106_acs_movimentacao_obito.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224040443_acs_progresso_cadastral.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224040635_acs_revisao_identidade_transferencia.sql",import.meta.url),"utf8"));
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

 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224045855_acs_mudanca_familiar.sql",import.meta.url),"utf8"));

 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224050144_acs_visitas_agenda_retornos.sql",import.meta.url),"utf8"));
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
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224050615_acs_acompanhamentos_barreiras.sql",import.meta.url),"utf8"));
 const followPerson=id(701);
 const event=(action,followup,opts={})=>one("SELECT public.health_acs_followup_event($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,null,$13,$14) AS x",[opts.op??id(n++),followup?.id??null,followup?.version??null,followPerson,action,"ACESSO_ATENDIMENTO",action==="ENCERRAR"?null:opts.source??"AUTORRELATO",action==="ENCERRAR"?null:opts.barrier??"TRANSPORTE",action==="ENCERRAR"?null:opts.report??"Dificuldade de transporte relatada",opts.guidance??null,opts.next??null,opts.contact??null,opts.days??null,opts.close??null]).then(r=>r.x);
 const followups=()=>one("SELECT public.health_acs_followups(null) AS x").then(r=>r.x);
 const history=(id)=>one("SELECT public.health_acs_followup_history($1) AS x",[id]).then(r=>r.x);
 await actor(db,OUT);let opF=id(n++);let opened=await event("ABRIR",null,{op:opF,days:7,next:"Confirmar transporte",guidance:"Orientação sintética"});assert.equal(opened.status,"ABERTO");assert.equal((await event("ABRIR",null,{op:opF,days:7,next:"Confirmar transporte",guidance:"Orientação sintética"})).id,opened.id);pass("longitudinal opening from authorized person, retry safe");
 assert.equal((await followups())[0].name,"Pessoa sintética A");assert.equal((await history(opened.id))[0].source,"AUTORRELATO");pass("current area sees operational followup, source explicit");
 await fail(()=>event("OBSERVAR",opened,{source:"DIAGNOSTICO"}),"22023","ACS cannot assert clinical diagnosis source");
 await fail(()=>event("ABRIR",null),"23505","duplicate active category blocked");
 let obs=await event("OBSERVAR",opened,{barrier:"SEM_BARREIRA",report:"Pessoa relatou transporte disponível",days:3,next:"Verificar consulta"});assert.equal(obs.version,2);assert.equal((await history(obs.id)).length,2);pass("new observation appends and preserves earlier barrier");
 assert.equal((await agenda()).filter(t=>t.reason==="Verificar consulta").length,1);await fail(()=>event("OBSERVAR",opened),"40001","stale followup version blocked");
 await actor(db,CA);await fail(()=>history(obs.id),"42501","old area cannot read followup");assert.equal((await followups()).length,0);
 await actor(db,OUT);const closed=await event("ENCERRAR",obs,{close:"Acompanhamento operacional encerrado após orientação"});assert.equal(closed.status,"ENCERRADO");assert.equal((await history(closed.id)).length,3);pass("closing operational followup preserves history");
 assert.ok(!(await agenda()).some(t=>t.reason==="Verificar consulta"));pass("close ends only linked return, not other agenda tasks");
 await fail(()=>db.query("SELECT * FROM app_private.acs_followup_events"),"42501","direct followup PII blocked");

 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224060224_saude_central_demandas.sql",import.meta.url),"utf8"));
 const operator=id(3100),opp=id(3101),opteam=id(3102);
 await db.query("INSERT INTO auth.users VALUES($1)",[operator]);
 await db.query("INSERT INTO public.usuarios VALUES(7,$1,'Operador','operador@example.invalid',true)",[operator]);
 await db.query("INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo) VALUES($1,7,'HEALTH_PROFESSIONAL',true)",[TA]);
 await db.query("INSERT INTO public.health_teams(id,municipality_id,establishment_id,name,team_type) VALUES($1,$2,$3,'Saúde Bucal','ESB')",[opteam,HA,ua]);
 await db.query("INSERT INTO public.health_professionals(id,municipality_id,user_id,full_name,professional_category) VALUES($1,$2,7,'Operador sintético','HEALTH_PROFESSIONAL')",[opp,HA]);
 await db.query("INSERT INTO public.health_professional_assignments(municipality_id,professional_id,establishment_id,team_id,role_id,valid_from) VALUES($1,$2,$3,$4,'HEALTH_PROFESSIONAL','2020-01-01')",[HA,opp,ua,opteam]);
 const service=(sid=null,rev=null,active=true)=>one("SELECT public.health_service_save($1,$2,'ODONTO','Saúde bucal','Solicitação de avaliação',$3,'HEALTH_PROFESSIONAL',$4) AS x",[sid,rev,opteam,active]).then(r=>r.x);
 const services=(manage=false)=>one("SELECT public.health_services($1) AS x",[manage]).then(r=>r.x);
 await actor(db,AA);const svc=await service();assert.equal((await services(true))[0].team_id,opteam);pass("manager configures versioned service destination");
 await actor(db,OUT);assert.equal((await services())[0].team_id,undefined);await fail(()=>service(),"42501","ACS cannot edit service catalogue");
 const request=(op,note="Avaliação odontológica solicitada")=>one("SELECT public.health_acs_create_demand($1,$2,$3,1,$4,null,$5) AS x",[op,followPerson,svc.id,note,closed.id]).then(r=>r.x);
 const opR=id(n++);const dem=await request(opR);assert.equal((await request(opR)).id,dem.id);pass("scoped request from followup and identical retry");
 await fail(()=>request(opR,"Motivo alterado"),"40001","different retry denied");
 const listDem=(inbox=false)=>one("SELECT public.health_demands_list($1) AS x",[inbox]).then(r=>r.x);
 const dh=()=>one("SELECT public.health_demand_history($1) AS x",[dem.id]).then(r=>r.x);
 const transition=(v,act,dt=null,why=null,op=id(n++))=>one("SELECT public.health_demand_transition($1,$2,$3,$4,$5,$6) AS x",[dem.id,v,op,act,dt,why]).then(r=>r.x);
 assert.equal((await listDem()).length,1);assert.equal((await listDem(true)).length,0);await fail(()=>transition(1,"ACEITAR"),"42501","creator cannot accept own demand");
 await actor(db,CA);assert.equal((await listDem()).length,0);await fail(dh,"42501","other ACS cannot see request history");
 await actor(db,CB);assert.equal((await listDem(true)).length,0);await fail(dh,"42501","other municipality cannot see demand");
 await actor(db,AA);await service(svc.id,1,false);pass("service deactivated via new revision, history retained");
 await actor(db,OUT);assert.equal((await services()).length,0);await fail(()=>request(id(n++)),"40001","disabled service cannot be used for new requests");
 await actor(db,operator);assert.equal((await listDem(true))[0].reason,"Avaliação odontológica solicitada");await fail(()=>transition(1,"REALIZAR"),"22023","recipient cannot skip acceptance and scheduling");
 const accepted=await transition(1,"ACEITAR");assert.equal(accepted.status,"ACEITA_AGUARDANDO");
 const schedule=new Date(Date.now()+86400000).toISOString();const scheduleOp=id(n++);const scheduled=await transition(2,"AGENDAR",schedule,null,scheduleOp);assert.equal((await transition(2,"AGENDAR",schedule,null,scheduleOp)).version,scheduled.version);pass("recipient processes previous catalogue revision; scheduling retry safe");
 await fail(()=>transition(2,"FALTA"),"40001","stale demand write blocked");
 await fail(()=>transition(3,"FALTA"),"22023","future appointment cannot be treated as absence");
 await actor(db,null,"owner");await db.query("UPDATE app_private.health_demands SET appointment=now()-interval '1 day' WHERE id=$1",[dem.id]); // synthetic passage of time
 await actor(db,operator);await transition(3,"FALTA");await transition(4,"REAGENDAR",new Date(Date.now()+172800000).toISOString());
 await actor(db,null,"owner");await db.query("UPDATE app_private.health_demands SET appointment=now()-interval '1 hour' WHERE id=$1",[dem.id]);
 await actor(db,operator);await transition(5,"REALIZAR");pass("absence, rebooking and completion from responsible team");
 await actor(db,OUT);let mine=(await listDem())[0];assert.equal(mine.status,"REALIZADA");assert.equal(mine.unread,true);assert.equal(mine.reason,null);
 assert.equal((await dh()).length,6);assert.equal((await listDem())[0].unread,false);pass("creator alone receives minimal read/unread history");
 await fail(()=>db.query("SELECT * FROM app_private.health_demands"),"42501","demand PII table not exposed");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM app_private.health_demand_notifications WHERE recipient_uid=$1",[OUT])).n,5);pass("five distinct creator notifications, retry deduplicated");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224060528_acs_busca_ativa_necessidades.sql",import.meta.url),"utf8"));
 await actor(db,AA);const sv2=await service(svc.id,2,true);
 const rule=(await one("SELECT public.health_search_rule_save(null,null,'VACINA_PENDENTE',$1,'VACINA','fixture.imunizacao.v1',2,true) AS x",[sv2.id])).x;
 await actor(db,OUT);
 const needs=person=>one("SELECT public.health_acs_search_list($1) x",[person??null]).then(r=>r.x);
 const openNeed=(op,category="CONSULTA")=>one("SELECT public.health_acs_open_need($1,$2,$3,3,$4,'Necessidade relatada',0) x",[op,followPerson,svc.id,category]).then(r=>r.x);
 const opN=id(n++),need=await openNeed(opN);assert.equal((await openNeed(opN)).id,need.id);pass("manual need creates independent open task, idempotent");
 await fail(()=>openNeed(id(n++)),"23505","duplicate open manual need blocked");
 const attempt=(t,v,action,days=null,op=id(n++))=>one("SELECT public.health_acs_search_attempt($1,$2,$3,'TELEFONE',$4,'Relato sintético',null,$5) x",[t,v,op,action,days]).then(r=>r.x);
 const task=need.task_id;
 const opA=id(n++);await attempt(task,1,"RETORNAR",5,opA);assert.equal((await attempt(task,1,"RETORNAR",5,opA)).version,2);await attempt(task,2,"RETORNAR",7);pass("successive reprogramming and duplicate retry");
 await attempt(task,3,"RECUSA");assert.equal((await needs())[0].task_status,"ENCERRADA");assert.equal((await needs())[0].need_status,"PENDENTE");pass("refusal closes task only");
 const decide=(id,v,act,days=null)=>one("SELECT public.health_need_decision($1,$2,$3,$4,'registro-fonte-sintetico','Decisão sintética',$5) x",[id,v,globalThis.crypto.randomUUID(),act,days]).then(r=>r.x);
 await fail(()=>decide(need.id,1,"RESOLVER"),"42501","ACS cannot resolve source need");
 const ingest=(person=followPerson,event="evt-1",note="Pendência registrada pela fonte")=>one("SELECT public.health_ingest_need($1,$2,1,'fixture.imunizacao.v1',$3,$4,$5) x",[HA,rule.id,event,person,note]).then(r=>r.x);
 await fail(()=>ingest(),"42501","authenticated cannot impersonate system");
 await actor(db,null,"service_role");const system=await ingest();assert.equal((await ingest()).id,system.id);await fail(()=>ingest(followPerson,"evt-1","Outro conteúdo"),"40001","system duplicate mismatch denied");await fail(()=>ingest(id(702),"evt-2"),"22023","system cannot attach other municipality person");
 await actor(db,OUT);const sysTask=(await needs()).find(x=>x.need_id===system.id);await attempt(sysTask.task_id,1,"DIVERGENCIA");assert.equal((await needs()).find(x=>x.need_id===system.id).need_status,"VERIFICACAO");pass("divergent claim creates source verification, not resolution");
 await actor(db,CA);assert.equal((await needs()).length,0);await fail(()=>attempt(sysTask.task_id,2,"RETORNAR",1),"42501","prior area cannot mutate task");
 await actor(db,operator);const sector=()=>one("SELECT public.health_sector_needs() x").then(r=>r.x);assert.ok((await sector()).some(x=>x.id===system.id&&x.status==="VERIFICACAO"));await decide(system.id,2,"NOVA_BUSCA",2);pass("source can reopen search after verification");
 const prof=(await one("SELECT public.health_professional_open_need($1,$2,'FALTA','Busca profissional',1) x",[id(n++),dem.id])).x;assert.ok(prof.id);pass("authorized professional originates a task from existing demand");
 await actor(db,OUT);assert.equal((await needs()).filter(x=>x.need_id===system.id&&x.task_status==="ABERTA").length,1);
 const rDemand=(await one("SELECT public.health_acs_demand_from_need($1,$2,3,'Solicitar verificação do setor') x",[system.id,id(n++)])).x;assert.ok(rDemand.id);pass("demand linked without resolving need");
 await actor(db,operator);await decide(system.id,3,"RESOLVER");assert.equal((await sector()).find(x=>x.id===system.id).status,"RESOLVIDA");
 await actor(db,OUT);assert.equal((await needs()).filter(x=>x.need_id===system.id&&x.task_status==="ABERTA").length,0);pass("source resolution closes open task only after reference and justification");
 await fail(()=>db.query("SELECT * FROM app_private.health_needs"),"42501","need PII private");
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224070126_acs_relatorios_operacionais.sql",import.meta.url),"utf8"));
 const report=(manage=false,area=null)=>one("SELECT public.health_acs_reports($1,$2,CURRENT_DATE-7,CURRENT_DATE) x",[manage,area]).then(r=>r.x);
 const directory=(kind,q="",offset=0,limit=50)=>one("SELECT public.health_acs_directory($1,$2,$3,$4) x",[kind,q,offset,limit]).then(r=>r.x);
 const audit=()=>one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,null,0,100) x").then(r=>r.x);
 const unassigned=()=>one("SELECT public.health_acs_unassigned(0,100) x").then(r=>r.x);
 await actor(db,OUT);const rr=await report();assert.equal(rr.scope,"ACS");assert.ok(rr.people>=1);assert.ok(rr.search_open>=1);assert.equal(rr.needs_unassigned,null);pass("ACS report aggregates current scoped people and pending tasks");
 const result=await directory("PESSOA","Pessoa sintética A",0,1);assert.equal(result.total,1);assert.equal(result.items[0].id,followPerson);assert.equal(result.items[0].cpf,undefined);assert.ok(result.items[0].member_id&&result.items[0].family_id&&result.items[0].household_id);assert.equal((await directory("PESSOA","Pessoa sintética A",1,1)).items.length,0);pass("scoped directory search and pagination");
 await fail(()=>report(true),"42501","ACS cannot request municipal aggregate");await fail(audit,"42501","ACS cannot view managerial audit");await fail(unassigned,"42501","ACS cannot see all orphan tasks");
 await actor(db,CA);assert.equal((await directory("PESSOA","Pessoa sintética A")).total,0);await fail(()=>report(false,b),"42501","other area report denied");pass("previous ACS cannot search transferred person");
 await actor(db,CB);assert.equal((await directory("PESSOA","Pessoa sintética A")).total,0);pass("other municipality directory empty");
 await actor(db,AA);const mgr=await report(true);assert.equal(mgr.scope,"GESTAO");assert.ok(mgr.people>=rr.people);assert.ok(mgr.contacts>=rr.contacts);assert.ok(mgr.lots>=rr.lots);pass("manager receives municipal aggregate without names");await fail(()=>report(true,b),"42501","manager cannot query other municipality");
 const au=await audit();assert.ok(au.total>0);assert.ok(au.items.some(e=>e.actor_uid));assert.equal(au.items[0].old_data,undefined);pass("metadata-only audit filters and pagination");

 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224070519_acs_base_integracao_esus.sql",import.meta.url),"utf8"));
 const esusRead=()=>one("SELECT public.health_acs_esus_read('PESSOA',$1) x",[followPerson]).then(r=>r.x);
 const summary=()=>one("SELECT public.health_acs_esus_preparation_summary() x").then(r=>r.x);
 await actor(db,OUT);const eq=await esusRead();assert.ok(eq.questions.length>50);
 const block="SAUDE_RELATADA",answers=Object.fromEntries(eq.questions.filter(q=>q.block===block&&!q.parent_key).map(q=>[q.key,null]));
 answers.diabetes="SIM";const opE=id(n++);
 const saveE=(op,payload,expected=null)=>one("SELECT public.health_acs_esus_save($1,'PESSOA',$2,$3,1,$4,$5::jsonb,'Relato sintético confirmado') x",[op,followPerson,block,expected,JSON.stringify(payload)]).then(r=>r.x);
 const es=await saveE(opE,answers);assert.equal((await saveE(opE,answers)).id,es.id);pass("supplemental self-report saved and retry safe");
 await fail(()=>saveE(id(n++),{...answers,qual_coracao:"não aplicável"},1),"22023","hidden conditional answer rejected");
 await fail(()=>saveE(id(n++),{...answers,diabetes:"DIAGNOSTICO"},1),"22023","invalid coded value rejected");
 await fail(()=>saveE(id(n++),answers,0),"40001","stale supplemental version rejected");
 const updated=await saveE(id(n++),{...answers,diabetes:"NAO_SABE"},1);assert.equal(updated.version,2);pass("unknown explicit, no invented diagnosis");
 await fail(summary,"42501","ACS cannot see municipal preparation queue");
 await actor(db,CA);await fail(esusRead,"42501","other microarea cannot read complement");
 await actor(db,OUT);await record('PESSOA',followPerson,'TELEFONE','REALIZADA',['ORIENTACAO'],{guidance:"Orientação local"});await record('PESSOA',followPerson,'PRESENCIAL','REALIZADA',['ORIENTACAO'],{guidance:"Orientação local"});
 await actor(db,AA);const prep=await summary();assert.equal(prep.transmission_enabled,false);assert.ok(prep.historical_contacts_without_snapshot>0);assert.ok(prep.items.some(i=>i.instrument==="MIVDT"&&i.local_status==="SOMENTE_LOCAL"));assert.ok(prep.items.some(i=>i.instrument==="MIVDT"&&i.local_status==="BLOQUEADO_LAYOUT"));pass("new event snapshots distinct from historical and non-presential records");
 await fail(()=>db.query("SELECT * FROM app_private.acs_esus_preparation"),"42501","preparation headers not exposed");
 // Final queue pagination: create only synthetic tasks under the fixture owner.
 await actor(db,null,"owner");
 await db.query("INSERT INTO app_private.acs_field_tasks(operation_id,created_by,municipality_id,subject_type,subject_id,kind,due_date,reason) SELECT gen_random_uuid(),$1,$2,'PESSOA',$3,'VISITA',CURRENT_DATE+10,'Fixture paginação' FROM generate_series(1,104)",[OUT,HA,followPerson]);
 await actor(db,OUT);
 const page0=(await one("SELECT public.health_acs_agenda(0,'PROXIMO') x")).x;
 const page1=(await one("SELECT public.health_acs_agenda(100,'PROXIMO') x")).x;
 assert.equal(page0.length,101);assert.ok(page1.length>=4);assert.equal(page0[100].id,page1[0].id);
 assert.ok(!page1.some(x=>page0.slice(0,100).some(y=>x.id===y.id)));pass("agenda pagination has deterministic look-ahead and no duplicate displayed rows");
 await fail(()=>one("SELECT public.health_acs_agenda(-1,null)"),"22023","negative pagination rejected");
 assert.ok((await one("SELECT public.health_acs_search_list(null,0,'ABERTA') x")).x.every(t=>t.task_status==='ABERTA'));
 assert.equal((await one("SELECT public.health_acs_search_list(null,100,'ABERTA') x")).x.length,0);
 assert.ok((await one("SELECT public.health_demands_list(false,0,'ATIVAS') x")).x.every(d=>!['REALIZADA','REPROVADA'].includes(d.status)));
 assert.equal((await one("SELECT public.health_acs_followups(null,0,null,null,'inexistente') x")).x.length,0);pass("queue filters applied before pagination");
 await actor(db,CA);assert.equal((await one("SELECT public.health_acs_agenda(0,'PROXIMO') x")).x.filter(x=>x.subject_id===followPerson).length,0);pass("pagination cannot broaden microarea scope");
 // Remove synthetic ACS assignment after preserving pending source needs.
 await actor(db,null,"owner");await db.query("UPDATE public.health_professional_assignments SET active=false,valid_until=CURRENT_DATE WHERE municipality_id=$1 AND professional_id IN(SELECT id FROM public.health_professionals WHERE user_id=5)",[HA]);
 await actor(db,AA);const orphans=await unassigned();assert.ok(orphans.total>=1);assert.equal(orphans.items[0].person_name,undefined);pass("unassigned needs preserved and visible to manager without PII");
 await actor(db,CA);await fail(()=>db.query("SELECT * FROM app_private.acs_current_people"),"42501","private reporting projection unavailable directly");
 await actor(db,null,"owner");await db.exec(`CREATE TABLE public.census_map_imports(id uuid PRIMARY KEY,is_current boolean,status text,division_saved_at timestamptz);
 CREATE TABLE public.census_zones(id uuid PRIMARY KEY, active boolean,microarea_id uuid);
 CREATE TABLE public.census_map_lots(id uuid PRIMARY KEY,import_id uuid REFERENCES public.census_map_imports,zone_id uuid,is_valid boolean);
 CREATE TABLE territorio_previa.importacoes_legado_municipios(importacao_legado_id uuid PRIMARY KEY,municipio_id uuid NOT NULL);
 INSERT INTO public.census_map_imports VALUES ('${id(8001)}',true,'PUBLISHED',now()),('${id(8002)}',true,'PUBLISHED',now()),('${id(8003)}',true,'PUBLISHED',now());
 INSERT INTO public.census_map_lots VALUES ('${id(8011)}','${id(8001)}',null,true),('${id(8012)}','${id(8002)}',null,true),('${id(8013)}','${id(8003)}',null,true);
 INSERT INTO territorio_previa.importacoes_legado_municipios VALUES ('${id(8001)}','${TA}'),('${id(8002)}','${TB}');
 ALTER TABLE public.census_map_lots ENABLE ROW LEVEL SECURITY;ALTER TABLE public.census_map_imports ENABLE ROW LEVEL SECURITY;
 GRANT SELECT ON public.census_map_lots,public.census_map_imports TO authenticated,anon;
 CREATE POLICY fixture_lots ON public.census_map_lots FOR SELECT USING(true);CREATE POLICY fixture_imports ON public.census_map_imports FOR SELECT USING(true);
 CREATE FUNCTION public.census_user_can_access_lot(p_lot_id uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$SELECT true$$;
 CREATE FUNCTION public.census_user_can_access_household(p_household_id uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$SELECT true$$;
 CREATE FUNCTION public.acs_can_access_lot(p_lot_id uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$SELECT true$$;
 CREATE FUNCTION app_private.current_user_is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT public.municipal_foundation_is_admin()$$;
 CREATE FUNCTION public.municipal_user_has_module(text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
 CREATE FUNCTION public.census_current_professional_id() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT null::uuid$$;
 CREATE TABLE public.census_visits(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pessoa_id uuid REFERENCES public.pessoas,household_id uuid);ALTER TABLE public.census_visits ENABLE ROW LEVEL SECURITY;
 CREATE TABLE public.census_agenda_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid,pessoa_id uuid REFERENCES public.pessoas);ALTER TABLE public.census_agenda_tasks ENABLE ROW LEVEL SECURITY;
 CREATE TABLE public.historico_deduplicacao_pessoa(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pessoa_mantida_id uuid,pessoa_fundida_id uuid,motivo text,evidencias jsonb,valores_anteriores jsonb,executada_por uuid);
 CREATE TABLE public.pessoa_duplicidade_candidatos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pessoa_id uuid,candidata_id uuid,status text,analisada_por uuid,analisada_em timestamptz);ALTER TABLE public.pessoa_duplicidade_candidatos ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.pessoa_identificadores ADD COLUMN updated_at timestamptz DEFAULT now(), ADD COLUMN version integer DEFAULT 1;
 CREATE FUNCTION public.pessoas_fundir(p_pessoa_mantida_id uuid,p_pessoa_duplicada_id uuid,p_motivo text) RETURNS uuid LANGUAGE sql AS $$ SELECT p_pessoa_mantida_id $$;
 INSERT INTO public.pessoas(id,municipio_id,nome_completo) VALUES ('${id(8090)}','${HA}','Fixture mantida'),('${id(8091)}','${HA}','Fixture origem'),('${id(8092)}','${HB}','Fixture outro município');
 CREATE VIEW public.visitas_acs AS SELECT * FROM public.census_households;GRANT SELECT ON public.visitas_acs TO anon,authenticated;
 `);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224080550_acs_seguranca_fronteiras_legado.sql",import.meta.url),"utf8"));
 const legacyLot=async uuid=>(await one("SELECT public.census_user_can_access_lot($1) AS x",[uuid])).x;
 const pathConfig=(await one("SELECT proconfig FROM pg_proc WHERE oid='public.pessoas_fundir(uuid,uuid,text)'::regprocedure")).proconfig;assert.deepEqual(pathConfig,["search_path=pg_catalog"]);pass("legacy merge search path restricted to pg_catalog");

 await actor(db,AA);assert.equal(await legacyLot(id(8011)),true);assert.equal(await legacyLot(id(8012)),false);assert.equal(await legacyLot(id(8013)),false);assert.equal((await one("SELECT count(*)::int n FROM public.census_map_lots")).n,1);pass("legacy admin sees only explicitly mapped tenant lots");
 await actor(db,AB);assert.equal((await one("SELECT app_private.acs_legacy_import_scope($1) x",[id(8002)])).x,true);assert.equal((await one("SELECT app_private.acs_legacy_import_scope($1) x",[id(8001)])).x,false);pass("legacy scope for second tenant agrees with mapped health context");
 await actor(db,CA);assert.equal(await legacyLot(id(8011)),false);assert.equal((await one("SELECT count(*)::int n FROM public.census_map_lots")).n,0);assert.equal((await one("SELECT count(*)::int n FROM public.visitas_acs")).n,0);pass("field role cannot bypass via legacy helper, view or table");
 await actor(db,null,"anon");await fail(()=>db.query("SELECT * FROM public.visitas_acs"),"42501","anonymous legacy view grant revoked");
 await actor(db,AA);await fail(()=>db.query("SELECT * FROM public.census_population_history"),"42501","unscoped legacy snapshot history quarantined");
 await actor(db,AA);const merge=(left,right)=>one("SELECT public.pessoas_fundir($1,$2,'Fixture revisão') AS x",[left,right]);
 assert.equal((await merge(id(8090),id(8091))).x,id(8090));
 await fail(()=>merge(id(8090),id(8091)),"23514","legacy merge retry after successful response lost rejects duplicated source");
 await fail(()=>merge(id(8090),id(8092)),"42501","legacy merge cannot cross municipality");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM public.historico_deduplicacao_pessoa WHERE pessoa_fundida_id=$1",[id(8091)])).n,1);
 assert.equal((await one("SELECT version FROM public.pessoas WHERE id=$1",[id(8091)])).version,2);pass("retry neither appends second merge snapshot nor changes version");
 await actor(db,MULTI);assert.equal(await legacyLot(id(8011)),false);assert.equal(await legacyLot(id(8012)),false);pass("ambiguous legacy tenant cannot access either municipality");
 await actor(db,CA);assert.ok((await report()).lots>0);pass("canonical ACS reports still work");
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224090249_acs_auditoria_complementar.sql",import.meta.url),"utf8"));
 await actor(db,AA);
 for(const kind of ['IDENTIDADE','CATALOGO_SERVICO','REGRA_BUSCA','COMPLEMENTO_ESUS']){
  const p=(await one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,$1,0,100) x",[kind])).x;
  assert.ok(p.total>0,kind);assert.ok(p.items.every(e=>e.entity_type===kind&&e.answers===undefined&&e.reason===undefined));
 }
 pass("management audit includes identity, catalog, rule and supplemental revisions as metadata only");
 await actor(db,AB);assert.equal((await one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,'COMPLEMENTO_ESUS',0,100) x")).x.total,0);
 pass("complement audit remains municipal");

}finally{await db.close()}
console.log("PASS_TOTAL",passed)
