import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const db=new PGlite();
const pending="10000000-0000-4000-8000-000000000005",legacy="10000000-0000-4000-8000-000000000001",acs="10000000-0000-4000-8000-000000000002",admin="10000000-0000-4000-8000-000000000003",city="10000000-0000-4000-8000-000000000004";
let checks=0;
const check=async(label,sql,expected)=>{const {rows}=await db.query(sql);assert.deepEqual(Object.values(rows[0])[0],expected,label);console.log("PASS",label);checks++};
const deny=async(label,sql)=>{await assert.rejects(db.query(sql),e=>e.code==="42501");console.log("PASS",label);checks++};
const login=async(uid)=>await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub','${uid}',false); SET ROLE authenticated;`);
try{
 await db.exec(`
 CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
 CREATE SCHEMA app_private; CREATE SCHEMA auth; CREATE SCHEMA storage;
 GRANT USAGE ON SCHEMA auth,app_private,storage TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_user::text$$;
 CREATE TABLE usuarios(id int PRIMARY KEY,uuid uuid UNIQUE,email text,perfil text,perfil_municipal text,ativo bool,orgao_id int,primeiro_acesso bool,nome text,updated_at timestamptz);
 INSERT INTO usuarios VALUES(1,'${legacy}','legacy@example.invalid','OPERADOR','ADMINISTRATIVO',true,1,false,'Legado',NOW()),
 (2,'${acs}','acs@example.invalid','ADMIN','ADMINISTRATIVO',true,2,true,'ACS',NOW()),
 (3,'${admin}','admin@example.invalid','ADMIN','ADMIN',true,1,false,'Admin',NOW());
 CREATE TABLE vinculos_acesso_municipais(user_id int,role text,ativo bool);
 INSERT INTO vinculos_acesso_municipais VALUES(1,'leitor',true),(2,'governance_member',true),(3,'tenant_admin',true);
 CREATE TABLE app_private.governance_provision_requests(auth_user_id uuid,role_id text,id uuid,email text,created_at timestamptz,mode text);
 INSERT INTO app_private.governance_provision_requests(auth_user_id,role_id) VALUES('${acs}','ACS');
 CREATE TABLE auth.users(id uuid,email text,created_at timestamptz,invited_at timestamptz,raw_app_meta_data jsonb);
 CREATE TABLE municipalities(id uuid,active bool,tenant_municipio_id uuid); INSERT INTO municipalities VALUES('${city}',true,'${city}');
 CREATE TABLE municipal_roles(id text,is_active bool); INSERT INTO municipal_roles VALUES('ACS',true),('SYSTEM_ADMIN',true),('OPERATOR',true);
 CREATE TABLE municipal_org_units(id text,is_active bool); INSERT INTO municipal_org_units VALUES('ssvs',true);
 CREATE TABLE municipal_modules(id text); INSERT INTO municipal_modules VALUES('census'),('compras'),('acts'),('fleet');
 CREATE TABLE municipal_user_assignments(id int,user_id int,role_id text,org_unit_id text,active bool,valid_from date,valid_until date);
 INSERT INTO municipal_user_assignments VALUES(2,2,'ACS','ssvs',true,current_date,NULL),(3,3,'SYSTEM_ADMIN','ssvs',true,current_date,NULL);
 CREATE TABLE municipal_assignment_modules(assignment_id int,module_id text);
 INSERT INTO municipal_assignment_modules VALUES(2,'census');
 CREATE TABLE municipal_assignment_scopes(assignment_id int,scope_type text,scope_key text);
 CREATE TABLE health_professionals(id int,municipality_id uuid,user_id int,active bool);
 CREATE TABLE health_professional_assignments(municipality_id uuid,professional_id int,role_id text,active bool);
 CREATE FUNCTION app_private.governance_identity_ready() RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS
 $$SELECT EXISTS(SELECT 1 FROM usuarios WHERE uuid=auth.uid() AND ativo AND primeiro_acesso IS NOT TRUE)$$;
 CREATE FUNCTION app_private.current_user_id() RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS
 $$SELECT id FROM usuarios WHERE uuid=auth.uid() AND ativo AND primeiro_acesso IS NOT TRUE$$;
 CREATE FUNCTION app_private.current_municipio_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS
 $$SELECT '${city}'::uuid WHERE EXISTS(SELECT 1 FROM vinculos_acesso_municipais WHERE user_id=app_private.current_user_id() AND ativo)$$;
 CREATE FUNCTION app_private.has_municipio_access(uuid) RETURNS bool LANGUAGE sql STABLE AS $$SELECT $1=app_private.current_municipio_id()$$;
 CREATE FUNCTION public.municipal_user_has_role(text) RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS
 $$SELECT EXISTS(SELECT 1 FROM municipal_user_assignments WHERE user_id=app_private.current_user_id() AND role_id=$1 AND active)$$;
 CREATE FUNCTION public.municipal_governance_is_admin() RETURNS bool LANGUAGE sql STABLE AS $$SELECT public.municipal_user_has_role('SYSTEM_ADMIN')$$;
 CREATE FUNCTION public.municipal_foundation_is_admin() RETURNS bool LANGUAGE sql STABLE AS $$SELECT public.municipal_governance_is_admin()$$;
 CREATE FUNCTION public.municipal_role_module_compatible(text,text) RETURNS bool LANGUAGE sql STABLE AS $$SELECT $1<>'ACS' OR $2='census'$$;
 CREATE TABLE compras_demandas(id int); CREATE TABLE fleet_vehicles(id int); CREATE TABLE pessoas(id int); CREATE TABLE census_households(id int); CREATE TABLE atos_oficiais(id int);
 CREATE TABLE gestao_trabalho_tarefas(id int); CREATE TABLE storage.objects(bucket_id text);
 DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['compras_demandas','fleet_vehicles','pessoas','census_households','atos_oficiais','gestao_trabalho_tarefas'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO authenticated',t);
 EXECUTE format('CREATE POLICY old_policy ON %I TO authenticated USING(true) WITH CHECK(true)',t);
 EXECUTE format('INSERT INTO %I VALUES(1)',t);
 END LOOP;END$$;
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated;
 CREATE POLICY old_storage ON storage.objects TO authenticated USING(true) WITH CHECK(true);
 INSERT INTO storage.objects VALUES('fleet-documents'),('atos-pdfs'),('biblioteca-documentos');
 ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;GRANT SELECT,UPDATE ON usuarios TO authenticated;
 CREATE POLICY self ON usuarios TO authenticated USING(uuid=auth.uid()) WITH CHECK(uuid=auth.uid());
 CREATE VIEW vw_matrixia_atas_saude_itens AS SELECT * FROM compras_demandas;
 GRANT SELECT ON vw_matrixia_atas_saude_itens TO authenticated;
 `);
 await db.exec(await readFile(new URL("../../supabase/migrations/20261225113810_governanca_fronteira_legado.sql",import.meta.url),"utf8"));
 await db.exec("CREATE TRIGGER protect BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION public.fn_proteger_usuario_autogerenciado()");

 // The real migration uses exact remote definition hashes. This fixture
 // supplies synthetic signatures/hashes to exercise the same installation
 // mechanism, without reconstructing the entire municipal database.
 await db.exec(`
 ALTER TABLE municipal_org_units ADD COLUMN parent_id text;
 CREATE TABLE health_teams(id int,municipality_id uuid,establishment_id int,active bool,org_unit_id text);
 CREATE TABLE health_establishments(id int,municipality_id uuid,active bool,org_unit_id text);
 ALTER TABLE health_professional_assignments ADD COLUMN team_id int,ADD COLUMN establishment_id int,ADD COLUMN valid_from date,ADD COLUMN valid_until date;
 CREATE TABLE app_private.health_service_catalog(id uuid,municipality_id uuid);
 CREATE TABLE app_private.health_service_revisions(service_id uuid,team_id int,recipient_role text,revision int);
 CREATE FUNCTION app_private.bib_cultura_gestor() RETURNS bool LANGUAGE sql STABLE AS $$SELECT true$$;
 CREATE FUNCTION app_private.health_catalog_today(uuid) RETURNS date LANGUAGE sql STABLE AS $$SELECT current_date$$;
 CREATE FUNCTION app_private.health_professional_self(uuid,int) RETURNS bool LANGUAGE sql STABLE AS $$SELECT true$$;
 INSERT INTO health_teams VALUES(1,'${city}',1,true,'ssvs');
 INSERT INTO health_establishments VALUES(1,'${city}',true,'ssvs');
 INSERT INTO health_professional_assignments VALUES('${city}',1,'ACS',true,1,1,current_date,NULL);
 INSERT INTO app_private.health_service_catalog VALUES('${city}','${city}');
 INSERT INTO app_private.health_service_revisions VALUES('${city}',1,'ACS',1);
 CREATE TABLE orgaos(id int);ALTER TABLE orgaos ENABLE ROW LEVEL SECURITY;GRANT SELECT,INSERT,UPDATE,DELETE ON orgaos TO authenticated;
 CREATE POLICY old_org ON orgaos TO authenticated USING(true) WITH CHECK(true);INSERT INTO orgaos VALUES(1);
 CREATE FUNCTION public.fixture_compra_pl(p_id int DEFAULT 1) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$DECLARE x int:=p_id;BEGIN INSERT INTO public.compras_demandas VALUES(x);RETURN x;END$$;
 CREATE FUNCTION public.fixture_frota_bool() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT true;$$;
 CREATE FUNCTION public.fixture_bib_set() RETURNS TABLE(id int) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT id FROM public.compras_demandas ORDER BY id;$$;
 CREATE FUNCTION public.fixture_census_void() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT NULL::void$$;
 CREATE FUNCTION public.fixture_work_bool() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$DECLARE x bool:=true;BEGIN RETURN x;END$$;
 `);
 const contracts=[
 ["public.fixture_compra_pl(integer)","PL",["compras"],false,"fixture_compra_pl"],
 ["public.fixture_frota_bool()","BOOL_SQL",["fleet"],false,"fixture_frota_bool"],
 ["public.fixture_bib_set()","SET_SQL",["biblioteca"],false,"fixture_bib_set"],
 ["public.fixture_census_void()","SCALAR_SQL",["census"],true,"fixture_census_void"],
 ["public.fixture_work_bool()","BOOL_PL",[],false,"fixture_work_bool"]];
 const rows=[];
 for(const [signature,mode,mods,legacyAcs,name] of contracts){
 const {rows:[r]}=await db.query("SELECT md5(prosrc) h FROM pg_proc WHERE oid=to_regprocedure($1)",[signature]);
 rows.push(`('${signature}','${r.h}','${mode}',ARRAY[${mods.map(x=>"'"+x+"'").join(",")}]::text[],${legacyAcs},'${name}')`);
 }
 const migration=(await readFile(new URL("../../supabase/migrations/20261225113817_governanca_rpcs_legadas.sql",import.meta.url),"utf8")).replace(/-- manifest-begin[\s\S]*?-- manifest-end/,"-- manifest-begin\n"+rows.join(",\n")+"\n-- manifest-end");
 await db.exec(migration);
 await db.exec(`INSERT INTO app_private.governance_provision_requests(id,email,created_at,mode) VALUES('${pending}','pending@example.invalid',now()-interval '1 minute','CONVITE');INSERT INTO auth.users VALUES('${pending}','pending@example.invalid',now(),now(),'{}');`);
 await login(pending);
 await check("identidade entre convite e finalização é reconhecida","SELECT app_private.governance_is_managed_identity()",true);
 await deny("identidade reservada sem cadastro não invoca RPC","SELECT fixture_compra_pl(9)");
 await login(legacy);
 await check("RPC legada continua disponível", "SELECT fixture_frota_bool()",true);
 await check("RPC legada set-returning continua", "SELECT count(*)::int FROM fixture_bib_set()",1);
 await check("RPC legado sem módulo cadastrado preservado","SELECT fixture_work_bool()",true);
 await login(acs);
 await deny("RPC DEFINER pendente bloqueada antes da escrita","SELECT fixture_compra_pl(9)");
 await db.exec("RESET ROLE;UPDATE usuarios SET primeiro_acesso=false WHERE id=2");
 await login(acs);
 await deny("RPC DEFINER bloqueada antes da escrita","SELECT fixture_compra_pl(9)");
 await check("helper booleano sem módulo falso","SELECT fixture_frota_bool()",false);
 await db.exec("RESET ROLE;GRANT EXECUTE ON FUNCTION app_private.health_service_operator(uuid,uuid,integer) TO authenticated; SET ROLE authenticated");
 await check("operador com papel e módulo na mesma atribuição",`SELECT app_private.health_service_operator('${city}','${city}',1)`,true);
 await db.exec("RESET ROLE;UPDATE municipal_user_assignments SET role_id='OPERATOR' WHERE id=2;SET ROLE authenticated");
 await check("papel profissional sem concessão correspondente não opera",`SELECT app_private.health_service_operator('${city}','${city}',1)`,false);
 await db.exec("RESET ROLE;UPDATE municipal_user_assignments SET role_id='ACS' WHERE id=2;REVOKE EXECUTE ON FUNCTION app_private.health_service_operator(uuid,uuid,integer) FROM authenticated;SET ROLE authenticated");
 await check("RPC set-returning não vaza dados","SELECT count(*)::int FROM fixture_bib_set()",0);
 await check("helper PL retorna falso sem módulo cadastrado","SELECT fixture_work_bool()",false);
 await deny("ACS não grava órgão por política permissiva legada","INSERT INTO orgaos VALUES(2)");
 await db.exec("RESET ROLE;UPDATE usuarios SET primeiro_acesso=true WHERE id=2");
 await login(legacy);
 await check("legado preservado, RLS original", "SELECT count(*)::int FROM compras_demandas",1);
 await check("legado preservado em outro módulo","SELECT count(*)::int FROM fleet_vehicles",1);
 await check("legado preservado no bucket","SELECT count(*)::int FROM storage.objects",3);
 await login(acs);
 await check("pendente não usa perfil administrativo antigo","SELECT app_private.current_user_is_admin()",false);
 await check("pendente não lê atos","SELECT count(*)::int FROM atos_oficiais",0);
 await check("pendente lê o próprio cadastro","SELECT count(*)::int FROM usuarios",1);
 await deny("troca de identidade e perfil bloqueada", "UPDATE usuarios SET perfil_municipal='ADMIN'");
 await deny("troca de e-mail institucional bloqueada","UPDATE usuarios SET email='other@example.invalid'");
 await db.exec("RESET ROLE;UPDATE usuarios SET primeiro_acesso=false WHERE id=2");
 await login(acs);
 await check("perfil legado não concede administração ao ACS","SELECT app_private.current_user_is_admin()",false);
 await check("escopo Saúde com módulo vigente",`SELECT app_private.health_catalog_scope('${city}')`,true);
 await check("módulo ACS explicitamente concedido","SELECT app_private.governance_explicit_module(ARRAY['census'])",true);
 await check("vínculo territorial não concede compras","SELECT count(*)::int FROM compras_demandas",0);
 await check("vínculo territorial não concede frota","SELECT count(*)::int FROM fleet_vehicles",0);
 await check("view respeita fronteira","SELECT count(*)::int FROM vw_matrixia_atas_saude_itens",0);
 await check("ACS não acessa pessoas diretamente","SELECT count(*)::int FROM pessoas",0);
 await check("ACS não acessa domicílios legados diretamente","SELECT count(*)::int FROM census_households",0);
 await check("módulo sem catálogo não concedido por omissão","SELECT count(*)::int FROM gestao_trabalho_tarefas",0);
 await deny("escrita sem módulo recusada","INSERT INTO compras_demandas VALUES(2)");
 await check("documento público pode ser lido, privados não","SELECT count(*)::int FROM storage.objects",1);
 await deny("upload público não é uma permissão de escrita","INSERT INTO storage.objects VALUES('atos-pdfs')");
 await db.exec("RESET ROLE; UPDATE municipal_user_assignments SET active=false WHERE id=2; DELETE FROM vinculos_acesso_municipais WHERE user_id=2");
 await login(acs);
 await check("revogação do vínculo não remove marcador de governança","SELECT app_private.governance_is_managed_identity()",true);
 await check("revogação não restaura perfil legado","SELECT app_private.health_acs_field_profile()",true);
 await check("revogação não restaura acesso a pessoas","SELECT count(*)::int FROM pessoas",0);
 await check("revogação também bloqueia escopo Saúde",`SELECT app_private.health_catalog_scope('${city}')`,false);
 await check("revogação do módulo","SELECT app_private.governance_explicit_module(ARRAY['census'])",false);
 await login(admin);
 await check("administrador legado preservado","SELECT app_private.current_user_is_admin()",true);
 console.log("PASS_TOTAL",checks);
}finally{await db.close()}
