export type CareLocator={intent:string;operation:string;assignment?:string;posting?:string;manager:boolean};
export const careLocatorKey=(actor:string,manager:boolean)=>"matrixia-s033:"+actor+":"+manager;
export function readCareLocator(actor:string,manager:boolean):CareLocator|null {try{const x=JSON.parse(sessionStorage.getItem(careLocatorKey(actor,manager))||"null");return x&&typeof x.intent==="string"&&typeof x.operation==="string"&&x.manager===manager?x:null}catch{return null}}
