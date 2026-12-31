const assert=require('node:assert/strict'),esbuild=require('esbuild');
const js=esbuild.buildSync({entryPoints:['web/HealthSetupWorkspace.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.css':'empty','.webp':'dataurl'},define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text;
const m={exports:{}};new Function('module','exports','require',js)(m,m.exports,require);
const counts={departments:0,units:0,configured_units:0,units_with_cnes:0,teams:0,teams_with_ine:0,rooms:0,triage_rooms:0,consultation_rooms:0,vaccination_rooms:0,map_published:false,lots_shared:false,buildings_shared:false,lots:null,buildings:null,microareas:0,assigned_lots:null,services:0,consultation_services:0,vaccination_services:0,procedures:0,exams:0,immunobiologicals:0,conditions:0,pharmacy_products:0,pharmacies:0,professionals:0,journey_offers:0,assignment_records:0};
const data={admin:false,counts,scope:'institutional_setup',notice:''};
const empty=m.exports.setupStages(data);assert.equal(empty.length,7);assert.equal(empty.filter(x=>x.done).length,0);assert.equal(empty[0].actions.length,0);assert.equal(empty[3].actions.length,0);assert(empty[3].facts.includes('Nenhuma versão publicada'));
const admin=m.exports.setupStages({...data,admin:true});assert.equal(admin[0].actions[0].id,'org');assert.equal(admin[3].actions[0].id,'map');
const ready=m.exports.setupStages({...data,counts:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,typeof v==='boolean'?true:1]))});assert(ready.every(x=>x.done));assert.equal(ready[3].actions[0].id,'shared-map');assert(ready[6].help.includes('não comprova'));
console.log('PASS R02: guia de preparo usa fatos, progresso básico, estados vazios e ações de gestão por competência.');
