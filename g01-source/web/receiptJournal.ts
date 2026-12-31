// Per-tab, opaque receipt locator only. Never store action payload or credentials.
// This state is a UX guard, not authorization or proof of a commit.
export const mutationOps=["draft","publish","offer","grant","revoke","suspend","resume_review","block","retire","withdraw","suggestion_save","suggestion_remove"] as const;
export type MutationOp=typeof mutationOps[number];
export type ReceiptLocator={intent:string;op:MutationOp};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export function receiptKey(mode:string,actor:string){
 if(!["municipal-v1","private-empty","private-fixture"].includes(mode)||!uuid.test(actor))throw Error("Identidade indisponível para conferir gravações.");
 return "matrixia:g03-receipt:v1:"+mode+":"+actor;
}
export function isLocator(value:unknown):value is ReceiptLocator{
 if(!value||typeof value!=="object"||Object.getPrototypeOf(value)!==Object.prototype)return false;
 const r=value as ReceiptLocator;
 return Object.keys(r).length===2&&typeof r.intent==="string"&&uuid.test(r.intent)&&mutationOps.includes(r.op);
}
export type Journal={status:"clear"|"pending"|"blocked";locator?:ReceiptLocator};
export function readJournal(storage:Storage,key:string):Journal{
 try{const raw=storage.getItem(key);if(raw===null)return {status:"clear"};const locator:unknown=JSON.parse(raw);return isLocator(locator)?{status:"pending",locator}:{status:"blocked"}}
 catch{return {status:"blocked"}}
}
export function reserveJournal(storage:Storage,key:string,locator:ReceiptLocator){
 const prior=readJournal(storage,key);
 if(!isLocator(locator)||prior.status==="blocked"||prior.status==="pending"&&(prior.locator?.intent!==locator.intent||prior.locator.op!==locator.op))throw Error("Há uma gravação a conferir ou armazenamento indisponível.");
 // Serialise exactly two fields, never the caller's original object/payload.
 storage.setItem(key,JSON.stringify({intent:locator.intent,op:locator.op}));
 const check=readJournal(storage,key);
 if(check.status!=="pending"||check.locator?.intent!==locator.intent||check.locator.op!==locator.op)throw Error("Não foi possível preservar o comprovante.");
 return prior.status==="clear";
}
export function finishJournal(storage:Storage,key:string,locator:ReceiptLocator){
 const prior=readJournal(storage,key);
 if(prior.status!=="pending"||prior.locator?.intent!==locator.intent||prior.locator.op!==locator.op)return false;
 try{storage.removeItem(key);return readJournal(storage,key).status==="clear"}catch{return false}
}
