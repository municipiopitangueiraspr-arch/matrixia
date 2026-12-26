import {useCallback,useEffect,useRef,useState} from "react";
import type {MiaAccessSnapshot} from "./access";
import type {MiaAccess} from "./contracts";
const emptyCapabilities:ReadonlySet<string>=new Set();
const blank=(uid:string,online:boolean):MiaAccessSnapshot=>({uid,access:{capabilities:emptyCapabilities,online},municipalityKey:null,incomplete:false});
type State={context:unknown;value:MiaAccessSnapshot};
export function useMiaAccess(uid:string|null,context:unknown,online:boolean){
 const [state,setState]=useState<State|null>(null),[refreshing,setRefreshing]=useState(false);
 const identityRef=useRef({uid,context,online});identityRef.current={uid,context,online};
 const serial=useRef(0);
 const activeCheck=useRef(0),lastCheck=useRef(0);
 const replace=useCallback((value:MiaAccessSnapshot)=>{
   const now=identityRef.current;
   if(now.uid===value.uid&&now.online===value.access.online){serial.current++;setState({context:now.context,value});setRefreshing(false);}
 },[]);
 const verify=useCallback(async(fresh=true)=>{
   const input=identityRef.current;
   if(!input.uid||!input.context||!input.online)return null;
   const ticket=++serial.current;activeCheck.current=ticket;lastCheck.current=Date.now();setRefreshing(true);
   try{
     const service=await import("./access");
     const value=fresh?await service.refreshMiaAccess(input.uid,true):await service.loadMiaAccess({context:input.context,userId:input.uid,online:true});
     const now=identityRef.current;
     if(ticket!==serial.current||now.uid!==input.uid||now.context!==input.context||!now.online)return null;
     setState({context:input.context,value});return value;
   }catch{
     if(ticket===serial.current){const value={...blank(input.uid,true),incomplete:true};setState({context:input.context,value});return value;}
     return null;
   }finally{if(activeCheck.current===ticket)activeCheck.current=0;if(ticket===serial.current)setRefreshing(false)}
 },[]);
 useEffect(()=>{
   serial.current++;setState(null);setRefreshing(false);
   if(!uid||!context||!online)return;
   void verify(false);
   return()=>{serial.current++};
 },[uid,context,online,verify]);
 useEffect(()=>{
   if(!uid||!context||!online)return;
   const run=()=>{
     if(document.visibilityState==="hidden"||activeCheck.current||Date.now()-lastCheck.current<10000)return;
     void verify(true);
   };
   const timer=window.setInterval(run,60000);
   window.addEventListener("focus",run);
   return()=>{window.clearInterval(timer);window.removeEventListener("focus",run)};
 },[uid,context,online,verify]);
 const valid=!!uid&&!!context&&online&&state?.context===context&&state.value.uid===uid;
 const value=valid?state!.value:blank(uid??"",online);
 const access:MiaAccess=online&&valid?value.access:{online,capabilities:emptyCapabilities};
 return {snapshot:value,access,ready:!online||!uid||!context||valid,refreshing,refresh:()=>void verify(true),replace,verify};
}
