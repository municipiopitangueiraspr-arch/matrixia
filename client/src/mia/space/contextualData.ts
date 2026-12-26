import {supabase} from "@/lib/supabase";
import type {MiaAccess,MiaActivityReference,MiaIntent,MiaPendingItem} from "./contracts";
import {isIntentAvailable} from "./catalogue";

export type ContextStatus="loading"|"ready"|"unavailable"|"offline"|"unsupported";
export type ContextCollection<T>={status:ContextStatus;rows:T[];incomplete?:boolean};
export interface MiaNotice {id:string;title:string;body:string;image_path:string;image_alt:string;sort_order:number;valid_from:string;valid_until:string|null}
export type MiaNotices=ContextCollection<MiaNotice>;
export type MiaPending=ContextCollection<MiaPendingItem>;
const HISTORY_PREFIX="matrixia:mia:references:v1:";
const MAX_HISTORY=12;
const clean=(s:string)=>s.trim().length>0;
export function scopeHistoryKey(userId:string,municipalityKey:string|null|undefined):string|null{
 return clean(userId)&&typeof municipalityKey==="string"&&clean(municipalityKey)?HISTORY_PREFIX+encodeURIComponent(userId)+":"+encodeURIComponent(municipalityKey):null;
}
type StoredReference={intentId:string;visitedAt:number};
export function filterHistory(rows:unknown,intents:readonly MiaIntent[],access:MiaAccess):MiaActivityReference[]{
 if(!Array.isArray(rows))return [];
 const found=new Set<string>(),result:MiaActivityReference[]=[];
 const authorized=new Map(intents.filter(i=>isIntentAvailable(i,access)).map(i=>[i.id,i]));
 for(const raw of rows){
  if(!raw||typeof raw!=="object")continue;
  const item=raw as Partial<StoredReference>,intent=typeof item.intentId==="string"?authorized.get(item.intentId):undefined;
  if(!intent||found.has(intent.id)||typeof item.visitedAt!=="number"||!Number.isFinite(item.visitedAt)||item.visitedAt<=0||item.visitedAt>Date.now())continue;
  found.add(intent.id);result.push({intentId:intent.id,label:intent.label,visitedAt:item.visitedAt});if(result.length===MAX_HISTORY)break;
 }
 return result;
}
export function readHistory(key:string|null):unknown{
 if(!key)return [];
 try{return JSON.parse(sessionStorage.getItem(key)??"[]")}catch{return []}
}
export function writeHistory(key:string|null,rows:readonly MiaActivityReference[]){
 if(!key)return;
 try{sessionStorage.setItem(key,JSON.stringify(rows.slice(0,MAX_HISTORY).map(({intentId,visitedAt})=>({intentId,visitedAt}))))}catch{/* private mode or quota: session history remains unavailable */}
}
export function clearMiaActivityHistory(keep?:string|null){
 try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(HISTORY_PREFIX)&&k!==keep)sessionStorage.removeItem(k)}}catch{/* no storage */}
}
function safeNotice(value:unknown):MiaNotice|null{
 if(!value||typeof value!=="object")return null;
 const n=value as Partial<MiaNotice>;
 if(typeof n.id!=="string"||typeof n.title!=="string"||typeof n.body!=="string"||typeof n.image_path!=="string"||typeof n.image_alt!=="string"||typeof n.sort_order!=="number"||!Number.isFinite(n.sort_order)||typeof n.valid_from!=="string"||!Number.isFinite(Date.parse(n.valid_from)))return null;
 if(n.valid_until!=null&&(typeof n.valid_until!=="string"||!Number.isFinite(Date.parse(n.valid_until))))return null;
 // No URL or object key outside the exact institutional bucket path contract.
 if(!/^notices\/[A-Za-z0-9][A-Za-z0-9_./-]*\.(png|jpe?g|webp)$/i.test(n.image_path)||n.image_path.split("/").some(p=>p===".."||p==="."))return null;
 return {id:n.id,title:n.title,body:n.body,image_path:n.image_path,image_alt:n.image_alt,sort_order:n.sort_order,valid_from:n.valid_from,valid_until:n.valid_until??null};
}
export function normalizeNotices(data:unknown):MiaNotice[]{
 const raw=Array.isArray(data)?data:data?[data]:[];
 if(raw.some(x=>!safeNotice(x)))throw Error("Resposta de comunicados indisponível");
 const seen=new Set<string>();
 return raw.flatMap(x=>{const n=safeNotice(x);if(!n||seen.has(n.id))return [];seen.add(n.id);return [n]})
  .sort((a,b)=>a.sort_order-b.sort_order);
}
export async function rpcBounded(name:string,args:Record<string,unknown>|undefined,signal:AbortSignal):Promise<unknown>{
 if(signal.aborted)throw Error("Consulta cancelada");
 const req=args?supabase.rpc(name,args):supabase.rpc(name);
 const result=await(typeof req.abortSignal==="function"?req.abortSignal(signal):req);
 if(signal.aborted||result.error)throw Error("Consulta indisponível");
 return result.data;
}
export function noticeImageUrl(path:string):string|null{
 try{return supabase.storage.from("municipal-informativos").getPublicUrl(path).data.publicUrl??null}catch{return null}
}
// Aggregate RPC is the only ACS source; no names, addresses, identifiers or
// clinical payload are requested. Navigation requires its own available intent.
export function pendingFromReport(report:unknown,intents:readonly MiaIntent[],access:MiaAccess):MiaPendingItem[]{
 if(!report||typeof report!=="object")throw Error("Resposta de relatório indisponível");
 const r=report as Record<string,unknown>;
 if(r.scope!=="ACS")throw Error("Escopo de relatório não confirmado");
 const available=intents.filter(i=>isIntentAvailable(i,access));
 const find=(cap:string,screen?:string)=>available.find(i=>i.requiredCapabilities.includes(cap)&&(!screen||i.destination.screen===screen));
 const reportIntent=find("acs.relatorio.consultar");
 const choices=[
  {key:"agenda_overdue",label:"Visitas e retornos em atraso",action:find("acs.visita.consultar","missions")??find("acs.visita.consultar","agenda")??reportIntent},
  {key:"returns_open",label:"Retornos abertos",action:find("acs.visita.consultar","missions")??find("acs.visita.consultar","agenda")??reportIntent},
  {key:"search_open",label:"Buscas ativas em aberto",action:find("acs.busca.consultar")??reportIntent},
  {key:"demands_open",label:"Solicitações em andamento",action:find("acs.demanda.consultar")??reportIntent}
 ];
 return choices.flatMap(({key,label,action})=>{
  const value=r[key];if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw Error("Contagem de relatório indisponível");
  return value>0&&action?[{id:key,label,detail:value.toLocaleString("pt-BR")+" na microárea autorizada (posição atual)",intentId:action.id}]:[];
 });
}
export function canQueryPending(intents:readonly MiaIntent[],access:MiaAccess){
 return access.online&&intents.some(i=>isIntentAvailable(i,access)&&i.requiredCapabilities.includes("acs.relatorio.consultar")&&i.destination.kind==="acs");
}
export function pendingDate(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}

// The existing Mesa de Compras summary is MUNICIPAL, never personal. Make
// the scope explicit and only link a currently authorized destination.
export function canQueryProcurementPending(intents:readonly MiaIntent[],access:MiaAccess){
 return access.online&&intents.some(i=>i.id==="compras.mesa"&&isIntentAvailable(i,access));
}
export function pendingFromProcurement(report:unknown,intents:readonly MiaIntent[],access:MiaAccess):MiaPendingItem[]{
 if(!report||typeof report!=="object")throw Error("Resumo indisponível");
 const r=report as Record<string,unknown>,available=intents.filter(i=>isIntentAvailable(i,access));
 const find=(id:string)=>available.find(i=>i.id===id);
 const rows=[
  {key:"drafts",label:"Rascunhos de compras",intent:find("compras.solicitacoes")??find("compras.mesa")},
  {key:"returned",label:"Pedidos devolvidos para ajuste",intent:find("compras.solicitacoes")??find("compras.mesa")},
  {key:"blocking_issues",label:"Ocorrências bloqueantes em compras",intent:find("compras.pendencias")},
  {key:"late_deliveries",label:"Entregas em atraso",intent:find("recebimento.mesa")??find("compras.pedidos")},
 ];
 return rows.flatMap(({key,label,intent})=>{
   if(!intent)return [];
   const count=r[key];if(typeof count!=="number"||!Number.isSafeInteger(count)||count<0)throw Error("Resumo inconsistente");
   return count>0?[{id:"compras."+key,label,detail:count.toLocaleString("pt-BR")+" no resumo municipal de Compras · não é atribuição individual",intentId:intent.id}]:[];
 });
}

// F4.1 — pendências do próprio criador (contagens agregadas, sem serviço,
// pessoa ou motivo no painel; o detalhe é aberto após revalidar a permissão).
export function canQueryDemandPending(intents:readonly MiaIntent[],access:MiaAccess){
 return access.online&&intents.some(i=>i.id==="acs.demanda.consultar"&&isIntentAvailable(i,access));
}
export function pendingFromDemands(counts:unknown,intents:readonly MiaIntent[],access:MiaAccess):MiaPendingItem[]{
 if(!counts||typeof counts!=="object")throw Error("Pendências indisponíveis");
 const c=counts as Record<string,unknown>,available=intents.filter(i=>isIntentAvailable(i,access));
 const intent=available.find(i=>i.id==="acs.demanda.consultar");
 if(!intent)return [];
 const read=(key:string)=>{const v=c[key];if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw Error("Contagem de pendências inconsistente");return v};
 const rows=[
  {key:"awaiting_action",label:"Solicitações devolvidas aguardando sua correção",detail:"aguardando sua ação em Minhas Solicitações"},
  {key:"unread",label:"Avisos não lidos de suas solicitações",detail:"não lidos em Minhas Solicitações"},
  {key:"active",label:"Solicitações de Saúde em andamento",detail:"ativas em Minhas Solicitações"},
 ];
 return rows.flatMap(({key,label,detail})=>{const n=read(key);return n>0?[{id:"demandas."+key,label,detail:n.toLocaleString("pt-BR")+" "+detail,intentId:intent.id}]:[]});
}
