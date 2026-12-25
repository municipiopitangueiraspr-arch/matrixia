import type {MiaAccess,MiaIntent} from "./contracts";
import {adminIntents} from "./domains/admin";
import {operationsIntents} from "./domains/operations";
import {acsIntents} from "./domains/acs";

/** Domain registration is data only; duplicate IDs are a build-time test failure
 * and fail closed at runtime rather than silently overriding a capability. */
export function consolidateCatalogue(...domains:readonly (readonly MiaIntent[])[]):readonly MiaIntent[]{
 const byId=new Map<string,MiaIntent>(),duplicated=new Set<string>();
 for(const domain of domains)for(const item of domain){
  if(duplicated.has(item.id))continue;
  if(byId.has(item.id)){byId.delete(item.id);duplicated.add(item.id);continue;}
  byId.set(item.id,item);
 }
 return Object.freeze([...byId.values()]);
}
export const miaCatalogue=consolidateCatalogue(adminIntents,operationsIntents,acsIntents);
const active=new Set(["operational","partial","administrative"]);
export function isIntentAvailable(intent:MiaIntent,access:MiaAccess):boolean{
 return !!access&&typeof access.capabilities?.has==="function"&&active.has(intent.availability)&&intent.requiredCapabilities.length>0&&
  intent.requiredCapabilities.every(c=>c.length>0&&access.capabilities.has(c))&&
  (access.online===true||(access.online===false&&intent.offline===true));
}
export function availableIntents(access:MiaAccess):readonly MiaIntent[]{
 return miaCatalogue.filter(i=>isIntentAvailable(i,access));
}
