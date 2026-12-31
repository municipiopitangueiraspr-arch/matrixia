const assert=require('node:assert/strict'),esbuild=require('esbuild');
const js=esbuild.buildSync({entryPoints:['web/Desk.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl'}}).outputFiles[0].text;const m={exports:{}};new Function('module','exports','require',js)(m,m.exports,require);const {acsFieldActions,searchActions,deskActions}=m.exports;
assert.equal(acsFieldActions.length,2);assert.equal(searchActions(acsFieldActions,'visita domiciliar')[0].id,'acs:territory');assert.equal(searchActions(acsFieldActions,'agenda retorno')[0].id,'acs:agenda');assert.equal(deskActions(true,true).filter(x=>x.id.startsWith('acs:')).length,0);
console.log('PASS S03: jornadas do ACS em busca MIA, sem concessão por padrão.');
