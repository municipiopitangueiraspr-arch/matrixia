import {useEffect,useRef,useState} from "react";
export type Scope="admin"|"secretary";
type Event={happened_at:string;action:string;result:string;destination_label:string|null};
export type HistoryPage={events:Event[];next:string|null};
const actions:Record<string,string>={draft:"Versão preparada",publish:"Versão publicada",offer:"Jornada disponibilizada",grant:"Atribuição concedida",revoke:"Atribuição revogada",suspend:"Jornada suspensa",resume_review:"Jornada reaberta para revisão",block:"Versão bloqueada",retire:"Jornada encerrada",withdraw:"Oferta retirada",suggestion_save:"Sugestão registrada",suggestion_remove:"Sugestão retirada"};
const requests:Record<string,string>={
 request_draft:"Solicitação de preparação de versão",request_publish:"Solicitação de publicação",request_offer:"Solicitação de disponibilização",
 request_grant:"Solicitação de atribuição",request_revoke:"Solicitação de revogação",request_suspend:"Solicitação de suspensão",
 request_resume_review:"Solicitação de reabertura",request_block:"Solicitação de bloqueio",request_retire:"Solicitação de encerramento",
 request_withdraw:"Solicitação de retirada de oferta",request_suggestion_save:"Solicitação de registro de sugestão",request_suggestion_remove:"Solicitação de retirada de sugestão",
 request_unit_info:"Solicitação de consulta à unidade"
};
const results:Record<string,string>={confirmed:"Confirmada",denied:"Recusada",unknown:"Em conferência"};
const labelTime=(value:string)=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}).format(new Date(value))+" · horário municipal":"Data indisponível";
export function PrivateJourneyHistory({scope,load}:{scope:Scope;load:(b:{scope:Scope;before:string|null;limit:number})=>Promise<HistoryPage>}){
 const [data,setData]=useState<HistoryPage|null>(null),[busy,setBusy]=useState(true),[status,setStatus]=useState("Consultando…");
 const seq=useRef(0);
 async function read(before:string|null){
  const n=++seq.current;setBusy(true);setData(null);setStatus("Consultando…");
  try{const page=await load({scope,before,limit:10});if(seq.current===n){setData(page);setStatus("")}}
  catch{if(seq.current===n)setStatus("Não foi possível confirmar o histórico. Confira sua competência e tente novamente.")}
  finally{if(seq.current===n)setBusy(false)}
 }
 useEffect(()=>{void read(null);return()=>{seq.current++}},[scope,load]);
 return <section className="card g03-management" aria-label="Histórico de jornadas" aria-busy={busy}>
 <header><h2>{scope==="admin"?"Histórico administrativo":"Histórico da sua competência"}</h2><button disabled={busy} onClick={()=>void read(null)}>Atualizar histórico</button></header>
 <p>Registros da gestão de jornadas disponíveis à sua competência. A consulta não exibe dados pessoais.</p>
 {status&&<p role="status">{status}</p>}
 {data&&<>{data.events.length?<div className="g03-history">{data.events.map((e,i)=><div className="g03-row" key={i}><span><strong>{actions[e.action]||requests[e.action]||"Evento não identificado"}</strong><small>{e.destination_label?" · "+e.destination_label:" · Catálogo"}</small></span><span>{labelTime(e.happened_at)} · {results[e.result]||"Resultado indisponível"}</span></div>)}</div>:<p>Nenhum evento disponível para esta consulta.</p>}{data.next&&<button disabled={busy} onClick={()=>void read(data.next)}>Consultar anteriores</button>}</>}
 </section>;
}
