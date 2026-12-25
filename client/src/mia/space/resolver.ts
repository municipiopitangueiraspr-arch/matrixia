import type {MiaAccess,MiaIntent,MiaInterpretation,MiaParameterKey,MiaParameters} from "./contracts";
import {isIntentAvailable,miaCatalogue} from "./catalogue";

export function normalizeIntentText(value:string):string{
 return value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
const filler=new Set("a o as os um uma uns umas de do da dos das e em na no nas nos para por com ao aos quero gostaria preciso posso poderia vou vamos me seu sua favor fazer ver agora hoje la aqui".split(" "));
const tokens=(text:string)=>normalizeIntentText(text).split(" ").filter(t=>t&&!filler.has(t));
const generic=new Set("cadastrar cadastro registrar registro consultar consulta consulte iniciar abrir atualizar atualizar gerenciar gestão gestao conferir liberar alterar solicitar ver fazer executar criar novo nova revisar meu minha meus minhas".split(" "));
const destructive=/\b(excluir|apagar|deletar|remover|desativar|revogar|aprovar|autorizar|cancelar|pagar|publicar|enviar|transmitir|executar)\b/;
function distance(a:string,b:string):number{
 let last=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const cur=[i];for(let j=1;j<=b.length;j++)cur[j]=Math.min(last[j]+1,cur[j-1]+1,last[j-1]+(a[i-1]===b[j-1]?0:1));last=cur;}
 return last[b.length];
}
function tokenMatch(a:string,b:string):number{
 if(a===b)return 1;
 // Common plural or modest typo, never fuzzy match small identifiers.
 if(a.length>3&&b.length>3&&(a+"s"===b||b+"s"===a))return .95;
 if(a.length>=4&&b.length>=4&&Math.abs(a.length-b.length)<=1&&distance(a,b)===1)return .78;
 if(a.length>=8&&b.length>=8&&Math.abs(a.length-b.length)<=2&&distance(a,b)===2)return .64;
 return 0;
}
type Ranked={intent:MiaIntent;score:number;exact:boolean};
function similarity(q:readonly string[],p:readonly string[]):number{
 if(!q.length||!p.length)return 0;
 const used=new Set<number>();let matches=0;
 for(const t of p){let best=0,index=-1;for(let j=0;j<q.length;j++)if(!used.has(j)){const m=tokenMatch(t,q[j]);if(m>best){best=m;index=j;}}if(index>=0){used.add(index);matches+=best;}}
 // Phrase coverage is essential; query coverage avoids interpreting an
 // incidental keyword as the intent of a complex unrelated sentence.
 return .62*(matches/p.length)+.38*(matches/q.length);
}
function rank(intent:MiaIntent,q:readonly string[],recent?:string):Ranked{
 const phrases=[intent.label,...intent.examples,...intent.synonyms];
 let score=0,exact=false;
 const meaningful=q.filter(t=>!generic.has(t));
 const vocabulary=[...intent.keywords,...phrases].flatMap(tokens);
 if(meaningful.length&&!meaningful.some(t=>vocabulary.some(k=>tokenMatch(t,k)>=.64)))return {intent,score:0,exact:false};
 for(const phrase of phrases){const p=tokens(parameterizedQuery(phrase,extractIntentParameters(phrase)));if(!p.length)continue;
  if(p.join(" ")===q.join(" ")){score=1;exact=true;break;}
  score=Math.max(score,similarity(q,p)*.96);
 }
 if(!exact){
  const ks=[...new Set(intent.keywords.flatMap(tokens))];
  if(ks.length&&q.length){const covered=q.map(t=>Math.max(0,...ks.map(k=>tokenMatch(t,k)))).reduce((a,b)=>a+b,0)/q.length;
   // Keyword-only match may suggest, but never directly open.
   score=Math.max(score,covered*.69);
  }
  if(intent.id===recent&&score>=.42)score=Math.min(.88,score+.035);
 }
 return {intent,score,exact};
}
const clean=(v:string|undefined)=>v?.trim().replace(/[.!?,;]+$/u,"").trim().slice(0,120);
export function extractIntentParameters(query:string):MiaParameters{
 const result:MiaParameters={};
 const pedido=query.match(/\bpedido\s*(?:(?:n[úu]mero|n[º°.]|#)\s*)?([0-9]{1,14}(?:[-/][0-9]{1,8})?)\b/iu);
 const rua=query.match(/\b((?:rua|avenida|travessa|estrada|alameda|pra[çc]a|rodovia)\s+[\p{L}\p{N}][\p{L}\p{N} .'-]{0,110}?)(?=\s*,?\s*(?:n[úu]mero|n[º°.]|#)\s*\d|\s*,\s*\d|[.!?;]|$)/iu);
 const numero=rua&&query.slice((rua.index??0)+rua[0].length).match(/^\s*,?\s*(?:(?:n[úu]mero|n[º°.]|#)\s*)?([0-9]{1,8}[A-Z]?)\b/iu);
 const fornecedor=query.match(/\b(?:pedidos?|compras?|atas?)\s+(?:(?:do|da|de|para)\s+(?:fornecedor(?:a)?\s+)?|fornecedor(?:a)?\s+)([\p{L}][\p{L}\p{N} .&'-]{1,110})(?=[!?;]|$)/iu);
 if(pedido)result.pedido=clean(pedido[1]);
 if(rua)result.logradouro=clean(rua[1]);
 if(numero)result.numero=clean(numero[1]);
 if(fornecedor&&!/^(?:compra|compras|saúde|saude|hoje|ontem|amanhã|amanha|usuário|usuario|fornecedor|prefeitura|município|municipio)$/iu.test(clean(fornecedor[1])??""))result.fornecedor=clean(fornecedor[1]);
 return result;
}
function parameterizedQuery(query:string,parameters:MiaParameters):string{
 let q=normalizeIntentText(query);
 for(const value of Object.values(parameters)){if(!value)continue;const part=normalizeIntentText(value);if(part)q=q.replace(part," ");}
 return q.replace(/\bnumero\b/g," ").replace(/\s+/g," ").trim();
}
function allowedParameters(parameters:MiaParameters,intents:readonly MiaIntent[]):MiaParameters{
 return Object.fromEntries(Object.entries(parameters).filter(([key])=>intents.every(i=>i.parameters?.includes(key as MiaParameterKey)))) as MiaParameters;
}
export function interpretWithCatalogue(query:string,access:MiaAccess,catalogue:readonly MiaIntent[],recentIntentId?:string):MiaInterpretation{
 if(typeof query!=="string"||query.length>500||!query.trim())return {kind:"clarify",message:"O que você precisa fazer agora?"};
 if(/\b(?:cpf|cns)\s*(?::|=)?\s*\d{3}/iu.test(query)||/\b(?:senha|password|token de acesso)\s*[:=]/iu.test(query))return {kind:"clarify",message:"Não informe documentos ou senhas aqui. Diga somente qual atividade precisa iniciar."};
 if(/\bnao\s+(?:quero|preciso|vou|desejo|gostaria|cadastrar|consultar|abrir|registrar)\b/.test(normalizeIntentText(query)))return {kind:"clarify",message:"Tudo bem. Qual atividade você quer iniciar?"};
 const params=extractIntentParameters(query),text=parameterizedQuery(query,params),q=tokens(text);
 if(!q.length||q.length>35)return {kind:"clarify",message:"Pode resumir qual atividade deseja iniciar?"};
 const ranked=catalogue.map(i=>rank(i,q,recentIntentId)).sort((a,b)=>b.score-a.score||a.intent.id.localeCompare(b.intent.id));
 const permitted=ranked.filter(r=>isIntentAvailable(r.intent,access)),best=permitted[0],second=permitted[1];
 // If the best semantic match is inaccessible, don't redirect to a weak
 // unrelated match, reveal its title, or distinguish permission from absence.
 if(!best||best.score<.40||(ranked[0]&&!isIntentAvailable(ranked[0].intent,access)&&ranked[0].score>=.70&&ranked[0].score-best.score>.10))
  return {kind:"clarify",message:"Não encontrei uma atividade disponível para esse pedido. Pode explicar de outra forma?"};
 const safe=best.intent.confirmation==="navigation"&&!destructive.test(normalizeIntentText(query));
 const high=best.exact?(q.length>1?(!second||best.score-second.score>.035):(!second||second.score<.40)):best.score>=.80&&(!second||best.score-second.score>=.13);
 if(high&&safe)return {kind:"direct",intent:best.intent,parameters:allowedParameters(params,[best.intent])};
 const choices=permitted.filter(r=>r.score>=.40&&best.score-r.score<=.20).slice(0,3).map(r=>r.intent);
 if(best.score>=.52&&choices.length&&(choices.length>1||!safe||best.score>=.64))
  return {kind:"options",intents:choices,parameters:allowedParameters(params,choices)};
 return {kind:"clarify",message:"Qual destas atividades você quer iniciar?",intents:choices};
}
export function interpretIntent(query:string,access:MiaAccess,recentIntentId?:string):MiaInterpretation{
 return interpretWithCatalogue(query,access,miaCatalogue,recentIntentId);
}
