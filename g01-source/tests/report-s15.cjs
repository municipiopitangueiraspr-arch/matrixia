const assert=require('node:assert/strict'),esbuild=require('esbuild');
function load(path){const source=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl','.css':'empty'}}).outputFiles[0].text;const m={exports:{}};new Function('module','exports','require',source)(m,m.exports,require);return m.exports;}
const {healthReportAction,deskActions,searchActions}=load('web/Desk.tsx');
const {periodGroups,currentGroups,structureGroups,numberText,reportCsv,metricPreparation,reportMetricText}=load('web/health-report-model.ts');
assert.equal(searchActions([healthReportAction],'relatorios indicadores')[0].id,'report:health');assert(!deskActions(true,true).some(a=>a.id==='report:health'));
const p=Object.fromEntries(periodGroups.flatMap(g=>g.metrics.map(([key])=>[key,2]))),c=Object.fromEntries([...currentGroups,...structureGroups].flatMap(g=>g.metrics.map(([key])=>[key,0])));p.epidemiology_notifications=null;p.arrivals=0;
const report={from:'2026-12-01',to:'2026-12-31',today:'2026-12-31',scope:'municipal',period:p,current:c};
assert.equal(numberText('epidemiology_notifications',null),'0 a 4 (reservado)');assert.equal(numberText('epidemiology_notifications',10),'10 a 14');assert.equal(numberText('epidemiology_notifications',3),'Indisponível');assert.equal(numberText('arrivals',undefined),'Indisponível');assert.equal(numberText('arrivals',0),'0');
const csv=reportCsv(report);assert(csv.includes('"Chegadas registradas";"0"'));assert(csv.includes('0 a 4 (reservado)'));assert(csv.includes('Situação atual'));assert(csv.includes('Estrutura atual'));assert(csv.includes('não é exportação oficial SUS'));
// Factual zero must be distinct from missing setup, absent source and unknown setup.
assert.equal(reportMetricText('arrivals',0,{unit:true,service:true}),'0');
assert.equal(reportMetricText('arrivals',0,{unit:false,service:false}),'—');
assert.equal(reportMetricText('arrivals',4,{unit:false,service:false}),'4','Historical facts remain visible if current setup changes');
assert.equal(reportMetricText('arrivals',undefined,{unit:true,service:true}),'Indisponível');
assert.equal(metricPreparation('arrivals',{}).status,'unknown');
assert.equal(metricPreparation('encounters_nursing',{}).status,'unknown');assert.equal(metricPreparation('encounters_nursing',{unit:true,nursing_service:false,nursing_room:true}).status,'not-configured');assert.equal(metricPreparation('encounters_nursing',{unit:true,nursing_service:true,nursing_room:true}).status,'configured');
assert.equal(reportMetricText('encounters_specialist',0,{}),'—');
assert.equal(reportMetricText('epidemiology_notifications',null,{unit:false,epi_catalog:false}),'0 a 4 (reservado)');
const prepared={...report,preparation:{unit:false,service:false},territorial_returns:{linked:2,review:1}};
const exportR05=reportCsv(prepared);
assert(exportR05.includes('"Chegadas registradas";"0";"A configurar"'));
assert(exportR05.includes('Sem jornada própria'));assert(exportR05.includes('Retornos ACS: conferir vínculo territorial'));
assert.equal(new Set(Object.keys(p)).size,35);assert.equal(new Set(Object.keys(c)).size,17);
console.log('PASS S15: catálogo, definições, diferenciação de zero e ausência, faixa epidemiológica e CSV.');
