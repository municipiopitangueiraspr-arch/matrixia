// Keep the initial response responsive without querying the backend dozens of times while the model warms up.
export function miaPollDelay(elapsedMs:number):number{
 return elapsedMs<12000?1500:elapsedMs<45000?3000:5000;
}
export function waitForMiaPoll(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error("Conversa cancelada."));return;}
  const abort=()=>{clearTimeout(timer);reject(Error("Conversa cancelada."));};
  const timer=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve();},ms);
  signal.addEventListener("abort",abort,{once:true});
 });
}
