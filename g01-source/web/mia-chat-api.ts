import {api} from "./api";
import {miaPollDelay,waitForMiaPoll} from "./mia-poll";
// The model worker can be slow or temporarily disconnected. The browser holds
// only an opaque job ID; results require a fresh authenticated session.
export async function miaChat(question:string,actor:string,signal:AbortSignal,previousId?:string){
 const chatApi=(op:string,fields:Record<string,unknown>)=>api(op,fields,undefined,actor);
 if(signal.aborted)throw Error("Conversa cancelada.");
 const first=await chatApi("mia_chat_start",{question,previous_id:previousId??null});
 if(first?.engine==="qwen3.5:4b")return first;
 if(first?.state!=="pending"||typeof first.id!=="string")throw Error("Não foi possível iniciar a conversa.");
 const id=first.id;
 let completed=false;
 try{
  const started=performance.now();
  while(performance.now()-started<180000){
   if(signal.aborted)throw Error("Conversa cancelada.");
   const response=await chatApi("mia_chat_poll",{id});
   if(signal.aborted)throw Error("Conversa cancelada.");
   if(response?.state==="complete"){completed=true;return {...response,conversationId:id};}
   if(!["pending","leased"].includes(response?.state))throw Error("A MIA não conseguiu concluir a resposta. Tente novamente.");
   const elapsed=performance.now()-started;
   await waitForMiaPoll(Math.min(miaPollDelay(elapsed),Math.max(0,180000-elapsed)),signal);
  }
  throw Error("O motor demorou mais do que o esperado. Tente novamente.");
 }finally{
  if(!completed)try{await chatApi("mia_chat_cancel",{id})}catch{/* job expires automatically */}
 }
}

export async function miaChatStatus(actor:string){return api("mia_chat_status",{},undefined,actor);}
