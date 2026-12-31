import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowLeft,Download,RefreshCw,BarChart3,Clock3,Building2} from "lucide-react";
import {api} from "./api";
import {periodGroups,currentGroups,structureGroups,numberText,reportCsv,type HealthReport} from "./health-report-model";
import "./acs-workspace.css";
import "./health-report-s15.css";
type Dates={from:string;to:string};
type Section="production"|"pending"|"structure";
const formatDay=(x:string)=>x.split("-").reverse().join("/");
const options=[{key:"production",label:"Produção",Icon:BarChart3},{key:"pending",label:"Pendências",Icon:Clock3},{key:"structure",label:"Estrutura",Icon:Building2}] as const;
export function HealthReportWorkspace({actor,back}:{actor:string;back:()=>void}){
 const [range,setRange]=useState<Dates>({from:"",to:""}),[data,setData]=useState<HealthReport|null>(null),[today,setToday]=useState(""),[section,setSection]=useState<Section>("production"),[busy,setBusy]=useState(true),[error,setError]=useState("");
 const live=useRef(false),sequence=useRef(0),applied=useRef<Dates|null>(null),pending=useRef(false);
 const fetchReport=useCallback(async(next:Dates|null=applied.current,download=false,quiet=false)=>{
  if(document.hidden&&!download)return;
  const n=++sequence.current;pending.current=true;if(!quiet){setBusy(true);setData(null)}setError("");
  try{
   const report:HealthReport=await api("health_integrated_report",next??{},undefined,actor);
   if(!live.current||n!==sequence.current||document.hidden)return;
   if(report.scope!=="municipal"||!report.period||!report.current||typeof report.today!=="string")throw Error("Não foi possível confirmar os indicadores.");
   const dates={from:report.from,to:report.to};if(!applied.current||next!==applied.current)setRange(dates);
   applied.current=dates;setToday(report.today);setData(report);
   if(download){
    const url=URL.createObjectURL(new Blob([reportCsv(report)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="matrixia-saude-"+report.from+"_"+report.to+".csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   }
  }catch(e){if(live.current&&n===sequence.current){setData(null);setError((e as Error).message||"Não foi possível consultar os indicadores.")}}
  finally{if(live.current&&n===sequence.current){pending.current=false;setBusy(false)}}
 },[actor]);
 useEffect(()=>{
  live.current=true;applied.current=null;setData(null);void fetchReport(null);
  const refresh=()=>{if(!document.hidden&&!pending.current)void fetchReport(applied.current,false,true)};
  const focus=()=>{if(!document.hidden){++sequence.current;pending.current=false;setData(null);void fetchReport(applied.current)}};
  const visibility=()=>{if(document.hidden){++sequence.current;pending.current=false;setData(null);setBusy(true)}else focus()};
  const timer=window.setInterval(refresh,15000);window.addEventListener("focus",focus);document.addEventListener("visibilitychange",visibility);
  return()=>{live.current=false;++sequence.current;window.clearInterval(timer);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",visibility)};
 },[fetchReport]);
 const groups=section==="production"?periodGroups:section==="pending"?currentGroups:structureGroups;
 const dirty=!!data&&(range.from!==data.from||range.to!==data.to);
 const invalid=!range.from||!range.to||range.from>range.to||!!today&&range.to>today||Date.parse(range.to)-Date.parse(range.from)>365*86400000;
 return <section className="acs-workspace s15-workspace">
  <button className="quiet-back" onClick={back}><ArrowLeft size={18}/> Espaço MIA</button>
  <header className="acs-heading s15-header"><div><span className="acs-eyebrow">Saúde · Gestão municipal</span><h1>Relatórios e indicadores da Saúde</h1><p>O trabalho de toda a rede, em um só lugar.</p></div><button className="s15-refresh" aria-label="Atualizar relatório" title="Atualizar relatório" disabled={busy} onClick={()=>void fetchReport()}><RefreshCw size={18}/></button></header>
  <form className="s15-filter acs-card" onSubmit={e=>{e.preventDefault();if(!invalid&&!busy)void fetchReport({...range})}}>
   <label>De<input aria-label="Data inicial" type="date" required max={range.to||today||undefined} value={range.from} onChange={e=>setRange(r=>({...r,from:e.target.value}))}/></label>
   <label>Até<input aria-label="Data final" type="date" required min={range.from||undefined} max={today||undefined} value={range.to} onChange={e=>setRange(r=>({...r,to:e.target.value}))}/></label>
   <button type="submit" disabled={busy||invalid}>Consultar</button>
   <button type="button" className="s15-secondary" disabled={!data||busy||dirty} onClick={()=>void fetchReport(applied.current,true)}><Download size={17}/> Baixar CSV</button>
  </form>
  <div className="s15-scope"><span><strong>Município inteiro</strong> · Indicadores internos, sem dados pessoais</span>{data&&<span>Atualização: {formatDay(data.today)}</span>}</div>
  {error&&<div className="acs-card s15-error" role="alert"><strong>Não foi possível abrir o relatório.</strong><p>{error}</p><button onClick={()=>void fetchReport()}>Tentar novamente</button></div>}
  {busy&&!error&&<div className="acs-card acs-empty" role="status">Conferindo os dados da Saúde…</div>}
  {data&&<><nav aria-label="Recortes do relatório" className="acs-tabs s15-tabs">{options.map(({key,label,Icon})=><button key={key} type="button" aria-pressed={section===key} onClick={()=>setSection(key)}><Icon size={17}/>{label}</button>)}</nav>
   <p className="s15-period" role="status">{section==="production"?"Produção de "+formatDay(data.from)+" até "+formatDay(data.to):"Situação atual em "+formatDay(data.today)+" · independente das datas escolhidas"}{dirty&&" · Confirme o novo período em Consultar."}</p>
   <div className="s15-grid">{groups.map(group=><article className="acs-card s15-group" key={group.title}><h2>{group.title}</h2><p>{group.description}</p><dl>{group.metrics.map(([key,label])=><div key={key}><dt>{label}</dt><dd data-metric={key}>{numberText(key,(section==="production"?data.period:data.current)[key])}</dd></div>)}</dl></article>)}</div>
   <p className="s15-footnote">Os indicadores contam registros da MatrixIA, não pessoas únicas atendidas. Não representam produção oficial do SUS ou certificação de exportação. O CSV inclui produção, pendências e estrutura, sem nomes, CPF, CNS ou prontuários.</p>
  </>}
 </section>
}
