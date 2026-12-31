// One explicitly reviewed list, one existing grant request per recipient.
// No bulk privilege, automatic retries, or persistence of nominative payload.
export type BatchItem={subject:string;name:string;login:string;origin_id:string;activation_revision:string;origin_label:string};
export type BatchStatus="Não iniciada"|"Confirmada"|"Negada"|"Encerrada"|"A conferir";
export type BatchResult={subject:string;status:BatchStatus;intent?:string};
type Body={offer_id:string;resource_id:string;starts_at:string;ends_at:string;reason:string};
export async function runPrivateBatch(input:{selected:BatchItem[];body:Body;request:(op:string,b:Record<string,unknown>)=>Promise<unknown>;nextIntent:()=>string;canContinue:()=>boolean;update:(r:BatchResult[])=>void}){
 const {selected,body,request,nextIntent,canContinue,update}=input;
 if(selected.length<2||selected.length>10||new Set(selected.map(x=>x.subject)).size!==selected.length)throw Error("Selecione de 2 a 10 servidores distintos.");
 const rows:BatchResult[]=selected.map(x=>({subject:x.subject,status:"Não iniciada"}));
 const report=()=>update(rows.map(x=>({...x})));
 report();
 for(let i=0;i<selected.length;i++){
  if(!canContinue())break;
  const person=selected[i],intent=nextIntent();
  try{
   const r=await request("grant",{...body,recipient:person.subject,origin_id:person.origin_id,activation_revision:person.activation_revision,intent,confirmed:true}) as {intent?:string;operation?:string};
   if(r.intent!==intent||r.operation!=="grant")throw Error("Recibo ausente.");
   rows[i]={subject:person.subject,status:"Confirmada",intent};
  }catch(e){
   if((e as {status?:number})?.status===403)rows[i]={subject:person.subject,status:"Negada",intent};
   else{rows[i]={subject:person.subject,status:"A conferir",intent};report();break}
  }
  report();
 }
 return rows;
}
