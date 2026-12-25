import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase";
import type {ContactSubject,ContactSubjectKind} from "@/lib/acsFieldContacts";
import {useAcsGovernance} from "./AcsGovernanceContext";
import {AcsContactHub} from "./AcsContactPanel";

type Target={id:string;label:string;context:string|null};
const choices:{id:ContactSubjectKind;label:string}[]=[{id:"LOTE",label:"Lote ou local do território"},{id:"DOMICILIO",label:"Domicílio"},{id:"FAMILIA",label:"Família"},{id:"PESSOA",label:"Pessoa"}];

/** Does not request any registration/directory RPC. Selected map context and
 * every visit action are independently validated server-side. */
export function AcsMapVisitEntry({lot,building,map}:{lot:string;building?:string|null;map:string}){
 const can=useAcsGovernance();
 const permitted=can("acs.visita.agendar","acs.visita.registrar","acs.visita.consultar","acs.visita.corrigir");
 if(!permitted)return null;
 return <MapVisitPicker key={lot+":"+(building??"")+":"+map} lot={lot} building={building??null} map={map}/>;
}
function MapVisitPicker({lot,building,map}:{lot:string;building:string|null;map:string}){
 const [open,setOpen]=useState(false),[kind,setKind]=useState<ContactSubjectKind>("LOTE"),[query,setQuery]=useState(""),[filter,setFilter]=useState(""),[page,setPage]=useState(0),[items,setItems]=useState<Target[]>([]),[subject,setSubject]=useState<ContactSubject|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[refresh,setRefresh]=useState(0),[online,setOnline]=useState(navigator.onLine);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update)}},[]);
 useEffect(()=>{
  let active=true;setItems([]);setError("");setBusy(false);if(!open||subject||!online)return;
  setBusy(true);
  supabase.rpc("health_acs_map_visit_subjects",{p_lot:lot,p_building:building,p_map:map,p_kind:kind,p_query:filter,p_offset:page*20}).then(r=>{
   if(!active)return;if(r.error)setError(r.error.code==="40001"?"O mapa mudou. Atualize-o antes de continuar.":"Não foi possível localizar os registros neste local. Confira a conexão e seu acesso.");
   else setItems(Array.isArray(r.data)?r.data:[]);
  },()=>{if(active)setError("Não foi possível localizar os registros neste local.")}).then(()=>{if(active)setBusy(false)});
  return()=>{active=false};
 },[open,lot,building,map,kind,filter,page,subject,refresh,online]);
 function close(){setOpen(false);setSubject(null);setItems([]);setQuery("");setFilter("");setPage(0);setError("")}
 if(!open)return <button type="button" onClick={()=>setOpen(true)}>Visitas neste local</button>;
 return <section className="acs-journey-card" aria-label="Visitas neste local"><h3>Visitas neste local</h3>
 {!online?<p>Reconecte para localizar os registros deste lote.</p>:subject?<><AcsContactHub key={subject.kind+subject.id} subject={subject} contextualDemand/><button type="button" onClick={()=>setSubject(null)}>Escolher outro local ou pessoa</button></>:<>
 <label>Quem ou o que você quer visitar?<select value={kind} onChange={e=>{setKind(e.target.value as ContactSubjectKind);setQuery("");setFilter("");setPage(0)}}>{choices.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 {kind!=="LOTE"&&<><label>Localizar pelo nome ou referência<input value={query} maxLength={100} onChange={e=>setQuery(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>{setFilter(query.trim());setPage(0);setRefresh(x=>x+1)}}>Localizar neste lote</button></>}
 {busy&&<p role="status">Localizando...</p>}{error&&<p role="alert">{error}</p>}{!busy&&!error&&!items.length&&<p>Nenhum registro disponível neste local para essa opção.</p>}
 {items.slice(0,20).map(x=><button type="button" key={x.id} onClick={()=>setSubject({id:x.id,label:x.label,kind})}>{x.label}{x.context?" · "+x.context:""}</button>)}
 {page>0&&<button type="button" disabled={busy} onClick={()=>setPage(x=>x-1)}>Página anterior</button>}{items.length>20&&<button type="button" disabled={busy} onClick={()=>setPage(x=>x+1)}>Próxima página</button>}</>}
 <button type="button" onClick={close}>Fechar visitas neste local</button></section>;
}
