/** Prepara apenas o bundle estático. O estado de dados de campo pertence ao
 * cofre offline, e nunca está no CacheStorage do service worker. */
export async function registerAcsPwaShell():Promise<ServiceWorkerRegistration|null>{
 if(!import.meta.env.PROD||!("serviceWorker" in navigator)||!window.isSecureContext)return null;
 const base=import.meta.env.BASE_URL;
 try{
  return await navigator.serviceWorker.register(base+"sw.js",{scope:base,updateViaCache:"none"});
 }catch{return null;}
}
export function isAcsShellControlled():boolean{
 if(typeof navigator==="undefined"||!("serviceWorker" in navigator)||!navigator.serviceWorker.controller)return false;
 try{const worker=new URL(navigator.serviceWorker.controller.scriptURL);return worker.origin===location.origin&&worker.pathname===import.meta.env.BASE_URL+"sw.js";}catch{return false;}
}
