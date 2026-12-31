const assert=require('node:assert/strict'),esbuild=require('esbuild');
const code=esbuild.buildSync({entryPoints:['web/Desk.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl'}}).outputFiles[0].text;
const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);
const {ubsActions,searchActions,deskActions}=m.exports;
const s04=ubsActions.filter(x=>["ubs:reception","ubs:triage","ubs:consultation","ubs:panel"].includes(x.id));assert.equal(s04.length,4);assert.equal(new Set(s04.map(x=>x.id)).size,4);
for(const [q,id] of [['recepcao','ubs:reception'],['triagem','ubs:triage'],['consultorio','ubs:consultation'],['painel tv','ubs:panel']])assert.equal(searchActions(s04,q)[0].id,id);
assert(!deskActions(true,true).some(x=>x.id.startsWith('ubs:')));
console.log('PASS S04: quatro jornadas distintas, pesquisa e catálogo sem inclusão automática por administração.');
