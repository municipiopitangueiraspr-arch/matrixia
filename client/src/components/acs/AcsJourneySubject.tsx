import {useEffect,useRef,useState,type ReactNode} from "react";
import {supabase} from "@/lib/supabase";
import type {AcsGovernanceTaskId} from "@/lib/acsGovernanceCatalog";
import type {ContactSubject} from "@/lib/acsFieldContacts";
type Kind=Exclude<ContactSubject["kind"],"LOTE">;
type Target={id:string;label:string;context:string|null};
/** Bounded contextual chooser: never the nominal directory. */
export function AcsJourneySubject({task,kinds,onClose,children}:{task:AcsGovernanceTaskId;kinds:readonly Kind[];onClose:()=>void;children:(subject:ContactSubject)=>ReactNode}){
 const [kind,setKind]=useState<Kind>(kinds[0]),[query,setQuery]=useState(""),[results,setResults]=useState<Target[]>([]),[selected,setSelected]=useState<ContactSubject|null>(null),[busy,setBusy]=useState(false),[searched,setSearched]=useState(false),[error,setError]=useState("");
 const req=useRef(0);
 useEffect(()=>()=>{req.current++},[]);
 function reset(){req.current++;setResults([]);setBusy(false);setSearched(false);setError("");}
 async function search(){
  if(query.trim().length<3||!navigator.onLine)return;
  const ticket=++req.current;setBusy(true);setError("");setSearched(false);setResults([]);
  try{const {data,error}=await supabase.rpc("health_acs_journey_subjects",{p_task:task,p_kind:kind,p_query:query.trim()});if(error)throw error;if(ticket===req.current){setResults(Array.isArray(data)?data:[]);setSearched(true)}}
  catch{if(ticket===req.current)setError("Localização indisponível. Confira sua autorização e conexão.");}
  finally{if(ticket===req.current)setBusy(false)}
 }
 if(selected)return <section><h3>{selected.label}</h3>{children(selected)}<button onClick={()=>{setSelected(null);reset()}}>Escolher outro cadastro</button><button onClick={onClose}>Voltar à mesa</button></section>;
 return <section className="acs-journey-card"><h3>Qual cadastro você precisa localizar?</h3>{kinds.length>1&&<label>Tipo<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setQuery("");reset()}}>{kinds.map(k=><option key={k} value={k}>{({DOMICILIO:"Domicílio",FAMILIA:"Família",PESSOA:"Pessoa"})[k]}</option>)}</select></label>}
 <form onSubmit={e=>{e.preventDefault();void search()}}><label>Digite pelo menos três caracteres do nome ou referência<input value={query} maxLength={100} onChange={e=>{setQuery(e.target.value);reset()}}/></label><button disabled={busy||query.trim().length<3}>Localizar</button></form>
 {busy&&<p role="status">Procurando…</p>}{error&&<p role="alert">{error}</p>}{searched&&!results.length&&<p>Nenhum resultado na sua microárea.</p>}
 <ul>{results.map(r=><li key={r.id}><button onClick={()=>{setSelected({kind,id:r.id,label:r.label});reset()}}>{r.label}{r.context?" · "+r.context:""}</button></li>)}</ul><button onClick={onClose}>Cancelar jornada</button></section>;
}
