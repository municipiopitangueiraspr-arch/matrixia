export function assertPreparationActive(signal?:AbortSignal){
 if(signal?.aborted)throw new Error("Preparação cancelada. Nenhum dado novo foi guardado.");
}
// Limita concorrência global por fase (sem filas aninhadas). Ao cancelar ou
// falhar, aguarda requisições já em voo, sem iniciar outras nem publicar dados.
export async function boundedPreparation<T,R>(items:readonly T[],work:(x:T)=>Promise<R>,signal?:AbortSignal,limit=5):Promise<R[]>{
 if(!Number.isInteger(limit)||limit<1||limit>6||items.length>10000)throw Error("Limite de preparação excedido.");
 assertPreparationActive(signal);
 const output:R[]=new Array(items.length);let next=0,failed=false,failure:unknown;
 const worker=async()=>{while(!failed&&!signal?.aborted&&next<items.length){
 const i=next++;try{output[i]=await work(items[i]);assertPreparationActive(signal)}catch(e){if(!failed){failed=true;failure=e}return}
 }};
 await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));assertPreparationActive(signal);if(failed)throw failure;return output;
}
