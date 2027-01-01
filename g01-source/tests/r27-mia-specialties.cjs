const assert=require('node:assert/strict'),{buildSync}=require('esbuild');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text,m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;}
const {ubsWorkAttention}=load('web/useUbsWorkAttention.ts');
const {PHARMACY_READS,PHARMACY_WRITES,pharmacyAllowed}=load('backend/functions/pu-governanca/pharmacy-s06.ts');
const {REG_READS,REG_WRITES,regAllowed}=load('backend/functions/pu-governanca/exam-regulation.ts');
const {TRANSPORT_READS,TRANSPORT_WRITES,transportAllowed}=load('backend/functions/pu-governanca/transport-s10.ts');
for(const [op,read,write,allowed,roles] of [['ubs_pharmacy_work_summary',PHARMACY_READS,PHARMACY_WRITES,pharmacyAllowed,['pharmacy_dispense']],['ubs_regulation_work_summary',REG_READS,REG_WRITES,regAllowed,['regulation_ops','regulation_review']],['ubs_transport_work_summary',TRANSPORT_READS,TRANSPORT_WRITES,transportAllowed,['transport_manage','transport_driver']]]){
 assert(read.has(op));assert(!write.has(op));for(const role of ['pharmacy_dispense','pharmacy_manage','regulation_ops','regulation_review','transport_manage','transport_driver','exam_collection','exam_result','reception','consultation','admin','secretary'])assert.equal(allowed(op,role),roles.includes(role),role+' '+op);
}
async function get(role,body,op){return (await ubsWorkAttention('ficticio',[role],async(name,fields,file,actor)=>{assert.equal(actor,'ficticio');if(name==='ubs_context')return {scopes:[{role,assignment:'scope',posting:null}]};assert.equal(name,op);assert.deepEqual(fields,{assignment:'scope',posting:null});return {role,today:'2027-01-01',...body};}))[0];}
(async()=>{
 let c=await get('pharmacy_dispense',{state:'ready',pending:1,partial:2,hidden:'não exibir'},'ubs_pharmacy_work_summary');assert.match(c.summary,/1 receita aguardando entrega/);assert.match(c.summary,/2 receitas parcialmente atendidas/);assert(!JSON.stringify(c).includes('não exibir'));assert.equal(c.actionLabel,'Ver receitas pendentes');
 c=await get('pharmacy_dispense',{state:'not_configured'},'ubs_pharmacy_work_summary');assert.match(c.summary,/Solicite a configuração/);assert(!c.summary.includes('0'));
 c=await get('pharmacy_dispense',{state:'choose_location'},'ubs_pharmacy_work_summary');assert.match(c.summary,/mais de uma farmácia/);
 c=await get('regulation_review',{awaiting_receipt:1,awaiting_review:2},'ubs_regulation_work_summary');assert.match(c.summary,/2 solicitações em análise/);
 c=await get('regulation_ops',{awaiting_receipt:0,awaiting_booking:1,booked_today:2},'ubs_regulation_work_summary');assert.match(c.summary,/1 solicitação autorizada para agendar/);assert.match(c.summary,/2 agendamentos de hoje/);
 c=await get('transport_manage',{planned_today:2,in_progress:1,awaiting_trip:0,awaiting_return:0,requires_review:0},'ubs_transport_work_summary');assert.equal(c.start,'trips');assert.equal(c.actionLabel,'Ver viagens');
 c=await get('transport_manage',{planned_today:2,in_progress:1,awaiting_trip:1,awaiting_return:0,requires_review:0},'ubs_transport_work_summary');assert.equal(c.start,undefined);assert.equal(c.actionLabel,'Ver solicitações');
 c=await get('transport_manage',{planned_today:0,in_progress:0,awaiting_trip:0,awaiting_return:0,requires_review:1},'ubs_transport_work_summary');assert.match(c.summary,/agendamento alterado para revisar/);assert.equal(c.actionLabel,'Ver solicitações');
 c=await get('transport_driver',{planned_today:0,in_progress:0},'ubs_transport_work_summary');assert.equal(c.tone,'neutral');
 c=await get('pharmacy_dispense',{state:'ready',pending:null,partial:0},'ubs_pharmacy_work_summary');assert.match(c.summary,/Não foi possível/);
 console.log('PASS R27: resumos separados por função com fonte factual, configuração e falha distintas de zero, ações de navegação sem conceder competência.');
})().catch(e=>{console.error(e);process.exitCode=1});
