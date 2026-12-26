import {supabase} from "@/lib/supabase";
import {GovError,govError,missingRpc,verifyIdentity,loadEffective} from "./service";
export type ScopeKey={scope_type:string;scope_key:string};
export type ScopeOption=ScopeKey&{label:string};
export type CurrentScope=ScopeOption&{supported:boolean};
export type ScopeContextData={assignment_id:string;assignment_signature:Record<string,unknown>;scopes:CurrentScope[];options:ScopeOption[];acs_diagnosis:null|{reason:string;task_ids:string[];establishment?:string;team?:string;microarea?:string;microarea_code?:string}};
const code=(item:ScopeKey)=>JSON.stringify([item.scope_type,item.scope_key]);
export const sameScope=(a:ScopeKey,b:ScopeKey)=>code(a)===code(b);
export const canonicalScopes=(rows:ScopeKey[]):ScopeKey[]=>rows.map(x=>({scope_type:x.scope_type,scope_key:x.scope_key})).sort((a,b)=>a.scope_type<b.scope_type?-1:a.scope_type>b.scope_type?1:a.scope_key<b.scope_key?-1:a.scope_key>b.scope_key?1:0);
const json=(x:unknown):string=>Array.isArray(x)?JSON.stringify(x.map(json)):x&&typeof x==="object"?JSON.stringify(Object.keys(x as Record<string,unknown>).sort().map(k=>[k,json((x as Record<string,unknown>)[k])])):JSON.stringify(x);
export const sameScopeSet=(a:ScopeKey[],b:ScopeKey[])=>json(canonicalScopes(a))===json(canonicalScopes(b));
export function validateScopes(context:ScopeContextData,desired:ScopeKey[],why:string){
 if(why.trim().length<3||why.trim().length>400||desired.length>200||desired.length!==new Set(desired.map(code)).size)throw new GovError("invalid","Confira a justificativa e não repita áreas.");
 if(context.scopes.some(s=>!s.supported&&!desired.some(d=>sameScope(d,s))))throw new GovError("denied","Áreas históricas sem catálogo identificado exigem revisão especializada.");
 if(desired.some(d=>!context.scopes.some(s=>sameScope(s,d))&&!context.options.some(s=>sameScope(s,d))))throw new GovError("denied","A área está fora deste vínculo ou não está disponível.");
}
export function scopeReviewKey(context:ScopeContextData,desired:ScopeKey[],why:string){
 return json([context.assignment_id,context.assignment_signature,canonicalScopes(context.scopes),canonicalScopes(desired),why.trim()]);
}
function validateContext(raw:unknown,id:string):ScopeContextData{
 const c=raw as ScopeContextData;
 const validOption=(s:ScopeOption)=>s&&typeof s.scope_type==="string"&&typeof s.scope_key==="string"&&typeof s.label==="string";
 if(!c||c.assignment_id!==id||!c.assignment_signature||typeof c.assignment_signature!=="object"||!Array.isArray(c.scopes)||!Array.isArray(c.options)||c.scopes.length>200||c.options.length>500||!c.options.every(validOption)||!c.scopes.every(s=>validOption(s)&&typeof s.supported==="boolean"))throw new GovError("incomplete","Não foi possível conferir a área do vínculo.");
 return c;
}
export async function loadScopeContext(uid:string,assignmentId:string){
 await verifyIdentity(uid,true);
 const r=await supabase.rpc("municipal_governance_mia_scope_context",{p_assignment_id:assignmentId});
 if(missingRpc(r.error))throw new GovError("incomplete","A revisão de áreas precisa da atualização do servidor. Nenhuma alteração foi preparada.");
 if(r.error)throw govError(r.error);
 return validateContext(r.data,assignmentId);
}
export async function saveScopeChange(uid:string,context:ScopeContextData,desired:ScopeKey[],why:string,review:string){
 validateScopes(context,desired,why);
 if(!review||review!==scopeReviewKey(context,desired,why))throw new GovError("invalid","Revise novamente as alterações.");
 const fresh=await loadScopeContext(uid,context.assignment_id);
 if(scopeReviewKey(fresh,desired,why)!==review)throw new GovError("conflict","O vínculo ou a área de atuação mudou desde a consulta. Revise novamente.");
 validateScopes(fresh,desired,why);
 const r=await supabase.rpc("municipal_governance_mia_save_scopes",{p_assignment_id:context.assignment_id,p_scopes:canonicalScopes(desired),p_expected_scopes:canonicalScopes(context.scopes),p_expected_assignment:context.assignment_signature,p_justification:why.trim()});
 if(r.error)throw govError(r.error);
 const confirmed=await loadScopeContext(uid,context.assignment_id);
 if(!sameScopeSet(confirmed.scopes,desired))throw new GovError("unknown","O servidor não confirmou todas as áreas revisadas. Consulte antes de repetir.");
 return confirmed;
}
export async function checkScopeEffective(uid:string,userId:number,assignmentId:string){
 const rows=await loadEffective(uid,userId);
 return rows.filter(r=>r.assignment_id===assignmentId);
}
