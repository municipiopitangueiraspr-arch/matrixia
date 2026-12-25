import {PGlite} from "@electric-sql/pglite";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const db=new PGlite(),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");let count=0;
const pass=s=>{count++;console.log("PASS",s)};
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const fails=async(f,code,s)=>{await assert.rejects(f,e=>e.code===code);pass(s)};
const actor=async(role="authenticated",area=id(3),grant="acs.busca.registrar")=>{await db.exec("RESET ROLE");await db.query("SELECT set_config('fixture.area',$1,false),set_config('fixture.grant',$2,false)",[area,grant]);await db.exec("SET ROLE "+role)};
try{
 await db.exec(`
 CREATE SCHEMA auth;CREATE SCHEMA app_private;CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;GRANT USAGE ON SCHEMA auth,app_private TO authenticated;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${id(1)}');CREATE TABLE public.municipalities(id uuid PRIMARY KEY);INSERT INTO public.municipalities VALUES('${id(2)}');
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT '${id(1)}'::uuid$$;
 CREATE FUNCTION app_private.health_acs_field_context() RETURNS TABLE(municipality_id uuid,microarea_id uuid,assignment_id uuid,map_version_id uuid) LANGUAGE sql STABLE AS $$SELECT '${id(2)}'::uuid,current_setting('fixture.area')::uuid,'${id(5)}'::uuid,'${id(6)}'::uuid$$;
 CREATE FUNCTION app_private.governance_acs_require(VARIADIC grants text[]) RETURNS void LANGUAGE plpgsql STABLE AS $$BEGIN IF NOT current_setting('fixture.grant')=ANY(grants) THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501';END IF;END$$;
 CREATE TABLE app_private.people(id uuid primary key,area uuid,name text);
 INSERT INTO app_private.people VALUES('${id(10)}','${id(3)}','Pessoa A'),('${id(11)}','${id(3)}','Pessoa B'),('${id(12)}','${id(4)}','Outra área');
 CREATE FUNCTION app_private.acs_contact_try_subject(text,uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT jsonb_build_object('municipality_id','${id(2)}','assignment_id','${id(5)}','label',name) FROM app_private.people WHERE id=$2 AND area=current_setting('fixture.area')::uuid$$;
 CREATE FUNCTION app_private.acs_contact_subject(text,uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$DECLARE s jsonb;BEGIN s:=app_private.acs_contact_try_subject($1,$2);IF s IS NULL THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501';END IF;RETURN s;END$$;
 CREATE FUNCTION app_private.health_catalog_today(uuid) RETURNS date LANGUAGE sql STABLE AS $$SELECT current_date$$;
 CREATE FUNCTION app_private.acs_due_date(uuid,date,integer) RETURNS date LANGUAGE plpgsql STABLE AS $$DECLARE d date:=coalesce($2,current_date+$3);BEGIN IF ($2 IS NULL)=($3 IS NULL) OR d<current_date OR d>current_date+365 THEN RAISE EXCEPTION 'date' USING ERRCODE='22023';END IF;RETURN d;END$$;
 CREATE TABLE app_private.health_needs(id uuid PRIMARY KEY,municipality_id uuid,pessoa_id uuid,category text,origin text,reason text,status text,service_id uuid,service_revision int,version int DEFAULT 1,updated_at timestamptz DEFAULT now());
 CREATE TABLE app_private.health_need_categories(code text PRIMARY KEY,label text,question text);
 INSERT INTO app_private.health_need_categories VALUES('CONSULTA','Consulta','Pergunta');
 CREATE TABLE app_private.health_service_revisions(service_id uuid,revision int,label text,priority int);
 INSERT INTO app_private.health_service_revisions VALUES('${id(20)}',1,'Serviço',1),('${id(21)}',1,'Prioritário',2);
 CREATE TABLE app_private.acs_search_tasks(id uuid PRIMARY KEY,need_id uuid REFERENCES app_private.health_needs,due_date date,status text DEFAULT 'ABERTA',version int DEFAULT 1,closed_reason text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE app_private.acs_search_attempts(task_id uuid REFERENCES app_private.acs_search_tasks,version int,actor_uid uuid,assignment_id uuid,operation_id uuid,mode text,action text,reason text,next_due date,request_data jsonb,created_at timestamptz DEFAULT now(),UNIQUE(task_id,version),UNIQUE(actor_uid,operation_id));
 CREATE TABLE app_private.health_need_events(need_id uuid,version int,action text,actor_uid uuid,reason text,request_data jsonb);
 INSERT INTO app_private.health_needs(id,municipality_id,pessoa_id,category,origin,reason,status,service_id,service_revision) VALUES
 ('${id(30)}','${id(2)}','${id(10)}','CONSULTA','ACS','Motivo','PENDENTE','${id(20)}',1),
 ('${id(31)}','${id(2)}','${id(11)}','CONSULTA','ACS','Motivo','PENDENTE','${id(21)}',1),
 ('${id(32)}','${id(2)}','${id(10)}','CONSULTA','ACS','Motivo','PENDENTE','${id(21)}',1),
 ('${id(33)}','${id(2)}','${id(12)}','CONSULTA','ACS','Motivo','PENDENTE','${id(21)}',1);
 INSERT INTO app_private.acs_search_tasks(id,need_id,due_date) VALUES('${id(40)}','${id(30)}',current_date-1),('${id(41)}','${id(31)}',current_date),('${id(42)}','${id(32)}',current_date+1),('${id(43)}','${id(33)}',current_date-2);
 ALTER TABLE app_private.acs_search_attempts ENABLE ROW LEVEL SECURITY;REVOKE ALL ON app_private.acs_search_attempts FROM authenticated,anon;
 CREATE FUNCTION app_private.health_acs_search_attempt(uuid,int,uuid,text,text,text,date,int) RETURNS jsonb LANGUAGE sql AS $$SELECT null::jsonb$$;
 CREATE FUNCTION public.health_acs_search_attempt(p_task uuid,p_expected int,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days int) RETURNS jsonb LANGUAGE sql SECURITY INVOKER AS $$SELECT app_private.health_acs_search_attempt(p_task,p_expected,p_operation,p_mode,p_action,p_reason,p_date,p_days)$$;
 REVOKE ALL ON FUNCTION public.health_acs_search_attempt(uuid,int,uuid,text,text,text,date,int),app_private.health_acs_search_attempt(uuid,int,uuid,text,text,text,date,int) FROM PUBLIC,anon,service_role;
 GRANT EXECUTE ON FUNCTION public.health_acs_search_attempt(uuid,int,uuid,text,text,text,date,int),app_private.health_acs_search_attempt(uuid,int,uuid,text,text,text,date,int) TO authenticated;
 `);
 // Exact replay dispatcher + event origin triggers from historical migration.
 // Unrelated domains are stub tables only, never executed by this fixture.
 await db.exec(`CREATE TABLE app_private.acs_registration_audit(municipality_id uuid,actor_uid uuid,entity_type text,entity_id uuid,action text,new_data jsonb);
 ${["acs_field_draft_events","health_demand_events","acs_followup_events","acs_contact_revisions","acs_task_events","acs_member_movements","acs_family_moves","acs_identity_reviews","health_search_rule_revisions","acs_esus_complement_events","acs_territory_observations"].map(t=>"CREATE TABLE app_private."+t+"(decision_operation uuid);").join("\n")}`);
 const replayMigration=await readFile(new URL("../../supabase/migrations/20261225130310_acs_operacional_trilha_sincronizacao.sql",import.meta.url),"utf8");
 await db.exec(replayMigration.slice(0,replayMigration.indexOf("CREATE FUNCTION app_private.health_acs_audit_v3"))+"\nCOMMIT;");
 await db.exec(await readFile(new URL("../../supabase/migrations/20261225140510_acs_busca_conducao_obrigatoria.sql",import.meta.url),"utf8"));
 await actor();
 const next=()=>scalar("SELECT public.health_acs_search_next()");
 const attempt=(t,v,op,act,mode="TELEFONE",days=null,reason="Relato sintético")=>scalar("SELECT public.health_acs_search_attempt($1,$2,$3,$4,$5,$6,null,$7)",[id(t),v,id(op),mode,act,reason,days]);
 assert.equal((await next()).task_id,id(40));pass("overdue before priority, scope excludes foreign area");
 await fails(()=>attempt(41,1,100,"ORIENTADO"),"40001","cannot execute arbitrary task");
 await fails(()=>attempt(42,1,101,"ORIENTADO"),"40001","cannot execute future task");
 await fails(()=>attempt(43,1,102,"ORIENTADO"),"42501","cross-area mutation denied");
 await fails(()=>attempt(40,1,103,"ADIAR_SEM_CONTATO","TELEFONE",3),"22023","deferral cannot invent contact");
 await fails(()=>attempt(40,1,104,"ADIAR_SEM_CONTATO",null,0),"22023","deferral must move to future date");
 await fails(()=>attempt(40,1,105,"ADIAR_SEM_CONTATO",null,3," "),"22023","deferral demands justification");
 const replay=(t,op)=>scalar("SELECT public.health_acs_offline_replay('acs.busca.registrar','health_acs_search_attempt',$1::jsonb)",[JSON.stringify({p_task:id(t),p_expected:1,p_operation:id(op),p_mode:null,p_action:"ADIAR_SEM_CONTATO",p_reason:"Relato sintético",p_date:null,p_days:3})]);
 await fails(()=>replay(41,199),"40001","real replay wrapper cannot bypass priority");
 const receipt=await replay(40,106);
 assert.equal(receipt.status,"ABERTA");assert.ok(receipt.synced_at);assert.deepEqual(await replay(40,106),receipt);pass("real replay accepts null mode and preserves receipt");
 const defer=await attempt(40,1,106,"ADIAR_SEM_CONTATO",null,3);
 assert.equal(defer.status,"ABERTA");assert.equal((await next()).task_id,id(41));pass("deferral preserves origin and advances");
 assert.equal((await attempt(40,1,106,"ADIAR_SEM_CONTATO",null,3)).version,2);pass("receipt retry accepted after queue advances");
 await fails(()=>attempt(40,1,106,"ORIENTADO"),"40001","operation replay changed content denied");
 const two=await Promise.allSettled([attempt(41,1,107,"RECUSA"),attempt(41,1,108,"RECUSA")]);
 assert.equal(two.filter(x=>x.status==="fulfilled").length,1);assert.equal(two.filter(x=>x.status==="rejected"&&x.reason.code==="40001").length,1);pass("competing operations cannot both mutate same version (single engine queue)");
 assert.equal(await next(),null);pass("future tasks remain scheduled; no eligible task");
 await fails(()=>scalar("select count(*) from app_private.acs_search_attempts"),"42501","audit table private");
 await db.exec("RESET ROLE");
 assert.equal(await scalar("select status from app_private.health_needs where id=$1",[id(31)]),"PENDENTE");assert.equal(await scalar("select status from app_private.health_needs where id=$1",[id(30)]),"PENDENTE");assert.equal(await scalar("select audit_origin from app_private.acs_search_attempts where operation_id=$1",[id(106)]),"FILA_OFFLINE");assert.equal(await scalar("select count(*)::int from app_private.acs_replay_receipts"),1);assert.equal(await scalar("select count(*)::int from app_private.acs_search_attempts where action='ADIAR_SEM_CONTATO' and mode is null and reason='Relato sintético'"),1);pass("refusal preserves origin, deferral audit non-contact");
 await actor("authenticated",id(3),"acs.busca.consultar");assert.equal(await next(),null);await fails(()=>attempt(42,1,109,"ORIENTADO"),"42501","consult-only role cannot execute");
 await actor("anon");await fails(next,"42501","anonymous denied");
 console.log("PASS_TOTAL",count);
}finally{await db.close()}
