import type {FieldContext,FieldSnapshot} from "./acsFieldTerritory";

export type OfflineLease={version:1;userId:string;context:FieldContext;tasks:string[];issuedAt:number;expiresAt:number;scopeRevision:string};
export type OfflineRuntimeScope=Pick<OfflineLease,"userId"|"context"|"tasks">;
export type OfflineStatus="pending"|"applied"|"conflict"|"rejected"|"blocked";
export type OfflineRpc={name:string;args:Record<string,unknown>};
export type OfflineOperation={id:string;task:string;rpc:OfflineRpc;dependsOn:string[];createdAt:number;status:OfflineStatus;result?:unknown;reason?:string;reviewedAt?:number;supersededBy?:string;syncedAt?:number;quarantined?:boolean};
export type OfflineSubject={id:string;kind:"LOTE"|"DOMICILIO"|"FAMILIA"|"PESSOA";label:string;context?:string|null;allowedTasks?:string[]};
export type LocalInterview={id:string;task:string;flow:"DOMICILIO"|"FAMILIA"|"PESSOA";revision:number;label:string;start:OfflineRpc;answers:Record<string,string|number|null>;targetVersion?:number;replacesOperation?:string;previousAnswers?:Record<string,string|number|null>;quarantined?:boolean};
export type OfflineActivityDraft={task:string;target:string;date:string;time?:string;reason:string;mode:string;outcome:string;category:string;barrier:string;source:string;serviceId:string;searchId:string;searchVersion?:number;step:number;present?:string[];presenceKnown?:boolean};
export type OfflineLocalEntity={commit:string;kind:"DOMICILIO"|"FAMILIA"|"PESSOA";label:string;lot?:string;building?:string;household?:string;family?:string;parentCommit?:string;quarantined?:boolean};
export type OfflineEsusDraft={id:string;kind:"DOMICILIO"|"FAMILIA"|"PESSOA";target:string;commit?:string;label:string;block:string;revision:number;expected:number|null;answers:Record<string,string|null>;reason:string;step:number;replacesOperation?:string;previousAnswers?:Record<string,string|null>;quarantined?:boolean};
export type OfflineData={quarantinedActivityDrafts?:OfflineActivityDraft[];scopeNotice?:boolean;esusDrafts?:OfflineEsusDraft[];localEntities?:OfflineLocalEntity[];activityDraft?:OfflineActivityDraft;drafts?:LocalInterview[];lease:OfflineLease;lastSeen:number;lastSync:number|null;map:FieldSnapshot|null;subjects:OfflineSubject[];catalogs:Record<string,unknown>;operations:OfflineOperation[]};
export const MAX_LEASE_MS=12*60*60*1000;
const DB="matrixia-acs-secure-v1",STORE="vaults",RECORD_VERSION=1;
type VaultRecord={id:string;version:1;revision:number;salt:ArrayBuffer;iv:ArrayBuffer;ciphertext:ArrayBuffer;blocked?:true;denyToken?:string};
const enc=new TextEncoder(),dec=new TextDecoder();
const buf=(b:Uint8Array):ArrayBuffer=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
const token=(n:number)=>buf(crypto.getRandomValues(new Uint8Array(n)));
const accessFailure=()=>new Error("Cofre bloqueado, vencido ou indisponível. Confirme a conexão com a unidade de Saúde.");
const validSecret=(s:string)=>s.length>=16&&s.length<=128;
export async function deriveOfflineKey(secret:string,salt:ArrayBuffer):Promise<CryptoKey>{
 if(!validSecret(secret))throw new Error("Use uma frase secreta exclusiva de pelo menos 16 caracteres, não a senha institucional.");
 const material=await crypto.subtle.importKey("raw",enc.encode(secret),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
function aad(id:string,revision:number){return enc.encode(JSON.stringify([DB,RECORD_VERSION,id,revision]));}
export async function encryptOfflineData(id:string,revision:number,salt:ArrayBuffer,key:CryptoKey,data:OfflineData):Promise<VaultRecord>{
 const iv=token(12);
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(id,revision)},key,enc.encode(JSON.stringify(data)));
 return {id,version:1,revision,salt,iv,ciphertext};
}
export async function decryptOfflineData(record:VaultRecord,key:CryptoKey):Promise<OfflineData>{
 if(record.version!==1)throw accessFailure();
 try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv,additionalData:aad(record.id,record.revision)},key,record.ciphertext))) as OfflineData;}catch{throw accessFailure();}
}
export function leaseValid(lease:OfflineLease,userId:string,lastSeen:number,now=Date.now()){
 return lease?.version===1&&lease.userId===userId&&!!lease.context?.assignment_id&&!!lease.context.microarea_id&&
 typeof lease.scopeRevision==="string"&&/^[a-f0-9]{64}$/.test(lease.scopeRevision)&&Array.isArray(lease.tasks)&&lease.tasks.length>0&&Number.isFinite(lease.issuedAt)&&Number.isFinite(lease.expiresAt)&&
 lease.expiresAt>lease.issuedAt&&lease.expiresAt-lease.issuedAt<=MAX_LEASE_MS&&now>=lease.issuedAt&&now>=lastSeen&&now<lease.expiresAt;
}
function dbOpen():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id"});req.onerror=()=>reject(accessFailure());req.onsuccess=()=>resolve(req.result);req.onblocked=()=>reject(accessFailure());});
}
async function recordRead(id:string):Promise<VaultRecord|undefined>{
 const db=await dbOpen();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readonly"),r=tx.objectStore(STORE).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(accessFailure());});}finally{db.close();}
}
async function recordWrite(record:VaultRecord,expected:number|null,allowBlocked=false,expectedDeny?:string){
 const db=await dbOpen();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),r=store.get(record.id);let mismatch=false;
 r.onsuccess=()=>{if((r.result?.revision??null)!==expected||r.result?.blocked&&!allowBlocked||allowBlocked&&(r.result?.denyToken??null)!==(expectedDeny??null)){mismatch=true;tx.abort();return;}store.put(record);};
 tx.oncomplete=()=>resolve();tx.onabort=()=>reject(new Error(mismatch?"Cofre atualizado em outra janela. Bloqueie e abra novamente.":"Não foi possível guardar o registro no dispositivo."));tx.onerror=()=>reject(accessFailure());
 });}finally{db.close();}
}
// A deny-only, non-nominal flag closes the gap if the operator has not yet
// supplied the cofre secret or the browser closes during encrypted revocation.
// It does not issue a lease. Normal writes may never remove it.
async function blockStoredRecord(id:string){
 const db=await dbOpen();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite"),s=tx.objectStore(STORE),r=s.get(id);r.onsuccess=()=>{if(r.result)s.put({...r.result,blocked:true,denyToken:crypto.randomUUID()})};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(accessFailure());tx.onerror=()=>reject(accessFailure())})}finally{db.close();}
}
async function recordDelete(id:string,expected:number){
 const db=await dbOpen();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite"),s=tx.objectStore(STORE),r=s.get(id);r.onsuccess=()=>{if(r.result?.revision!==expected){tx.abort();return;}s.delete(id)};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(accessFailure());tx.onerror=()=>reject(accessFailure());});}finally{db.close();}
}
let active:{id:string;key:CryptoKey;record:VaultRecord;data:OfflineData}|null=null;
let generation=0,tail:Promise<unknown>=Promise.resolve();
let timer:ReturnType<typeof setTimeout>|undefined;
const listeners=new Set<()=>void>();
function emit(){listeners.forEach(f=>f());}
const revocationChannel=typeof window!=="undefined"&&typeof window.BroadcastChannel==="function"?new window.BroadcastChannel("matrixia-acs-offline-deny"):null;
if(revocationChannel)revocationChannel.onmessage=e=>{if(e.data?.type==="deny"&&active?.id===e.data.userId)lockOfflineVault();};
export function subscribeOfflineVault(f:()=>void){listeners.add(f);return()=>{listeners.delete(f)}}
function touch(){
 if(timer)clearTimeout(timer);timer=setTimeout(lockOfflineVault,5*60*1000);
}
export function lockOfflineVault(){generation++;active=null;if(timer)clearTimeout(timer);timer=undefined;emit();}
export function offlineSnapshot(userId:string):OfflineData|null{
 if(!active||active.id!==userId)return null;
 if(!leaseValid(active.data.lease,userId,active.data.lastSeen)){lockOfflineVault();return null;}
 return structuredClone(active.data);
}
export async function hasOfflineVault(userId:string){return !!await recordRead(userId);}
function serialize<T>(work:()=>Promise<T>):Promise<T>{const next=tail.then(work,work);tail=next.catch(()=>{});return next;}
export async function createOfflineVault(userId:string,secret:string,data:OfflineData,signal?:AbortSignal){
 lockOfflineVault();const g=generation;
 if(!leaseValid(data.lease,userId,data.lastSeen))throw accessFailure();
 if(new Set(secret.toLocaleLowerCase()).size<8||(!/[^a-zA-Z ]/.test(secret)&&secret.trim().split(/ +/).length<4))throw Error("Escolha ao menos quatro palavras diferentes ou uma frase longa com números e sinais.");
 if(await recordRead(userId))throw new Error("Já existe cofre neste dispositivo. Desbloqueie ou resolva as pendências antes de preparar novamente.");
 const salt=token(16),key=await deriveOfflineKey(secret,salt),record=await encryptOfflineData(userId,1,salt,key,data);
 if(signal?.aborted)throw Error("Preparação cancelada. Nenhum dado novo foi guardado.");if(g!==generation)throw accessFailure();await recordWrite(record,null);if(g!==generation)throw accessFailure();
 active={id:userId,key,record,data:structuredClone(data)};touch();emit();
}
export async function unlockOfflineVault(userId:string,secret:string,expected?:OfflineLease){
 lockOfflineVault();const g=generation;const record=await recordRead(userId);if(!record)throw accessFailure();
 if(record.blocked)throw Error("A autorização anterior foi bloqueada. Renove conectado.");
 const key=await deriveOfflineKey(secret,record.salt),data=await decryptOfflineData(record,key);
 if(!leaseValid(data.lease,userId,data.lastSeen)||g!==generation)throw accessFailure();
 if(expected&&!sameSnapshotAuthorization(data.lease,expected)){await invalidateWithKey(userId,key);throw Error("O retrato territorial mudou. Renove a autorização; os dados antigos permanecem cifrados.");}
 data.lastSeen=Date.now();
 const updated=await encryptOfflineData(userId,record.revision+1,record.salt,key,data);
 await recordWrite(updated,record.revision);if(g!==generation)throw accessFailure();
 active={id:userId,key,record:updated,data};if(expected)rememberOfflineOwner(userId);touch();emit();
}
// Recovery after expiry requires online identity and a fresh scope; previous
// queued records stay encrypted, never silently discarded or auto-released.
export async function recoverExpiredVault(userId:string,secret:string,lease:OfflineLease){
 lockOfflineVault();const g=generation,record=await recordRead(userId);if(!record)throw accessFailure();
 const key=await deriveOfflineKey(secret,record.salt),data=await decryptOfflineData(record,key);
 if(!leaseValid(lease,userId,lease.issuedAt)||data.lease.userId!==userId||g!==generation)throw accessFailure();
 if(!sameScope(data.lease,lease))throw new Error("A lotação mudou. As pendências continuam cifradas: solicite revisão administrativa.");
 if(!sameSnapshotAuthorization(data.lease,lease))quarantineOfflineData(data);
 data.lease=lease;data.lastSeen=Date.now();data.map=null;data.subjects=[];data.catalogs={};
 const updated=await encryptOfflineData(userId,record.revision+1,record.salt,key,data);await recordWrite(updated,record.revision,true,record.denyToken);
 if(g!==generation)throw accessFailure();active={id:userId,key,record:updated,data};rememberOfflineOwner(userId);touch();emit();
}
export function sameScope(a:OfflineRuntimeScope,b:OfflineRuntimeScope){
 return a.userId===b.userId&&a.context.municipio_id===b.context.municipio_id&&a.context.municipality_id===b.context.municipality_id&&
 a.context.assignment_id===b.context.assignment_id&&a.context.microarea_id===b.context.microarea_id;
}
export function sameSnapshotAuthorization(a:OfflineLease,b:OfflineLease){
 return sameScope(a,b)&&!!a.scopeRevision&&a.scopeRevision===b.scopeRevision&&a.context.map_version_id===b.context.map_version_id&&a.tasks.every(t=>b.tasks.includes(t));
}
// Retain encrypted work, but stop displaying previous nominal snapshots and
// old draft/operation payloads after a scope change. Server may revalidate
// pending operations; none may reveal the new location of a transferred citizen.
export function quarantineOfflineData(data:OfflineData){
 data.map=null;data.subjects=[];data.catalogs={};data.scopeNotice=true;
 for(const o of data.operations)o.quarantined=true;
 for(const d of data.drafts??[])d.quarantined=true;
 for(const d of data.esusDrafts??[])d.quarantined=true;
 for(const e of data.localEntities??[])e.quarantined=true;
 if(data.activityDraft){data.quarantinedActivityDrafts??=[];data.quarantinedActivityDrafts.push(data.activityDraft);delete data.activityDraft;}
}
function markInvalid(data:OfflineData){quarantineOfflineData(data);data.lease.expiresAt=data.lease.issuedAt;}
// Mark denial first, then encrypt an invalid lease and quarantined payload. CAS
// protects against concurrent tab writes; the flag blocks normal reopen even
// if encryption cannot complete (no secret, loss of power, concurrent tab).
async function invalidateWithKey(userId:string,key:CryptoKey,mutate?:(d:OfflineData)=>void){
 await blockStoredRecord(userId);revocationChannel?.postMessage({type:"deny",userId});
 return serialize(async()=>{
 for(let attempt=0;attempt<3;attempt++){const record=await recordRead(userId);if(!record)return;
 try{const data=await decryptOfflineData(record,key);mutate?.(data);markInvalid(data);
 const encrypted=await encryptOfflineData(userId,record.revision+1,record.salt,key,data);
 await recordWrite({...encrypted,blocked:true,denyToken:record.denyToken},record.revision,true,record.denyToken);return;
 }catch(e){if(attempt===2)throw e;}
 }
 });
}
export async function invalidateOfflineAccess(userId:string,mutate?:(d:OfflineData)=>void){
 const key=active?.id===userId?active.key:undefined;lockOfflineVault();
 try{if(key)await invalidateWithKey(userId,key,mutate);else{await blockStoredRecord(userId);revocationChannel?.postMessage({type:"deny",userId});}}
 catch{try{localStorage.removeItem(OWNER_SELECTOR)}catch{}throw Error("O acesso foi bloqueado. A preparação local requer nova autorização.");}
}
// Online unlock denied before an active key exists. The phrase is used only
// here to seal the denied lease; no data is ever exposed through active/emit.
export async function invalidateLockedOfflineVault(userId:string,secret:string){
 lockOfflineVault();await blockStoredRecord(userId);revocationChannel?.postMessage({type:"deny",userId});
 const record=await recordRead(userId);if(!record)return;
 const key=await deriveOfflineKey(secret,record.salt);
 await invalidateWithKey(userId,key);
}
export function updateOfflineVault(userId:string,mutate:(data:OfflineData)=>void,signal?:AbortSignal){
 return serialize(async()=>{const current=active;if(!current||current.id!==userId||!offlineSnapshot(userId))throw accessFailure();
 const data=structuredClone(current.data);mutate(data);data.lastSeen=Date.now();const g=generation;
 const record=await encryptOfflineData(userId,current.record.revision+1,current.record.salt,current.key,data);
 if(signal?.aborted)throw Error("Preparação cancelada. Nenhum dado novo foi guardado.");if(g!==generation)throw accessFailure();try{await recordWrite(record,current.record.revision)}catch(e){lockOfflineVault();throw e}
 if(g!==generation)throw accessFailure();active={...current,record,data};touch();emit();return structuredClone(data);
 });
}
export function offlineOutstanding(op:OfflineOperation,operations:OfflineOperation[],seen=new Set<string>()):boolean{
 if(op.status==="applied")return false;
 if(!op.supersededBy||seen.has(op.id))return true;
 const replacement=operations.find(x=>x.id===op.supersededBy);if(!replacement)return true;
 seen.add(op.id);return offlineOutstanding(replacement,operations,seen);
}
export async function discardCompletedVault(userId:string){
 if(!active||active.id!==userId||!offlineSnapshot(userId))throw accessFailure();
 const data=active.data;
 if(data.quarantinedActivityDrafts?.length||data.esusDrafts?.length||data.activityDraft||data.drafts?.length||data.operations.some(o=>offlineOutstanding(o,data.operations)))throw new Error("Existem pendências preservadas. Resolva-as antes de limpar os dados.");
 const row=active.record;await recordDelete(userId,row.revision);lockOfflineVault();
}
const OWNER_SELECTOR="matrixia:acs:offline-owner";
export function rememberedOfflineOwner():string|null{
 try{const x=localStorage.getItem(OWNER_SELECTOR);return x&&/^[0-9a-f-]{36}$/i.test(x)?x:null}catch{return null;}
}
export function subscribeOfflineOwner(fn:(owner:string|null)=>void){const listener=(event:StorageEvent)=>{if(event.key===OWNER_SELECTOR||event.key===null){lockOfflineVault();fn(rememberedOfflineOwner());}};window.addEventListener("storage",listener);return()=>window.removeEventListener("storage",listener)}
export function rememberOfflineOwner(id:string){localStorage.setItem(OWNER_SELECTOR,id)}
export function forgetOfflineOwner(){lockOfflineVault();try{localStorage.removeItem(OWNER_SELECTOR)}catch{}}
