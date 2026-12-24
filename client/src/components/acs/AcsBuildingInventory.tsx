import {useEffect,useRef,useState} from "react";
import {confirmBuildingInventory,fieldBuildingProgress,type BuildingProgress} from "@/lib/acsFieldDrafts";
const label=(s:string)=>({CONCLUIDO:"Concluído",PARCIAL:"Parcial",NAO_AVALIADO:"Não aferido",NAO_RESIDENCIAL:"Não residencial"} as Record<string,string>)[s]??s;
export function AcsBuildingInventory({lot,building,map,onConfirmed}:{lot:string;building:string;map:string;onConfirmed?:()=>void}){
 const [progress,setProgress]=useState<BuildingProgress|null>(null),[count,setCount]=useState(""),[truth,setTruth]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const operation=useRef<{count:string;id:string}|null>(null);
 useEffect(()=>{let alive=true;setProgress(null);fieldBuildingProgress(lot,building,map).then(p=>{if(alive)setProgress(p)}).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Progresso indisponível.");});return()=>{alive=false}},[lot,building,map]);
 async function confirm(){if(!truth||busy||!/^\d{1,3}$/.test(count)||Number(count)<1)return;
 if(!navigator.onLine){setError("Reconecte para confirmar.");return;}
 if(operation.current?.count!==count)operation.current={count,id:crypto.randomUUID()};
 setBusy(true);setError("");try{const result=await confirmBuildingInventory(operation.current.id,lot,building,map,Number(count));setProgress(result);setTruth(false);setCount("");operation.current=null;onConfirmed?.();}catch(e){setError(e instanceof Error?e.message:"Não foi possível confirmar.");}finally{setBusy(false);}}
 return <section aria-label="Conferência de domicílios"><h4>Conferência da edificação</h4>{progress&&<p>Etapa 1: {label(progress.etapa1)} · Etapa 2: {label(progress.etapa2)} · {progress.inventario_confirmado?"Quantidade conferida":"Quantidade ainda não conferida"}</p>}
 <label>Quantos domicílios existem de fato nesta edificação?<input value={count} inputMode="numeric" onChange={e=>{setCount(e.target.value);setTruth(false)}}/></label>
 <label><input type="checkbox" checked={truth} onChange={e=>setTruth(e.target.checked)}/> Conferi presencialmente a quantidade e todos os domicílios estão identificados.</label>
 <button disabled={busy||!truth||!/^\d{1,3}$/.test(count)||Number(count)<1} onClick={confirm}>Confirmar conferência</button>
 {error&&<p role="alert">{error}</p>}</section>;
}
