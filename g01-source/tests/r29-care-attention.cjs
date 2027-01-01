const assert=require('node:assert/strict'),{buildSync}=require('esbuild');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text,m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;}
const {careAttention}=load('web/useFieldAttention.ts'),{ACS_CARE_OPS}=load('backend/functions/pu-governanca/acs-care.ts');
assert(ACS_CARE_OPS.has('acs_care_work_summary'));
const today='2027-01-01',scope={assignment:'a',posting:'p'},zero={overdue:0,today:0,future:0,undated:0};
(async()=>{
 const calls=[];
 const stub=async(op,body,file,actor)=>{calls.push({op,body,actor});return op.endsWith('context')?{scopes:[scope]}:{role:'acs_care',today,state:'ready',followups:{...zero,today:1,future:2,undated:1},searches:{...zero,overdue:1},demands:{returned:2,other_pending:3},private:'NÃO EXIBIR'};};
 let cards=await careAttention('ficticio',stub);
 assert.deepEqual(calls.map(x=>x.op),['acs_care_context','acs_care_work_summary']);assert.deepEqual(calls[1].body,scope);assert(calls.every(x=>x.actor==='ficticio'));
 assert.deepEqual(cards.map(c=>c.destination),['acs:care','acs:search','acs:demands']);assert(cards.every(c=>c.tone==='attention'));
 assert.match(cards[0].summary,/1 para hoje · 2 em data futura · 1 sem data programada/);assert.match(cards[1].summary,/1 em atraso/);assert.match(cards[2].summary,/2 devolvidas para rever · 3 outras sem desfecho final/);assert(!JSON.stringify(cards).includes('NÃO EXIBIR'));
 const state=async(payload)=>careAttention('ficticio',async op=>op.endsWith('context')?{scopes:[scope]}:payload);
 const noWork={role:'acs_care',today,state:'ready',followups:zero,searches:zero,demands:{returned:0,other_pending:0}};
 cards=await state(noWork);assert.equal(cards.length,1);assert.equal(cards[0].tone,'neutral');assert.match(cards[0].summary,/Nenhum acompanhamento/);
 cards=await state({...noWork,followups:{...zero,undated:1},demands:{returned:0,other_pending:2}});assert(cards.every(c=>c.tone==='neutral'));
 cards=await state({role:'acs_care',today,state:'not_configured'});assert.match(cards[0].summary,/Nenhum lote vinculado/);assert.equal(cards[0].tone,'attention');
 await assert.rejects(()=>state({...noWork,demands:{returned:null,other_pending:0}}));
 assert.deepEqual(await careAttention('ficticio',async()=>({scopes:[]})),[]);
 let n=0;cards=await careAttention('ficticio',async()=>{n++;return {scopes:[scope,scope]}});assert.equal(n,1);assert.match(cards[0].summary,/Escolha sua microárea/);
 console.log('PASS R29: cartões independentes de cuidado, busca e solicitação; datas/estados distintos, sem dados pessoais, escopo certo e indisponibilidade explícita.');
})().catch(e=>{console.error(e);process.exitCode=1});
