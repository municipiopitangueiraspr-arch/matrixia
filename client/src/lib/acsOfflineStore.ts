import type { AcsSyncRecordInput } from "./acsService";
export type LocalSyncRecord = AcsSyncRecordInput & { local_status: "pending" | "sent" | "applied" | "conflict" | "rejected"; error?: string; created_at: string };
const KEY = "matrixia:acs:offline-records";
export function legacyAcsStoragePresent():boolean {
 // Inventory keys without deserializing or exposing a prior user's payload.
 try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k===KEY||k==="matrixia:acs:journeys")return true;}return false;}catch{return false;}
}
const locked=()=>{throw new Error("Armazenamento ACS legado bloqueado. Use o fluxo canônico conectado.");};
export function listOfflineRecords():LocalSyncRecord[]{return [];}
export function saveOfflineRecord(_input: Omit<LocalSyncRecord,"created_at"|"local_status">):LocalSyncRecord{return locked() as never;}
export function updateOfflineRecord(_clientUuid:string,_patch:Partial<LocalSyncRecord>):void{locked();}
export function clearAppliedOfflineRecords():void{locked();}
