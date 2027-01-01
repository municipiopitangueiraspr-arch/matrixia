const assert=require('node:assert/strict'),{buildSync}=require('esbuild'),fs=require('node:fs');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text,m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;}
const {agendaBucket,groupAgenda,agendaTone}=load('web/AgendaDateGroups.tsx'),{fieldAttention}=load('web/useFieldAttention.ts');
const acs=load('backend/functions/pu-governanca/acs-field.ts'),ace=load('backend/functions/pu-governanca/ace-s12.ts');
assert(acs.ACS_OPS.has('acs_work_summary'));assert(ace.ACE_OPS.has('ace_work_summary'));
const today='2027-01-01';assert.equal(agendaBucket('2026-12-31',today),'overdue');assert.equal(agendaBucket(today,today),'today');assert.equal(agendaBucket('2027-01-02',today),'future');assert.equal(agendaBucket('2027-02-30',today),'unknown');assert.equal(agendaBucket(today,null),'unknown');
assert.equal(agendaTone([{date:'2027-01-02'}],today,r=>r.date),'neutral');assert.equal(agendaTone([{date:today}],today,r=>r.date),'attention');assert.equal(agendaTone([{date:null}],today,r=>r.date),'error');
const rows=[{id:'1',date:'2027-01-02'},{id:'2',date:today},{id:'3',date:'2026-12-31'},{id:'4',date:null}];
assert.deepEqual(groupAgenda(rows,today,r=>r.date).map(g=>[g.kind,g.rows[0].id]),[['overdue','3'],['today','2'],['future','1'],['unknown','4']]);
(async()=>{
 const scope={role:'field',assignment:'a',posting:'p'},requests=[];
 const request=async(op,fields,file,actor)=>{assert.equal(actor,'ficticio');requests.push({op,fields});return op.endsWith('_context')?{scopes:[scope]}:{role:op.startsWith('ace')?'ace':'acs',today,state:'ready',returns:{overdue:1,today:1,future:2},collections:{overdue:0,today:1,future:1},private:'NÃO MOSTRAR'};};
 let card=await fieldAttention('acs','ficticio',request);assert.match(card.summary,/1 em atraso · 1 para hoje · 2 futuras/);assert(!JSON.stringify(card).includes('NÃO MOSTRAR'));assert.equal(card.tone,'attention');assert.deepEqual(requests[1],{op:'acs_work_summary',fields:{assignment:'a',posting:'p'}});
 card=await fieldAttention('ace','ficticio',request);assert.match(card.summary,/1 em atraso · 2 para hoje · 3 futuras/);assert.match(card.summary,/4 retornos · 2 coletas/);
 card=await fieldAttention('acs','ficticio',async op=>op==='acs_context'?{scopes:[scope]}:{role:'acs',today,state:'not_configured'});assert.match(card.summary,/Nenhum lote vinculado/);assert.equal(card.tone,'attention');
 card=await fieldAttention('acs','ficticio',async op=>op==='acs_context'?{scopes:[scope]}:{role:'acs',today,state:'ready',returns:{overdue:0,today:0,future:0}});assert.match(card.summary,/Nenhum retorno pendente/);assert.equal(card.tone,'neutral');
 await assert.rejects(()=>fieldAttention('acs','ficticio',async op=>op==='acs_context'?{scopes:[scope]}:{role:'acs',today,state:'ready',returns:{overdue:null,today:0,future:0}}));
 assert.equal(await fieldAttention('ace','ficticio',async()=>({scopes:[{...scope,role:'entomology'}]})),null);
 console.log('PASS R28: resumo territorial sem registros pessoais, datas civis e grupos sem ocultar registros; contexto múltiplo e configuração pendente distintos de zero.');
})().catch(e=>{console.error(e);process.exitCode=1});
