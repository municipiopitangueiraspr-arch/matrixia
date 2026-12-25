import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabase";
import {localDueDate,municipalToday,planContact,type ContactSubject,type ContactSubjectKind} from "@/lib/acsFieldContacts";
import {AcsContactWithDemand,ScheduleFields,isScheduleValid} from "./AcsContactPanel";

type VisitTarget={id:string;label:string;context:string|null};
/** Contextual selection does not require directory access and never exports it. */
export function AcsGuidedVisit({mode,onClose,allowDemand=false,onTrackDemand}:{mode:"plan"|"record";onClose:()=>void;allowDemand?:boolean;onTrackDemand?:(id:string)=>void}){
 const [kind,setKind]=useState<Exclude<ContactSubjectKind,"LOTE">>("DOMICILIO"),[query,setQuery]=useState(""),[results,setResults]=useState<VisitTarget[]>([]),[subject,setSubject]=useState<ContactSubject|null>(null);
 const [step,setStep]=useState(0),[method,setMethod]=useState("DIAS"),[date,setDate]=useState(municipalToday()),[days,setDays]=useState("1"),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState("");
 const active=useRef(true),request=useRef(0),operation=useRef<{key:string;id:string}|null>(null),writing=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;request.current++}},[]);
 function resetSearch(){request.current++;setResults([]);setBusy(false);setError("");}
 async function search(){
  if(query.trim().length<3||!navigator.onLine)return;
  const ticket=++request.current;setBusy(true);setError("");setResults([]);
  try{const {data,error}=await supabase.rpc("health_acs_visit_subjects",{p_kind:kind,p_query:query.trim()});if(error)throw error;if(active.current&&ticket===request.current)setResults(Array.isArray(data)?data:[]);}
  catch{if(active.current&&ticket===request.current)setError("Não foi possível localizar. Confira sua autorização e conexão.");}
  finally{if(active.current&&ticket===request.current)setBusy(false);}
 }
 async function confirm(){
  if(writing.current||!subject||!isScheduleValid(method,date,days)||reason.trim().length<3)return;
  if(!navigator.onLine){setError("Reconecte antes de agendar.");return;}
  const key=JSON.stringify([subject.id,subject.kind,method,date,days,reason.trim()]);
  if(operation.current?.key!==key)operation.current={key,id:crypto.randomUUID()};
  writing.current=true;setBusy(true);setError("");
  try{const r=await planContact(operation.current.id,subject,method==="DATA"?date:null,method==="DIAS"?Number(days):null,reason.trim());if(active.current)setSaved(r.due_date);}
  catch{if(active.current)setError("Não foi possível confirmar o agendamento. Confira a conexão e a autorização; tente novamente sem alterar os dados.");}
  finally{writing.current=false;if(active.current)setBusy(false);}
 }
 if(saved)return <section className="acs-journey-card" role="status"><h2>Visita agendada</h2><p>Programada para {saved.split("-").reverse().join("/")}. A visita ainda não foi realizada.</p><button onClick={onClose}>Voltar à mesa</button></section>;
 if(mode==="record"&&subject)return <AcsContactWithDemand subject={subject} onClose={onClose} allowDemand={allowDemand} onTrackDemand={onTrackDemand}/>;
 return <section className="acs-journey-card" aria-label={mode==="plan"?"Agendar visita":"Registrar visita"}><h2>{mode==="plan"?"Agendar visita":"Registrar visita"}</h2><p>Passo {step+1} de {mode==="plan"?4:1}</p>
 {step===0&&<><label>Quem você vai visitar?<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setQuery("");resetSearch()}}><option value="DOMICILIO">Um domicílio</option><option value="FAMILIA">Uma família</option><option value="PESSOA">Uma pessoa</option></select></label>
 <label>Como você identifica {kind==="PESSOA"?"essa pessoa":kind==="FAMILIA"?"essa família":"o domicílio"}?<input value={query} onChange={e=>{setQuery(e.target.value);resetSearch()}} maxLength={100}/></label><button disabled={busy||query.trim().length<3} onClick={search}>Localizar</button>
 <ul>{results.map(r=><li key={r.id}><button type="button" onClick={()=>{setSubject({kind,id:r.id,label:r.label});setResults([]);setQuery("");setStep(1)}}>{r.label}{r.context?" · "+r.context:""}</button></li>)}</ul></>}
 {step===1&&subject&&<><h3>Quando você pretende visitar {subject.label}?</h3><ScheduleFields method={method} setMethod={setMethod} date={date} setDate={setDate} days={days} setDays={setDays}/><button disabled={!isScheduleValid(method,date,days)} onClick={()=>setStep(2)}>Continuar</button></>}
 {step===2&&<><label>Por que você precisa fazer essa visita?<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000}/></label><button disabled={reason.trim().length<3} onClick={()=>setStep(3)}>Continuar</button></>}
 {step===3&&subject&&<><h3>Confira o agendamento</h3><p>{subject.label} · {method==="DATA"?date:localDueDate(Number(days))}</p><p>{reason}</p><button disabled={busy} onClick={confirm}>Confirmar agendamento</button></>}
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Consultando...</p>}
 {step>0&&<button disabled={busy} onClick={()=>{setError("");if(step===1)setSubject(null);setStep(step-1)}}>Voltar pergunta</button>}<button disabled={busy} onClick={onClose}>Cancelar jornada</button>
 </section>;
}
