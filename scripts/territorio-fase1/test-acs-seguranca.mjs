import {verifyAcsOffline} from "./verify-acs-offline.mjs";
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
 await initHealth(db);await db.exec("SET TIME ZONE 'America/Sao_Paulo'");await applyHealthPhase2(db);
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
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224145630_20261224050615_acs_acompanhamentos_barreiras.sql",import.meta.url),"utf8"));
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

 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224145959_20261224060224_saude_central_demandas.sql",import.meta.url),"utf8"));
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
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224150855_acs_busca_ativa_necessidades.sql",import.meta.url),"utf8"));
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
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224150958_acs_relatorios_operacionais.sql",import.meta.url),"utf8"));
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

 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224151119_acs_base_integracao_esus.sql",import.meta.url),"utf8"));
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
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224151231_acs_seguranca_fronteiras_legado.sql",import.meta.url),"utf8"));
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
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224151344_acs_auditoria_complementar.sql",import.meta.url),"utf8"));
 await actor(db,AA);
 for(const kind of ['IDENTIDADE','CATALOGO_SERVICO','REGRA_BUSCA','COMPLEMENTO_ESUS']){
  const p=(await one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,$1,0,100) x",[kind])).x;
  assert.ok(p.total>0,kind);assert.ok(p.items.every(e=>e.entity_type===kind&&e.answers===undefined&&e.reason===undefined));
 }
 pass("management audit includes identity, catalog, rule and supplemental revisions as metadata only");
 await actor(db,AB);assert.equal((await one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,'COMPLEMENTO_ESUS',0,100) x")).x.total,0);
 pass("complement audit remains municipal");

 // Governance enforcement on the actual cumulative ACS SQL contracts.
 // Synthetic governance assignments, not municipal data.
 await actor(db,null,"owner");
 await db.exec(`
 ALTER TABLE public.municipal_org_units ADD COLUMN parent_id text,ADD COLUMN unit_type text;
 INSERT INTO public.municipal_org_units(id,name,parent_id,unit_type,is_active) VALUES ('ssvs','Saúde',NULL,'SECRETARIA',true),('ubs','UBS','ssvs','UNIDADE',true),('outside','Outro',NULL,'SECRETARIA',true) ON CONFLICT(id) DO UPDATE SET parent_id=excluded.parent_id,unit_type=excluded.unit_type;
 UPDATE public.health_teams SET org_unit_id='ubs' WHERE id='${ta}';
 ALTER TABLE public.municipal_roles ADD COLUMN IF NOT EXISTS is_active bool DEFAULT true;
 INSERT INTO public.municipal_roles(id,is_active) VALUES('OPERATOR',true) ON CONFLICT DO NOTHING;
 CREATE TABLE public.municipal_modules(id text PRIMARY KEY);
 INSERT INTO public.municipal_modules VALUES ('census');
 CREATE TABLE public.municipal_user_assignments(id uuid PRIMARY KEY,user_id int,org_unit_id text,role_id text,active bool,valid_from date,valid_until date);
 CREATE TABLE public.municipal_assignment_modules(assignment_id uuid,module_id text);
 CREATE TABLE public.municipal_module_tasks(id text PRIMARY KEY,module_id text,label text,description text,operation text,risk text,is_active bool,sort_order int,version int DEFAULT 1,updated_at timestamptz DEFAULT now());
 CREATE TABLE public.municipal_assignment_tasks(assignment_id uuid,task_id text,active bool,valid_from date,valid_until date,PRIMARY KEY(assignment_id,task_id));
 CREATE FUNCTION public.municipal_governance_list_task_catalog(p_module_id text) RETURNS TABLE(id text,module_id text,label text,description text,operation text,risk text,is_active bool,sort_order int,version int) LANGUAGE sql AS $$SELECT t.id,t.module_id,t.label,t.description,t.operation,t.risk,t.is_active,t.sort_order,t.version FROM public.municipal_module_tasks t WHERE p_module_id IS NULL OR t.module_id=p_module_id$$;
 CREATE FUNCTION app_private.governance_identity_ready() RETURNS bool STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT app_private.current_user_id() IS NOT NULL$$;
 CREATE FUNCTION app_private.governance_municipio_for_actor(p_auth uuid) RETURNS uuid STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT (array_agg(DISTINCT v.municipio_id))[1] FROM public.vinculos_acesso_municipais v JOIN public.usuarios u ON u.id=v.user_id WHERE u.uuid=p_auth AND u.ativo AND v.ativo HAVING count(DISTINCT v.municipio_id)=1$$;
 INSERT INTO public.municipal_user_assignments VALUES ('${id(9001)}',3,'ubs','ACS',true,current_date,NULL),('${id(9002)}',3,'ubs','OPERATOR',true,current_date,NULL),('${id(9003)}',4,'ubs','ACS',true,current_date,NULL),('${id(9004)}',1,'ssvs','SYSTEM_ADMIN',true,current_date,NULL);
 INSERT INTO public.municipal_assignment_modules VALUES ('${id(9002)}','census'),('${id(9003)}','census'),('${id(9004)}','census');
 `);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225113727_governanca_catalogo_jornadas_acs.sql",import.meta.url),"utf8"));
 assert.equal((await one("SELECT count(*)::int n FROM public.municipal_module_tasks WHERE surface='JORNADA' OR surface='RETAGUARDA'")).n,22);pass("governance catalogue creates 22 explicit tasks");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225113757_governanca_acs_autorizacao_real.sql",import.meta.url),"utf8"));
 await db.exec(`
 ALTER TABLE public.usuarios ADD COLUMN primeiro_acesso boolean DEFAULT false, ADD COLUMN perfil text DEFAULT 'OPERADOR';
 ALTER TABLE public.municipal_modules ADD COLUMN is_ready boolean DEFAULT true, ADD COLUMN label text DEFAULT 'ACS', ADD COLUMN sort_order integer DEFAULT 1;
 CREATE TABLE public.municipal_assignment_scopes(assignment_id uuid,scope_type text,scope_key text);
 CREATE FUNCTION public.municipal_governance_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.municipal_user_assignments WHERE user_id=app_private.current_user_id() AND role_id='SYSTEM_ADMIN' AND active) $$;
 CREATE FUNCTION public.municipal_role_module_compatible(text,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
 `);
 const lifecycle=await fs.readFile(new URL("../../supabase/migrations/20261225114151_governanca_ciclo_atribuicao.sql",import.meta.url),"utf8");
 await db.exec(lifecycle.slice(lifecycle.indexOf("CREATE FUNCTION app_private.governance_target_in_city"),lifecycle.indexOf("-- Direct table mutations")));
 const scoped=await fs.readFile(new URL("../../supabase/migrations/20261225113751_governanca_concessao_escopo.sql",import.meta.url),"utf8");
 await db.exec(scoped.slice(scoped.indexOf("CREATE FUNCTION app_private.governance_manages_assignment"),scoped.indexOf("CREATE FUNCTION app_private.governance_scoped_task_context")));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225114156_governanca_diagnostico_lotacao.sql",import.meta.url),"utf8"));

 await db.exec(`UPDATE public.municipal_module_tasks SET is_active=true WHERE id IN ('acs.visita.agendar','acs.visita.consultar','acs.visita.registrar','acs.territorio.reconhecer','acs.cadastro.consultar'); INSERT INTO public.municipal_assignment_tasks SELECT '${id(9001)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE is_active; INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9004)}','acs.visita.agendar',true,current_date,NULL);`);
 await actor(db,CA);await fail(()=>ctx(),"42501","split role and module cannot create field context");
 await actor(db,null,"owner");await db.exec(`INSERT INTO public.municipal_assignment_modules VALUES ('${id(9001)}','census'); UPDATE public.municipal_assignment_tasks SET active=false WHERE assignment_id='${id(9001)}' AND task_id<>'acs.visita.agendar';`);
 await db.exec(`INSERT INTO public.municipal_org_units(id,name,parent_id,unit_type,is_active) VALUES ('ubs2','Outra UBS','ssvs','UNIDADE',true); UPDATE public.municipal_user_assignments SET org_unit_id='ubs2' WHERE id='${id(9001)}';`);
 await actor(db,CA);await fail(()=>ctx(),"42501","other health unit assignment cannot unlock current professional lotação");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ubs' WHERE id='${id(9001)}';`);
 await actor(db,CA);assert.deepEqual((await one("SELECT public.municipal_governance_acs_effective_tasks() x")).x,['acs.visita.agendar']);pass("effective ACS tasks require same active assignment");
 const diagnose=async (assignment=id(9001))=>(await one("SELECT public.municipal_governance_acs_diagnose($1) x",[assignment])).x;
 await fail(()=>diagnose(),"42501","ACS cannot diagnose another assignment through admin endpoint");
 await actor(db,AA);const healthy=await diagnose();assert.equal(healthy.reason,'OPERACIONAL');assert.deepEqual(healthy.task_ids,['acs.visita.agendar']);assert.ok(healthy.team&&healthy.microarea&&healthy.establishment);pass("admin sees named operational lotação and exact effective tasks");
 assert.deepEqual((await one("SELECT task_ids x FROM public.municipal_governance_list_effective_access() WHERE assignment_id=$1",[id(9001)])).x,['acs.visita.agendar']);pass("effective access listing uses the same target rule");
 await fail(()=>diagnose(id(9003)),"42501","admin diagnosis blocked in another municipality");
 await fail(()=>one("SELECT app_private.governance_acs_assignment_diagnosis($1,$2)",[id(9003),TB]),"42501","internal target evaluator not exposed");
 await actor(db,null,"owner");await db.exec(`UPDATE public.usuarios SET primeiro_acesso=true WHERE id=3;`);
 await actor(db,AA);assert.equal((await diagnose()).reason,'PRIMEIRO_ACESSO');pass("diagnosis names onboarding blocker");
 await actor(db,CA);await fail(()=>ctx(),"42501","pending account cannot use shared target rule");
 await actor(db,null,"owner");await db.exec(`UPDATE public.usuarios SET primeiro_acesso=false WHERE id=3;UPDATE public.health_professional_assignments SET active=false,valid_until=current_date WHERE id='${ass}';`);
 await actor(db,AA);const dormant=await diagnose();assert.equal(dormant.reason,'LOTACAO_SEM_VIGENCIA');assert.deepEqual(dormant.task_ids,[]);pass("inactive professional lotação removes effective tasks");
 assert.deepEqual((await one("SELECT task_ids x FROM public.municipal_governance_list_effective_access() WHERE assignment_id=$1",[id(9001)])).x,[]);pass("directory does not misrepresent inactive lotação grants");
 await actor(db,CA);await fail(()=>ctx(),"42501","inactive lotação denies runtime");
 await actor(db,AA);await one('SELECT public.health_acs_assign_area($1,$2,current_date,null)',[pa,a]);
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ubs2' WHERE id='${id(9001)}';`);
 await actor(db,AA);const mismatch=await diagnose();assert.equal(mismatch.reason,'LOTACAO_DIVERGENTE');assert.equal(mismatch.team,undefined);pass("mismatched lotação blocks without revealing other unit names");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ubs' WHERE id='${id(9001)}';`);
 await db.exec(`INSERT INTO public.municipal_user_assignments VALUES ('${id(9010)}',7,'ssvs','UNIT_MANAGER',true,current_date,NULL);INSERT INTO public.municipal_assignment_modules VALUES ('${id(9010)}','census');`);
 await actor(db,operator);assert.equal((await diagnose()).reason,'OPERACIONAL');pass("secretary with same module and unit diagnoses its ACS");
 await fail(()=>diagnose(id(9003)),"42501","secretary cannot diagnose another tenant");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='outside' WHERE id='${id(9010)}';`);
 await actor(db,operator);await fail(()=>diagnose(),"42501","secretary outside health cannot diagnose ACS");
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225125957_acs_operacional_visitas_mapa.sql",import.meta.url),"utf8"));
 await actor(db,CA);

 await fail(()=>one("SELECT public.health_acs_directory('PESSOA','',0,100)"),"42501","guided scheduling grant does not unlock directory");
 await fail(()=>one("SELECT app_private.health_acs_directory('PESSOA','',0,100)"),"42501","private direct call also enforces task");
 await fail(()=>one("SELECT public.health_acs_agenda(0,null)"),"42501","scheduling alone does not unlock agenda");
 await fail(()=>one("SELECT public.health_acs_visit_subjects('PESSOA','a')"),"22023","context lookup requires search text");
 const found=(await one("SELECT public.health_acs_visit_subjects('DOMICILIO','Casa') x")).x;
 assert.ok(found.every(x=>Object.keys(x).sort().join(',')==='context,id,label'));assert.ok(found.length>0&&found.length<=10);assert.ok(found.every(x=>x.id!==destHome.id));pass("contextual selection bounded and minimal");
 const mapSubjects=(lot=la,building=ba,version=va)=>one("SELECT public.health_acs_map_visit_subjects($1,$2,$3,'DOMICILIO','',0) x",[lot,building,version]);
 const mapFound=(await mapSubjects()).x;assert.ok(mapFound.length>0&&mapFound.every(x=>Object.keys(x).sort().join(",")==="context,id,label"));pass("scheduling-only map target is minimal and scoped without cadastro grant");
 await fail(()=>mapSubjects(lb,bb,va),"42501","map contextual lookup rejects another municipality");
 await fail(()=>mapSubjects(la,ba,vb),"40001","map contextual lookup rejects stale map");
 const scopedPlan=()=>one("SELECT public.health_acs_plan_visit($1,'DOMICILIO',$2,null,3,'Teste de governança') x",[id(9088),found[0].id]);
 assert.equal((await scopedPlan()).x.status,'ABERTA');pass("real planning RPC accepts exact granted task");
 await fail(()=>report(),"42501","report inaccessible to scheduling-only role");
 await actor(db,AA);await fail(()=>scopedPlan(),"42501","admin is not an ACS by inheritance");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_assignment_tasks SET active=false WHERE assignment_id='${id(9001)}';`);
 await actor(db,CA);await fail(()=>scopedPlan(),"42501","revocation blocks even retry of previous operation");
 await fail(()=>one("SELECT public.health_acs_visit_subjects('PESSOA','Pessoa')"),"42501","revocation blocks contextual search");
 await fail(()=>mapSubjects(),"42501","revocation blocks contextual map search");
 await fail(()=>one("SELECT public.health_acs_journey_subjects('acs.demanda.criar','PESSOA','Pessoa')"),"42501","journey lookup requires its exact grant");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_module_tasks SET is_active=true WHERE id IN ('acs.esus.complementar','acs.acompanhamento.consultar','acs.relatorio.consultar','acs.relatorio.exportar'); INSERT INTO public.municipal_assignment_tasks SELECT '${id(9001)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE id IN ('acs.esus.complementar','acs.acompanhamento.consultar','acs.relatorio.consultar');`);
 await actor(db,CA);const complementTargets=(await one("SELECT public.health_acs_journey_subjects('acs.esus.complementar','DOMICILIO','Casa') x")).x;
 assert.ok(complementTargets.some(x=>x.id===found[0].id));pass("e-SUS contextual lookup does not require ACS directory permission");
 await fail(()=>one("SELECT public.health_acs_journey_subjects('acs.demanda.criar','PESSOA','Pessoa')"),"42501","e-SUS grant cannot unlock demand lookup");
 await one("SELECT public.health_acs_followup_catalog()");pass("consult-only followup grant reads operational catalog");
 const exportSql="SELECT public.health_acs_export_report(CURRENT_DATE-7,CURRENT_DATE,'CSV') x";
 await report();await fail(()=>one(exportSql),"42501","report consultation does not authorize export");
 await actor(db,null,"owner");await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.relatorio.exportar',true,current_date,NULL)`);
 await actor(db,CA);assert.equal((await one(exportSql)).x.scope,'ACS');pass("authorized export recomputes scoped aggregate");
 await actor(db,AA);const exported=(await one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,'RELATORIO',0,100) x")).x;assert.equal(exported.total,1);pass("export emits metadata-only audit event");
 await actor(db,CA);await fail(()=>one("SELECT public.health_acs_export_report(CURRENT_DATE-7,CURRENT_DATE,'INVALID')"),"22023","invalid export format blocked");

 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225113822_governanca_gestao_clinica.sql",import.meta.url),"utf8"));
 await actor(db,AA);assert.equal((await one("SELECT public.health_governance_can_manage_clinical() x")).x,false);pass("TI/system admin has no implicit clinical authority");
 await fail(()=>one("SELECT public.health_acs_manager_identity_reviews()"),"42501","system admin cannot review nominal identities");
 await fail(()=>audit(),"42501","system admin cannot view clinical audit");
 await fail(()=>report(true),"42501","system admin cannot open manager ACS reports");
 await actor(db,null,"owner");
 await db.exec(`INSERT INTO public.municipal_user_assignments VALUES ('${id(9005)}',1,'ssvs','HEALTH_MANAGER',true,current_date,NULL);`);
 await actor(db,AA);assert.equal((await one("SELECT public.health_governance_can_manage_clinical() x")).x,false);pass("clinical manager role and admin module split denied");
 await actor(db,null,"owner");await db.exec(`INSERT INTO public.municipal_assignment_modules VALUES ('${id(9005)}','census');`);
 await actor(db,AA);assert.equal((await one("SELECT public.health_governance_can_manage_clinical() x")).x,true);pass("explicit same assignment authorizes clinical manager");
 assert.equal((await one("SELECT public.health_acs_audit_list(CURRENT_DATE-7,CURRENT_DATE,null,'RELATORIO',0,100) x")).x.total,1);pass("explicit manager can audit authorized tenant");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ubs' WHERE id='${id(9005)}';`);
 await actor(db,AA);await fail(()=>audit(),"42501","UBS scope does not confer citywide clinical audit");
 await actor(db,CA);await fail(()=>one("SELECT public.health_acs_manager_identity_reviews()"),"42501","ACS cannot enter nominal review queue");
 await actor(db,null,"owner");
 const beforeActivation=(await one("SELECT jsonb_agg(to_jsonb(t) ORDER BY assignment_id,task_id) x FROM public.municipal_assignment_tasks t")).x;
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225114200_governanca_ativacao_catalogo_acs.sql",import.meta.url),"utf8"));
 assert.equal((await one("SELECT count(*)::int n FROM public.municipal_module_tasks WHERE module_id='census' AND id LIKE 'acs.%' AND is_active")).n,22);
 assert.deepEqual((await one("SELECT jsonb_agg(to_jsonb(t) ORDER BY assignment_id,task_id) x FROM public.municipal_assignment_tasks t")).x,beforeActivation);
 pass("final catalog activates all 22 capabilities without granting a single task");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225132400_acs_operacional_catalogo_reconhecimento.sql",import.meta.url),"utf8"));
 const recognitionTask=await one("SELECT operation,risk,version FROM public.municipal_module_tasks WHERE id='acs.territorio.reconhecer'");
 assert.deepEqual(recognitionTask,{operation:"write",risk:"gravacao",version:2});assert.deepEqual((await one("SELECT jsonb_agg(to_jsonb(t) ORDER BY assignment_id,task_id) x FROM public.municipal_assignment_tasks t")).x,beforeActivation);pass("catalog describes recognition as recorded observation without changing any grants");
 await actor(db,CA);await fail(()=>one("SELECT public.health_acs_journey_subjects('acs.demanda.criar','PESSOA','Pessoa')"),"42501","publishing the catalog does not grant missing journeys");
 await actor(db,null,"owner");await verifyAcsOffline({db,one,actor,CA,AA,a,id,found,fail,pass});
 await actor(db,null,"anon");await fail(()=>one("SELECT public.municipal_governance_acs_effective_tasks()"),"42501","anonymous cannot read task permissions");


 // BEGIN: ACS operational demands and search tests

 await actor(db,null,"owner");
 const availability=await fs.readFile(new URL("../../supabase/migrations/20261225122254_governanca_disponibilidade_modulos.sql",import.meta.url),"utf8");
 await db.exec("ALTER TABLE auth.users ADD COLUMN email text, ADD COLUMN created_at timestamptz, ADD COLUMN invited_at timestamptz, ADD COLUMN raw_app_meta_data jsonb; CREATE TABLE app_private.governance_provision_requests(id uuid,auth_user_id uuid,email text,created_at timestamptz,mode text);");
 const frontier=await fs.readFile(new URL("../../supabase/migrations/20261225113810_governanca_fronteira_legado.sql",import.meta.url),"utf8");
 await db.exec(frontier.match(/CREATE FUNCTION app_private.governance_is_managed_identity\([\s\S]*?\$\$;/)[0]);
 await db.exec(availability.match(/CREATE OR REPLACE FUNCTION app_private.governance_explicit_module\([\s\S]*?\$\$;/)[0]);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124050_acs_operacional_demandas_busca.sql",import.meta.url),"utf8"));
 pass("incremental operational demand migration compiles on integrated fixture");
 await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ssvs' WHERE id='${id(9005)}'; INSERT INTO public.municipal_assignment_tasks SELECT '${id(9001)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE id IN ('acs.demanda.criar','acs.demanda.consultar','acs.busca.registrar','acs.busca.consultar') ON CONFLICT DO NOTHING;`);
 await actor(db,AA);
 await fail(()=>one("SELECT public.health_service_save_v2(null,null,'TRIAGEM','Triagem administrativa','Serviço sem destino',null,null,true,3)"),"22023","fallback needs explicit administrative designation");
 await one("SELECT public.health_demand_triage_set($1,true)",[id(9005)]);
 const fallback=(await one("SELECT public.health_service_save_v2(null,null,'TRIAGEM','Triagem administrativa','Serviço sem destino',null,null,true,3) x")).x;
 assert.equal((await services(true)).find(x=>x.id===fallback.id).priority,3);pass("fallback and priority stored by clinical manager");
 await fail(()=>one("SELECT public.health_service_save_v2(null,null,'INVALIDO','Serviço inválido','Orientação administrativa',null,'HEALTH_MANAGER',true,3)"),"22023","partial routing configuration refused");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_followup_catalog WHERE code IN ('PUERPERIO','DEFICIENCIA','ACAMADO','DOMICILIADO','CRONICO')")).n,5);pass("followup categories expanded without rewriting existing records");
 await actor(db,CA);
 await fail(()=>one("SELECT public.health_service_save_v2(null,null,'ABCD','Serviço inválido','Orientação administrativa',null,null,true,3)"),"42501","ACS cannot configure fallback");

 await actor(db,null,"owner");
 await db.exec(`UPDATE public.health_teams SET org_unit_id='ubs' WHERE id IN ('${opteam}', '${ta}'); INSERT INTO public.municipal_user_assignments VALUES ('${id(9910)}',5,'ubs','ACS',true,current_date,NULL); INSERT INTO public.municipal_assignment_modules VALUES ('${id(9910)}','census'); INSERT INTO public.municipal_assignment_tasks SELECT '${id(9910)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE id IN ('acs.demanda.criar','acs.demanda.consultar','acs.busca.registrar','acs.busca.consultar');`);
 await actor(db,AA);await one('SELECT public.health_acs_assign_area($1,$2,current_date,null)',[prof2,area2]);
 await actor(db,OUT); const fallbackDemand=(await one("SELECT public.health_acs_create_demand($1,$2,$3,1,'Relato operacional',null,null) x",[id(n++),followPerson,fallback.id])).x;
 assert.equal((await listDem()).find(x=>x.id===fallbackDemand.id).status,'ENVIADA');pass("fallback demand visible to creator");
 const tr=(v,act,reason=null,op=id(n++))=>one("SELECT public.health_demand_transition($1,$2,$3,$4,null,$5) x",[fallbackDemand.id,v,op,act,reason]).then(r=>r.x);
 await fail(()=>tr(1,'RECEBER'),"42501","ACS cannot operate fallback queue");
 await actor(db,CB);await fail(()=>tr(1,'RECEBER'),"42501","other municipality blocked from fallback");
 await actor(db,operator);await fail(()=>tr(1,'RECEBER'),"42501","unassigned sector cannot operate fallback");
 await actor(db,AA);assert.equal((await listDem(true)).find(x=>x.id===fallbackDemand.id).priority,3);
 await fail(()=>tr(1,'ACEITAR'),"22023","fallback cannot mark clinical acceptance without routing");
 assert.equal((await tr(1,'RECEBER')).status,'RECEBIDA');
 await fail(()=>tr(2,'DEVOLVER'),"22023","return requires reason");
 assert.equal((await tr(2,'DEVOLVER','Complementar informação operacional')).status,'DEVOLVIDA');pass("management receives and returns in administrative fallback");
 await actor(db,OUT);assert.equal((await listDem()).find(x=>x.id===fallbackDemand.id).unread,true);const resend=id(n++);
 const sendAgain=(why="Complemento solicitado")=>one("SELECT public.health_acs_resend_demand($1,3,$2,$3) x",[fallbackDemand.id,resend,why]).then(r=>r.x);
 assert.equal((await sendAgain()).version,4);assert.equal((await sendAgain()).version,4);await fail(()=>sendAgain("Outro"),"40001","resend replay is idempotent");pass("creator resends corrected demand");
 await actor(db,CA);await fail(()=>sendAgain(),"42501","other ACS cannot resend creator demand");
 await actor(db,null,"owner");
 const notifications=(await one("SELECT count(*)::int n FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=$1",[fallbackDemand.id])).n;assert.equal(notifications,2);pass("two unique administrative notifications for received/returned");


 await actor(db,AA);
 await fail(()=>one("SELECT public.health_demand_route($1,4,$2) x",[fallbackDemand.id,id(n++)]),"22023","route requires published responsible sector");
 await one("SELECT public.health_service_save_v2($1,1,'TRIAGEM','Triagem administrativa','Serviço com destino',$2,'HEALTH_PROFESSIONAL',true,3) x",[fallback.id,opteam]);
 const routeOp=id(n++),route=()=>one("SELECT public.health_demand_route($1,4,$2) x",[fallbackDemand.id,routeOp]).then(r=>r.x);
 assert.equal((await route()).version,5);assert.equal((await route()).version,5);pass("fallback routing requires clinical manager and published destination, retry safe");
 await actor(db,operator);
 assert.equal((await listDem(true)).find(x=>x.id===fallbackDemand.id).awaiting_route,false);assert.equal((await tr(5,'ACEITAR')).status,'ACEITA_AGUARDANDO');pass("responsible sector can take over the routed request");

 await actor(db,OUT);const needOp=(await one("SELECT public.health_acs_open_need($1,$2,$3,2,'RETORNO','Pendência relatada',0) x",[id(n++),followPerson,fallback.id])).x;assert.ok(needOp.id);
 assert.ok((await needs()).some(x=>x.need_id===needOp.id&&x.priority===3));pass("new active search receives versioned priority");

 // Explicit administrative delegation works without a clinical role, and revocation is immediate.
 await actor(db,null,"owner");
 const receptionUid=id(9912),receptionGrant=id(9913);
 await db.query("INSERT INTO auth.users(id) VALUES($1)",[receptionUid]);
 await db.query("INSERT INTO public.usuarios(id,uuid,nome,email,ativo) VALUES(8,$1,'Recepção sintética','recepcao@example.invalid',true)",[receptionUid]);
 await db.query("INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo) VALUES($1,8,'OPERATOR',true)",[TA]);
 await db.query("INSERT INTO public.municipal_user_assignments VALUES($1,8,'ubs','OPERATOR',true,current_date,null)",[receptionGrant]);
 await db.query("INSERT INTO public.municipal_assignment_modules VALUES($1,'census')",[receptionGrant]);
 await actor(db,AA);
 await one("SELECT public.health_demand_triage_set($1,true)",[receptionGrant]);
 await one("SELECT public.health_demand_triage_set($1,false)",[id(9005)]);
 const triageOnly=(await one("SELECT public.health_service_save_v2(null,null,'RECEPCAO','Recepção','Orientação para recepção',null,null,true,1) x")).x;
 await actor(db,OUT);
 const recepRequest=(await one("SELECT public.health_acs_create_demand($1,$2,$3,1,'Relato restrito operacional',null,null) x",[id(n++),followPerson,triageOnly.id])).x;
 await actor(db,AA);assert.ok(!(await listDem(true)).some(x=>x.id===recepRequest.id));pass("clinical manager without explicit designation cannot read fallback queue");
 await actor(db,receptionUid);assert.equal((await one("SELECT public.health_demand_inbox_allowed() x")).x,true);
 assert.equal((await one("SELECT public.health_sector_needs_allowed() x")).x,false);pass("fallback reception cannot open clinical source needs panel");
 const recepItem=(await listDem(true)).find(x=>x.id===recepRequest.id); assert.ok(recepItem);assert.equal(recepItem.reason,null);
 await fail(()=>one("SELECT public.health_professional_open_need($1,$2,'RETORNO','Relato administrativo',1) x",[id(n++),recepRequest.id]),"42501","reception cannot create clinical source need");
 await one("SELECT public.health_demand_transition($1,1,$2,'RECEBER',null,null)",[recepRequest.id,id(n++)]);pass("designated reception can receive but not see restricted free text");
 await actor(db,AA);await one("SELECT public.health_demand_triage_set($1,false)",[receptionGrant]);
 await actor(db,receptionUid);assert.equal((await one("SELECT public.health_demand_inbox_allowed() x")).x,false);assert.ok(!(await listDem(true)).some(x=>x.id===recepRequest.id));pass("administrative queue revocation is immediate without deleting request");

 await actor(db,OUT);const initialTask=(await needs()).find(x=>x.need_id===needOp.id);
 assert.equal((await attempt(initialTask.task_id,1,"AUSENTE",3)).status,"ABERTA");
 assert.equal((await attempt(initialTask.task_id,2,"ENDERECO_NAO_LOCALIZADO",5)).status,"ABERTA");
 assert.equal((await attempt(initialTask.task_id,3,"ADIAMENTO",7)).status,"ABERTA");
 const laterTask=(await needs()).find(x=>x.need_id===needOp.id);
 assert.equal(laterTask.attempt_count,3);assert.equal(laterTask.need_status,"PENDENTE");pass("absence, missing address and family postponement retain need with separate traceable attempts");

 await actor(db,OUT);assert.equal((await one("SELECT public.health_demand_inbox_allowed() x")).x,false);assert.equal((await one("SELECT public.health_sector_needs_allowed() x")).x,false);pass("field ACS cannot open clinical source needs panel");
 await actor(db,operator);assert.equal((await one("SELECT public.health_sector_needs_allowed() x")).x,true);pass("responsible clinical operator can open needs panel");assert.equal((await one("SELECT public.health_demand_inbox_allowed() x")).x,true);pass("inbox navigation gate returns only effective boolean authority");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_demand_inbox_allowed()"),"42501","anonymous cannot use inbox gate");await fail(()=>one("SELECT public.health_sector_needs_allowed()"),"42501","anonymous cannot use clinical needs gate");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM app_private.health_demand_triage_events WHERE assignment_id=$1",[receptionGrant])).n,2);pass("designation and revocation retain append-only audit events");

 await actor(db,AA);await one("SELECT public.health_demand_triage_set($1,true)",[receptionGrant]);
 await actor(db,null,"owner");await db.query("UPDATE public.municipal_user_assignments SET active=false WHERE id=$1",[receptionGrant]);
 await actor(db,AA);assert.equal((await one("SELECT public.health_demand_triage_list() x")).x.find(x=>x.assignment_id===receptionGrant).eligible,false);
 await one("SELECT public.health_demand_triage_set($1,false)",[receptionGrant]);pass("manager can explicitly revoke a stale delegation without exposing former employee identity");
 // END: ACS operational demands and search tests
 // BEGIN: ACS operational reports and audit revision tests
 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124124_acs_operacional_relatorios_auditoria.sql",import.meta.url),"utf8"));
 await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ssvs' WHERE id='${id(9005)}';`);
 await actor(db,CA);
 const v2="SELECT public.health_acs_reports_v2(false,null,CURRENT_DATE-7,CURRENT_DATE,null,null,null,'PRESENCIAL',null) x";
 const r2=(await one(v2)).x;
 assert.equal(r2.scope,'ACS');assert.equal(typeof r2.buildings,'number');assert.equal(typeof r2.classified_lots,'number');pass("enhanced reports preserve ACS scope and expose aggregate indicators");
 await fail(()=>one("SELECT public.health_acs_reports_v2(false,null,CURRENT_DATE-7,CURRENT_DATE,null,null,gen_random_uuid(),null,null)"),"42501","ACS cannot filter another professional");
 await fail(()=>one("SELECT public.health_acs_report_options()"),"42501","ACS cannot enumerate clinical management options");
 await actor(db,AA);
 const opts=(await one("SELECT public.health_acs_report_options() x")).x;
 assert.ok(opts.units.length);pass("manager receives municipality report filter options");
 const managerV2=(await one("SELECT public.health_acs_reports_v2(true,null,CURRENT_DATE-7,CURRENT_DATE,$1,null,null,null,null) x",[opts.units[0].id])).x;
 assert.equal(managerV2.scope,'GESTAO');pass("manager filtered report succeeds");
 await fail(()=>one("SELECT public.health_acs_reports_v2(true,null,CURRENT_DATE-7,CURRENT_DATE,gen_random_uuid(),null,null,null,null)"),"42501","unknown management unit denied");
 await one("SELECT public.health_acs_reports_export_v2(true,null,CURRENT_DATE-7,CURRENT_DATE,null,null,null,null,null,'CSV')");
 const latest=(await one("SELECT public.health_acs_audit_v2(CURRENT_DATE-7,CURRENT_DATE,null,'RELATORIO',0,100,null,'EXPORTAR_CSV') x")).x;
 assert.equal(latest.total,2);assert.ok(latest.items.every(e=>!('new_data' in e)&&!('old_data' in e)&&e.has_after));pass("manager export audited with metadata-only before/after indicators");
 const precise=(await one("SELECT public.health_acs_audit_v2(CURRENT_DATE-7,CURRENT_DATE,null,'RELATORIO',0,100,$1,'EXPORTAR_CSV') x",[latest.items[0].entity_id])).x;
 assert.equal(precise.total,1);pass("audit exact entity reference and action filter");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_acs_report_options()"),"42501","anonymous manager options denied");
 // END: ACS operational reports and audit revision tests

 // BEGIN: geographic reports and contextual audit target tests
 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225125228_acs_operacional_relatorio_mapa_auditoria_contextual.sql",import.meta.url),"utf8"));
 const reportMapSql="SELECT public.health_acs_report_map(false,null,null,null,null,null,0,100) x";
 await actor(db,CA);
 await fail(()=>one(reportMapSql),"42501","report grant alone cannot reveal geographic coverage");
 await fail(()=>one("SELECT public.health_acs_audit_targets('PESSOA','Pessoa')"),"42501","ACS cannot search manager audit targets");
 await actor(db,null,"owner");
 await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.territorio.consultar',true,current_date,NULL) ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 await actor(db,CA);const geo=(await one(reportMapSql)).x;
 assert.ok(geo.map_version_id&&geo.items.length);assert.ok(geo.items.every(l=>l.registry_code!=='B-01'&&!('name' in l)&&!('person_id' in l)&&!('progress' in l)));pass("geographic coverage is non-nominal and scoped to ACS area");
 await fail(()=>one("SELECT public.health_acs_report_map(false,$1,null,null,null,null,0,100)",[b]),"42501","map refuses another municipality microarea");
 await fail(()=>one("SELECT public.health_acs_report_map(false,null,null,null,null,$1,0,100)",[vb]),"40001","map rejects stale or foreign cartographic version");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_assignment_tasks SET active=false WHERE assignment_id='${id(9001)}' AND task_id='acs.relatorio.consultar';`);
 await actor(db,CA);await fail(()=>one(reportMapSql),"42501","map grant plus export grant cannot replace report consultation");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_assignment_tasks SET active=true WHERE assignment_id='${id(9001)}' AND task_id='acs.relatorio.consultar';`);
 await actor(db,AA);const managerGeo=(await one("SELECT public.health_acs_report_map(true,null,null,null,null,null,0,100) x")).x;
 assert.ok(managerGeo.items.length>=geo.items.length&&managerGeo.items.every(l=>l.registry_code!=='B-01'));pass("manager coverage excludes another municipality");
 const namedAuditTargets=(await one("SELECT public.health_acs_audit_targets('PESSOA','Pessoa') x")).x;
 assert.ok(namedAuditTargets.length&&namedAuditTargets.every(l=>l.id!==id(702)&&!('cpf' in l)&&!('cns' in l)));pass("manager searches current audit targets by label without documents");
 await fail(()=>one("SELECT public.health_acs_audit_targets('PESSOA','a')"),"22023","short audit search does not enumerate records");
 await actor(db,null,"anon");await fail(()=>one(reportMapSql),"42501","anonymous geographic report denied");
 // END: geographic reports and contextual audit target tests
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225125443_acs_operacional_porta_entrada.sql",import.meta.url),"utf8"));
 await actor(db,CA);assert.equal((await one("SELECT public.health_acs_entry_profile() x")).x,true);pass("field user navigation marker only reflects existing authorized identity");
 await actor(db,AA);assert.equal((await one("SELECT public.health_acs_entry_profile() x")).x,false);pass("no field navigation inherited by technical admin");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_acs_entry_profile()"),"42501","anonymous cannot use entry projection");

 // BEGIN: atomic replay and synchronization metadata tests
 await actor(db,null,"owner");
 if(!(await one("SELECT to_regclass('app_private.acs_territory_observations')::text x")).x)await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124018_acs_operacional_reconhecimento.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225130310_acs_operacional_trilha_sincronizacao.sql",import.meta.url),"utf8"));
 await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.visita.agendar',true,current_date,NULL) ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 await actor(db,CA);
 const replaySql="SELECT public.health_acs_offline_replay($1,$2,$3::jsonb) x";
 const replayArgs={p_operation:id(9901),p_kind:"DOMICILIO",p_subject:found[0].id,p_date:null,p_days:3,p_reason:"Retorno sintético offline"};
 const replay=(args=replayArgs,task="acs.visita.agendar",rpc="health_acs_plan_visit")=>one(replaySql,[task,rpc,JSON.stringify(args)]).then(r=>r.x);
 await fail(()=>replay(replayArgs,"acs.relatorio.consultar"),"42501","static replay task mismatch denied");
 await fail(()=>replay(replayArgs,"acs.visita.agendar","municipal_governance_acs_effective_tasks"),"42501","replay cannot dispatch arbitrary RPC");
 await fail(()=>replay({...replayArgs,arbitrary:"SQL"}),"22023","replay rejects unknown arguments");
 const {p_reason,...missingReplayArgs}=replayArgs;await fail(()=>replay(missingReplayArgs),"22023","replay rejects incomplete argument contracts");
 await fail(()=>one("SELECT * FROM app_private.acs_replay_receipts"),"42501","authenticated users cannot read private receipts");
 await fail(()=>one("INSERT INTO app_private.acs_replay_context VALUES(txid_current(),auth.uid(),gen_random_uuid(),clock_timestamp())"),"42501","authenticated users cannot forge replay origin");
 await fail(()=>replay({...replayArgs,p_subject:id(9999)}),"42501","replay retains actual domain scope checks");
 const ack=await replay();assert.ok(ack.id&&ack.version&&ack.synced_at);assert.deepEqual(await replay(),ack);pass("atomic replay yields stable original metadata receipt");
 await fail(()=>replay({...replayArgs,p_reason:"Outra razão"}),"40001","replay rejects reused operation with changed payload");
 await actor(db,null,"owner");
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_replay_receipts WHERE operation_id=$1",[replayArgs.p_operation])).n,1);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_replay_context")).n,0);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_task_events WHERE operation_id=$1",[replayArgs.p_operation])).n,1);pass("original action and receipt committed exactly once; no marker remains");
 await actor(db,CA);
 const onlineAck=(await one("SELECT public.health_acs_plan_visit($1,'DOMICILIO',$2,null,3,'Operação direta sintética') x",[id(9902),found[0].id])).x;
 assert.ok(onlineAck.id);await fail(()=>one("SELECT public.health_acs_audit_v3(CURRENT_DATE-7,CURRENT_DATE,null,null,0,100,null,null,'FILA_OFFLINE')"),"42501","ACS cannot inspect managerial sync audit");
 await actor(db,AA);const syncAudit=(await one("SELECT public.health_acs_audit_v3(CURRENT_DATE-7,CURRENT_DATE,null,'SINCRONIZACAO',0,100,$1,null,'FILA_OFFLINE') x",[replayArgs.p_operation])).x;
 assert.equal(syncAudit.total,1);assert.equal(syncAudit.items[0].audit_sync_at,ack.synced_at);assert.equal(syncAudit.items[0].audit_origin,"FILA_OFFLINE");assert.ok(!('new_data' in syncAudit.items[0])&&!('request_hash' in syncAudit.items[0]));pass("manager sees sync server time, origin, and no sensitive receipt payload");
 const onlineAudit=(await one("SELECT public.health_acs_audit_v3(CURRENT_DATE-7,CURRENT_DATE,null,'AGENDA',0,100,$1,null,'ONLINE') x",[onlineAck.id])).x;
 assert.equal(onlineAudit.total,1);assert.equal(onlineAudit.items[0].audit_sync_at,null);pass("direct online event marked separately from replay");
 const offlineAudit=(await one("SELECT public.health_acs_audit_v3(CURRENT_DATE-7,CURRENT_DATE,null,'AGENDA',0,100,$1,null,'FILA_OFFLINE') x",[ack.id])).x;
 assert.equal(offlineAudit.total,1);assert.equal(offlineAudit.items[0].audit_sync_at,syncAudit.items[0].audit_sync_at);pass("domain audit and receipt share synchronization metadata");
 await actor(db,CA);
 const targetEsus=complementTargets[0].id;
 const esusLocal=(await one("SELECT public.health_acs_esus_read('DOMICILIO',$1) x",[targetEsus])).x;
 const esusAnswers=Object.fromEntries(esusLocal.questions.filter(q=>q.block==='MORADIA'&&!q.parent_key).map(q=>[q.key,null]));
 const esusAck=await replay({p_operation:id(9903),p_subject_type:'DOMICILIO',p_subject:targetEsus,p_block:'MORADIA',p_revision:1,p_expected:esusLocal.blocks.find(q=>q.block==='MORADIA')?.version??null,p_answers:esusAnswers,p_reason:'Complemento sintético'},'acs.esus.complementar','health_acs_esus_save');
 assert.ok(esusAck.id&&esusAck.version&&esusAck.synced_at&&!('answers' in esusAck));pass("offline e-SUS complement dispatches actual scoped RPC and omits answers from receipt");
 await actor(db,null,"owner");
 await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.territorio.reconhecer',true,current_date,NULL) ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 const replayLot=geo.items[0].id;
 const observedRevision=(await one("SELECT coalesce(max(revision),0)::int n FROM app_private.acs_territory_observations WHERE municipio_id=$1 AND microarea_id=$2 AND lot_id=$3",[TA,(await one("SELECT microarea_id FROM public.health_microarea_lot_links WHERE municipio_id=$1 AND municipal_lot_id=$2",[TA,replayLot])).microarea_id,replayLot])).n;
 await actor(db,CA);const territoryAck=await replay({p_operation:id(9904),p_lot:replayLot,p_map:geo.map_version_id,p_revision:observedRevision,p_use:'NAO_CONFIRMADO',p_discrepancy:'NENHUMA',p_note:''},'acs.territorio.reconhecer','health_acs_save_observation');
 assert.equal(territoryAck.revision,observedRevision+1);pass("territorial recognition replay returns real revision");
 await actor(db,AA);const terrAudit=(await one("SELECT public.health_acs_audit_v3(CURRENT_DATE-7,CURRENT_DATE,null,'TERRITORIO',0,100,$1,null,'FILA_OFFLINE') x",[replayLot])).x;
 assert.equal(terrAudit.total,1);assert.equal(terrAudit.items[0].audit_sync_at,territoryAck.synced_at);pass("territorial observation is audited without observation contents");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_assignment_tasks SET active=false WHERE assignment_id='${id(9001)}' AND task_id='acs.visita.agendar';`);
 await actor(db,CA);await fail(()=>replay(),"42501","revoked task cannot retrieve receipt");
 await actor(db,null,"anon");await fail(()=>replay(),"42501","anonymous replay denied");
 // END: atomic replay and synchronization metadata tests

 // Operational map indicators: actual domain views and production Governance grant functions.
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225130339_acs_operacional_mapa_indicadores.sql",import.meta.url),"utf8"));
 await db.exec(`INSERT INTO public.municipal_assignment_tasks(assignment_id,task_id,active,valid_from,valid_until) SELECT '${id(9001)}',id,true,current_date,null FROM public.municipal_module_tasks WHERE id IN ('acs.territorio.consultar','acs.cadastro.consultar','acs.visita.consultar','acs.acompanhamento.consultar','acs.busca.consultar') ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true,valid_from=current_date,valid_until=null`);
 await actor(db,CA);const indicatorContext=await ctx();const getIndicators=async(lots=[la,la2])=>(await one("SELECT public.health_acs_map_indicators($1,$2,$3,$4) x",[indicatorContext.microarea_id,indicatorContext.assignment_id,indicatorContext.map_version_id,lots])).x;
 const operationalRows=(await getIndicators()).items;assert.equal(operationalRows.length,2);assert.ok(operationalRows.every(r=>r.cadastro&&r.visitas&&r.retornos&&r.acompanhamentos&&r.buscas));pass("operational map projection uses actual scoped domain views and Governance grants");
 await fail(()=>getIndicators([lb]),"42501","integrated map indicator cannot read another municipality");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_assignment_tasks SET active=false WHERE assignment_id='${id(9001)}' AND task_id LIKE 'acs.visita.%'`);
 await actor(db,CA);assert.ok((await getIndicators()).items.every(r=>!r.visitas&&!r.retornos));pass("integrated map indicator respects revoked visits grants");


 // BEGIN: safe audit drill-down and replay write-proof tests
 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225131520_acs_operacional_auditoria_detalhe.sql",import.meta.url),"utf8"));
 await db.exec(`UPDATE public.municipal_assignment_tasks SET active=true WHERE assignment_id='${id(9001)}' AND task_id='acs.visita.agendar';`);
 await actor(db,CA);
 const collision={...replayArgs,p_operation:id(9902),p_reason:"Operação direta sintética"};
 await fail(()=>replay(collision),"40001","prior direct operation without receipt cannot be relabeled as successful replay");
 const freshReplayArgs={...replayArgs,p_operation:id(10905)};
 const freshAck=await replay(freshReplayArgs);assert.ok(freshAck.id&&freshAck.synced_at);assert.deepEqual(await replay(freshReplayArgs),freshAck);pass("actual new domain write produces proof and stable replay receipt");
 await actor(db,null,"owner");await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.cadastro.atualizar_domicilio',true,current_date,NULL) ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 await actor(db,CA);
 const startAck=await replay({p_operation:id(10906),p_household:found[0].id,p_map:geo.map_version_id},'acs.cadastro.atualizar_domicilio','health_acs_start_household_update');
 assert.ok(startAck.id&&startAck.version===1&&!('answers' in startAck));pass("draft start produces real write proof without duplicating nominal answers");
 const firstAnswer=(await one("SELECT public.health_acs_answer_draft($1,$2,$3,'complemento','null'::jsonb) x",[startAck.id,startAck.version,id(10907)])).x;
 assert.ok(firstAnswer.id&&firstAnswer.version===2);
 await fail(()=>replay({p_operation:id(10907),p_id:startAck.id,p_expected:1,p_key:'complemento',p_answer:'Alteração sintética incompatível'},'acs.cadastro.atualizar_domicilio','health_acs_answer_draft'),"40001","existing direct draft answer cannot become fake offline receipt");
 const newAnswerAck=await replay({p_operation:id(10908),p_id:startAck.id,p_expected:2,p_key:'complemento',p_answer:'Complemento sintético'},'acs.cadastro.atualizar_domicilio','health_acs_answer_draft');
 assert.ok(newAnswerAck.version===3&&!('answers' in newAnswerAck));pass("new answer receives proof and nonnominal stable receipt");

 await actor(db,null,"owner");
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_replay_receipts WHERE operation_id=$1",[collision.p_operation])).n,0);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_replay_context")).n,0);pass("failed legacy collision leaves neither receipt nor context");
 const auditDemo=id(10911),auditDemoOther=id(10912),safeRef=id(10913),crossRef=id(10914);
 await db.query("INSERT INTO app_private.acs_registration_audit(id,municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data) VALUES($1,$2,$3,'PESSOA',$4,'UPDATE',$5::jsonb,$6::jsonb)",[auditDemo,HA,CA,safeRef,JSON.stringify({version:1,declared_residents:2,nome:"SENTINEL_PRIVATE",cpf:"SENTINEL_DOCUMENT",status:"SENTINEL_PRIVATE"}),JSON.stringify({version:2,declared_residents:3,nome:"SENTINEL_OTHER",cpf:"SENTINEL_OTHER_DOC",status:"ATIVA",clinical:"SENTINEL_HEALTH"})]);
 await db.query("INSERT INTO app_private.acs_registration_audit(id,municipality_id,actor_uid,entity_type,entity_id,action,new_data) VALUES($1,$2,$3,'PESSOA',$4,'UPDATE',$5::jsonb)",[auditDemoOther,HB,CB,crossRef,JSON.stringify({version:1})]);
 const detail=(entity,event,record,action)=>one("SELECT public.health_acs_audit_detail($1,$2,$3,$4) x",[entity,event,record,action]).then(r=>r.x);
 await actor(db,CA);await fail(()=>detail('PESSOA',auditDemo,safeRef,'UPDATE'),"42501","ACS cannot drill down into management audit");
 await actor(db,AA);const safeDetail=await detail('PESSOA',auditDemo,safeRef,'UPDATE');
 assert.deepEqual(safeDetail.before,{version:1,declared_residents:2});assert.deepEqual(safeDetail.after,{version:2,declared_residents:3,status:"ATIVA"});
 assert.ok(safeDetail.protected_content&&safeDetail.changed_keys.includes("version")&&!JSON.stringify(safeDetail).includes("SENTINEL")&&!JSON.stringify(safeDetail).includes("cpf"));pass("detail exposes only allowlisted safe before/after values and indicates masked content");
 const agendaDetail=await detail('AGENDA',freshReplayArgs.p_operation,freshAck.id,'CRIADA');
 assert.equal(agendaDetail.before.version,undefined);assert.equal(agendaDetail.after.version,1);assert.equal(agendaDetail.origin,"FILA_OFFLINE");assert.equal(agendaDetail.synchronized_at,freshAck.synced_at);pass("domain drill-down uses recorded version and real replay server time");
 await fail(()=>detail('PESSOA',auditDemoOther,crossRef,'UPDATE'),"42501","cross-municipality event details denied");
 await fail(()=>detail('PESSOA',auditDemo,crossRef,'UPDATE'),"42501","mismatched exact event and record denied");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ubs' WHERE id='${id(9005)}';`);
 await actor(db,AA);await fail(()=>detail('PESSOA',auditDemo,safeRef,'UPDATE'),"42501","system administrator without municipal clinical scope cannot drill down");
 await actor(db,null,"owner");await db.exec(`UPDATE public.municipal_user_assignments SET org_unit_id='ssvs' WHERE id='${id(9005)}';`);
 await actor(db,null,"anon");await fail(()=>detail('PESSOA',auditDemo,safeRef,'UPDATE'),"42501","anonymous audit detail denied");
 // END: safe audit drill-down and replay write-proof tests

 // BEGIN: integrated household-family-person replay proof chain
 {
 await actor(db,null,"owner");
 for(const [proc,name] of [
  ['public.health_acs_offline_lease()','20261225124056_acs_operacional_offline_lease.sql'],
  ['public.health_acs_offline_questions()','20261225124555_acs_operacional_offline_questions.sql'],
  ['public.health_acs_offline_commit_household(uuid,integer,uuid)','20261225125420_acs_offline_receipts.sql'],
  ['public.health_acs_offline_esus_catalog()','20261225131505_acs_offline_esus_catalog.sql']
 ])if(!(await one("SELECT to_regprocedure($1)::text x",[proc])).x)await db.exec(await fs.readFile(new URL("../../supabase/migrations/"+name,import.meta.url),"utf8"));
 await db.exec(`INSERT INTO public.municipal_assignment_tasks SELECT '${id(9001)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE id IN ('acs.cadastro.domicilio','acs.cadastro.familia_pessoa','acs.esus.complementar') ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 const chainBuilding=await one("SELECT municipal_lot_id lot,municipal_building_id building FROM public.census_households WHERE id=$1",[found[0].id]);
 await actor(db,CA);
 const qset=(await one("SELECT public.health_acs_offline_questions() x")).x;
 const leaseProof=(await one("SELECT public.health_acs_offline_lease() x")).x;
 let ck=11000;
 const send=(task,rpc,args)=>replay({p_operation:id(ck++),...args},task,rpc);
 async function fillReplay(flow,task,d,values){assert.equal(d.revision,2);for(const q of qset.filter(q=>q.flow===flow)){d=await send(task,'health_acs_answer_draft',{p_id:d.id,p_expected:d.version,p_key:q.key,p_answer:values[q.key]??null});assert.ok(d.synced_at&&!('answers' in d));}return d;}
 const offHomeTask='acs.cadastro.domicilio',offFamilyTask='acs.cadastro.familia_pessoa';
 const homeStart=await send(offHomeTask,'health_acs_start_draft',{p_lot:chainBuilding.lot,p_building:chainBuilding.building,p_map:leaseProof.context.map_version_id});
 const homeDraft=await fillReplay('DOMICILIO',offHomeTask,homeStart,{unidade:"Casa prova replay fixture",logradouro:"Rua sintética",numero:"399",bairro:"Bairro A",tipo:"URBANA",moradia:"PROPRIO",construcao:"ALVENARIA",agua:"REDE_PUBLICA",tratamento:"FILTRADA",esgoto:"FOSSA_SEPTICA",sanitario:"SIM",energia:"REDE_PUBLICA",residuos:"COLETA_PUBLICA",moradores:2});
 const homeArgs={p_operation:id(ck++),p_id:homeDraft.id,p_expected:homeDraft.version};
 const homeAck=await replay(homeArgs,offHomeTask,'health_acs_offline_commit_household');assert.equal(homeAck.status,'EFETIVADO');assert.deepEqual(await replay(homeArgs,offHomeTask,'health_acs_offline_commit_household'),homeAck);pass("real offline start/answers/home commit each produce proof and retry-safe original ACK");
 const fStart=await send(offFamilyTask,'health_acs_offline_open_family',{p_household:homeAck.id,p_family:null,p_flow:'FAMILIA',p_map:leaseProof.context.map_version_id,p_household_version:homeAck.version,p_family_version:null});
 const fDraft=await fillReplay('FAMILIA',offFamilyTask,fStart,{referencia:"Família prova replay fixture",integrantes:2,desde:"2020-01-01"});
 const fArgs={p_operation:id(ck++),p_id:fDraft.id,p_expected:fDraft.version};
 const familyAck=await replay(fArgs,offFamilyTask,'health_acs_offline_commit_family_person');assert.equal(familyAck.status,'EFETIVADO');assert.deepEqual(await replay(fArgs,offFamilyTask,'health_acs_offline_commit_family_person'),familyAck);pass("real offline family child references home ACK and commit proof");
 const personStart=()=>send(offFamilyTask,'health_acs_offline_open_family',{p_household:homeAck.id,p_family:familyAck.id,p_flow:'PESSOA',p_map:leaseProof.context.map_version_id,p_household_version:homeAck.version,p_family_version:familyAck.version});
 const pendingDraft=await fillReplay('PESSOA',offFamilyTask,await personStart(),{nome:"Pessoa pendente prova replay",nascimento:"2000-01-01",sexo:"M",parentesco:"RESPONSIBLE"});
 const pendingArgs={p_operation:id(ck++),p_id:pendingDraft.id,p_expected:pendingDraft.version};
 const pendingAck=await replay(pendingArgs,offFamilyTask,'health_acs_offline_commit_family_person');assert.equal(pendingAck.status,'REVISAO_PENDENTE');assert.equal(pendingAck.person_id,undefined);assert.deepEqual(await replay(pendingArgs,offFamilyTask,'health_acs_offline_commit_family_person'),pendingAck);pass("real offline identity review ACK proven but does not invent person id");
 const cpfBase="987654321";const digit=s=>{const n=11-[...s].reduce((sum,x,i)=>sum+Number(x)*(s.length+1-i),0)%11;return n>=10?0:n;};
 const syntheticCpf=cpfBase+digit(cpfBase)+digit(cpfBase+digit(cpfBase));
 const confirmedDraft=await fillReplay('PESSOA',offFamilyTask,await personStart(),{nome:"Pessoa confirmada prova replay",nascimento:"2000-01-01",sexo:"M",cpf:syntheticCpf,parentesco:"RESPONSIBLE"});
 const confirmedArgs={p_operation:id(ck++),p_id:confirmedDraft.id,p_expected:confirmedDraft.version};
 const confirmedAck=await replay(confirmedArgs,offFamilyTask,'health_acs_offline_commit_family_person');assert.equal(confirmedAck.status,'EFETIVADO');assert.ok(confirmedAck.person_id&&confirmedAck.id!==confirmedAck.person_id);assert.deepEqual(await replay(confirmedArgs,offFamilyTask,'health_acs_offline_commit_family_person'),confirmedAck);pass("real confirmed person ACK carries canonical person, distinct from member");
 const offlineEsus=(await one("SELECT public.health_acs_offline_esus_catalog() x")).x;
 const readyAnswers=Object.fromEntries(offlineEsus.filter(q=>q.subject_type==='PESSOA'&&q.block==='IDENTIFICACAO'&&!q.parent_key).map(q=>[q.key,null]));
 const compAck=await send('acs.esus.complementar','health_acs_esus_save',{p_subject_type:'PESSOA',p_subject:confirmedAck.person_id,p_block:'IDENTIFICACAO',p_revision:1,p_expected:null,p_answers:readyAnswers,p_reason:'Complemento nominal sintético'});
 assert.ok(compAck.id&&compAck.version===1&&!('answers' in compAck));pass("canonical person ACK feeds real e-SUS complement proof");
 await actor(db,null,"owner");
 const inventoryCount=(await one("SELECT count(*)::int n FROM public.census_households WHERE municipal_lot_id=$1 AND municipal_building_id=$2 AND active",[chainBuilding.lot,chainBuilding.building])).n;
 await actor(db,CA);
 const inventoryArgs={p_operation:id(ck++),p_lot:chainBuilding.lot,p_building:chainBuilding.building,p_map:leaseProof.context.map_version_id,p_units:inventoryCount};
 const inventoryAck=await replay(inventoryArgs,offHomeTask,'health_acs_confirm_inventory');assert.ok(inventoryAck.synced_at);assert.deepEqual(await replay(inventoryArgs,offHomeTask,'health_acs_confirm_inventory'),inventoryAck);
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_building_inventories WHERE operation_id=$1",[inventoryArgs.p_operation])).n,1);pass("inventory without registration event proves its actual row and retries once");
 }
 // END: integrated household-family-person replay proof chain



 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225140510_acs_busca_conducao_obrigatoria.sql",import.meta.url),"utf8"));
 // BEGIN: audit A02/A03 integration — real demand transition entry point.
 {
 await actor(db,null,"owner");
 for(const migration of ["20261225140520_acs_automacao_busca_ativa.sql","20261225140530_acs_aceite_servico.sql"]) await db.exec(await fs.readFile(new URL("../../supabase/migrations/"+migration,import.meta.url),"utf8"));
 await actor(db,AA);
 const saveMode=(code,mode,sid=null,rev=null)=>one("SELECT public.health_service_save_v3($1,$2,$3,'Serviço de teste','Orientação de teste',$4,'HEALTH_PROFESSIONAL',true,2,$5) x",[sid,rev,code,opteam,mode]).then(r=>r.x);
 const autoSvc=await saveMode("AUDIT_AUTO","AUTOMATICO"), evalSvc=await saveMode("AUDIT_EVAL","AVALIACAO");
 assert.equal((await services(true)).find(x=>x.id===autoSvc.id).acceptance_mode,"AUTOMATICO");pass("A03 saves acceptance policy in service revision");
 const ruleSql="SELECT public.health_search_rule_save(null,null,$1,$2,$3,$4,2,true) x";
 const ruleAuto=(await one(ruleSql,["AUDIT_FALTA",autoSvc.id,"FALTA","matrixia.demanda.falta.v1"])).x;
 await fail(()=>one(ruleSql,["DUP_FALTA",autoSvc.id,"FALTA","matrixia.demanda.falta.v1"]),"23505","A02 prevents double active no-show rule on same service");
 await fail(()=>one(ruleSql,["BAD_FALTA",evalSvc.id,"VACINA","matrixia.demanda.falta.v1"]),"22023","A02 contract/category mismatch refused");
 const futureRule=(await one(ruleSql,["PRE_NATAL_TEST",evalSvc.id,"PRE_NATAL","matrixia.prenatal.pendencia.v1"])).x;
 const futureOther=[];
 for(const [code,category,contract] of [["VACINA_TEST","VACINA","matrixia.vacinacao.pendencia.v1"],["EXAME_TEST","EXAME","matrixia.exames.pendencia.v1"],["HAS_TEST","HIPERTENSAO","matrixia.hipertensao.pendencia.v1"],["DM_TEST","DIABETES","matrixia.diabetes.pendencia.v1"]]){
 futureOther.push({contract,rule:(await one(ruleSql,[code,evalSvc.id,category,contract])).x});
 }
 const newDemand=async service=>{await actor(db,OUT);return (await one("SELECT public.health_acs_create_demand($1,$2,$3,1,'Motivo operacional de teste',null,null) x",[id(n++),followPerson,service.id])).x};
 const dAuto=await newDemand(autoSvc), dEval=await newDemand(evalSvc);
 const trans=(d,v,act,op=id(n++),dt=null)=>one("SELECT public.health_demand_transition($1,$2,$3,$4,$5,null) x",[d.id,v,op,act,dt]).then(r=>r.x);
 await actor(db,operator);
 assert.equal((await listDem(true)).find(x=>x.id===dAuto.id).acceptance_mode,"AUTOMATICO");
 await fail(()=>trans(dEval,1,"ACEITAR"),"22023","A03 evaluation requires explicit receipt");
 const ar=id(n++);assert.equal((await trans(dAuto,1,"RECEBER",ar)).status,"ACEITA_AGUARDANDO");
 assert.equal((await trans(dAuto,1,"RECEBER",ar)).version,2);
 assert.equal((await trans(dEval,1,"RECEBER")).status,"RECEBIDA");
 assert.equal((await trans(dEval,2,"ACEITAR")).status,"ACEITA_AGUARDANDO");pass("A03 automatic and evaluated receipt modes, retry retains version");
 await actor(db,OUT);assert.equal((await listDem()).find(x=>x.id===dAuto.id).unread,true);
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=$1 AND e.action='RECEBER' AND e.status='ACEITA_AGUARDANDO'",[dAuto.id])).n,1);pass("A03 one audit event and notification for automatic receipt");
 async function noShow(d,v,scheduleAction,faltaOp=id(n++)){
 await actor(db,operator);await trans(d,v,scheduleAction,id(n++),new Date(Date.now()+86400000).toISOString());
 await actor(db,null,"owner");await db.query("UPDATE app_private.health_demands SET appointment=now()-interval '1 hour' WHERE id=$1",[d.id]);
 await actor(db,operator);await trans(d,v+1,"FALTA",faltaOp);return faltaOp;
 }
 const noShowOp=await noShow(dAuto,2,"AGENDAR");
 await trans(dAuto,3,"FALTA",noShowOp);
 await actor(db,null,"owner");
 const receipt=(await one("SELECT * FROM app_private.health_search_source_receipts WHERE demand_id=$1",[dAuto.id]));
 assert.equal(receipt.result,"GERADA");assert.ok(receipt.need_id);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_search_tasks WHERE need_id=$1",[receipt.need_id])).n,1);
 await actor(db,OUT);assert.ok((await needs()).some(x=>x.need_id===receipt.need_id&&x.origin==="SISTEMA"));pass("A02 real demand FALTA generates one scoped active search, repeated operation idempotent");
 await noShow(dAuto,4,"REAGENDAR");
 await actor(db,null,"owner");
 const recs=(await db.query("SELECT result,need_id FROM app_private.health_search_source_receipts WHERE demand_id=$1 ORDER BY created_at",[dAuto.id])).rows;
 assert.equal(recs.length,2);assert.ok(recs.some(x=>x.result==="VINCULADA"&&x.need_id===receipt.need_id));pass("A02 second absence while source need pending does not duplicate search");
 await noShow(dEval,3,"AGENDAR");
 await actor(db,null,"owner");assert.equal((await one("SELECT result FROM app_private.health_search_source_receipts WHERE demand_id=$1",[dEval.id])).result,"SEM_REGRA");pass("A02 no configured rule records absence without inventing search");
 await actor(db,null,"service_role");await fail(()=>one("SELECT public.health_ingest_need($1,$2,1,'matrixia.demanda.falta.v1','spoof-falta',$3,'Tentativa de evento externo')",[HA,ruleAuto.id,followPerson]),"42501","A02 trusted external ingress cannot impersonate internal no-show");
 const futureEvent=(await one("SELECT public.health_ingest_need($1,$2,1,'matrixia.prenatal.pendencia.v1','sintetico-pre-natal',$3,'Pendência de origem confirmada sinteticamente') x",[HA,futureRule.id,followPerson])).x;
 assert.ok(futureEvent.id);pass("A02 future service-role prenatal contract supports synthetic event without fake producer");
 for(const {contract,rule} of futureOther){
 const fArgs=[HA,rule.id,contract,"syntetico-"+contract,followPerson,"Pendência confirmada pelo produtor sintético"];
 const fSql="SELECT public.health_ingest_need($1,$2,1,$3,$4,$5,$6) x";
 const accepted=(await one(fSql,fArgs)).x;assert.ok(accepted.id);
 assert.equal((await one(fSql,fArgs)).x.id,accepted.id);
 await fail(()=>one(fSql,[...fArgs.slice(0,5),"Conteúdo alterado"]),"40001","A02 rejects mutated replay for "+contract);
 }
 pass("A02 vaccine, exam, hypertension and diabetes contracts accept idempotent trusted synthetic events");
 await actor(db,AA);const automation=(await one("SELECT public.health_search_catalog(true) x")).x.automation;
 assert.equal(automation.GERADA,1);assert.equal(automation.VINCULADA,1);assert.equal(automation.SEM_REGRA,1);pass("A02 manager receives aggregate real source receipts only");
 await actor(db,OUT);assert.deepEqual((await one("SELECT public.health_search_catalog(false) x")).x.automation,{});pass("A02 ACS cannot read management source receipts");
 await actor(db,AA);const revised=await saveMode("AUDIT_AUTO","AVALIACAO",autoSvc.id,1);assert.equal(revised.revision,2);
 await actor(db,operator);assert.equal((await listDem(true)).find(x=>x.id===dAuto.id).acceptance_mode,"AUTOMATICO");pass("A03 policy change leaves existing demand on historical revision");
 assert.equal((await trans(dAuto,1,"RECEBER",ar)).version,2);assert.equal((await trans(dAuto,1,"RECEBER",ar)).status,"ACEITA_AGUARDANDO");pass("A03 replay returns original event even after later absence");
 await noShow(dAuto,6,"REAGENDAR");
 await actor(db,AA);const stale=(await one("SELECT public.health_search_catalog(true) x")).x;
 assert.equal(stale.automation.REGRA_DESATUALIZADA,1);assert.equal(stale.rules.find(x=>x.id===ruleAuto.id).service_current,false);pass("A02 stale service revision reports actionable configuration state without blocking absence");
 await one("SELECT public.health_search_rule_save($1,1,'AUDIT_FALTA',$2,'FALTA','matrixia.demanda.falta.v1',2,false)",[ruleAuto.id,autoSvc.id]);
 const replacement=(await one(ruleSql,["FALTA_NOVA",autoSvc.id,"FALTA","matrixia.demanda.falta.v1"])).x;
 await noShow(dAuto,8,"REAGENDAR");
 await actor(db,null,"owner");assert.ok((await db.query("SELECT need_id,result FROM app_private.health_search_source_receipts WHERE demand_id=$1 AND rule_id=$2",[dAuto.id,replacement.id])).rows.some(x=>x.need_id===receipt.need_id&&x.result==="VINCULADA"));pass("A02 replacement rule cannot duplicate previous pending need for same demand");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_service_save_v3(null,null,'ANONIMO','Serviço teste','Orientação testada',null,null,true,0,'AVALIACAO')"),"42501","A03 anonymous cannot configure acceptance policy");
 }
 // END: audit A02/A03 integration
 // BEGIN: A04 e-SUS reference revision tests
 await actor(db,null,"owner");
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225140540_acs_esus_revisao_a04.sql",import.meta.url),"utf8"));
 await actor(db,CA);const a04Target=complementTargets[0].id;
 const a04Read=(await one("SELECT public.health_acs_esus_read('DOMICILIO',$1) x",[a04Target])).x;
 const a04Catalog=(await one("SELECT public.health_acs_offline_esus_catalog() x")).x;
 assert.ok(a04Read.questions.every(q=>q.revision===2)&&a04Catalog.every(q=>q.revision===2));
 assert.ok(a04Read.questions.some(q=>q.key==='situacao_posse'&&q.required_for_reference));pass("A04 online and offline catalogs share reference revision and mandatory markers");
 const a04Payload=Object.fromEntries(a04Read.questions.filter(q=>q.block==='MORADIA'&&!q.parent_key).map(q=>[q.key,null]));
 const a04Previous=a04Read.blocks.find(b=>b.block==='MORADIA');
 const a04Save=(op,revision,answers,expected)=>one("SELECT public.health_acs_esus_save($1,'DOMICILIO',$2,'MORADIA',$3,$4,$5::jsonb,'Revisão sintética A04') x",[op,a04Target,revision,expected,JSON.stringify(answers)]).then(r=>r.x);
 await fail(()=>a04Save(id(14000),1,a04Payload,a04Previous?.version??null),"40001","obsolete catalog cannot create a new complement");
 await fail(()=>a04Save(id(14001),2,{...a04Payload,tipo_domicilio:'IMPROVISADO'},a04Previous?.version??null),"22023","invalid former residence domain rejected");
 await fail(()=>a04Save(id(14002),2,{...a04Payload,telefone_contato:'INVÁLIDO'},a04Previous?.version??null),"22023","invalid telephone rejected");
 const {situacao_posse,...a04Missing}=a04Payload;
 await fail(()=>a04Save(id(14003),2,a04Missing,a04Previous?.version??null),"22023","mandatory reference question must be explicitly answered or marked unknown");
 const a04Saved=await a04Save(id(14004),2,a04Payload,a04Previous?.version??null);
 assert.ok(a04Saved.id);assert.deepEqual(await a04Save(id(14004),2,a04Payload,a04Previous?.version??null),a04Saved);pass("current revision saves explicit nonresponse and retries exactly");
 await actor(db,null,"owner");const oldA04Event=(await one("SELECT e.operation_id,e.answers,e.reason,e.version,c.id FROM app_private.acs_esus_complement_events e JOIN app_private.acs_esus_complements c ON c.id=e.complement_id WHERE c.subject_id=$1 AND c.block='MORADIA' AND e.catalog_revision=1 ORDER BY e.version DESC LIMIT 1",[a04Target]));
 await actor(db,CA);if(oldA04Event){const historical=(await one("SELECT public.health_acs_esus_save($1,'DOMICILIO',$2,'MORADIA',1,null,$3::jsonb,$4) x",[oldA04Event.operation_id,a04Target,JSON.stringify(oldA04Event.answers),oldA04Event.reason])).x;assert.equal(historical.version,oldA04Event.version);pass("confirmed R1 replay returns original version after R2 upgrade");}
 const a04ReplayArgs={p_operation:id(14006),p_subject_type:'DOMICILIO',p_subject:a04Target,p_block:'MORADIA',p_revision:2,p_expected:a04Saved.version,p_answers:a04Payload,p_reason:'Complemento R2 offline sintético'};
 const a04Replay=(await one("SELECT public.health_acs_offline_replay('acs.esus.complementar','health_acs_esus_save',$1::jsonb) x",[JSON.stringify(a04ReplayArgs)])).x;
 assert.equal(a04Replay.version,a04Saved.version+1);assert.ok(a04Replay.synced_at&&!('answers' in a04Replay));pass("R2 complement uses real offline replay and metadata-only ACK");
 await actor(db,null,"owner");const a04event=await one("SELECT missing_required,catalog_revision FROM app_private.acs_esus_complement_events WHERE complement_id=$1 AND version=$2",[a04Saved.id,a04Saved.version]);
 assert.ok(a04event.missing_required.includes('situacao_posse')&&a04event.catalog_revision===2);pass("unavailable reference fields tracked without invented values");
 await actor(db,null,"owner");await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.visita.registrar',true,current_date,NULL) ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 await actor(db,CA);const a04Contact=(await one("SELECT public.health_acs_record_contact($1,'DOMICILIO',$2,null,null,CURRENT_DATE,'09:00'::time,'PRESENCIAL','REALIZADA',ARRAY['CONVITE_ACOES'],null,null,null,'Visita sintética A04',null,null,null) x",[id(14005),a04Target])).x;
 await actor(db,null,"owner");const a04contactEvidence=(await one("SELECT local_reference,local_contract_revision FROM app_private.acs_esus_preparation WHERE source_type='CONTATO' AND source_id=$1 AND source_version=1",[a04Contact.id]));
 assert.equal(a04contactEvidence.local_contract_revision,2);assert.equal(a04contactEvidence.local_reference.reason_revision,2);assert.equal(a04contactEvidence.local_reference.turn_mapping_status,'NAO_HOMOLOGADO');assert.equal(a04contactEvidence.local_reference.contact_time,'09:00:00');pass("visit captures new reason and actual time in private reference snapshot without official code inference");
 await actor(db,AA);const a04Summary=(await one("SELECT public.health_acs_esus_preparation_summary() x")).x;assert.equal(a04Summary.transmission_enabled,false);assert.equal(a04Summary.contract_revision,2);assert.ok(a04Summary.missing_reference.current_complements_with_missing_fields>0);pass("aggregate reference gaps remain explicit and transmission disabled");
 await actor(db,CA);await fail(()=>one("SELECT public.health_acs_esus_preparation_summary()"),"42501","ACS cannot read managerial aggregate for A04");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_acs_offline_esus_catalog()"),"42501","anonymous catalog access denied");
 // END: A04 e-SUS reference revision tests

 // BEGIN: post-audit stable online receipts for G3/G4/G5
 await actor(db,null,"owner");
 for(const migration of ["20261225140610_acs_operacional_recibos_jornadas.sql"])
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/"+migration,import.meta.url),"utf8"));
 await db.exec(`INSERT INTO public.municipal_assignment_tasks SELECT '${id(9001)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE id IN ('acs.visita.agendar','acs.visita.reprogramar','acs.acompanhamento.registrar') ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 await actor(db,CA);
 const originalPlan=await plan('DOMICILIO',found[0].id,4,id(20001));
 const originalChange=await replan(originalPlan,5,id(20002));
 const canceledPlan=(await one("SELECT public.health_acs_change_task($1,$2,$3,'CANCELADA',null,null,'Justificativa sintética') x",[originalPlan.id,originalChange.version,id(20003)])).x;
 assert.equal(canceledPlan.status,"CANCELADA");
 assert.deepEqual(await plan('DOMICILIO',found[0].id,4,id(20001)),originalPlan);
 assert.deepEqual(await replan(originalPlan,5,id(20002)),originalChange);pass("post-audit G3 online original plan and reschedule ACK survive later cancellation");
 await fail(()=>replan(originalPlan,6,id(20002)),"40001","post-audit changed replay rejected");
 await fail(()=>one("SELECT public.health_acs_change_task($1,null,$2,'REPROGRAMADA',null,5,'Reprogramação sintética')",[originalPlan.id,id(20002)]),"22023","post-audit missing expected version denied even on replay");
 await actor(db,null,"owner");
 await db.exec(`INSERT INTO public.municipal_assignment_tasks SELECT '${id(9910)}',id,true,current_date,NULL FROM public.municipal_module_tasks WHERE id='acs.acompanhamento.registrar' ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true;`);
 await actor(db,OUT);
 const openedReceipt=await event("ABRIR",null,{op:id(20004)});
 const observedReceipt=await event("OBSERVAR",openedReceipt,{op:id(20005)});
 const closedReceipt=await event("ENCERRAR",observedReceipt,{op:id(20006),close:"Encerramento sintético"});
 assert.equal(closedReceipt.status,"ENCERRADO");
 assert.deepEqual(await event("ABRIR",null,{op:id(20004)}),openedReceipt);
 assert.deepEqual(await event("OBSERVAR",openedReceipt,{op:id(20005)}),observedReceipt);pass("post-audit G4 opening and observation return immutable receipts after close");
 await actor(db,CA);await fail(()=>event("ABRIR",null,{op:id(20004)}),"42501","post-audit replay cannot bypass changed person scope");
 await actor(db,null,"owner");
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_task_events WHERE task_id=$1",[originalPlan.id])).n,3);
 assert.equal((await one("SELECT count(*)::int n FROM app_private.acs_followup_events WHERE followup_id=$1",[openedReceipt.id])).n,3);pass("post-audit replay does not duplicate G3/G4 records");
 await db.exec(`UPDATE app_private.acs_search_tasks t SET due_date=current_date FROM app_private.health_needs n WHERE n.id=t.need_id AND n.pessoa_id='${followPerson}' AND n.status='PENDENTE' AND t.status='ABERTA';`);
 await actor(db,OUT);
 const nextReceipt=(await one("SELECT public.health_acs_search_next() x")).x;assert.ok(nextReceipt);
 const searchReceipt=await attempt(nextReceipt.task_id,nextReceipt.version,"RETORNAR",3,id(20007));
 await actor(db,null,"owner");
 await db.exec(`UPDATE app_private.acs_search_tasks SET due_date=current_date+10 WHERE status='ABERTA'; UPDATE app_private.acs_search_tasks SET due_date=current_date WHERE id='${nextReceipt.task_id}';`);
 await actor(db,OUT);const searchFinal=await attempt(nextReceipt.task_id,searchReceipt.version,"ORIENTADO",null,id(20008));
 assert.equal(searchFinal.status,"ENCERRADA");
 assert.deepEqual(await attempt(nextReceipt.task_id,nextReceipt.version,"RETORNAR",3,id(20007)),searchReceipt);pass("post-audit G5 retries return exact original attempt even after later completion");
 // END: post-audit stable online receipts

 // BEGIN: post-audit territorial performance / exact projection parity
 await actor(db,null,"owner");
 await db.exec("ALTER TABLE public.municipal_lots ADD COLUMN IF NOT EXISTS street_name text,ADD COLUMN IF NOT EXISTS address_number text,ADD COLUMN IF NOT EXISTS neighborhood_name text");
 await db.exec(`INSERT INTO public.municipal_assignment_tasks(assignment_id,task_id,active,valid_from,valid_until) SELECT '${id(9001)}',id,true,current_date,null FROM public.municipal_module_tasks WHERE id IN ('acs.territorio.consultar','acs.relatorio.consultar') ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true,valid_from=current_date,valid_until=null`);
 await actor(db,CA);const perfContext=await ctx();
 const beforeMap=(await map(perfContext,0,100)).x,beforeReport=(await one(reportMapSql)).x;
 await actor(db,null,"owner");await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225140834_acs_operacional_mapas_desempenho.sql",import.meta.url),"utf8"));
 await actor(db,CA);const afterMap=(await map(perfContext,0,100)).x,afterReport=(await one(reportMapSql)).x;
 const noRevision=({scope_revision,...payload})=>payload;
 assert.deepEqual(noRevision(afterMap),beforeMap);assert.deepEqual(noRevision(afterReport),beforeReport);
 assert.match(afterMap.scope_revision,/^[0-9a-f]{32}$/);assert.match(afterReport.scope_revision,/^[0-9a-f]{32}$/);
 pass("optimized field and report map preserve exact geometry, cadastral stages and scope payloads");
 const firstPage=(await map(perfContext,0,1)).x;assert.equal(firstPage.scope_revision,afterMap.scope_revision);assert.deepEqual(firstPage.items,afterMap.items.slice(0,1));
 assert.equal((await map(perfContext,100,1)).x.scope_revision,afterMap.scope_revision);pass("scope token stable across pages including empty page");
 const sampleLot=afterMap.items[0];await actor(db,AA);
 await db.query("SELECT public.health_review_lot_area($1,$2,null,$3,'Fixture scope revision')",[id(19991),sampleLot.id,sampleLot.vinculo_version]);
 await actor(db,CA);const movedMap=(await map(perfContext,0,100)).x;assert.notEqual(movedMap.scope_revision,afterMap.scope_revision);assert.ok(!movedMap.items.some(l=>l.id===sampleLot.id));
 await actor(db,AA);await db.query("SELECT public.health_review_lot_area($1,$2,$3,$4,'Fixture restore scope')",[id(19992),sampleLot.id,perfContext.microarea_id,sampleLot.vinculo_version+1]);
 await actor(db,CA);const restoredMap=(await map(perfContext,0,100)).x;assert.equal(restoredMap.total,afterMap.total);assert.notEqual(restoredMap.scope_revision,afterMap.scope_revision);pass("same membership after reassignment still invalidates previous pagination scope token");
 await fail(()=>map({...perfContext,microarea_id:b}),"40001","optimized map denies foreign area");
 await fail(()=>one("SELECT public.health_acs_report_map(false,$1,null,null,null,null,0,100)",[b]),"42501","optimized report denies foreign area");
 await actor(db,null,"anon");await fail(()=>map(perfContext),"42501","optimized map denies anonymous");await fail(()=>one(reportMapSql),"42501","optimized report denies anonymous");
 // END: post-audit territorial performance

}finally{await db.close()}
console.log("PASS_TOTAL",passed)
