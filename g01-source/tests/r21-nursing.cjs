const assert=require('node:assert/strict'),esbuild=require('esbuild'),fs=require('node:fs');
function load(path){const source=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl'}}).outputFiles[0].text;const m={exports:{}};new Function('module','exports','require',source)(m,m.exports,require);return m.exports;}
const {ubsActions,searchActions,deskActions}=load('web/Desk.tsx');
const nursing=ubsActions.filter(x=>x.id==='ubs:nursing');assert.equal(nursing.length,1);assert.equal(searchActions(nursing,'consulta de enfermagem')[0].id,'ubs:nursing');assert(!deskActions(true,true).some(x=>x.id==='ubs:nursing'));
const {pharmacyAllowed,PHARMACY_WRITES,PHARMACY_READS}=load('backend/functions/pu-governanca/pharmacy-s06.ts');
for(const op of [...PHARMACY_WRITES,...PHARMACY_READS])assert(!pharmacyAllowed(op,'nursing'));
for(const f of ['backend/g03/pu-jornadas-private.js','backend/g03/pu-jornadas-lookup.js'])assert(fs.readFileSync(f,'utf8').includes('"saude.ubs.enfermagem"'));
console.log('PASS R21: jornada de enfermagem distinta da triagem, descoberta apenas se disponibilizada, sem prescrição ou farmácia.');
