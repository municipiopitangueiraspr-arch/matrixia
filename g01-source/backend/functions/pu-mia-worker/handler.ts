import {miaQueueWorker} from "../pu-governanca/mia-queue.ts";
import type {QueueDB as DB} from "../pu-governanca/mia-queue.ts";
class WorkerError extends Error {}
type UserIdentity={id:string;role?:string;is_anonymous?:boolean};
type Dependencies={authenticate:(jwt:string)=>Promise<UserIdentity|null>;transaction:<T>(fn:(q:DB)=>Promise<T>)=>Promise<T>};
// Dedicated machine-to-machine endpoint: no browser session, no app operations,
// no origin bypass of the Governance endpoint. Both Supabase Auth and explicit
// expiring worker registration are required.
export function createMiaWorkerHandler({authenticate,transaction}:Dependencies){
 return async(req:Request)=>{
  const reply=(status:number,body:unknown)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
  if(req.method!=="POST")return reply(405,{error:"Método inválido"});
  const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if(!token)return reply(401,{error:"Autenticação necessária"});
  try{
   const user=await authenticate(token);
   if(!user||user.role!=="authenticated"||user.is_anonymous!==false)return reply(401,{error:"Autenticação necessária"});
   if(Number(req.headers.get("content-length"))>8192)return reply(413,{error:"Pedido inválido"});
   const raw=await req.text();if(raw.length>8192)return reply(413,{error:"Pedido inválido"});
   const input=JSON.parse(raw);
   if(!input||typeof input!=="object"||!["claim","complete","fail"].includes(input.op))return reply(400,{error:"Operação inválida"});
   return reply(200,await transaction(q=>miaQueueWorker(q,user.id,input.op,input,WorkerError)));
  }catch(e){return e instanceof WorkerError?reply(403,{error:e.message}):reply(503,{error:"Motor indisponível"});}
 };
}
