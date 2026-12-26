// Isolated synthetic baseline extension; not a production baseline.
// Extract known source RPC. The missing legacy save_module body is represented
// only by a fixture matching its declared UI signature.
import {readFile} from "node:fs/promises";
const migrations=new URL("../../supabase/migrations/",import.meta.url);
function extract(sql,name){const start=sql.search(new RegExp("CREATE (?:OR REPLACE )?FUNCTION "+name.replaceAll(".","\\.")+"\\("));if(start<0)throw Error("definition missing "+name);const rest=sql.slice(start);const tag=rest.match(/\bAS\s+(\$[\w]*\$)/i)?.[1];if(!tag)throw Error("tag missing");let a=rest.indexOf(tag),b=rest.indexOf(tag,a+tag.length);return rest.slice(0,b+tag.length)+";";}
export const structureRpc={
 municipal_governance_mia_structure_context:["scalar",[]],
 municipal_governance_mia_save_org_unit:["scalar",[["p_draft","jsonb"],["p_expected_version","text"],["p_reason","text"]]],
 municipal_governance_mia_save_module:["scalar",[["p_draft","jsonb"],["p_expected_version","text"],["p_reason","text"]]]
};
export async function applyStructureFixture(db){
 await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false); SELECT set_config('request.jwt.claim.role','',false);
 ALTER TABLE public.municipal_org_units ADD COLUMN IF NOT EXISTS description text DEFAULT '', ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
 ALTER TABLE public.municipal_modules ADD COLUMN IF NOT EXISTS description text, ADD COLUMN IF NOT EXISTS icon_name text, ADD COLUMN IF NOT EXISTS status_label text, ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
 CREATE OR REPLACE FUNCTION public.municipal_governance_save_module(p_id text,p_label text,p_description text,p_icon_name text,p_status_label text,p_sort_order integer,p_is_ready boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
 BEGIN
 IF NOT public.municipal_governance_is_admin() THEN RAISE EXCEPTION 'Fixture denied' USING ERRCODE='42501';END IF;
 INSERT INTO public.municipal_modules(id,label,description,icon_name,status_label,sort_order,is_ready,updated_at) VALUES(p_id,p_label,p_description,p_icon_name,p_status_label,p_sort_order,p_is_ready,now())
 ON CONFLICT(id) DO UPDATE SET label=excluded.label,description=excluded.description,icon_name=excluded.icon_name,status_label=excluded.status_label,sort_order=excluded.sort_order,is_ready=excluded.is_ready,updated_at=excluded.updated_at;
 END$$;
 -- Stub only for detection of deployed signatures, never operational claims.
 CREATE OR REPLACE FUNCTION public.health_acs_entry_profile() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
 CREATE OR REPLACE FUNCTION public.compras_mesa_resumo() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
 INSERT INTO public.municipal_modules(id,label,is_ready,sort_order) VALUES('futuro','Módulo futuro',false,4),('governance','Governança',true,5) ON CONFLICT DO NOTHING;
 `);
 await db.exec(extract(await readFile(new URL("20261225122254_governanca_disponibilidade_modulos.sql",migrations),"utf8"),"public.municipal_governance_save_org_unit"));
 await db.exec(await readFile(new URL("20261226222006_g03_guarded_structure.sql",migrations),"utf8"));
}
