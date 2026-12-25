// Static guard for the new ACS operational migrations. This is not a substitute
// for executing the migration against the authorized Supabase deployment.
import assert from "node:assert/strict";
import {readdir,readFile} from "node:fs/promises";
const dir=new URL("../../supabase/migrations/",import.meta.url);
const files=(await readdir(dir)).filter(n=>/^20261225\d{6}_acs_.*\.sql$/.test(n)&&n.slice(0,14)>="20261225124014").sort();
assert.ok(files.length>=12);
let routines=0,privateTables=0;
for(const name of files){
 const sql=await readFile(new URL(name,dir),"utf8");
 assert.match(sql,/\bBEGIN\s*;/i,name+" atomic migration");
 assert.match(sql,/\bCOMMIT\s*;/i,name+" complete transaction");
 // Public functions are projections to scoped private implementations, never
 // anonymous default execution. Explicit search_path required for every new routine.
 const functions=[...sql.matchAll(/\bCREATE\s+(OR\s+REPLACE\s+)?FUNCTION\s+((?:public|app_private)\.\w+)\s*\([\s\S]*?\)\s+RETURNS\b[\s\S]*?\bAS\s+\$\w*\$/gi)];
 assert.equal(functions.length,(sql.match(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public|app_private)\.\w+\s*\(/gi)||[]).length,name+" unparsed function declaration");
 for(const [definition,replaced,routine] of functions){
  routines++;
  assert.match(definition,/SET\s+search_path\s*=\s*pg_catalog\b/i,name+" "+routine);
  if(routine.startsWith("public."))assert.match(definition,/SECURITY\s+INVOKER\b/i,name+" "+routine+" must remain invoker");
  if(!replaced){
   const revoke=sql.match(/REVOKE\s+ALL\s+ON\s+FUNCTION\s+[\s\S]*?;/ig)||[];
   assert.ok(revoke.some(s=>s.includes(routine+"(")&&/FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated\s*,\s*service_role/i.test(s)),name+" explicit execution revocation missing: "+routine);
  }
 }
 for(const match of sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:app_private|territorio_previa)\.\w+)\s*\(/gi)){
  const table=match[1];privateTables++;
  assert.ok(new RegExp("ALTER\\s+TABLE\\s+"+table.replace(".","\\.")+"\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY","i").test(sql),name+" RLS missing "+table);
  assert.ok((sql.match(/REVOKE\s+ALL\s+ON(?:\s+TABLE)?\s+[\s\S]*?;/ig)||[]).some(s=>s.includes(table)&&/FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated\s*,\s*service_role/i.test(s)),name+" private direct privileges not revoked "+table);
 }
 assert.doesNotMatch(sql,/\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b|\bGRANT\s+ALL\b|\bGRANT\s+USAGE\s+ON\s+SCHEMA\s+app_private\s+TO\s+anon\b/i,name+" broad grant or RLS weakening");
 console.log("PASS",name,functions.length+" routine definitions");
}
console.log("MIGRATION_STATIC_PASS",files.length,"files",routines,"routine definitions",privateTables,"new private tables");
