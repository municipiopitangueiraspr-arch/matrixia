const assert=require('node:assert/strict'),{buildSync}=require('esbuild');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.css':'empty','.webp':'dataurl'},define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text,m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;}
const {ubsWorkAttention}=load('web/useUbsWorkAttention.ts'),{REG_READS,REG_WRITES,regAllowed}=load('backend/functions/pu-governanca/exam-regulation.ts');
const op='ubs_exam_lab_work_summary';assert(REG_READS.has(op));assert(!REG_WRITES.has(op));
for(const r of ['exam_collection','exam_result','regulation_review','regulation_ops','pharmacy_manage','reception','consultation','admin'])assert.equal(regAllowed(op,r),r==='exam_collection'||r==='exam_result');
const zero={through_today:0,future:0,undated:0},today='2027-01-01';
const {labTimingTone}=load('web/RegulationWorkspace.tsx');assert.equal(labTimingTone(today,today),'attention');assert.equal(labTimingTone('2027-01-02',today),'neutral');assert.equal(labTimingTone(null,today),'attention');
(async()=>{
 const get=async(role,body)=>(await ubsWorkAttention('ficticio',[role],async(name,b,_,actor)=>{assert.equal(actor,'ficticio');if(name==='ubs_context')return {scopes:[{role,assignment:'a',posting:'p'}]};assert.equal(name,op);assert.deepEqual(b,{assignment:'a',posting:'p'});return {role,today,samples:zero,association_review:0,...body};}))[0];
 let c=await get('exam_collection',{samples:{...zero,through_today:1,future:2},hidden:'não mostrar'});
 assert.equal(c.start,'exam_first_sample');assert.match(c.summary,/1 agendado até hoje sem primeira coleta/);assert.match(c.summary,/2 futuros sem primeira coleta/);assert.equal(c.tone,'attention');assert(!JSON.stringify(c).includes('não mostrar'));
 c=await get('exam_collection',{samples:{...zero,future:1}});assert.equal(c.tone,'neutral');
 c=await get('exam_result',{results:{...zero,through_today:1},samples:{...zero,future:1}});assert.equal(c.start,'exam_first_result');assert.match(c.summary,/1 agendado até hoje sem resultado registrado/);assert.match(c.summary,/1 futuro sem primeira coleta/);
 c=await get('exam_result',{results:zero,samples:zero,association_review:1});assert.equal(c.start,'exam_association_review');assert.match(c.summary,/pedido exige conferência de vínculo/);
 c=await get('exam_result',{results:zero,samples:zero});assert.equal(c.tone,'neutral');assert.equal(c.start,undefined);
 c=await get('exam_result',{results:{...zero,future:1}});assert.equal(c.tone,'neutral');
 c=await get('exam_collection',{samples:{...zero,undated:1}});assert.equal(c.tone,'attention');assert.match(c.summary,/sem data de agendamento/);
 c=await get('exam_result',{results:{...zero,through_today:null}});assert.match(c.summary,/Não foi possível/);
 console.log('PASS R31: primeira coleta e resultado documental separados, futuro não vira urgência, associação ambígua exige conferência, sem dados pessoais ou permissões novas.');
})().catch(e=>{console.error(e);process.exitCode=1});
