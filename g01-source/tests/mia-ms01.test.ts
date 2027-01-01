import {test} from 'node:test';
import assert from 'node:assert/strict';
import {miaDeskSnapshot} from '../backend/functions/pu-governanca/mia-desk.ts';
const acs={assignment:'assignment',posting:'posting',area_name:'Microárea 1',unit_name:'UBS'};
const dates={overdue:2,today:3,future:4};
test('ACS uses canonical read, strips identifiers and unexpected fields',async()=>{
 const ops:string[]=[];
 const r=await miaDeskSnapshot(async(op,b)=>{
  ops.push(op);
  if(op==='acs_context')return {scopes:[acs]};
  if(op==='acs_work_summary'){assert.deepEqual(b,{assignment:'assignment',posting:'posting'});return {role:'acs',state:'ready',today:'2027-01-01',returns:dates,private:'not returned'};}
  if(op.endsWith('_context'))return {scopes:[]};
  throw Error('unexpected');
 },false);
 assert.deepEqual(r.sections,[{role:'acs',label:'Retornos do ACS',context:'Microárea 1 · UBS',state:'ready',day:'2027-01-01',facts:{returns:dates}}]);
 assert(!JSON.stringify(r).includes('assignment'));
 assert(!ops.includes('directory'));
});
test('administration is separate and has aggregate counts only',async()=>{
 const r=await miaDeskSnapshot(async(op)=>{
  if(op==='directory')return {users:[{name:'Do not expose',active:true,provisional:true},{active:false}],pending:[{},{}],sections:[{}],departments:[{},{}],units:[{}]};
  return {scopes:[]};
 },true);
 assert.deepEqual(r.sections[0].facts,{users:2,active:1,provisional:1,pending:2,sections:1,departments:2,units:1});
 assert(!JSON.stringify(r).includes('Do not expose'));
});
test('missing scope, malformed counts, and missing configuration are not treated as zero',async()=>{
 const r=await miaDeskSnapshot(async(op)=>{
  if(op==='acs_context')return {scopes:[acs]};
  if(op==='acs_work_summary')return {role:'acs',state:'ready',today:'2027-01-01',returns:{overdue:-1,today:0,future:0}};
  if(op==='acs_care_context')return {scopes:[acs]};
  if(op==='acs_care_work_summary')return {role:'acs_care',state:'not_configured',today:'2027-01-01'};
  if(op==='ubs_context')throw Error('unavailable');
  return {scopes:[]};
 },false);
 assert.deepEqual(r.sections.map(x=>x.state),['unavailable','not_configured']);
 assert.deepEqual(r.unavailable,['ubs']);
 assert(r.sections.every(x=>Object.keys(x.facts).length===0));
});
test('different canonical scopes do not combine or substitute identifiers',async()=>{
 const r=await miaDeskSnapshot(async(op,b)=>{
  if(op==='ubs_context')return {scopes:[{assignment:'a',posting:'p',role:'reception',unit_name:'A'},{assignment:'b',posting:'q',role:'reception',unit_name:'B'},{assignment:'c',posting:'r',role:'panel'}]};
  if(op==='ubs_work_summary')return {role:'reception',today:'2027-01-01',new_requests:b?.assignment==='a'?6:1,awaiting_arrival:1};
  return {scopes:[]};
 },false);
 assert.deepEqual(r.sections.map(x=>[x.context,x.facts.new_requests]),[['A',6],['B',1]]);
});
import {validateMiaIntent} from '../backend/functions/pu-governanca/mia-intent.ts';
test('model can select only current role; cannot request other roles or mutation',()=>{
 assert.deepEqual(validateMiaIntent({kind:'select',roles:['acs']},['acs']),{kind:'select',roles:['acs']});
 assert.deepEqual(validateMiaIntent({kind:'select',roles:['governance']},['acs']),{kind:'unsupported',roles:[]});
 for(const bad of [{kind:'execute',roles:['acs']},{kind:'select',roles:['unknown']},{kind:'select',roles:[]}])assert.throws(()=>validateMiaIntent(bad,['acs']));
});
import {buildMiaModelRequest} from '../backend/functions/pu-governanca/mia-intent.ts';
test('follow-up supplies only previous validated intent and still-authorized roles',()=>{
 const r=buildMiaModelRequest('E os retornos?',['acs'],{kind:'select',roles:['acs'],raw:'never included'});
 assert(r.messages[0].content.includes('Contexto anterior validado: select'));
 assert(!JSON.stringify(r).includes('never included'));
 const revoked=buildMiaModelRequest('E os retornos?',['acs'],{kind:'select',roles:['governance']});
 assert(!revoked.messages[0].content.includes('Contexto anterior validado'));
});
