import {useState} from "react";
import {CalendarDays,ClipboardCheck,Activity} from "lucide-react";
import type {Row} from "./RegistryLookup";
import "./multi-s11.css";
const stateNames:Record<string,string>={opened:"Em acompanhamento",reviewed:"Revisado",adjusted:"Ajustado",paused:"Pausado",resumed:"Retomado",completed:"Concluído",cancelled:"Cancelado"};
const day=(s:string)=>s?.slice(0,10).split("-").reverse().join("/")||"";
const date=(s:string)=>s?new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}).format(new Date(s)):"";
export function MultiPane({data,practice,closed,busy,save}:{data:Row;practice:string;closed:boolean;busy:boolean;save:(op:string,fields:Row)=>Promise<unknown>}){
 const p=data.plans?.[0],future=data.return_request;
 const [kind,setKind]=useState(""),[f,setF]=useState<Row>({goal:"",action:"",note:"",due:"",method:"",label:"",unit:"",value:"",weight_kg:"",height_cm:"",plan:p?.id??"",confirmed:false});
 const field=(k:string,label:string,type="text",required=true)=><label>{label}<input type={type} aria-label={label} inputMode={["value","weight_kg","height_cm"].includes(k)?"decimal":undefined} required={required} value={f[k]} onChange={e=>change(k,e.target.value)}/></label>;
 const area=(k:string,label:string,max=2000)=><label>{label}<textarea aria-label={label} maxLength={max} rows={3} required value={f[k]} onChange={e=>change(k,e.target.value)}/></label>;
 const change=(k:string,v:any)=>setF(x=>({...x,confirmed:false,[k]:v}));
 const open=(k:string)=>{setKind(k);setF(x=>({...x,goal:"",action:"",note:"",due:"",method:"",label:"",unit:"",value:"",weight_kg:"",height_cm:"",plan:p&&!["completed","cancelled"].includes(p.status)?p.id:"",confirmed:false}))};
 const terminal=p&&["completed","cancelled"].includes(p.status);
 const submit=()=>{if(closed||!f.confirmed)return;
  if(kind==="open")return save("ubs_multi_plan_open",{goal:f.goal});
  if(kind==="event")return save("ubs_multi_plan_event",{plan:p.id,revision:p.revision,action:f.action,note:f.note});
  if(kind==="return")return save("ubs_multi_return",{due:f.due,note:f.note,plan:f.plan||null});
  if(kind==="measure")return save("ubs_multi_measure",practice==="nutrition"?{weight_kg:f.weight_kg.replace(",","."),height_cm:f.height_cm.replace(",","."),method:f.method}:{label:f.label,unit:f.unit,value:f.value.replace(",","."),method:f.method});
 };
 return <div className="s11-pane">
  <section className="s11-section"><div className="s11-heading"><ClipboardCheck size={20}/><div><h3>Plano de cuidado</h3><p>Objetivos e evolução registrados por você.</p></div>{!closed&&(!p||!terminal)&&<button type="button" disabled={busy} className="s11-action" onClick={()=>open(p?"event":"open")}>{p?"Registrar evolução do plano":"Iniciar plano de cuidado"}</button>}</div>
   {p?<><article className="s11-record"><strong>{stateNames[p.status]??p.status}</strong><small>Iniciado em {date(p.opened_at)}</small><p>{p.goal_text}</p></article>{p.events?.map((r:Row)=><article className="s11-record" key={r.sequence_no}><strong>{stateNames[r.event_kind]??r.event_kind}</strong><small>{date(r.occurred_at)}</small><p>{r.note}</p></article>)}</>:<p className="s11-empty">Nenhum plano associado a esta consulta. Abra um se houver necessidade de continuidade.</p>}
   
   {kind==="open"&&!closed&&<form className="acs-form s11-form" onSubmit={e=>{e.preventDefault();void submit()}}>{area("goal","Objetivo do plano de cuidado")}<Confirm f={f} change={change} busy={busy} label="Confirmar plano"/></form>}
   {kind==="event"&&!closed&&p&&<form className="acs-form s11-form" onSubmit={e=>{e.preventDefault();void submit()}}><label>O que aconteceu com o plano?<select aria-label="O que aconteceu com o plano?" required value={f.action} onChange={e=>change("action",e.target.value)}><option value="">Selecione</option>{(p.status==="paused"?["resumed","cancelled"]:["reviewed","adjusted","paused","completed","cancelled"]).map(s=><option key={s} value={s}>{stateNames[s]}</option>)}</select></label>{area("note","Registro da evolução do plano")}<Confirm f={f} change={change} busy={busy} label="Confirmar evolução do plano"/></form>}
  </section>
  {practice!=="psychology"&&<section className="s11-section"><div className="s11-heading"><Activity size={20}/><div><h3>{practice==="nutrition"?"Medidas antropométricas":"Medidas e avaliação funcional"}</h3><p>Registre apenas o que foi medido ou aferido.</p></div>{!closed&&<button className="s11-action" type="button" disabled={busy} onClick={()=>open("measure")}>Registrar medida</button>}</div>
   {data.measurements?.map((m:Row)=><article className="s11-record" key={m.id}><strong>{practice==="nutrition"?[m.weight_kg!=null?m.weight_kg+" kg":null,m.height_cm!=null?m.height_cm+" cm":null].filter(Boolean).join(" · "):m.measurement_label+" · "+m.measurement_value+" "+m.unit_label}</strong><small>{date(m.recorded_at)} · {m.method_label}</small></article>)}
   {!data.measurements?.length&&<p className="s11-empty">Nenhuma medida registrada neste atendimento.</p>}
   
   {kind==="measure"&&!closed&&<form className="acs-form s11-form" onSubmit={e=>{e.preventDefault();void submit()}}><div className="s05-grid">{practice==="nutrition"?<>{field("weight_kg","Peso (kg)","text",false)}{field("height_cm","Altura (cm)","text",false)}</>:<>{field("label","Medida funcional")}{field("value","Valor aferido")}{field("unit","Unidade de medida")}</>}{field("method","Método utilizado")}</div><Confirm f={f} change={change} busy={busy} label="Confirmar medida"/></form>}
  </section>}
  <section className="s11-section"><div className="s11-heading"><CalendarDays size={20}/><div><h3>Retorno</h3><p>A recepção confirma o horário após sua solicitação.</p></div>{!closed&&!future&&<button type="button" className="s11-action" disabled={busy} onClick={()=>open("return")}>Solicitar retorno</button>}</div>
   {future?<article className="s11-record"><strong>{day(future.return_due)} · {future.target_demand_id?"Encaminhado à agenda":"Registrado; será encaminhado ao concluir"}</strong><p>{future.note}</p></article>:<p className="s11-empty">Nenhum retorno solicitado neste atendimento.</p>}
   
   {kind==="return"&&!closed&&!future&&<form className="acs-form s11-form" onSubmit={e=>{e.preventDefault();void submit()}}>{field("due","Data sugerida do retorno","date")}{area("note","Orientação reservada para continuidade",800)}{p&&!terminal&&<label>Vincular retorno ao plano<select aria-label="Vincular retorno ao plano" value={f.plan} onChange={e=>change("plan",e.target.value)}><option value="">Sem vínculo a plano</option><option value={p.id}>Plano atual</option></select></label>}<Confirm f={f} change={change} busy={busy} label="Confirmar retorno"/></form>}
  </section>
 </div>
}
function Confirm({f,change,busy,label}:{f:Row;change:(k:string,v:any)=>void;busy:boolean;label:string}){return <><label className="acs-confirm"><input type="checkbox" required checked={f.confirmed} onChange={e=>{const v=e.target.checked;change("confirmed",v)}}/> Conferi as informações e confirmo.</label><button className="primary" type="submit" disabled={busy||!f.confirmed}>{busy?"Gravando…":label}</button></>}
