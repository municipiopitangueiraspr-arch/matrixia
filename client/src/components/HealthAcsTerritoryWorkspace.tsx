import {AcsTerritoryObservationsAdmin} from "./AcsTerritoryObservationsAdmin";
import {AcsCanonicalAreaMap} from "./AcsCanonicalAreaMap";
import {AcsFamilyMoveReviewPanel} from "./acs/AcsFamilyMoveReviewPanel";
import {AcsIdentityReviewPanel} from "./acs/AcsIdentityReviewPanel";
import {AcsDeathReviewPanel} from "./acs/AcsDeathReviewPanel";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useDialog } from "@/contexts/DialogContext";
type Area={id:string;code:string;name:string;active:boolean;teamId:string|null};
type Professional={id:string;fullName:string;active:boolean};
type Lot={id:string;registry_code:string|null;registration_status:string;microarea_id:string|null;version:number};
type LotPage={items:Lot[];total:number;offset:number;limit:number};
type Assignment={id:string;professional_id:string;microarea_id:string|null;valid_from:string;valid_until:string|null;active:boolean};
type Props={areas:Area[];professionals:Professional[];municipalityId:string;today:string;onReload:()=>void;clinicalManager?:boolean};
export function HealthAcsTerritoryWorkspace({areas,professionals,municipalityId,today,onReload,clinicalManager=false}:Props){
 const {confirm}=useDialog();
 const [search,setSearch]=useState(""),[query,setQuery]=useState(""),[offset,setOffset]=useState(0);
 const [page,setPage]=useState<LotPage>({items:[],total:0,offset:0,limit:100}),[assignments,setAssignments]=useState<Assignment[]>([]);
 const [area,setArea]=useState(""),[professional,setProfessional]=useState(""),[from,setFrom]=useState(today),[until,setUntil]=useState("");
 const [selected,setSelected]=useState<Lot|null>(null),[target,setTarget]=useState(""),[reason,setReason]=useState("");
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[refresh,setRefresh]=useState(0);
 const eligibleAreas=areas.filter(a=>a.active), assignableAreas=eligibleAreas.filter(a=>a.teamId);
 useEffect(()=>{let current=true;setLoading(true);setError("");
   void Promise.all([supabase.rpc("health_acs_admin_lots",{p_offset:offset,p_limit:100,p_area:null,p_search:query||null}),
      supabase.from("health_professional_assignments").select("id,professional_id,microarea_id,valid_from,valid_until,active").eq("municipality_id",municipalityId).eq("role_id","ACS").eq("active",true).order("valid_from",{ascending:true}).limit(1000)])
     .then(([lots,links])=>{if(!current)return;if(lots.error||links.error)throw (lots.error||links.error);setPage(lots.data as LotPage);setAssignments((links.data||[]) as Assignment[]);})
     .catch((e)=>{if(current){setError(e.message||"Não foi possível consultar os vínculos.");setPage({items:[],total:0,offset:0,limit:100});setAssignments([]);}})
     .finally(()=>{if(current)setLoading(false);});return()=>{current=false;};
 },[municipalityId,offset,query,refresh]);
 const reload=()=>{setRefresh(x=>x+1);onReload();};
 const areaName=(id:string|null)=>{const a=areas.find(x=>x.id===id);return a?`${a.code} — ${a.name}`:"Sem microárea";};
 const professionalName=(id:string)=>professionals.find(p=>p.id===id)?.fullName||"Profissional vinculado";
 async function reviewLot(){
   if(!selected||!reason.trim()||target=== (selected.microarea_id||""))return;
   if(!(await confirm(`Confirmar ${target?"vínculo do lote à microárea "+areaName(target):"desvinculação do lote"}? O histórico será preservado.`,{title:"Revisão territorial",confirmLabel:"Confirmar"})))return;
   setBusy(true);setError("");setMessage("");
   try{const r=await supabase.rpc("health_review_lot_area",{p_operacao:crypto.randomUUID(),p_lote:selected.id,p_area:target||null,p_versao:selected.version,p_justificativa:reason.trim()});
     if(r.error)throw r.error;setMessage("Decisão territorial registrada.");setSelected(null);setReason("");reload();
   }catch(e){setError(e instanceof Error?e.message:String((e as {message?:string})?.message||"Não foi possível registrar a decisão. Recarregue e confira."));}finally{setBusy(false);}
 }
 async function assignArea(){
   if(!professional||!area||!from||(until&&until<from))return;
   if(!(await confirm(`Vincular ${professionalName(professional)} à microárea ${areaName(area)} com vigência a partir de ${from}?`,{title:"Atribuição ACS",confirmLabel:"Vincular"})))return;
   setBusy(true);setError("");setMessage("");
   try{const r=await supabase.rpc("health_acs_assign_area",{p_profissional:professional,p_microarea:area,p_valid_from:from,p_valid_until:until||null});if(r.error)throw r.error;setMessage("Atribuição ACS registrada.");setProfessional("");setUntil("");reload();}
   catch(e){setError(String((e as {message?:string})?.message||e));}finally{setBusy(false);}
 }
 async function endAssignment(a:Assignment){
   if(!(await confirm("Encerrar o vínculo? O histórico permanece registrado e o acesso territorial vigente será retirado.",{title:"Encerrar atribuição ACS",confirmLabel:"Encerrar"})))return;
   setBusy(true);setMessage("");setError("");
   const end=a.valid_until&&a.valid_until<today?a.valid_until:(a.valid_from>today?a.valid_from:today);
   try{const r=await supabase.from("health_professional_assignments").update({active:false,valid_until:end}).eq("id",a.id).eq("municipality_id",municipalityId).eq("role_id","ACS").eq("active",true).select("id").maybeSingle();
     if(r.error||!r.data)throw r.error||new Error("Vínculo alterado; recarregue.");setMessage("Vínculo encerrado.");reload();
   }catch(e){setError(String((e as {message?:string})?.message||e));}finally{setBusy(false);}
 }
 return <section className="territory-list-panel" aria-label="Vínculos territoriais ACS">
  <AcsCanonicalAreaMap areas={areas} onReload={reload}/><AcsTerritoryObservationsAdmin areas={areas}/><h2>Vincular lotes individualmente</h2><p>Escolha o lote cadastrado e sua microárea. Os vínculos são independentes das versões de mapa; nenhuma zona legada será convertida automaticamente.</p>
  {error&&<p role="alert" className="territory-error">{error}</p>}{message&&<p role="status">{message}</p>}
  <form onSubmit={e=>{e.preventDefault();setOffset(0);setQuery(search.trim());}}>
   <label>Buscar lote por código ou UUID <input value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <button type="submit" disabled={busy}>Buscar</button>
  </form>
  {loading?<p role="status">Carregando lotes e atribuições…</p>:<><p>{page.total} lote(s) · página {Math.floor(offset/100)+1}</p>
   <ul>{page.items.map(l=><li key={l.id}><button type="button" disabled={busy} onClick={()=>{setSelected(l);setTarget(l.microarea_id||"");setReason("");}}>{l.registry_code||l.id} · {l.registration_status} · {areaName(l.microarea_id)}</button></li>)}</ul>
   <button type="button" disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-100))}>Anterior</button>{" "}
   <button type="button" disabled={busy||offset+100>=page.total} onClick={()=>setOffset(offset+100)}>Próxima</button></>}
  {selected&&<form onSubmit={e=>{e.preventDefault();void reviewLot();}}><h3>Revisar lote {selected.registry_code||selected.id}</h3>
    <label>Microárea <select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Sem microárea (desvincular)</option>{eligibleAreas.map(a=><option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></label>
    <label>Motivo da revisão <textarea value={reason} onChange={e=>setReason(e.target.value)} required/></label>
    <button type="submit" disabled={busy||!reason.trim()||target===(selected.microarea_id||"")}>Registrar decisão</button>{" "}
    <button type="button" onClick={()=>setSelected(null)}>Cancelar</button>
  </form>}
  <hr/><h2>Atribuir ACS à microárea</h2><p>O profissional precisa possuir conta ativa vinculada ao município. A microárea deve estar ativa e pertencer a uma equipe. Atribuições futuras não liberam acesso antes da vigência.</p>
  <form onSubmit={e=>{e.preventDefault();void assignArea();}}>
   <label>Profissional <select value={professional} onChange={e=>setProfessional(e.target.value)} required><option value="">Selecione</option>{professionals.filter(p=>p.active).map(p=><option value={p.id} key={p.id}>{p.fullName}</option>)}</select></label>
   <label>Microárea <select value={area} onChange={e=>setArea(e.target.value)} required><option value="">Selecione</option>{assignableAreas.map(a=><option value={a.id} key={a.id}>{a.code} — {a.name}</option>)}</select></label>
   <label>Início <input type="date" value={from} onChange={e=>setFrom(e.target.value)} required/></label>
   <label>Término opcional <input type="date" min={from} value={until} onChange={e=>setUntil(e.target.value)}/></label>
   <button type="submit" disabled={busy||!professional||!area||!from||(!!until&&until<from)}>Vincular ACS</button>
  </form>
  <h3>Atribuições registradas</h3>
  <ul>{assignments.map(a=><li key={a.id}>{professionalName(a.professional_id)} — {areaName(a.microarea_id)} · {a.valid_from} a {a.valid_until||"indeterminado"} · {a.valid_from>today?"Futura":a.valid_until&&a.valid_until<today?"Vencida":a.microarea_id?"Vigente":"Sem área explícita"}{" "}<button type="button" disabled={busy} onClick={()=>void endAssignment(a)}>Encerrar</button></li>)}</ul>
 {clinicalManager&&<><hr/><AcsDeathReviewPanel/><hr/><AcsIdentityReviewPanel/><hr/><AcsFamilyMoveReviewPanel/></>}
 </section>;
}
