import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateMiaIntent} from '../backend/functions/pu-governanca/mia-intent.ts';
import {focusMiaMetric} from '../backend/functions/pu-governanca/mia-desk.ts';
const governance={role:'governance',label:'Governança',context:'Administração geral',state:'ready' as const,facts:{users:25,active:23,pending:0}};
const health={role:'health_management',label:'Rede',context:'Saúde',state:'ready' as const,facts:{open_demands:3,open_episodes:0}};
test('focused selection must match exact available role and supported metric',()=>{
 assert.deepEqual(validateMiaIntent({kind:'metric',roles:['governance'],time_scope:'current',metric:'users'},['governance','health_management']),{kind:'metric',roles:['governance'],time_scope:'current',metric:'users'});
 for(const raw of [{kind:'metric',roles:['governance'],time_scope:'current',metric:'open_demands'},{kind:'metric',roles:['health_management'],time_scope:'current',metric:'open_demands'},{kind:'metric',roles:['governance'],time_scope:'historical',metric:'users'}])assert.equal(validateMiaIntent(raw,['governance']).kind,'unsupported');
});
test('focused answer preserves canonical zero and never shows unrelated counts',()=>{
 assert.deepEqual(focusMiaMetric([governance,health],'governance','pending'),[{...governance,facts:{pending:0}}]);
 assert.deepEqual(focusMiaMetric([governance,health],'health_management','open_demands'),[{...health,facts:{open_demands:3}}]);
});
test('missing metric never becomes zero, unrelated groups excluded',()=>{
 const missing={...health,label:'Vacinação',state:'not_configured' as const,facts:{},unprepared:['vaccination_overdue']};
 assert.deepEqual(focusMiaMetric([health,missing],'health_management','vaccination_overdue'),[missing]);
 assert.equal(focusMiaMetric([health],'health_management','vaccination_overdue')[0].state,'unavailable');
});
test('portuguese model vocabulary maps exact canonical field and retains follow-up ownership',()=>{
 assert.deepEqual(validateMiaIntent({kind:'select',roles:['governance'],time_scope:'current',metric:'contas_ativas'},['governance']),{kind:'metric',roles:['governance'],time_scope:'current',metric:'active'});
 assert.equal(validateMiaIntent({kind:'select',roles:['governance'],time_scope:'current',metric:'departamentos'},['governance']).metric,'departments');
 assert.equal(validateMiaIntent({kind:'select',roles:['governance'],time_scope:'current',metric:'none'},['governance']).kind,'select');
});
