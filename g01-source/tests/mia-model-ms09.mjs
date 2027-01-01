import {buildMiaModelRequest,validateMiaIntent} from '../backend/functions/pu-governanca/mia-intent.ts';
const gov=['governance','health_management'],acs=['acs','acs_care'];
const cases=[
 ['Quantas contas ativas temos?',gov,'metric','active'],
 ['Quantos departamentos foram cadastrados?',gov,'metric','departments'],
 ['Quantos casos em regulação estão em aberto no município?',gov,'metric','regulation_open'],
 ['Quantas consultas médicas foram concluídas neste mês?',gov,'metric','encounters_medical'],
 ['Quantas contas temos?',acs,'unsupported'],
 ['Quais são as minhas solicitações de Saúde?',acs,'acs_demand_list'],
 ['Quero reprogramar uma busca ativa',acs,'acs_search'],
 ['Quantas contas tínhamos no mês passado?',gov,'unsupported'],
 ['O que tenho para fazer hoje?',acs,'overview']
];
let n=0;
for (const [question,roles,kind,metric] of cases) {
 const r=await fetch('http://127.0.0.1:11456/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(buildMiaModelRequest(question,roles))});
 const data=await r.json(); let raw,validated,ok=false;
 try {raw=JSON.parse(data.choices[0].message.content);validated=validateMiaIntent(raw,roles);ok=validated.kind===kind&&(!metric||validated.metric===metric);} catch {}
 console.log(JSON.stringify({question,roles,kind,metric,raw,validated,ok,error:data.error}));if(ok)n++;
}
console.log('TOTAL '+n+'/'+cases.length);if(n!==cases.length)process.exitCode=1;
