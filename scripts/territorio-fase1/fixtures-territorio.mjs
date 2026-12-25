// Minimal schema/auth fixtures for isolated territorial tests. No remote connection.
import fs from "node:fs/promises";
const migration = async (name) => fs.readFile(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const legacy = await migration("20261203103000_municipal_lot_registry.sql");
const phase11 = await migration("20261224010533_20261223204621_territorio_postgis.sql");
export const phase12 = await migration("20261224134815_20261223235943_territorio_lotes_permanentes.sql");
export const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
export const A=id(1), B=id(2), C=id(3), UA=id(11), UB=id(12), UC=id(13);
export const IA=id(21), IB=id(22), IC=id(23), MA=id(31), MB=id(32), MC=id(33);
export const hash = "a".repeat(64), square = "POLYGON((0 0,0 10,10 10,10 0,0 0))";
export async function init(db) {
  await db.exec(`
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA app_private;
GRANT USAGE ON SCHEMA auth,app_private TO authenticated,service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('${UA}'),('${UB}'),('${UC}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
CREATE TABLE public.municipios(id uuid PRIMARY KEY,slug text UNIQUE,ativo boolean NOT NULL);
INSERT INTO public.municipios VALUES ('${A}','tenant-a',true),('${B}','tenant-b',true),('${C}','tenant-c',false);
CREATE TABLE public.usuarios(id uuid PRIMARY KEY,uuid uuid,ativo boolean,municipio_id uuid,administrador boolean);
INSERT INTO public.usuarios VALUES ('${UA}','${UA}',true,'${A}',true),('${UB}','${UB}',true,'${B}',true),('${UC}','${UC}',true,'${A}',false);
CREATE FUNCTION app_private.current_user_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT coalesce((SELECT administrador FROM public.usuarios WHERE uuid=auth.uid() AND ativo),false) $$;
CREATE FUNCTION public.municipal_governance_is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION app_private.current_municipio_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT municipio_id FROM public.usuarios WHERE uuid=auth.uid() AND ativo $$;
CREATE FUNCTION app_private.has_municipio_access(tenant uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT coalesce(app_private.current_municipio_id()=tenant,false) $$;
CREATE TABLE public.municipal_roles(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.municipal_org_units(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.municipal_user_assignments(user_id uuid,role_id uuid,org_unit_id uuid,active boolean,valid_from date,valid_until date);
INSERT INTO public.municipal_roles VALUES ('${id(41)}',true);
INSERT INTO public.municipal_org_units VALUES ('${id(42)}',true);
INSERT INTO public.municipal_user_assignments VALUES ('${UC}','${id(41)}','${id(42)}',true,current_date,null);
CREATE TABLE public.census_map_imports(id uuid PRIMARY KEY,status text,is_current boolean,division_saved_at timestamptz);
INSERT INTO public.census_map_imports VALUES ('${IA}','PUBLISHED',true,now()),('${IB}','PUBLISHED',true,now()),('${IC}','PUBLISHED',true,now());
CREATE TABLE public.census_map_lots(id uuid PRIMARY KEY,import_id uuid REFERENCES public.census_map_imports,is_valid boolean);
INSERT INTO public.census_map_lots VALUES ('${MA}','${IA}',true),('${MB}','${IB}',true),('${MC}','${IC}',true);
CREATE TABLE public.census_households(id uuid PRIMARY KEY,lot_id uuid REFERENCES public.census_map_lots);
GRANT SELECT,INSERT,UPDATE ON public.census_households TO authenticated,service_role;
  `);
  await db.exec(legacy);
  await db.exec(phase11);
}
export async function actor(db,user,role="authenticated") {
  await db.exec("RESET ROLE; RESET request.jwt.claim.sub; RESET request.jwt.claim.role");
  if (role==="owner") return;
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[user??"",role]);
  await db.exec("SET ROLE " + role);
}
