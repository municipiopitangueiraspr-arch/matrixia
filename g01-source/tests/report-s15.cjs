const assert=require('node:assert/strict'),esbuild=require('esbuild');
function load(path){const source=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl','.css':'empty'}}).outputFiles[0].text;const m={exports:{}};new Function('module','exports','require',source)(m,m.exports,require);return m.exports;}
const {healthReportAction,deskActions,searchActions}=load('web/Desk.tsx');
const {periodGroups,currentGroups,structureGroups,numberText,reportCsv}=load('web/health-report-model.ts');
assert.equal(searchActions([healthReportAction],'relatorios indicadores')[0].id,'report:health');assert(!deskActions(true,true).some(a=>a.id==='report:health'));
const p=Object.fromEntries(periodGroups.flatMap(g=>g.metrics.map(([key])=>[key,2]))),c=Object.fromEntries([...currentGroups,...structureGroups].flatMap(g=>g.metrics.map(([key])=>[key,0])));p.epidemiology_notifications=null;p.arrivals=0;
const report={from:'2026-12-01',to:'2026-12-31',today:'2026-12-31',scope:'municipal',period:p,current:c};
assert.equal(numberText('epidemiology_notifications',null),'0 a 4 (reservado)');assert.equal(numberText('epidemiology_notifications',10),'10 a 14');assert.equal(numberText('epidemiology_notifications',3),'Indisponível');assert.equal(numberText('arrivals',undefined),'Indisponível');assert.equal(numberText('arrivals',0),'0');
const csv=reportCsv(report);assert(csv.includes('"Chegadas registradas";"0"'));assert(csv.includes('0 a 4 (reservado)'));assert(csv.includes('Situação atual'));assert(csv.includes('Estrutura atual'));assert(csv.includes('não é exportação oficial SUS'));
assert.equal(new Set(Object.keys(p)).size,35);assert.equal(new Set(Object.keys(c)).size,17);
console.log('PASS S15: catálogo, definições, diferenciação de zero e ausência, faixa epidemiológica e CSV.');
