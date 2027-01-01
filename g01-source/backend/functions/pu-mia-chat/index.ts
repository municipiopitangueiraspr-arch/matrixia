import {createClient} from "npm:@supabase/supabase-js@2.119.2";
import postgres from "npm:postgres@3.4.7";
import {createMiaChatHandler} from "./handler.ts";
import type {QueueDB} from "../pu-governanca/mia-queue.ts";
const env=(key:string)=>{const v=Deno.env.get(key);if(!v)throw Error("Configuração ausente");return v;};
const url=env("SUPABASE_URL"),origin="https://municipiopitangueiraspr-arch.github.io";
if(url!=="https://brxwdbksdcqadogjlzsj.supabase.co")throw Error("Projeto não configurado.");
const key=env("SUPABASE_ANON_KEY");
const normal=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const db=postgres(env("SUPABASE_DB_URL"),{prepare:false,max:2,idle_timeout:15});
const transaction=async<T>(fn:(q:QueueDB)=>Promise<T>)=>await db.begin(async tx=>await fn(async(s,a=[])=>Array.from(await tx.unsafe(s,a as never[]))));
const readOps=new Set(["context","directory","health_integrated_report","acs_context","acs_care_context","ace_context","ubs_context","acs_work_summary","acs_care_work_summary","acs_care_list","acs_care_demands","ace_work_summary","ubs_work_summary","ubs_pharmacy_stock_summary","ubs_pharmacy_work_summary","ubs_exam_lab_work_summary","ubs_regulation_work_summary","ubs_transport_work_summary","epi_work_summary","visa_work_summary"]);
Deno.serve(createMiaChatHandler({origin,authenticate:async token=>{const {data,error}=await normal.auth.getUser(token);return error?null:data.user;},transaction,
 read:async(token,operation,fields)=>{
  if(!readOps.has(operation))throw Error("Consulta indisponível.");
  const response=await fetch(url+"/functions/v1/pu-governanca",{method:"POST",headers:{origin,authorization:"Bearer "+token,apikey:key,"content-type":"application/json"},body:JSON.stringify({...fields,op:operation}),signal:AbortSignal.timeout(15000),redirect:"error",cache:"no-store"});
  if(!response.ok)throw Error("Consulta indisponível.");
  return response.json();
 }
}));
