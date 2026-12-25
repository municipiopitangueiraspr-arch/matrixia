import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Clock, Cloud, ClipboardList, MapPin, RefreshCw, AlertCircle, ChevronDown, CheckCircle2 } from "lucide-react";
import { contactAgenda, municipalToday, type ContactTask } from "@/lib/acsFieldContacts";
import { listFollowups } from "@/lib/acsFieldFollowups";
import { searchList, type SearchTask } from "@/lib/healthSearch";
import { demands, type Demand } from "@/lib/healthDemands";
import { report, type Report } from "@/lib/acsReports";
import { getAcsGovernanceSurface, type AcsGovernanceTaskId } from "@/lib/acsGovernanceCatalog";
import type { FieldDraftSummary, MovementNotice, FamilyMoveNotice, AcsFieldNotice } from "@/lib/acsFieldDrafts";
import type { AcsScreen } from "./AcsSidebar";
import { movementLabel } from "./AcsMovementPanel";

type Context = {microarea_name?:string;microarea_code?:string;team_name?:string;establishment_name?:string;map_version_id?:string|null};
type Props = {
 tasks:readonly string[];context:Context|null;online:boolean;busy:boolean;summaries:FieldDraftSummary[];
 movements:MovementNotice[];familyMoves:FamilyMoveNotice[];notices:AcsFieldNotice[];
 draftError?:string;noticeError?:boolean;noticeLoading?:boolean;
 onNavigate:(screen:AcsScreen)=>void;onStartJourney:(id:AcsGovernanceTaskId)=>void;onResume:(id:string)=>void;onRefresh?:()=>void;
};
type FetchState<T>={status:"loading"|"ready"|"error";data?:T};
type Preview={overdue:ContactTask[];today:ContactTask[];future:ContactTask[];search:SearchTask[];followups:unknown[];demands:Demand[];production:Report};
const pageLimit=100;
const dayFormat=(d:string)=>{const value=new Date(d.slice(0,10)+"T12:00:00Z");return Number.isNaN(value.getTime())?"Data não informada":new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeZone:"UTC"}).format(value)};
const pageCount=(items:readonly unknown[])=>items.length>pageLimit?"100+":String(items.length);
const flowLabel:Record<FieldDraftSummary["flow"],string>={DOMICILIO:"Domicílio",FAMILIA:"Família",PESSOA:"Pessoa"};
const statusLabel=(status:string)=>status==="PENDENTE"?"Aguardando decisão":status==="REJEITADO"?"Rejeitado":"Registrado";
function Count({state}:{state?:FetchState<unknown[]>}){
 if(!state||state.status==="loading")return <span className="acs-preview-value" role="status">Consultando…</span>;
 if(state.status==="error")return <span className="acs-preview-value acs-preview-error">Indisponível</span>;
 return <strong className="acs-preview-number">{pageCount(state.data??[])}</strong>;
}
export function AcsWorkDeskPage({tasks,context,online,busy,summaries,movements,familyMoves,notices,draftError,noticeError,noticeLoading,onNavigate,onStartJourney,onResume,onRefresh}:Props){
 const [revision,reload]=useState(0);
 const [preview,setPreview]=useState<Partial<{[K in keyof Preview]:FetchState<Preview[K]>}>>({});
 const [showAll,setShowAll]=useState(false);
 const has=(...ids:string[])=>ids.some(id=>tasks.includes(id));
 const canAgenda=has("acs.visita.consultar","acs.visita.registrar","acs.visita.reprogramar");
 const canSearch=has("acs.busca.registrar","acs.busca.consultar");
 const canFollowup=has("acs.acompanhamento.registrar","acs.acompanhamento.consultar");
 const canDemands=has("acs.demanda.consultar");
 const canReport=has("acs.relatorio.consultar","acs.relatorio.exportar");
 const canDraft=has("acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa");
 const canTerritory=has("acs.territorio.consultar","acs.territorio.reconhecer");
 const canNotice=has("acs.cadastro.movimentar","acs.cadastro.obito","acs.cadastro.familia_pessoa");
 const today=municipalToday();
 useEffect(()=>{
  let active=true;
  setPreview({});
  if(!online)return;
  function fetch<K extends keyof Preview>(key:K,request:()=>Promise<Preview[K]>){
   setPreview(p=>({...p,[key]:{status:"loading"}}));
   void Promise.resolve().then(request).then(data=>{if(!active)return;if(key!=="production"&&!Array.isArray(data))throw Error("Consulta inválida.");if(key==="production"&&(!data||typeof data!=="object"||!("visits_realized" in data)||typeof data.visits_realized!=="number"))throw Error("Resumo inválido.");setPreview(p=>({...p,[key]:{status:"ready",data}}))}).catch(()=>{if(active)setPreview(p=>({...p,[key]:{status:"error"}}))});
  }
  if(canAgenda){fetch("overdue",()=>contactAgenda(0,"ATRASADO"));fetch("today",()=>contactAgenda(0,"HOJE"));fetch("future",()=>contactAgenda(0,"PROXIMO"));}
  if(canSearch)fetch("search",()=>searchList(undefined,0,"ABERTA"));
  if(canFollowup)fetch("followups",()=>listFollowups(undefined,0,"ABERTO"));
  if(canDemands)fetch("demands",()=>demands(false,0,"ATIVAS"));
  if(canReport)fetch("production",()=>report(false,null,today,today));
  return()=>{active=false;};
 },[online,tasks.join(","),context?.microarea_code,context?.map_version_id,today,revision]);
 const journeys=getAcsGovernanceSurface(tasks,"JORNADA");
 const quick=["acs.visita.registrar","acs.visita.agendar","acs.cadastro.domicilio","acs.territorio.reconhecer"] as const;
 const shortcuts=quick.flatMap(id=>journeys.find(j=>j.id===id)??[]);
 const extra=journeys.filter(j=>!quick.some(id=>id===j.id));
 function agenda(){
  if(has("acs.visita.consultar"))onNavigate("missions");
  else if(has("acs.visita.reprogramar"))onStartJourney("acs.visita.reprogramar");
  else onNavigate("missions");
 }
 function openSearch(){has("acs.busca.consultar")?onNavigate("search"):onStartJourney("acs.busca.registrar")}
 function openFollowup(){onNavigate("followups")}
 const production=preview.production?.status==="ready"?preview.production.data:undefined;
 const unread=preview.demands?.status==="ready"?preview.demands.data?.filter(d=>d.unread):undefined;
 const failed=Object.values(preview).some(p=>p.status==="error");
 return <div className="acs-work acs-desk">
  <header className="acs-page-heading"><div><span className="section-kicker">Operação de campo · {dayFormat(today)}</span><h2>Mesa de trabalho</h2><p>O que preciso fazer hoje?</p></div><button className="acs-secondary" onClick={()=>{reload(v=>v+1);onRefresh?.()}} disabled={!online}><RefreshCw size={17}/>Atualizar mesa</button></header>
  <section className="acs-desk-context" aria-label="Território e sincronização">
   <div><MapPin size={23}/><span><strong>{context?.microarea_name||"Minha microárea"}</strong><small>{[context?.microarea_code,context?.team_name,context?.establishment_name].filter(Boolean).join(" · ")||"Contexto autorizado pelo servidor"}</small>{context?.map_version_id===null&&<small>Mapa operacional ainda não publicado. Solicite a publicação à gestão.</small>}</span>{canTerritory&&<button className="acs-secondary" onClick={()=>has("acs.territorio.consultar")?onNavigate("territory"):onStartJourney("acs.territorio.reconhecer")}>Meu território <ArrowRight size={16}/></button>}</div>
   <div><Cloud size={23}/><span><strong>{online?"Conectado":"Sem internet"}</strong><small>{online?"As consultas desta mesa usam o servidor.":"Consulte a situação dos dados neste dispositivo."}</small></span><button className="acs-secondary" onClick={()=>onNavigate("sync")}>Sincronização</button></div>
  </section>
  {(canAgenda||canSearch||canFollowup||canDraft||canDemands)&&<section aria-label="Prioridades de trabalho"><h3>Para acompanhar hoje</h3><p className="acs-desk-hint">As listas de trabalho exibem até 100 registros por página. “100+” indica que há mais registros.</p>
   <div className="acs-priorities">
    {canAgenda&&<><button className="acs-priority acs-priority--warning" onClick={agenda}><Clock size={20}/><Count state={preview.overdue}/><span>Visitas e retornos atrasados</span></button><button className="acs-priority" onClick={agenda}><CalendarDays size={20}/><Count state={preview.today}/><span>Visitas e retornos de hoje</span></button><button className="acs-priority" onClick={agenda}><CalendarDays size={20}/><Count state={preview.future}/><span>Agenda futura</span></button></>}
    {canDraft&&<a className="acs-priority" href="#acs-resume"><ClipboardList size={20}/>{busy?<span role="status">Consultando…</span>:draftError?<span>Indisponível</span>:<strong className="acs-preview-number">{summaries.length}</strong>}<span>Cadastros em andamento (rascunhos)</span></a>}
    {canSearch&&<button className="acs-priority" onClick={openSearch}><AlertCircle size={20}/><Count state={preview.search}/><span>Buscas ativas abertas</span></button>}
    {canFollowup&&<button className="acs-priority" onClick={openFollowup}><ClipboardList size={20}/><Count state={preview.followups}/><span>Acompanhamentos abertos</span></button>}
    {canDemands&&<button className="acs-priority" onClick={()=>onNavigate("referrals")}><ClipboardList size={20}/><Count state={preview.demands}/><span>Minhas solicitações ativas</span></button>}
   </div>
   {failed&&<p className="acs-desk-message" role="alert">Algumas consultas não foram confirmadas. Atualize a mesa para tentar novamente; as atividades autorizadas continuam disponíveis.</p>}
  </section>}
  {canAgenda&&<section className="acs-desk-panel"><div className="acs-desk-heading"><h3>Agenda de campo</h3><button className="acs-secondary" onClick={agenda}>Minha agenda <ArrowRight size={16}/></button></div>
   {(["overdue","today"] as const).map(key=><div key={key}><h4>{key==="overdue"?"Em atraso":"Hoje"}</h4>{preview[key]?.status==="ready"?preview[key]?.data?.length?<ul className="acs-desk-list">{preview[key]!.data!.slice(0,3).map(item=><li key={item.id}><span><strong>{item.label}</strong><small>{item.kind==="RETORNO"?"Retorno":"Visita"} · {dayFormat(item.due_date)}</small></span><button className="acs-secondary" onClick={agenda}>Abrir agenda</button></li>)}</ul>:<p>Nenhuma tarefa {key==="overdue"?"vencida":"para hoje"}.</p>:<p role="status">{preview[key]?.status==="error"?"Consulta indisponível.":"Consultando…"}</p>}</div>)}
  </section>}
  {canSearch&&<section className="acs-desk-panel"><div className="acs-desk-heading"><h3>Buscas abertas · próximas ações</h3><button className="acs-secondary" onClick={openSearch}>Ver buscas <ArrowRight size={16}/></button></div>{preview.search?.status==="ready"?preview.search.data?.length?<ul className="acs-desk-list">{preview.search.data.slice(0,3).map(item=><li key={item.task_id}><span><strong>{item.label}</strong><small>Prazo: {dayFormat(item.due_date)}</small></span><span className="acs-desk-hint">{item.due_date<today?"Em atraso":item.due_date===today?"Hoje":"Próxima"}</span></li>)}</ul>:<p>Nenhuma busca aberta.</p>:<p role="status">{preview.search?.status==="error"?"Consulta indisponível.":"Consultando…"}</p>}</section>}
  <section><h3>Iniciar atividade</h3>{!journeys.length?<p>Nenhuma jornada de execução foi atribuída. Consulte as áreas de retaguarda autorizadas ou solicite configuração ao gestor da Saúde.</p>:<>
   <div className="acs-action-grid">{shortcuts.map(j=><button key={j.id} onClick={()=>onStartJourney(j.id)}><strong>{j.label}</strong><span>{j.description}</span><ArrowRight size={17}/></button>)}</div>
   {!!extra.length&&<>{shortcuts.length>0&&<button className="acs-secondary acs-desk-extra" aria-expanded={showAll||shortcuts.length===0} onClick={()=>setShowAll(v=>!v)}><ChevronDown size={17}/>{showAll?"Ocultar outras jornadas":"Todas as outras jornadas"}</button>}{(showAll||shortcuts.length===0)&&<div className="acs-action-grid">{extra.map(j=><button key={j.id} onClick={()=>onStartJourney(j.id)}><strong>{j.label}</strong><span>{j.description}</span></button>)}</div>}</>}
  </>}</section>
  {canDraft&&<section id="acs-resume" className="acs-desk-panel"><h3>Continuar atividade</h3><p>Retome as entrevistas salvas no servidor.</p>{busy?<p role="status">Consultando entrevistas…</p>:draftError?<p role="alert">Não foi possível consultar entrevistas. Atualize a mesa para tentar novamente.</p>:!summaries.length?<p>Nenhuma entrevista pendente.</p>:<ul className="acs-desk-list">{summaries.map(d=><li key={d.id}><span><strong>{flowLabel[d.flow]}</strong><small>Atualizado em {new Date(d.updated_at).toLocaleString("pt-BR")}</small></span><button className="acs-primary" disabled={busy} onClick={()=>onResume(d.id)}>Retomar entrevista</button></li>)}</ul>}</section>}
  {(canNotice||canDemands)&&<section className="acs-desk-panel"><h3>Notificações e devolutivas</h3>{noticeLoading&&canNotice&&<p role="status">Consultando notificações…</p>}{noticeError&&canNotice&&<p role="alert">Parte das notificações está indisponível. Atualize a mesa para tentar novamente.</p>}
   {!noticeLoading&&!noticeError&&canNotice&&!movements.length&&!familyMoves.length&&!notices.length&&<p>Nenhuma devolutiva de cadastro disponível.</p>}
   <ul className="acs-desk-list">{movements.map(m=><li key={m.id}><span><strong>{movementLabel(m.kind)}</strong><small>{dayFormat(m.created_at)} · {statusLabel(m.status)}</small></span></li>)}{familyMoves.map(m=><li key={m.id}><span><strong>Mudança da família</strong><small>{dayFormat(m.created_at)} · {statusLabel(m.status)}</small></span></li>)}{notices.map(n=><li key={n.id}><span><strong>{n.kind==="TRANSFERENCIA_ENCERRADA"?"Vínculo encerrado por transferência":n.kind==="IDENTIDADE_RESOLVIDA"?"Revisão de identidade resolvida":"Revisão de identidade rejeitada"}</strong><small>{dayFormat(n.created_at)}</small></span></li>)}</ul>
   {canDemands&&<><p>{unread?unread.length? "Há novas devolutivas na página consultada.":"Nenhuma devolutiva nova na página consultada.":preview.demands?.status==="error"?"Não foi possível verificar novas devolutivas.":"Consultando devolutivas…"}</p><button className="acs-secondary" onClick={()=>onNavigate("referrals")}>Minhas solicitações</button></>}
  </section>}
  {canReport&&<section className="acs-desk-panel"><div className="acs-desk-heading"><h3>Resumo da produção · hoje</h3><button className="acs-secondary" onClick={()=>onNavigate("reports")}>Relatórios <ArrowRight size={16}/></button></div>{production?<><div className="acs-desk-production"><div><CheckCircle2 size={18}/><strong>{production.visits_realized}</strong><span>Visitas presenciais realizadas</span></div><div><strong>{production.contacts}</strong><span>Contatos registrados</span></div><div><strong>{production.households}</strong><span>Domicílios canônicos (posição atual)</span></div></div><p>Dados locais da MatrixIA; não são produção oficial transmitida.</p></>:<p role="status">{preview.production?.status==="error"?"Resumo indisponível.":"Consultando produção…"}</p>}</section>}
 </div>;
}
