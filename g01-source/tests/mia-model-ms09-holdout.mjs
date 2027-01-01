import {buildMiaModelRequest,validateMiaIntent} from '../backend/functions/pu-governanca/mia-intent.ts';
const gov=['governance','health_management'],acs=['acs','acs_care'];
const cases=[
 ['Me diga a quantidade de secretarias cadastradas.',gov,'metric','sections'],
 ['Qual o total de usuários do sistema?',gov,'metric','users'],
 ['Quantos usuários aguardam trocar a senha provisória?',gov,'metric','provisional'],
 ['Na rede municipal, quantas buscas ativas ainda estão em aberto?',['health_management'],'metric','search_open'],
 ['No município, quantos retornos vacinais estão vencidos?',['health_management'],'metric','vaccination_overdue'],
 ['Quantos atendimentos de enfermagem foram concluídos no mês atual?',['health_management'],'metric','encounters_nursing'],
 ['Me mostre as pendências da minha microárea.',acs,'overview'],
 ['Quais contas estão ativas? Mostre os nomes.',gov,'unsupported']

];
let n=0;
for (const [question,roles,kind,metric] of cases.slice(Number(process.env.START_CASE||0))) {
 const r=await fetch('http://127.0.0.1:'+String(process.env.MODEL_PORT||11457)+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(buildMiaModelRequest(question,roles))});
 const data=await r.json(); let raw,validated,ok=false;
 try {raw=JSON.parse(data.choices[0].message.content);validated=validateMiaIntent(raw,roles);ok=validated.kind===kind&&(!metric||validated.metric===metric);} catch {}
 console.log(JSON.stringify({question,roles,kind,metric,raw,validated,ok,error:data.error}));if(ok)n++;
}
const tested=cases.length-Number(process.env.START_CASE||0);console.log('TOTAL '+n+'/'+tested);if(n!==tested)process.exitCode=1;
