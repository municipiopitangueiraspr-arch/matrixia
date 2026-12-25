import {supabase} from "@/lib/supabase";
import type {MiaAccess,MiaCapabilityInput,MiaIntent,MiaParameters} from "./contracts";
import {loadAdminCapabilities} from "./domains/admin";
import {loadOperationsCapabilities} from "./domains/operations";
import {loadAcsCapabilities} from "./domains/acs";
import {miaCatalogue,isIntentAvailable} from "./catalogue";

export interface MiaAccessSnapshot {
  uid:string;
  access:MiaAccess;
  municipalityKey:string|null;
  incomplete:boolean;
}
export const emptyMiaAccess=(uid:string,online:boolean):MiaAccessSnapshot=>({uid,access:{capabilities:new Set(),online},municipalityKey:null,incomplete:false});
const MAX_CONTEXT_MS=8000;
type GovernanceContext={status?:unknown;user?:{auth_user_id?:unknown};is_administrator?:unknown};
export function contextMatches(context:unknown,uid:string):context is GovernanceContext{
  if(!context||typeof context!=="object"||Array.isArray(context))return false;
  const c=context as GovernanceContext;
  return c.status==="ready"&&c.user?.auth_user_id===uid;
}
async function bounded<T>(work:()=>Promise<T>,timeout=MAX_CONTEXT_MS):Promise<T|null>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([Promise.resolve().then(work).catch(()=>null),new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),timeout)})]);}
  finally{if(timer!==undefined)clearTimeout(timer)}
}
export async function loadMiaAccess(input:MiaCapabilityInput):Promise<MiaAccessSnapshot>{
  if(!input.online||!contextMatches(input.context,input.userId))return emptyMiaAccess(input.userId,input.online);
  const [admin,operations,acs,municipality]=await Promise.all([
    bounded(()=>loadAdminCapabilities(input)),bounded(()=>loadOperationsCapabilities(input)),bounded(()=>loadAcsCapabilities(input)),
    bounded(async()=>{const {data,error}=await supabase.rpc("health_current_municipality_id");if(error)return null;return typeof data==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data)?data:null;})
  ]);
  // These are capabilities issued by the domain adapters, not role guesses.
  const caps=new Set<string>();
  for(const values of [admin,operations,acs])if(Array.isArray(values))for(const v of values)if(typeof v==="string"&&v.length<=150)caps.add(v);
  return {uid:input.userId,access:{capabilities:caps,online:true},municipalityKey:municipality,incomplete:[admin,operations,acs].some(x=>x===null)};
}
// Every launch, resume and legacy-hall entry gets a new server context. Only
// the registered destination is accepted; no client-supplied route/command.
export async function refreshMiaAccess(uid:string,online:boolean):Promise<MiaAccessSnapshot>{
  if(!online)return emptyMiaAccess(uid,false);
  const context=await bounded(async()=>{const {data,error}=await supabase.rpc("municipal_governance_get_my_context");return error?null:data});
  if(!contextMatches(context,uid))return {...emptyMiaAccess(uid,true),incomplete:true};
  return loadMiaAccess({context,userId:uid,online:true});
}
export function canonicalMiaIntent(id:string,access:MiaAccess):MiaIntent|null{
 const item=miaCatalogue.find(x=>x.id===id);
 return item&&isIntentAvailable(item,access)?item:null;
}
export function sanitizeMiaParameters(intent:MiaIntent,params:MiaParameters):MiaParameters {
 const result:MiaParameters={};
 for(const key of intent.parameters??[]){
   const value=params[key];if(typeof value!=="string")continue;
   const cleaned=value.replace(/[\x00-\x1f\x7f]/g,"").trim().slice(0,100);
   if(cleaned)result[key]=cleaned;
 }
 return result;
}
