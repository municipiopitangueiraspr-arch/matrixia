import { supabase } from "@/lib/supabase";
export type Geometry={type:"Polygon";coordinates:number[][][]};
export type FieldContext={municipality_id:string;municipio_id:string;microarea_id:string;microarea_code:string;microarea_name:string;team_name:string;establishment_name:string;assignment_id:string;map_version_id:string|null};
export type FieldBuilding={id:string;uso:string;geometria:Geometry|null};
export type FieldLot={id:string;registry_code:string|null;endereco?:string;reconhecido?:boolean;tipo:string;elegibilidade:string;geometria:Geometry|null;vinculo_version:number;edificacoes:FieldBuilding[];etapa1:string;etapa2:string};
export type FieldSnapshot={context:FieldContext;lots:FieldLot[];fetchedAt:number};
type FieldPage={items:FieldLot[];total:number;offset:number;limit:number;microarea_id:string;map_version_id:string;scope_revision?:string};
const CACHE_PREFIX="matrixia:acs:field-map:";
const TTL=60*60*1000;
export function clearFieldMapCache(keepUserId?:string){
 try{for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(CACHE_PREFIX)&&key!==CACHE_PREFIX+keepUserId)sessionStorage.removeItem(key);}}catch{/* Storage can be disabled. */}
}
export function dropFieldMapCache(userId:string){try{sessionStorage.removeItem(CACHE_PREFIX+userId)}catch{}}
export function writeFieldMapCache(userId:string,snapshot:FieldSnapshot){
 // Geometry and non-personal cadastral context only; no families or people.
 try{sessionStorage.setItem(CACHE_PREFIX+userId,JSON.stringify(snapshot));}catch{/* Quota or private mode: offline not available. */}
}
export function readFieldMapCache(userId:string,now=Date.now()):FieldSnapshot|null{
 try{const raw=sessionStorage.getItem(CACHE_PREFIX+userId);if(!raw)return null;const s=JSON.parse(raw) as FieldSnapshot;
 if(!s.context?.map_version_id||!Array.isArray(s.lots)||!Number.isFinite(s.fetchedAt)||now<s.fetchedAt||now-s.fetchedAt>TTL){dropFieldMapCache(userId);return null;}return s;
 }catch{return null;}
}
export async function fetchFieldTerritory(signal?:AbortSignal):Promise<FieldSnapshot>{
 const checkAbort=()=>{if(signal?.aborted)throw Error("Preparação cancelada.");};
 checkAbort();
 const ctxRequest=supabase.rpc("health_acs_field_context");
 const {data,error}=await(signal&&typeof ctxRequest.abortSignal==="function"?ctxRequest.abortSignal(signal):ctxRequest);
 checkAbort();if(error)throw new Error(error.message);
 const context=(Array.isArray(data)?data[0]:data) as FieldContext|undefined;if(!context?.assignment_id||!context.microarea_id)throw new Error("Microárea não autorizada.");
 if(!context.map_version_id)return {context,lots:[],fetchedAt:Date.now()};
 const lots:FieldLot[]=[];const limit=100;
 const fetchPage=async(offset:number)=>{
   checkAbort();
   const req=supabase.rpc("health_acs_field_map",{p_area:context.microarea_id,p_assignment:context.assignment_id,p_versao:context.map_version_id,p_offset:offset,p_limit:limit});
   const {data:pageData,error:pageError}=await(signal&&typeof req.abortSignal==="function"?req.abortSignal(signal):req);
   checkAbort();if(pageError)throw new Error(pageError.message);
   const p=pageData as FieldPage;
   if(!p||p.map_version_id!==context.map_version_id||p.microarea_id!==context.microarea_id||p.offset!==offset||!Array.isArray(p.items)||!Number.isInteger(p.total))throw new Error("A área ou o mapa mudou. Atualize a consulta.");
   if(p.total<0||p.total>10000||p.items.length!==Math.min(limit,Math.max(0,p.total-offset)))throw new Error("O mapa não pôde ser carregado integralmente.");
   return p;
 };
 const first=await fetchPage(0),total=first.total,revision=first.scope_revision;
 lots.push(...first.items);
 // Small bounded windows: preserve deterministic order and avoid unbounded requests on Free.
 for(let offset=limit;offset<total;offset+=2*limit){
   const offsets=[offset,...(offset+limit<total?[offset+limit]:[])];
   const pages=await Promise.all(offsets.map(fetchPage));
   checkAbort();
   for(const p of pages){if(p.total!==total||p.scope_revision!==revision)throw new Error("A área ou o mapa mudou. Atualize a consulta.");lots.push(...p.items);}
 }
 if(lots.length!==total||new Set(lots.map(l=>l.id)).size!==lots.length)throw new Error("A área mudou durante a consulta. Atualize o mapa.");
 return {context,lots,fetchedAt:Date.now()};
}
