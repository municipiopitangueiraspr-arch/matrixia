import type { AcsJourney } from "./acsJourney";
// Never read/write old unencrypted records. Existing keys remain untouched
// pending authorized municipal recovery/reconciliation.
export function listJourneys():AcsJourney[]{return [];}
export function saveJourney(_journey:AcsJourney):void{throw new Error("Jornada antiga bloqueada. Use o cadastro conectado.");}
export function removeJourney(_id:string):void{throw new Error("Não remova rascunhos legados sem revisão autorizada.");}
