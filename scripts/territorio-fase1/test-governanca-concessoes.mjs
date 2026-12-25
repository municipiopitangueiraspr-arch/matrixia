import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const db=new PGlite();
const uid=x=>"10000000-0000-4000-8000-"+String(x).padStart(12,"0");
const admin=uid(1),sec=uid(2),split=uid(3),acs=uid(4),outside=uid(5),foreign=uid(6),adminTarget=uid(7),tenant=uid(50),tenant2=uid(51);
const a=uid(104),out=uid(105),foreignA=uid(106),adminA=uid(107);
let count=0;
async function check(label,sql,expected){const {rows}=await db.query(sql);assert.deepEqual(Object.values(rows[0])[0],expected,label);console.log("PASS",label);count++}
async function deny(label,sql,code="42501"){await assert.rejects(db.query(sql),e=>e.code===code);console.log("PASS",label);count++}
const runAs=async who=>db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub','${who}',false); SET ROLE authenticated`);
const save=(id=a,tasks="{acs.visita.agendar}",module="census")=>`SELECT municipal_governance_save_scoped_tasks('${id}','${module}','${tasks}','Teste de concessão')`;
try{
await db.exec(`
CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA app_private;
GRANT USAGE ON SCHEMA app_private,auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE TABLE usuarios(id int PRIMARY KEY,uuid uuid,nome text,email text,ativo bool,primeiro_acesso bool,tenant uuid);
INSERT INTO usuarios VALUES
(1,'${admin}','admin','admin@example.invalid',true,false,'${tenant}'),
(2,'${sec}','sec','sec@example.invalid',true,false,'${tenant}'),
(3,'${split}','split','split@example.invalid',true,false,'${tenant}'),
(4,'${acs}','acs','acs@example.invalid',true,true,'${tenant}'),
(5,'${outside}','outside','outside@example.invalid',true,false,'${tenant}'),
(6,'${foreign}','foreign','foreign@example.invalid',true,false,'${tenant2}'),
(7,'${adminTarget}','admin2','admin2@example.invalid',true,false,'${tenant}');
CREATE TABLE municipal_roles(id text PRIMARY KEY,label text,is_active bool);
INSERT INTO municipal_roles VALUES('SYSTEM_ADMIN','Admin',true),('UNIT_MANAGER','Secretário',true),('ACS','ACS',true),('OPERATOR','Operador',true);
CREATE TABLE municipal_org_units(id text,name text,parent_id text,is_active bool,unit_type text);
INSERT INTO municipal_org_units VALUES('ssvs','Saúde',NULL,true,'SECRETARIA'),('sub','UBS','ssvs',true,'UNIDADE'),('outside','Outra',NULL,true,'SECRETARIA');
CREATE TABLE municipal_modules(id text);INSERT INTO municipal_modules VALUES('census'),('compras');
CREATE TABLE municipal_user_assignments(id uuid PRIMARY KEY,user_id int,org_unit_id text,role_id text,active bool,valid_from date,valid_until date);
INSERT INTO municipal_user_assignments VALUES
('${uid(101)}',1,'ssvs','SYSTEM_ADMIN',true,current_date,NULL),
('${uid(102)}',2,'ssvs','UNIT_MANAGER',true,current_date,NULL),
('${uid(103)}',3,'ssvs','UNIT_MANAGER',true,current_date,NULL),
('${uid(108)}',3,'outside','OPERATOR',true,current_date,NULL),
('${a}',4,'sub','ACS',true,current_date,NULL),
('${out}',5,'outside','ACS',true,current_date,NULL),
('${foreignA}',6,'sub','ACS',true,current_date,NULL),
('${adminA}',7,'sub','SYSTEM_ADMIN',true,current_date,NULL);
CREATE TABLE municipal_assignment_modules(assignment_id uuid,module_id text);
INSERT INTO municipal_assignment_modules VALUES('${uid(102)}','census'),('${uid(108)}','census'),('${a}','census'),('${a}','compras'),('${out}','census'),('${foreignA}','census'),('${adminA}','census');
CREATE TABLE municipal_module_tasks(id text PRIMARY KEY,module_id text,label text,description text,surface text,task_group text,is_active bool,sort_order int);
INSERT INTO municipal_module_tasks VALUES('acs.visita.agendar','census','Agendar','Agendar','JORNADA','visitas',true,1),('acs.visita.consultar','census','Consultar','Consultar','RETAGUARDA','visitas',true,2),('acs.inativa','census','Inativa','Inativa','JORNADA','visitas',false,3),('compras.consultar','compras','Compras','Compras','LEGADO',NULL,true,1);
CREATE TABLE municipal_assignment_tasks(assignment_id uuid,task_id text,active bool,valid_from date,valid_until date,justification text,granted_by uuid,updated_at timestamptz DEFAULT now(),PRIMARY KEY(assignment_id,task_id));
INSERT INTO municipal_assignment_tasks VALUES('${a}','compras.consultar',true,current_date,NULL,'legado','${admin}',now());
CREATE TABLE municipal_access_audit(actor_user_id uuid,target_user_id int,assignment_id uuid,action text,details jsonb);
CREATE FUNCTION app_private.current_user_id() RETURNS int STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT id FROM public.usuarios WHERE uuid=auth.uid() AND ativo AND NOT primeiro_acesso$$;
CREATE FUNCTION app_private.governance_identity_ready() RETURNS bool STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT app_private.current_user_id() IS NOT NULL$$;
CREATE FUNCTION app_private.current_municipio_id() RETURNS uuid STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT tenant FROM public.usuarios WHERE id=app_private.current_user_id()$$;
CREATE FUNCTION app_private.governance_municipio_for_actor(uuid) RETURNS uuid STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT tenant FROM public.usuarios WHERE uuid=$1 AND ativo$$;
CREATE FUNCTION public.municipal_governance_is_admin() RETURNS bool STABLE SECURITY DEFINER LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM public.municipal_user_assignments WHERE user_id=app_private.current_user_id() AND role_id='SYSTEM_ADMIN')$$;
CREATE FUNCTION public.municipal_role_module_compatible(text,text) RETURNS bool LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION public.municipal_governance_save_task_grants(p_assignment_id uuid,p_task_ids text[]) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
`);
await db.exec(await readFile(new URL("../../supabase/migrations/20261225113751_governanca_concessao_escopo.sql",import.meta.url),"utf8"));
await runAs(sec);
await check("secretário vê somente ACS no próprio município e unidade",`SELECT jsonb_array_length(municipal_governance_scoped_task_context('census')->'assignments')`,1);
await deny("secretário não lê outro módulo","SELECT municipal_governance_scoped_task_context('compras')");
await deny("não concede fora da secretaria",save(out));
await deny("não concede fora do município",save(foreignA));
await deny("não concede ao administrador como ACS",save(adminA));
await deny("não concede tarefa de outro módulo",save(a,"{compras.consultar}"),"23514");
await deny("não concede tarefa ainda inativa",save(a,"{acs.inativa}"),"23514");
await db.query(save());
await db.exec("RESET ROLE");
await check("ator gravado como UUID",`SELECT granted_by::text FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='acs.visita.agendar'`,sec);
await check("auditoria registra antes e depois",`SELECT (details ? 'before') AND (details ? 'after') FROM municipal_access_audit WHERE assignment_id='${a}'`,true);
await runAs(sec);
await db.query(save(a,"{}"));
await db.exec("RESET ROLE");
await check("revogação preserva Compras",`SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='compras.consultar'`,true);
await check("revogação desativa sem apagar",`SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='acs.visita.agendar'`,false);
await runAs(split);
await deny("papel de secretário separado do módulo não autoriza",save());
await runAs(admin);
await check("admin do município vê dois ACS",`SELECT jsonb_array_length(municipal_governance_scoped_task_context('census')->'assignments')`,2);
await deny("admin também não concede em outro município",save(foreignA));
await db.query(save(out));
await runAs(acs);
await deny("usuário pendente não concede",save());
await db.exec("RESET ROLE; SET ROLE anon");
await deny("anon não consulta contexto","SELECT municipal_governance_scoped_task_context('census')");

await db.exec(`
RESET ROLE;
ALTER TABLE usuarios ADD COLUMN perfil text DEFAULT 'OPERADOR',ADD COLUMN perfil_municipal text DEFAULT 'OPERADOR',ADD COLUMN convite_enviado_em timestamp,ADD COLUMN convite_aceito_em timestamp,ADD COLUMN desativado_em timestamptz,ADD COLUMN reativado_em timestamptz,ADD COLUMN updated_at timestamptz;
CREATE TABLE municipios(id uuid,ativo bool);INSERT INTO municipios VALUES('${tenant}',true),('${tenant2}',true);
CREATE TABLE vinculos_acesso_municipais(user_id int,municipio_id uuid,ativo bool);
INSERT INTO vinculos_acesso_municipais SELECT id,tenant,true FROM usuarios;
ALTER TABLE municipal_user_assignments ADD COLUMN created_by uuid,ADD COLUMN updated_at timestamptz;ALTER TABLE municipal_user_assignments ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE municipal_org_units ADD COLUMN sort_order int DEFAULT 1,ADD COLUMN code text;
ALTER TABLE municipal_modules ADD COLUMN label text,ADD COLUMN is_ready bool DEFAULT true,ADD COLUMN sort_order int DEFAULT 1;
CREATE TABLE municipal_role_module_restrictions(role_id text);
ALTER TABLE municipal_assignment_modules ADD UNIQUE(assignment_id,module_id);
CREATE TABLE municipal_assignment_scopes(assignment_id uuid,scope_type text,scope_key text,UNIQUE(assignment_id,scope_type,scope_key));
CREATE TABLE municipal_user_invite_requests(invitee_email text,status text);
ALTER TABLE municipal_access_audit ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY,ADD COLUMN created_at timestamptz DEFAULT now();
CREATE TABLE auditoria_eventos(id bigint,operacao text,ocorrido_em timestamptz,ator_uuid uuid,metadados jsonb,registro_anterior jsonb,registro_novo jsonb,municipio_id uuid,entidade text,origem text);
CREATE TABLE app_private.governance_first_access_control(user_uuid uuid PRIMARY KEY,session_cutoff timestamptz);
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['municipal_user_assignments','municipal_assignment_modules','municipal_assignment_tasks','municipal_assignment_scopes','municipal_access_audit'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO authenticated',t);
 EXECUTE format('CREATE POLICY orig ON %I TO authenticated USING(true) WITH CHECK(true)',t);
END LOOP;END$$;
`);
await db.exec(await readFile(new URL("../../supabase/migrations/20261225114151_governanca_ciclo_atribuicao.sql",import.meta.url),"utf8"));
const edit=(id=a,user=4,role="ACS",unit="sub",modules="{census}",tasks="{acs.visita.agendar}",active=true)=>`SELECT municipal_governance_save_assignment('${id}',${user},'${unit}','${role}','${modules}'::text[],${active},current_date,NULL,'Teste de revisão','${tasks}'::text[])`;
await runAs(admin);
await check("diretório exclui outro município", "SELECT count(*)::int FROM municipal_governance_list_users_v2() WHERE user_id=6",0);
await check("diretório preserva pessoa com primeiro acesso pendente", "SELECT count(*)::int FROM municipal_governance_list_users_v2() WHERE user_id=4",1);
await deny("não altera atribuição de outro município",edit(foreignA,6));
await deny("não troca proprietário de atribuição",edit(a,5));
await deny("não retira própria administração",edit(uid(101),1,"OPERATOR","ssvs","{}","{}"));
await deny("não suspende a própria conta","SELECT municipal_governance_set_user_active(1,false)");
await deny("não suspende conta de outro município","SELECT municipal_governance_set_user_active(6,false)");
await deny("não escreve tabela de concessões diretamente",`UPDATE municipal_assignment_tasks SET active=true WHERE assignment_id='${a}'`);
await db.query(edit());
await db.exec("RESET ROLE");
await check("módulo removido revoga jornada sem apagar o histórico",`SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='compras.consultar'`,false);
await check("jornada selecionada concedida",`SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='acs.visita.agendar'`,true);
await runAs(admin);
await db.query("SELECT municipal_governance_set_user_active(4,false)");
await check("suspenso sem acesso efetivo","SELECT count(*)::int FROM municipal_governance_list_effective_access() WHERE user_id=4",0);
await db.query("SELECT municipal_governance_set_user_active(4,true)");
await db.exec("RESET ROLE");
await check("reativação não ressuscita concessão revogada",`SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='compras.consultar'`,false);
await check("ciclo exige nova sessão",`SELECT session_cutoff IS NOT NULL FROM app_private.governance_first_access_control WHERE user_uuid='${acs}'`,true);
await runAs(admin);
await check("primeiro acesso ainda pendente não aparece como efetivo","SELECT count(*)::int FROM municipal_governance_list_effective_access() WHERE user_id=4",0);
await db.exec("RESET ROLE; UPDATE usuarios SET primeiro_acesso=false WHERE id=4");
await runAs(admin);
await check("acesso vigente após conclusão do cadastro","SELECT count(*)::int FROM municipal_governance_list_effective_access() WHERE user_id=4",1);
await deny("escopo alheio não é alterável",`SELECT municipal_governance_save_assignment_scope('${foreignA}','municipality','${tenant}','teste')`);
await deny("escopo alheio não é removível",`SELECT municipal_governance_delete_assignment_scope('${foreignA}','municipality','${tenant}','teste')`);
await check("auditoria de outro município não retorna eventos","SELECT count(*)::int FROM municipal_governance_list_audit() WHERE target_email='foreign@example.invalid'",0);

// Correção incremental: disponibilidade operacional e encerramento não destrutivo.
await db.exec(`
RESET ROLE;
ALTER TABLE municipal_org_units ADD COLUMN description text, ADD COLUMN updated_at timestamptz;
CREATE TABLE municipal_secretariats(id text PRIMARY KEY);
CREATE TABLE municipal_user_secretariats(user_id int,secretariat_id text,UNIQUE(user_id,secretariat_id));
CREATE TABLE municipal_user_modules(user_id int,module_id text,UNIQUE(user_id,module_id));
ALTER TABLE municipal_org_units ADD UNIQUE(id);
ALTER TABLE usuarios ADD COLUMN foto_url text;
ALTER TABLE municipal_user_invite_requests ADD COLUMN invited_user_id integer, ADD COLUMN requested_at timestamptz;
CREATE TABLE municipal_permissions(id text);
CREATE TABLE municipal_role_permissions(role_id text,permission_id text);
CREATE TABLE health_professionals(id uuid,user_id int,full_name text,active bool,professional_category text);
CREATE TABLE health_professional_assignments(professional_id uuid,role_id text,active bool,valid_from date,valid_until date,created_at timestamptz);
`);
await db.exec(await readFile(new URL("../../supabase/migrations/20261225122254_governanca_disponibilidade_modulos.sql",import.meta.url),"utf8"));
await runAs(acs);
await check("ACS tem módulo vigente", "SELECT municipal_user_has_module('census')", true);
await check("ACS tem tarefa vigente", "SELECT municipal_user_has_task('acs.visita.agendar')", true);
await check("guardas de módulos explícitos permitem acesso vigente", "SELECT app_private.governance_explicit_module(ARRAY['census'])", true);
await db.exec("RESET ROLE; UPDATE municipal_modules SET is_ready=false WHERE id='census'");
await runAs(acs);
await check("módulo indisponível bloqueia autorização de módulo", "SELECT municipal_user_has_module('census')", false);
await check("módulo indisponível bloqueia autorização da tarefa", "SELECT municipal_user_has_task('acs.visita.agendar')", false);
await check("módulo indisponível bloqueia guarda legado explícito", "SELECT app_private.governance_explicit_module(ARRAY['census'])", false);
await check("contexto pessoal omite módulo indisponível", "SELECT municipal_governance_get_my_context()->'module_ids' ? 'census'",false);
await runAs(admin);
await check("contexto administrativo omite módulo indisponível para execução", "SELECT municipal_governance_get_my_context()->'module_ids' ? 'census'",false);
await check("gestor consulta configuração de módulo indisponível", "SELECT municipal_governance_scoped_task_context('census')->>'module_ready'","false");
await deny("gestor não concede tarefa nova em módulo indisponível",save(a,"{acs.visita.agendar,acs.visita.consultar}"));
await db.query(save(a,"{}"));
await db.exec("RESET ROLE");
await check("gestor pode revogar em módulo indisponível",`SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='acs.visita.agendar'`,false);
await runAs(admin);
await deny("gestor não reativa tarefa em módulo indisponível",save(a));
await check("admin não recebe autorização operacional para módulo indisponível", "SELECT municipal_user_has_module('census')", false);
await check("admin não recebe autorização para tarefa indisponível", "SELECT municipal_user_has_task('acs.visita.agendar')", false);
await check("admin não recebe autorização para tarefa fictícia", "SELECT municipal_user_has_task('acs.inexistente')", false);
await db.exec("RESET ROLE; UPDATE municipal_modules SET is_ready=true WHERE id='census'");
await runAs(admin);
await check("admin mantém acesso ao módulo ativo conhecido", "SELECT municipal_user_has_module('census')", true);
await db.query(save(a));
await runAs(acs);
await check("contexto pessoal restaura módulo operacional", "SELECT municipal_governance_get_my_context()->'module_ids' ? 'census'",true);
await db.exec("RESET ROLE;UPDATE usuarios SET primeiro_acesso=true WHERE id=4");
await runAs(acs);
await check("contexto de primeiro acesso não expõe permissões", "SELECT jsonb_array_length(municipal_governance_get_my_context()->'module_ids')",0);
await db.exec("RESET ROLE;UPDATE usuarios SET primeiro_acesso=false WHERE id=4");
await runAs(admin);
await deny("encerramento de atribuição fora do município negado", `SELECT municipal_governance_delete_assignment('${foreignA}')`);
await deny("não encerra própria administração", `SELECT municipal_governance_delete_assignment('${uid(101)}')`);
await deny("RPC legado não edita usuário de outro município", "SELECT municipal_governance_save_user_assignments(6,'ADMIN','{}','{}')");
await deny("não inativa unidade com administrador vigente", "SELECT municipal_governance_save_org_unit('ssvs',NULL,'SSVS','Saúde','SECRETARIA','',1,false)");
await deny("hierarquia organizacional sem ciclos", "SELECT municipal_governance_save_org_unit('ssvs','sub','SSVS','Saúde','SECRETARIA','',1,true)", "23514");
await db.query(`SELECT municipal_governance_delete_assignment('${a}')`);
await db.exec("RESET ROLE");
await check("encerramento conserva registro inativo", `SELECT active FROM municipal_user_assignments WHERE id='${a}'`,false);
await check("encerramento conserva módulo histórico", `SELECT count(*)::int FROM municipal_assignment_modules WHERE assignment_id='${a}' AND module_id='census'`,1);
await check("encerramento conserva concessão inativa", `SELECT active FROM municipal_assignment_tasks WHERE assignment_id='${a}' AND task_id='acs.visita.agendar'`,false);
await check("encerramento audita evento", `SELECT count(*)::int FROM municipal_access_audit WHERE assignment_id='${a}' AND action='ASSIGNMENT_END'`,1);
await runAs(acs);
await check("encerramento bloqueia tarefa", "SELECT municipal_user_has_task('acs.visita.agendar')",false);
await runAs(admin);
await deny("trava administrativa interna não é RPC do usuário","SELECT app_private.governance_lock_administrative_lifecycle()");
await db.query("SELECT municipal_governance_set_user_active(7,false)");
await runAs(adminTarget);
await deny("administrador suspenso não consegue suspender o outro","SELECT municipal_governance_set_user_active(1,false)");
await deny("administrador suspenso não consegue encerrar atribuição alheia",`SELECT municipal_governance_delete_assignment('${uid(101)}')`);
await runAs(admin);
await db.query("SELECT municipal_governance_set_user_active(7,true)");
await check("administrador habilitado conserva autoridade","SELECT municipal_governance_is_admin()",true);
console.log("PASS_TOTAL",count);
}finally{await db.close();}
