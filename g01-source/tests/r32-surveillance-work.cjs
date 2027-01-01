const assert=require('node:assert/strict'),{buildSync}=require('esbuild');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text,m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;}
const {ubsWorkAttention}=load('web/useUbsWorkAttention.ts'),{EPI_OPS}=load('backend/functions/pu-governanca/epidemiology-s13.ts'),{VISA_OPS}=load('backend/functions/pu-governanca/sanitary-s14.ts');
assert(EPI_OPS.has('epi_work_summary'));assert(VISA_OPS.has('visa_work_summary'));
const zero={overdue:0,today:0,future:0},today='2027-01-01';
(async()=>{
 const get=async(role,body)=>{const posting=role==='sanitary_inspect'?null:'p';return (await ubsWorkAttention('ficticio',[role],async(name,b,_,actor)=>{assert.equal(actor,'ficticio');if(name==='ubs_context')return {scopes:[{role,assignment:'a',posting}]};assert.equal(name,role==='epi_investigate'?'epi_work_summary':'visa_work_summary');assert.deepEqual(b,{assignment:'a',posting});return {role,today,...body};}))[0]};
 let c=await get('epi_investigate',{to_receive:1,investigating:2,followups:{...zero,today:1},hidden:'não mostrar'});assert.equal(c.destination,'epi:epi_investigate');assert.equal(c.start,'epi_notified');assert.match(c.summary,/1 notificação a receber/);assert.match(c.summary,/2 investigações em andamento/);assert.match(c.summary,/1 acompanhamento para hoje/);assert(!JSON.stringify(c).includes('não mostrar'));
 c=await get('epi_investigate',{to_receive:0,investigating:1,followups:{...zero,overdue:2,future:1}});assert.equal(c.start,'epi_followups');assert.equal(c.tone,'attention');assert.match(c.summary,/2 acompanhamentos em atraso/);
 c=await get('epi_investigate',{to_receive:0,investigating:1,followups:{...zero,future:1}});assert.equal(c.tone,'info');
 c=await get('epi_investigate',{to_receive:0,investigating:0,followups:zero});assert.equal(c.tone,'neutral');
 c=await get('sanitary_inspect',{pending:{...zero,today:2,future:1}});assert.equal(c.destination,'visa:sanitary_inspect');assert.equal(c.start,'visa_agenda');assert.equal(c.tone,'attention');assert.match(c.summary,/2 pendências para hoje/);
 c=await get('sanitary_inspect',{pending:{...zero,future:1}});assert.equal(c.tone,'neutral');assert.match(c.summary,/1 pendência futura/);
 c=await get('sanitary_inspect',{pending:zero});assert.match(c.summary,/Nenhum retorno ou correção/);
 c=await get('sanitary_inspect',{pending:{...zero,today:null}});assert.match(c.summary,/Não foi possível/);
 let calls=0;assert.deepEqual(await ubsWorkAttention('ficticio',['epi_notify','sanitary_registry','secretary','admin'],async()=>{calls++;throw Error('não chamar')}),[]);assert.equal(calls,0);
 console.log('PASS R32: resumos operacionais restritos à investigação e fiscalização, datas/estados separados e fonte indisponível distinta de zero; sem dados pessoais ou classificação.');
})().catch(e=>{console.error(e);process.exitCode=1});
