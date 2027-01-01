const assert=require('node:assert/strict'),{buildSync}=require('esbuild');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text,m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;}
const {lotStockReview}=load('backend/functions/pu-governanca/pharmacy-stock-review.ts');
const {PHARMACY_READS,PHARMACY_WRITES,pharmacyAllowed}=load('backend/functions/pu-governanca/pharmacy-s06.ts');
const {ubsWorkAttention}=load('web/useUbsWorkAttention.ts');
const op='ubs_pharmacy_stock_summary';assert(PHARMACY_READS.has(op));assert(!PHARMACY_WRITES.has(op));
for(const role of ['pharmacy_manage','pharmacy_dispense','admin','secretary','reception','consultation','vaccination','vaccination_manage'])assert.equal(pharmacyAllowed(op,role),role==='pharmacy_manage');
const row={available:'2',expired:true,reconciliation_required:false};
assert.equal(lotStockReview(row),'expired');assert.equal(lotStockReview({...row,available:'0'}),'none');assert.equal(lotStockReview({...row,expired:false}),'none');
for(const part of [{reconciliation_required:true},{available:'-1'},{available:null},{available:'x'},{reconciliation_required:undefined}])assert.equal(lotStockReview({...row,...part}),'reconciliation');
(async()=>{
 const scope={role:'pharmacy_manage',assignment:'a',posting:'p'},today='2027-01-01',calls=[];
 const get=async fields=>(await ubsWorkAttention('ficticio',['pharmacy_manage'],async(name,b,_,actor)=>{assert.equal(actor,'ficticio');calls.push(name);if(name==='ubs_context')return {scopes:[scope]};assert.equal(name,op);assert.deepEqual(b,{assignment:'a',posting:'p'});return {role:scope.role,today,...fields};}))[0];
 let card=await get({state:'ready',expired_with_balance:1,reconciliation_required:2,hidden:'não mostrar'});assert.equal(card.start,'stock_attention');assert.equal(card.actionLabel,'Conferir estoque');assert.equal(card.tone,'attention');assert.match(card.summary,/1 lote vencido com saldo registrado/);assert.match(card.summary,/2 lotes para conferência/);assert(!JSON.stringify(card).includes('não mostrar'));assert.deepEqual(calls,[ 'ubs_context',op ]);
 card=await get({state:'ready',expired_with_balance:0,reconciliation_required:0});assert.equal(card.tone,'neutral');assert.equal(card.start,undefined);
 card=await get({state:'not_configured'});assert.match(card.summary,/Nenhuma farmácia cadastrada/);assert.equal(card.start,undefined);
 card=await get({state:'choose_location'});assert.match(card.summary,/Selecione a farmácia/);assert.equal(card.start,undefined);
 card=await get({state:'ready',expired_with_balance:null,reconciliation_required:0});assert.match(card.summary,/Não foi possível/);
 console.log('PASS R30: saldo vencido e conciliação são disjuntos, acesso gerencial exclusivo, cartões factuais sem dados pessoais, seleção e falha não viram zero.');
})().catch(e=>{console.error(e);process.exitCode=1});
