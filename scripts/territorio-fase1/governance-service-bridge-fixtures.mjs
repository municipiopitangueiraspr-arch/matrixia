import {readFile} from "node:fs/promises";
const file=new URL("../../supabase/migrations/20261225122259_governanca_service_rpc_bindings.sql",import.meta.url);
// In business fixtures the historical definitions are loaded in phases. Apply
// the actual replacement statements for the functions that exist at that phase,
// not a substitute body. The independent bridge suite applies the full migration.
export async function applyExistingServiceBridges(db){
 const migration=await readFile(file,"utf8");
 for(const [,name,sql] of migration.matchAll(/-- bridge:(\w+)\n([\s\S]*?)-- endbridge/g)){
  const {rows}=await db.query("select exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1) present",[name]);
  if(rows[0].present)await db.exec(sql);
 }
}
