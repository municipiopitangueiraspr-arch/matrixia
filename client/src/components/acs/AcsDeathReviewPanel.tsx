import {useRef,useState} from "react";
import {decideDeath,listDeathReviews,type DeathReview} from "@/lib/acsFieldDrafts";
export function AcsDeathReviewPanel(){
 const [items,setItems]=useState<DeathReview[]>([]),[selected,setSelected]=useState<DeathReview|null>(null),[reason,setReason]=useState(""),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const op=useRef<{key:string;id:string}|null>(null);
 async function load(){setBusy(true);setError("");setItems([]);try{setItems(await listDeathReviews());setLoaded(true);}catch(e){setError(e instanceof Error?e.message:"Consulta indisponível.");}finally{setBusy(false);}}
 async function decide(accept:boolean){if(!selected||busy||reason.trim().length<3)return;const key=JSON.stringify([selected.id,accept,reason.trim()]);if(op.current?.key!==key)op.current={key,id:crypto.randomUUID()};setBusy(true);setError("");
 try{await decideDeath(selected.id,op.current.id,accept,reason.trim());setNotice(accept?"Óbito confirmado. O informante poderá acompanhar o resultado.":"Relato rejeitado sem alterar a situação cadastral.");setSelected(null);setReason("");await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível decidir.");}finally{setBusy(false);}}
 return <section aria-label="Revisão de óbitos"><h3>Relatos de óbito aguardando decisão</h3><p>Consulte somente os relatos do município de atuação. Confirme após verificar a informação.</p><button disabled={busy} onClick={load}>Consultar relatos</button>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {loaded&&!items.length&&!busy&&<p>Nenhum relato pendente.</p>}{items.map(i=><p key={i.id}><button disabled={busy} onClick={()=>{setSelected(i);setReason("")}}>{i.name} · {i.reported_date}</button></p>)}
 {selected&&<div><p>{selected.name}: {selected.reason}</p><label>Justificativa da decisão<textarea value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy||reason.trim().length<3} onClick={()=>decide(true)}>Confirmar óbito</button><button disabled={busy||reason.trim().length<3} onClick={()=>decide(false)}>Rejeitar relato</button><button disabled={busy} onClick={()=>setSelected(null)}>Cancelar</button></div>}</section>;
}
