const assert=require('node:assert/strict'),esbuild=require('esbuild');
function load(path){const source=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl'}}).outputFiles[0].text;const m={exports:{}};new Function('module','exports','require',source)(m,m.exports,require);return m.exports;}
const {ubsActions,searchActions,deskActions}=load('web/Desk.tsx');const {multiRole,multiCbo}=load('backend/functions/pu-governanca/multiprofessional-s11.ts');const {CLINICAL_WRITES}=load('backend/functions/pu-governanca/clinical-s05.ts');
assert.equal(ubsActions.filter(x=>x.id!=="ubs:nursing").length,18);
for(const [role,cbo,term] of [['psychology','251510','psicologia'],['physiotherapy','223605','fisioterapia'],['nutrition','223710','nutricao']]){
 assert(multiRole(role));assert.deepEqual(multiCbo(role),[cbo]);assert.equal(searchActions(ubsActions,term)[0].id,'ubs:'+role);assert(!deskActions(true,true).some(x=>x.id==='ubs:'+role));
}
for(const role of ['admin','reception','dental','consultation','panel','constructor'])assert(!multiRole(role));
for(const op of ['ubs_multi_plan_open','ubs_multi_plan_event','ubs_multi_measure','ubs_multi_return'])assert(CLINICAL_WRITES.has(op));
console.log('PASS S11: jornadas, escopo profissional e contratos explícitos.');
