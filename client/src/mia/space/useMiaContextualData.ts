import {useCallback,useEffect,useMemo,useState} from "react";
import type {MiaAccess,MiaActivityReference,MiaIntent,MiaPendingItem} from "./contracts";
import {isIntentAvailable} from "./catalogue";
import {scopeHistoryKey,filterHistory,readHistory,writeHistory,clearMiaActivityHistory,normalizeNotices,rpcBounded,pendingFromReport,canQueryPending,pendingFromProcurement,canQueryProcurementPending,pendingFromDemands,canQueryDemandPending,pendingDate,type MiaNotices,type MiaPending} from "./contextualData";
export interface MiaContextualDataInput{userId:string;municipalityKey?:string|null;access:MiaAccess;intents:readonly MiaIntent[]}
const TIMEOUT=3500;
export function useMiaContextualData({userId,municipalityKey,access,intents}:MiaContextualDataInput){
 const key=scopeHistoryKey(userId,municipalityKey);
 const scope=JSON.stringify([userId,municipalityKey??null]);
 const [refreshIndex,setRefreshIndex]=useState(0);
 const [noticeResult,setNoticeResult]=useState<{scope:string;state:MiaNotices}|null>(null);
 const [pendingResult,setPendingResult]=useState<{scope:string;state:MiaPending}|null>(null);
 const [historyResult,setHistoryResult]=useState<{key:string;rows:unknown}|null>(null);
 const capabilityKey=JSON.stringify([...access.capabilities].sort());
 const intentKey=JSON.stringify(intents.map(i=>i.id+":"+i.version));
 const queryAcs=canQueryPending(intents,access),queryProcurement=canQueryProcurementPending(intents,access),queryDemands=canQueryDemandPending(intents,access);
 const queryPending=queryAcs||queryProcurement||queryDemands;
 const pendingScope=JSON.stringify([scope,capabilityKey,intentKey]);
 // Only the current scope's result is ever displayed, including between the
 // render of an account change and cleanup of the previous effect.
 const rawNotices:MiaNotices=!access.online?{status:"offline",rows:[]}:!userId?{status:"unsupported",rows:[]}:noticeResult?.scope===scope?noticeResult.state:{status:"loading",rows:[]};
 const notices:MiaNotices=rawNotices.status==="ready"?{...rawNotices,rows:rawNotices.rows.filter(n=>!n.valid_until||Date.parse(n.valid_until)>Date.now())}:rawNotices;
 const pending:MiaPending=!access.online?{status:"offline",rows:[]}:!key||!queryPending?{status:"unsupported",rows:[]}:pendingResult?.scope===pendingScope?pendingResult.state:{status:"loading",rows:[]};
 useEffect(()=>{
  clearMiaActivityHistory(key);
  setHistoryResult(key?{key,rows:readHistory(key)}:null);
 },[key]);
 useEffect(()=>{
  if(!userId||!access.online)return;
  let alive=true;const ctl=new AbortController();
  setNoticeResult({scope,state:{status:"loading",rows:[]}});
  const fail=()=>{if(alive)setNoticeResult({scope,state:{status:"unavailable",rows:[]}})};
  const timer=window.setTimeout(()=>{ctl.abort();fail()},TIMEOUT);
  void rpcBounded("municipal_governance_list_active_internal_notices",undefined,ctl.signal).then(data=>{
   if(alive&&!ctl.signal.aborted)setNoticeResult({scope,state:{status:"ready",rows:normalizeNotices(data)}});
  }).catch(()=>{if(!ctl.signal.aborted)fail()}).finally(()=>window.clearTimeout(timer));
  return ()=>{alive=false;ctl.abort();window.clearTimeout(timer)};
 },[scope,userId,access.online,refreshIndex]);
 useEffect(()=>{
  if(!key||!queryPending)return;
  let alive=true,finished=false;const ctl=new AbortController();
  setPendingResult({scope:pendingScope,state:{status:"loading",rows:[]}});
  const sources:Array<()=>Promise<MiaPendingItem[]>>=[];
  const today=pendingDate();
  if(queryAcs)sources.push(async()=>pendingFromReport(await rpcBounded("health_acs_reports",{p_manage:false,p_area:null,p_from:today,p_to:today},ctl.signal),intents,access));
  if(queryProcurement)sources.push(async()=>pendingFromProcurement(await rpcBounded("compras_mesa_resumo",undefined,ctl.signal),intents,access));
  if(queryDemands)sources.push(async()=>pendingFromDemands(await rpcBounded("health_demand_pending_counts",{},ctl.signal),intents,access));
  const results=new Map<number,MiaPendingItem[]>();let settled=0;
  const finish=()=>{
   if(!alive||finished)return;finished=true;window.clearTimeout(timer);
   const rows=[...results.entries()].sort(([a],[b])=>a-b).flatMap(([,items])=>items);
   setPendingResult({scope:pendingScope,state:results.size?{status:"ready",rows,incomplete:results.size!==sources.length}:{status:"unavailable",rows:[]}});
  };
  const timer=window.setTimeout(()=>{ctl.abort();finish()},TIMEOUT);
  sources.forEach((source,index)=>{void source().then(items=>{if(alive&&!finished&&!ctl.signal.aborted)results.set(index,items)}).catch(()=>{}).finally(()=>{settled++;if(settled===sources.length)finish()})});
  return ()=>{alive=false;ctl.abort();window.clearTimeout(timer)};
 },[scope,key,queryAcs,queryProcurement,queryDemands,access.online,capabilityKey,intentKey,refreshIndex]);
 useEffect(()=>{
  if(rawNotices.status!=="ready"||!access.online)return;
  const expiry=rawNotices.rows.map(n=>n.valid_until?Date.parse(n.valid_until):Infinity).filter(t=>t>Date.now()).sort((a,b)=>a-b)[0];
  if(!Number.isFinite(expiry))return;
  const timer=window.setTimeout(()=>setRefreshIndex(n=>n+1),Math.min(2147483647,Math.max(0,expiry-Date.now()+10)));
  return ()=>window.clearTimeout(timer);
 },[noticeResult,scope,access.online]);
 const history=useMemo(()=>key&&historyResult?.key===key?filterHistory(historyResult.rows,intents,access):[],[key,historyResult,capabilityKey,intentKey,access.online]);
 const recordActivity=useCallback((intentId:string)=>{
  if(!key||!intents.some(i=>i.id===intentId&&isIntentAvailable(i,access)))return;
  // Persist before React may unmount the entry when the destination opens.
  // Record only a reference to an authorized activity, never search or params.
  const previous=readHistory(key);
  const rows=filterHistory([{intentId,visitedAt:Date.now()},...(Array.isArray(previous)?previous:[])],intents,access);
  writeHistory(key,rows);
  setHistoryResult({key,rows});
 },[key,capabilityKey,intentKey,access.online]);
 const refresh=useCallback(()=>{setNoticeResult(null);setPendingResult(null);setRefreshIndex(x=>x+1)},[]);
 return {notices,pending,history:history as MiaActivityReference[],recordActivity,refresh};
}
