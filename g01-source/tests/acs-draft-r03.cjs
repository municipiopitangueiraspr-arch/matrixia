const assert=require('node:assert/strict'),esbuild=require('esbuild'),{JSDOM}=require('jsdom');
(async()=>{
const js=await esbuild.build({stdin:{contents:`
 export {AcsWorkspace} from './web/AcsWorkspace';
 export {AcsCareWorkspace} from './web/AcsCareWorkspace';
 export {AcsRegistryWorkspace} from './web/AcsRegistryWorkspace';
 export {VaccinationCatalogWorkspace} from './web/VaccinationCatalogWorkspace';
 export {PharmacyWorkspace} from './web/PharmacyWorkspace';
 export {AceWorkspace} from './web/AceWorkspace';
 export {SanitaryWorkspace} from './web/SanitaryWorkspace';
`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react-dom','react/jsx-runtime'],loader:{'.css':'empty','.webp':'dataurl'},plugins:[{name:'synthetic-api',setup(b){b.onResolve({filter:/^\.\/api$/},()=>({path:'mock',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export function api(...args){return globalThis.syntheticApi(...args)}'}))}}]});
const m={exports:{}};new Function('module','exports','require',js.outputFiles[0].text)(m,m.exports,require);
const dom=new JSDOM('<div id="root"></div>',{url:'https://matrixia.test/',pretendToBeVisual:true});
Object.assign(global,{window:dom.window,document:dom.window.document,sessionStorage:dom.window.sessionStorage,localStorage:dom.window.localStorage,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true});
window.matchMedia=()=>({matches:false});window.confirm=()=>false;
let hidden=false,revoked=false,delayed=false,release,callCount=0,role='vaccination_manage',temporarilyUnavailable=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
const React=require('react'),{createRoot}=require('react-dom/client');const root=createRoot(document.getElementById('root')),act=React.act;
const sc={assignment:'synthetic-a',posting:'synthetic-p',area_name:'Área sintética',team_name:'Equipe sintética',unit_name:'UBS sintética'};
const today='2026-12-31',ret={id:'synthetic-r',lot_id:'synthetic-l',purpose:'CADASTRO',due_date:today,revision:'1',source_reference:'lot:1',registry_code:'synth'};
let rev={id:'review-1',state:'PENDENTE',requested_by:'ACS sintético',full_name:'Pessoa sintética',created_at:today};
const territory={map_version:'map-1',today,lots:[],features:[]};
global.syntheticApi=async (op)=>{
 ++callCount;if(temporarilyUnavailable&&/context/.test(op))throw Error('Rede indisponível sintética');if(delayed&&/context|manage_reviews/.test(op)){await new Promise(r=>release=r);delayed=false;}
 if(op==='acs_reg_manage_reviews'){if(revoked)throw Object.assign(Error('Acesso recusado'),{status:403});return [rev]}
 if(op==='ace_context'||op==='visa_context')return {scopes:revoked?[]:[{...sc,role}],manager:false};
 if(op==='ace_territory')return territory;
 if(op==='ace_agenda')return {today,returns:[{...ret,due_on:today}],collections:[]};
 if(op==='ace_lot_detail')return {lot:{id:ret.lot_id,source_reference:ret.source_reference,registry_code:ret.registry_code},buildings:[],inspections:[],sites:[]};
 if(op==='visa_list')return {today,rows:[],agenda:[]};
 if(op==='ubs_context')return {scopes:revoked?[]:[{...sc,role,department_name:'Departamento sintético'}]};
 if(op==='ubs_vaccine_catalog')return {immunobiologicals:[],stocks:[],catalog:[]};
 if(op==='ubs_pharmacy_stock')return {locations:[],warehouses:[],warehouse:null,lots:[],products:[],receipts:[],catalog:[]};
 if(op.endsWith('_context'))return {scopes:revoked?[]:[sc]};
 if(op==='acs_territory')return territory;if(op==='acs_agenda')return {today,returns:[ret]};
 if(op==='acs_care_list')return {today,followups:[],searches:[]};if(op==='acs_care_services')return [];if(op==='acs_care_demands')return {rows:[],more:false};
 throw Error('Unexpected: '+op)
};
const el=(selector)=>document.querySelector(selector),button=(name)=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===name);
async function click(x){assert(x,'button missing');await act(async()=>x.click())}
const set=(x,value)=>{const proto=x.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(x,value);x.dispatchEvent(new window.Event('input',{bubbles:true}));x.dispatchEvent(new window.Event('change',{bubbles:true}));};
async function show(v){await act(async()=>{hidden=v;document.dispatchEvent(new Event('visibilitychange'))})}
async function test(Component,props,buttonName,fieldName,marker,prep){
 revoked=false;role=props.role??'vaccination_manage';await act(async()=>root.render(React.createElement(Component,{actor:'actor-a',back:()=>{},...props})));
 if(prep)await prep();await click(button(buttonName));let field=el('[aria-label="'+fieldName+'"]')||el('dialog input[placeholder="Explique brevemente a alteração"]');assert(field,'field '+fieldName);
 await act(async()=>set(field,marker));assert.equal(field.value,marker);let check=el('dialog input[type=checkbox]');await click(check);assert(check.checked);
 await click(el('dialog button[aria-label="Fechar painel"]'));assert(el('dialog'),'cancel decline preserves editor');
 await show(true);assert(!el('dialog'));assert(document.body.textContent.includes('Atividade protegida'));assert(!document.body.textContent.includes(marker));
 delayed=true;await show(false);assert(!el('dialog'),'await revalidation before opening');assert(release);await act(async()=>release());assert(el('dialog'),'fresh authorization opens editor');
 field=el('[aria-label="'+fieldName+'"]')||el('dialog input[placeholder="Explique brevemente a alteração"]');assert.equal(field.value,marker,'draft restored');assert.equal(el('dialog input[type=checkbox]').checked,false,'reconfirmation required');assert(!Object.values({...sessionStorage,...localStorage}).join(' ').includes(marker));
 await show(true);revoked=true;await show(false);assert(!el('dialog'));assert(document.body.textContent.includes('rascunho foi descartado'));assert(!document.body.textContent.includes(marker));
 await act(async()=>root.render(null));
 console.log('PASS actual '+buttonName+': gate, fresh authorization, draft restored, confirmation reset, revoke clears, no storage, explicit abandon confirmation');
}
await test(m.exports.AcsWorkspace,{start:'agenda'},'Reprogramar','Motivo','rascunho-visita');
await test(m.exports.AcsCareWorkspace,{},'Novo acompanhamento','O que a pessoa relatou ou você observou?','rascunho-acompanhamento');
await test(m.exports.AcsRegistryWorkspace,{manager:true},'Tratar revisão','Orientação ao ACS','rascunho-cadastro');
await test(m.exports.VaccinationCatalogWorkspace,{},'Cadastrar imunobiológico','Identificação do imunobiológico','rascunho-vacina');
await test(m.exports.PharmacyWorkspace,{role:'pharmacy_manage'},'Cadastrar farmácia','Nome da farmácia','rascunho-farmacia');
await test(m.exports.AceWorkspace,{role:'field'},'Reprogramar','Motivo da alteração','rascunho-endemias',async()=>{await click([...document.querySelectorAll('button')].find(x=>x.textContent.includes('Pendências')))});
await test(m.exports.SanitaryWorkspace,{role:'sanitary_registry'},'Novo estabelecimento','Nome do estabelecimento','rascunho-sanitaria');
revoked=false;
await act(async()=>root.render(React.createElement(m.exports.AcsCareWorkspace,{actor:'actor-network',back:()=>{}})));
await click(button('Novo acompanhamento'));
await act(async()=>set(el('textarea[aria-label="O que a pessoa relatou ou você observou?"]'),'rascunho-rede'));
await show(true);temporarilyUnavailable=true;await show(false);assert(!el('dialog'));assert(button('Tentar novamente'));
temporarilyUnavailable=false;await click(button('Tentar novamente'));assert.equal(el('textarea[aria-label="O que a pessoa relatou ou você observou?"]').value,'rascunho-rede');
await show(true);temporarilyUnavailable=true;await show(false);temporarilyUnavailable=false;await click(button('Descartar rascunho'));assert(!el('dialog'));await click(button('Novo acompanhamento'));assert.equal(el('textarea[aria-label="O que a pessoa relatou ou você observou?"]').value,'');
console.log('PASS falha transitória bloqueia visualização, retentativa valida rascunho, descarte não o reabre');
await act(async()=>root.render(null));
await act(async()=>root.render(React.createElement(m.exports.AcsCareWorkspace,{actor:'actor-a',back:()=>{}})));
await click(button('Novo acompanhamento'));
await act(async()=>set(el('textarea[aria-label="O que a pessoa relatou ou você observou?"]'),'cannot-cross-actor'));
await show(true);
await act(async()=>root.render(React.createElement(m.exports.AcsCareWorkspace,{actor:'actor-b',back:()=>{}})));
await show(false);
assert(!el('dialog'));assert(!document.body.textContent.includes('cannot-cross-actor'));
await click(button('Novo acompanhamento'));assert.equal(el('textarea[aria-label="O que a pessoa relatou ou você observou?"]').value,'');
await act(async()=>root.render(null));
await act(async()=>root.render(React.createElement(m.exports.AcsCareWorkspace,{actor:'actor-b',back:()=>{}})));
await click(button('Novo acompanhamento'));assert.equal(el('textarea[aria-label="O que a pessoa relatou ou você observou?"]').value,'');
console.log('PASS troca de ator/desmontagem não transfere rascunho');
assert(callCount>=12);await act(async()=>root.unmount());dom.window.close();
})().catch(e=>{console.error(e);process.exitCode=1})
