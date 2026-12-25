// Minimal synthetic fixture based on read-only catalogue metadata of the
// pre-existing health schema. Actual managed Supabase helpers still need
// independent homologation; no connection or real identifiers here.
import fs from "node:fs/promises";
export const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
export const TA=id(1),TB=id(2),HA=id(11),HB=id(12),AA=id(21),AB=id(22),CA=id(23),CB=id(24),OUT=id(25),MULTI=id(26);
export async function actor(db,uid,role="authenticated"){
 await db.exec("RESET ROLE; RESET request.jwt.claim.sub; RESET request.jwt.claim.role");
 if(role==="owner")return;
 await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[uid??"",role]);
 await db.exec("SET ROLE "+role);
}
export async function initHealth(db){
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth; CREATE SCHEMA app_private; CREATE SCHEMA territorio_previa;
 GRANT USAGE ON SCHEMA auth,app_private TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 INSERT INTO auth.users VALUES ('${AA}'),('${AB}'),('${CA}'),('${CB}'),('${OUT}'),('${MULTI}');
 CREATE TABLE public.municipios(id uuid PRIMARY KEY,slug text UNIQUE,ativo boolean NOT NULL);
 INSERT INTO public.municipios VALUES ('${TA}','tenant-a',true),('${TB}','tenant-b',true);
 CREATE TABLE public.usuarios(id integer PRIMARY KEY,uuid uuid, nome varchar,email varchar,ativo boolean);
 INSERT INTO public.usuarios VALUES (1,'${AA}','Admin A','admin-a@example.invalid',true),
 (2,'${AB}','Admin B','admin-b@example.invalid',true),(3,'${CA}','ACS A','acs-a@example.invalid',true),
 (4,'${CB}','ACS B','acs-b@example.invalid',true),(5,'${OUT}','Sem vínculo','none@example.invalid',true),
 (6,'${MULTI}','Ambíguo','multi@example.invalid',true);
 CREATE TABLE public.vinculos_acesso_municipais(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipio_id uuid REFERENCES public.municipios,user_id integer REFERENCES public.usuarios,role text,ativo boolean);
 INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo) VALUES
 ('${TA}',1,'SYSTEM_ADMIN',true),('${TB}',2,'UNIT_MANAGER',true),('${TA}',3,'ACS',true),('${TB}',4,'ACS',true),('${TA}',6,'ACS',true),('${TB}',6,'ACS',true);
 CREATE FUNCTION app_private.current_user_id() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT id FROM public.usuarios WHERE uuid=auth.uid() AND ativo $$;
 CREATE FUNCTION app_private.current_municipio_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT (array_agg(DISTINCT v.municipio_id))[1] FROM public.vinculos_acesso_municipais v WHERE user_id=app_private.current_user_id() AND ativo HAVING count(DISTINCT v.municipio_id)=1 $$;
 CREATE FUNCTION app_private.has_municipio_access(t uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE municipio_id=t AND user_id=app_private.current_user_id() AND ativo) $$;
 CREATE FUNCTION public.municipal_foundation_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE user_id=app_private.current_user_id() AND municipio_id=app_private.current_municipio_id() AND role='SYSTEM_ADMIN' AND ativo) $$;
 CREATE FUNCTION public.municipal_health_territory_can_manage() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE user_id=app_private.current_user_id() AND municipio_id=app_private.current_municipio_id() AND role IN ('SYSTEM_ADMIN','UNIT_MANAGER','HEALTH_MANAGER','HEALTH_SUPERVISOR') AND ativo) $$;
 CREATE FUNCTION public.municipal_foundation_can_access_municipality(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
 CREATE TABLE public.municipalities(id uuid PRIMARY KEY,code text UNIQUE,ibge_code text UNIQUE,name text,state_code text,timezone text NOT NULL,active boolean NOT NULL,tenant_municipio_id uuid REFERENCES public.municipios);
 CREATE UNIQUE INDEX municipalities_tenant_municipio_id_uq ON public.municipalities(tenant_municipio_id) WHERE tenant_municipio_id IS NOT NULL;
 INSERT INTO public.municipalities VALUES ('${HA}','tenant-a',null,'Saúde A','PR','America/Sao_Paulo',true,'${TA}'),('${HB}','tenant-b',null,'Saúde B','PR','America/Sao_Paulo',true,'${TB}');
 CREATE FUNCTION public.health_current_municipality_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT (array_agg(id))[1] FROM public.municipalities WHERE active AND tenant_municipio_id=app_private.current_municipio_id() HAVING count(*)=1 $$;
 CREATE TABLE public.municipal_roles(id text PRIMARY KEY,label text,is_active boolean);
 INSERT INTO public.municipal_roles VALUES ('ACS','ACS',true),('ACE','ACE',true),('NURSE','Enfermeiro',true),('PHYSICIAN','Médico',true),('HEALTH_MANAGER','Gestor',true),('HEALTH_PROFESSIONAL','Profissional',true),('HEALTH_SUPERVISOR','Supervisor',true),('SYSTEM_ADMIN','Admin',true),('UNIT_MANAGER','Secretário',true),('READ_ONLY','Consulta',false);
 CREATE TABLE public.municipal_org_units(id text PRIMARY KEY,name text,is_active boolean);
 CREATE TABLE public.health_establishments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,org_unit_id text REFERENCES public.municipal_org_units,cnes text,name text NOT NULL,establishment_type text NOT NULL,address jsonb DEFAULT '{}',active boolean NOT NULL DEFAULT true,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE public.health_teams(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,establishment_id uuid NOT NULL REFERENCES public.health_establishments,org_unit_id text REFERENCES public.municipal_org_units,ine text,name text NOT NULL,team_type text NOT NULL,active boolean NOT NULL DEFAULT true,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE public.health_professionals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id integer NOT NULL UNIQUE REFERENCES public.usuarios,municipality_id uuid NOT NULL REFERENCES public.municipalities,full_name text NOT NULL,cns text,cpf text,cbo text,professional_category text NOT NULL,active boolean NOT NULL DEFAULT true,metadata jsonb DEFAULT '{}',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE public.health_microareas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,team_id uuid REFERENCES public.health_teams,code text NOT NULL,name text NOT NULL,population_reference integer,active boolean NOT NULL DEFAULT true,color text DEFAULT '#2c7892',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),UNIQUE(team_id,code));
 CREATE TABLE public.health_professional_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),professional_id uuid NOT NULL REFERENCES public.health_professionals,municipality_id uuid NOT NULL REFERENCES public.municipalities,establishment_id uuid REFERENCES public.health_establishments,team_id uuid REFERENCES public.health_teams,microarea_id uuid REFERENCES public.health_microareas,role_id text NOT NULL REFERENCES public.municipal_roles,active boolean NOT NULL DEFAULT true,valid_from date NOT NULL,valid_until date,created_by uuid REFERENCES auth.users,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),CHECK(valid_until IS NULL OR valid_until>=valid_from));
 CREATE TABLE public.municipal_audit_events(id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,municipality_id uuid,entity_type text NOT NULL,before_data jsonb,after_data jsonb);
 ALTER TABLE public.municipal_audit_events ENABLE ROW LEVEL SECURITY;
 GRANT SELECT ON public.municipal_audit_events TO authenticated;
 CREATE POLICY audit_old_broad ON public.municipal_audit_events FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
 INSERT INTO public.municipal_audit_events(municipality_id,entity_type) VALUES ('${HA}','health_microareas'),('${HB}','health_microareas'),(null,'unrelated_module');
 CREATE TABLE territorio_previa.operacoes_admin_cartografia(id uuid PRIMARY KEY); -- preflight sentinel, phase1 tests separately
 DO $$DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['municipalities','health_establishments','health_teams','health_professionals','health_microareas','health_professional_assignments'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated',t);
 -- Intentionally broad original-like policies to exercise RESTRICTIVE additions.
 EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL)',t||'_old_read',t);
 EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.municipal_health_territory_can_manage()) WITH CHECK (public.municipal_health_territory_can_manage())',t||'_old_manage',t);
 END LOOP; END$$;
 `);
}
export async function applyHealthPhase2(db){
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224135613_20261224011636_saude_organizacao_escopo_municipal.sql",import.meta.url),"utf8"));
}
