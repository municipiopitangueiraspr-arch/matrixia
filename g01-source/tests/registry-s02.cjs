const assert=require('node:assert/strict'),esbuild=require('esbuild');
function load(path){const js=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl'}}).outputFiles[0].text;const m={exports:{}};new Function('module','exports','require',js)(m,m.exports,require);return m.exports;}
const {normalizedDocument,stableJson,validCivilDate}=load('backend/functions/pu-governanca/registry-rules.ts');
assert.equal(normalizedDocument('CPF','529.982.247-25'),'52998224725');
assert.throws(()=>normalizedDocument('CPF','111.111.111-11'));
assert.throws(()=>normalizedDocument('CPF','529.982.247-26'));
assert.equal(normalizedDocument('CNS',null),null);
assert.throws(()=>normalizedDocument('CNS','999'));
assert.equal(stableJson({b:1,a:2}),'{"a":2,"b":1}');
assert(validCivilDate('2024-02-29','2026-12-31'));
assert(!validCivilDate('2025-02-29','2026-12-31'));
assert(!validCivilDate('2027-01-01','2026-12-31'));
const {healthRegistryActions,searchActions,deskActions}=load('web/Desk.tsx');
assert.equal(healthRegistryActions.length,4);
for(const [query,id] of [['cidadão','people'],['domicílio','households'],['família','families'],['profissional','professionals']])assert(searchActions(healthRegistryActions,query).some(a=>a.id==='registry:'+id));
assert(!deskActions(false,false).some(a=>a.id.startsWith('registry:')));
console.log('PASS S02: documentos, datas civis, serialização idempotente e quatro jornadas de cadastro.');
