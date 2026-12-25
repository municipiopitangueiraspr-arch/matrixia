import type {MiaDestination,MiaParameters} from "@/mia/space/contracts";
import {resolveAcsMiaRoute,acsAddressSearch} from "@/mia/space/domains/acs";
import {lockOfflineVault} from "@/lib/acsSecureOffline";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import type {AcsGovernanceTaskId} from "@/lib/acsGovernanceCatalog";
import {getAcsGovernanceSurface,acsContextualJourneyTasks} from "@/lib/acsGovernanceCatalog";
import {AcsSyncStatus} from "./AcsSyncStatus";
import {supabase} from "@/lib/supabase";
import {lazy,Suspense,useEffect,useRef,useState} from "react";
import ErrorBoundary from "../ErrorBoundary";
import {ModuleLoading} from "../ModuleLoading";
import type {User} from "@supabase/supabase-js";
import {CentralHeader} from "@/components/procurement/central/CentralHeader";
import {AcsSidebar,canOpenAcsScreen,type AcsScreen} from "./AcsSidebar";
import {AcsWorkDeskPage} from "./AcsWorkDeskPage";
import {clearFieldMapCache} from "@/lib/acsFieldTerritory";
import {listFieldDrafts,readFieldDraft,startFieldDraft,startHouseholdUpdate,startFamilyPerson,listMyMovements,listFieldNotifications,listMyFamilyMoves,type FamilyMoveNotice,type AcsFieldNotice,type MovementNotice,type FamilyJourneyTarget,type FieldDraft,type FieldDraftSummary} from "@/lib/acsFieldDrafts";
import "../ProcurementOperationsModule.css";
import "@/acs.css";

// Keep the shell and sync workspace available; load online journeys at invocation.
const AcsJourneySubject=lazy(()=>import("./AcsJourneySubject").then(m=>({default:m.AcsJourneySubject})));
const AcsContactHub=lazy(()=>import("./AcsContactPanel").then(m=>({default:m.AcsContactHub})));
const DemandRunner=lazy(()=>import("./HealthDemandPanel").then(m=>({default:m.DemandRunner})));
const EsusComplement=lazy(()=>import("./AcsEsusComplement").then(m=>({default:m.EsusComplement})));
const AcsGuidedVisit=lazy(()=>import("./AcsGuidedVisit").then(m=>({default:m.AcsGuidedVisit})));
const AcsReportsPanel=lazy(()=>import("./AcsReportsPanel").then(m=>({default:m.AcsReportsPanel})));
const AcsDirectory=lazy(()=>import("./AcsReportsPanel").then(m=>({default:m.AcsDirectory})));
const AcsSearchPanel=lazy(()=>import("./AcsSearchPanel").then(m=>({default:m.AcsSearchPanel})));
const HealthDemandList=lazy(()=>import("./HealthDemandPanel").then(m=>({default:m.HealthDemandList})));
const AcsRecognitionMap=lazy(()=>import("./AcsRecognitionMap").then(m=>({default:m.AcsRecognitionMap})));
const AcsFollowupPanel=lazy(()=>import("./AcsFollowupPanel").then(m=>({default:m.AcsFollowupPanel})));
const AcsAgendaPanel=lazy(()=>import("./AcsAgendaPanel").then(m=>({default:m.AcsAgendaPanel})));
const AcsFieldDraftRunner=lazy(()=>import("./AcsFieldDraftRunner").then(m=>({default:m.AcsFieldDraftRunner})));

export function AcsModuleShell({user,onBack,onLogout,initialDestination,initialParameters,initialIntentId}:{user:User;onBack:()=>void;onLogout:()=>void;initialDestination?:MiaDestination;initialParameters?:MiaParameters;initialIntentId?:string}){
 const [screen,setScreen]=useState<AcsScreen>("work"),[draft,setDraft]=useState<FieldDraft|null>(null),[summaries,setSummaries]=useState<FieldDraftSummary[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [online,setOnline]=useState(navigator.onLine),[contextReady,setContextReady]=useState(false),[contextError,setContextError]=useState(""),[contextKey,setContextKey]=useState("");
 const [fieldContext,setFieldContext]=useState<{microarea_name?:string;microarea_code?:string;team_name?:string;establishment_name?:string;map_version_id?:string|null}|null>(null);
 const [noticeError,setNoticeError]=useState(false),[noticeLoading,setNoticeLoading]=useState(false),[draftError,setDraftError]=useState("");
 const [deskRevision,setDeskRevision]=useState(0);
 const [tasks,setTasks]=useState<string[]>([]),[journey,setJourney]=useState<AcsGovernanceTaskId|null>(null);
 const [demandFocusId,setDemandFocusId]=useState<string|null>(null),[demandReturnJourney,setDemandReturnJourney]=useState<AcsGovernanceTaskId|null>(null),[demandReturnScreen,setDemandReturnScreen]=useState<AcsScreen>("work");
 const tasksRef=useRef<string[]>([]);
 const requestedRoute=useRef(false),[mapSearch,setMapSearch]=useState("");
 const [familyMoves,setFamilyMoves]=useState<FamilyMoveNotice[]>([]);
 const [notices,setNotices]=useState<AcsFieldNotice[]>([]);
 const [movements,setMovements]=useState<MovementNotice[]>([]);
 const contextKeyRef=useRef("");
 const familyPending=useRef<{target:FamilyJourneyTarget;operation:string}|null>(null);
 const updatePending=useRef<{household:string;map:string;operation:string}|null>(null);
 const alive=useRef(true),request=useRef(0),startPending=useRef<{lot:string;building:string;map:string;operation:string}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;lockOfflineVault();request.current++;startPending.current=null;updatePending.current=null;familyPending.current=null;}},[user.id]);
 useEffect(()=>{const f=()=>{setOnline(navigator.onLine);request.current++;setDraft(null);setSummaries([]);setNotices([]);setMovements([]);setFamilyMoves([]);setContextReady(false);setFieldContext(null);setTasks([]);tasksRef.current=[];setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setError("");setBusy(false);startPending.current=null;updatePending.current=null;familyPending.current=null;};window.addEventListener("online",f);window.addEventListener("offline",f);return()=>{window.removeEventListener("online",f);window.removeEventListener("offline",f)}},[]);
 useEffect(()=>{let live=true;let running=false;setContextReady(false);setContextError("");if(!online)return;
 const check=async()=>{if(running)return;running=true;try{const {data,error}=await supabase.rpc("health_acs_field_context");const effective=await supabase.rpc("municipal_governance_acs_effective_tasks");if(!live)return;const c=Array.isArray(data)?data[0]:data;if(error||effective.error||!Array.isArray(effective.data)||!c?.assignment_id||!c?.microarea_id){setContextReady(false);setFieldContext(null);setTasks([]);tasksRef.current=[];setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setContextKey("");contextKeyRef.current="";request.current++;setDraft(null);clearFieldMapCache();setContextError("Aguardando configuração de acesso. Solicite ao gestor da Saúde a conferência das suas jornadas, lotação profissional e microárea.");return;}const nextTasks=(effective.data as string[]).slice().sort(); if(JSON.stringify(tasksRef.current)!==JSON.stringify(nextTasks)){request.current++;setDraft(null);setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setScreen("work");clearFieldMapCache();} tasksRef.current=nextTasks;setTasks(nextTasks);const k=c.assignment_id+":"+c.microarea_id+":"+c.map_version_id;if(contextKeyRef.current&&contextKeyRef.current!==k){request.current++;setDraft(null);setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setScreen("work");clearFieldMapCache();}contextKeyRef.current=k;setContextKey(k);setContextError("");setFieldContext(c);setContextReady(true);}catch{if(live){setContextReady(false);setFieldContext(null);setTasks([]);tasksRef.current=[];setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);request.current++;setDraft(null);clearFieldMapCache();setContextError("Não foi possível revalidar a autorização.");}}finally{running=false}};
 void check();const timer=window.setInterval(check,60000);document.addEventListener("visibilitychange",check);return()=>{live=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",check)}},[online,user.id]);
 // MIA navigation is one-shot and only applied after the same server
 // authorization check used by the direct ACS entry. No mutation is invoked.
 useEffect(()=>{
  if(!initialDestination||requestedRoute.current||!online||!contextReady)return;
  requestedRoute.current=true;
  const next=resolveAcsMiaRoute(initialDestination,tasks,initialIntentId);
  if(!next){setError("Esta atividade não está disponível para suas permissões.");return;}
  if(next.journey){setJourney(next.journey as AcsGovernanceTaskId);setScreen("work");}
  else if(next.screen&&canOpenAcsScreen(next.screen as AcsScreen,tasks)){setScreen(next.screen as AcsScreen);}
  if(next.screen==="territory"||next.journey?.startsWith("acs.cadastro.")||next.journey==="acs.territorio.reconhecer")setMapSearch(acsAddressSearch(initialParameters));
 },[initialDestination,initialParameters,initialIntentId,online,contextReady,tasks]);
 const active=({work:"Minhas jornadas",territory:"Território e lotes",households:"Domicílios",families:"Famílias",people:"Pessoas",visits:"Visitas",followups:"Acompanhamentos",search:"Buscas ativas",missions:"Missões e agenda",referrals:"Minhas solicitações",occurrences:"Ocorrências territoriais",sync:"Sincronização offline",audit:"Pendências e auditoria",reports:"Relatórios",settings:"Catálogos e configurações"} as Record<AcsScreen,string>)[screen];
 function navigate(next:AcsScreen){setMapSearch("");if(!canOpenAcsScreen(next,tasksRef.current)){setError("Esta atividade não está disponível para suas permissões.");return;}request.current++;setJourney(null);setScreen(next);setDraft(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setError("");startPending.current=null;updatePending.current=null;familyPending.current=null;}
 function trackDemand(id:string){setDemandReturnJourney(journey);setDemandReturnScreen(screen);setDemandFocusId(id);setJourney(null);setScreen("referrals");setError("");}
 function backFromDemand(){const targetJourney=demandReturnJourney;setDemandFocusId(null);setDemandReturnJourney(null);if(targetJourney&&tasksRef.current.includes(targetJourney)){setJourney(targetJourney);setScreen("work");}else{setJourney(null);setScreen(demandReturnScreen==="referrals"?"work":demandReturnScreen);}}
 useEffect(()=>{
  if(screen!=="work"||draft||journey||!online||!contextReady)return;
  let active=true;setNoticeError(false);setNoticeLoading(true);
  const reads:Promise<unknown>[]=[];
  if(tasks.includes("acs.cadastro.movimentar")||tasks.includes("acs.cadastro.obito"))reads.push(listMyMovements().then(x=>{if(active)setMovements(x)}));
  if(tasks.includes("acs.cadastro.familia_pessoa")||tasks.includes("acs.cadastro.movimentar"))reads.push(listFieldNotifications().then(x=>{if(active)setNotices(x)}));
  if(tasks.includes("acs.cadastro.movimentar"))reads.push(listMyFamilyMoves().then(x=>{if(active)setFamilyMoves(x)}));
  void Promise.allSettled(reads).then(results=>{if(active){setNoticeError(results.some(r=>r.status==="rejected"));setNoticeLoading(false);}});
  return()=>{active=false};
 },[screen,draft,journey,user.id,online,contextReady,contextKey,tasks.join(","),deskRevision]);
 useEffect(()=>{if(screen!=="work"||draft||journey||!online||!contextReady)return;if(!tasks.some(t=>["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa"].includes(t)))return;const ticket=++request.current;setBusy(true);setDraftError("");listFieldDrafts().then(data=>{if(alive.current&&request.current===ticket)setSummaries(data)}).catch(e=>{if(alive.current&&request.current===ticket)setDraftError("Não foi possível consultar os rascunhos.");}).finally(()=>{if(alive.current&&request.current===ticket)setBusy(false)});},[screen,draft,journey,user.id,online,contextReady,contextKey,tasks.join(","),deskRevision]);
 async function openDraft(action:()=>Promise<FieldDraft>){
  if(busy||!online||!contextReady)return;const ticket=++request.current;setBusy(true);setError("");
  try{const d=await action();if(alive.current&&request.current===ticket){setDraft(d);startPending.current=null;updatePending.current=null;familyPending.current=null;}}
  catch(e){if(alive.current&&request.current===ticket)setError(e instanceof Error?e.message:"Não foi possível iniciar.");}
  finally{if(alive.current&&request.current===ticket)setBusy(false);}
 }
 function start(lot:string,building:string,map:string){
  if(!tasksRef.current.includes("acs.cadastro.domicilio"))return;
  if(!navigator.onLine){setError("Reconecte para iniciar uma entrevista.");return;}
  const p=startPending.current;if(!p||p.lot!==lot||p.building!==building||p.map!==map)startPending.current={lot,building,map,operation:crypto.randomUUID()};
  void openDraft(()=>startFieldDraft(startPending.current!.operation,lot,building,map));
 }
 function updateHousehold(household:string,map:string){
  if(!tasksRef.current.includes("acs.cadastro.atualizar_domicilio"))return;
  if(!navigator.onLine){setError("Reconecte para atualizar o domicílio.");return;}
  const p=updatePending.current;if(!p||p.household!==household||p.map!==map)updatePending.current={household,map,operation:crypto.randomUUID()};
  void openDraft(()=>startHouseholdUpdate(updatePending.current!.operation,household,map));
 }
 function familyJourney(target:FamilyJourneyTarget){
  if(!tasksRef.current.includes("acs.cadastro.familia_pessoa"))return;
  if(!navigator.onLine){setError("Reconecte para iniciar a entrevista.");return;}
  const p=familyPending.current;if(!p||JSON.stringify(p.target)!==JSON.stringify(target))familyPending.current={target,operation:crypto.randomUUID()};
  void openDraft(()=>startFamilyPerson(familyPending.current!.operation,target));
 }
 const closeJourney=()=>{setMapSearch("");request.current++;setBusy(false);setJourney(null);setDraft(null);setError("");setScreen("work")};
 const selectedJourney=journey&&tasks.includes(journey)?journey:null;
 const selectedTasks=acsContextualJourneyTasks(tasks,selectedJourney);
 const selectJourney=(id:AcsGovernanceTaskId)=>{setMapSearch("");if(!tasks.includes(id))return;request.current++;setBusy(false);setError("");setDraft(null);setJourney(id);setScreen("work")};
 const mapJourney=selectedJourney?.startsWith("acs.cadastro.")||selectedJourney==="acs.territorio.reconhecer";
 const mapView=<AcsRecognitionMap initialSearch={mapSearch} userId={user.id} onStartDraft={start} onUpdateHousehold={updateHousehold} onFamilyJourney={familyJourney}/>;
 const visitHistoryTask=tasks.includes("acs.visita.corrigir")?"acs.visita.corrigir":"acs.visita.consultar";
 const history=<AcsJourneySubject task={visitHistoryTask} kinds={["DOMICILIO","FAMILIA","PESSOA"]} onClose={closeJourney}>{subject=><AcsContactHub subject={subject} onTrackDemand={trackDemand}/>}</AcsJourneySubject>;
 const journeyContent=selectedJourney==="acs.visita.agendar"||selectedJourney==="acs.visita.registrar"?<AcsGuidedVisit mode={selectedJourney==="acs.visita.agendar"?"plan":"record"} onClose={closeJourney} allowDemand={tasks.includes("acs.demanda.criar")} onTrackDemand={trackDemand}/>:selectedJourney==="acs.visita.reprogramar"?<AcsAgendaPanel allowDemand={tasks.includes("acs.demanda.criar")} onTrackDemand={trackDemand}/>:mapJourney?mapView:selectedJourney==="acs.busca.registrar"?<AcsSearchPanel/>:selectedJourney==="acs.acompanhamento.registrar"||selectedJourney==="acs.demanda.criar"||selectedJourney==="acs.esus.complementar"?<AcsJourneySubject task={selectedJourney} kinds={selectedJourney==="acs.esus.complementar"?["DOMICILIO","FAMILIA","PESSOA"]:["PESSOA"]} onClose={closeJourney}>{subject=>selectedJourney==="acs.acompanhamento.registrar"?<AcsFollowupPanel person={subject.id} name={subject.label} onTrackDemand={trackDemand}/>:selectedJourney==="acs.demanda.criar"?<DemandRunner person={subject.id} name={subject.label} onClose={closeJourney} onTrack={trackDemand}/>:subject.kind!=="LOTE"?<EsusComplement id={subject.id} kind={subject.kind} onClose={closeJourney}/>:null}</AcsJourneySubject>:null;
 return <div className="proc-operations-shell acs-shell">
 <CentralHeader user={user} onLogout={()=>{request.current++;setDraft(null);lockOfflineVault();clearFieldMapCache();onLogout();}} onBack={()=>{if(initialIntentId){lockOfflineVault();onBack();return;}request.current++;setDraft(null);lockOfflineVault();clearFieldMapCache();onBack();}} contextArea="Saúde e Vigilância Sanitária" contextTitle="Agente Comunitário de Saúde"/>
 <div className="proc-operations-body acs-operations-body"><AcsSidebar screen={screen} onNavigate={navigate} taskIds={tasks}/><main className="proc-operations-main acs-main">
 <div className="acs-breadcrumb"><span>Saúde e Vigilância Sanitária</span><strong>/</strong><b>{active}</b></div>
 {error&&<p role="alert" className="acs-desk-message">{error}</p>}{busy&&<p role="status" className="acs-desk-status">Consultando servidor...</p>}
 <ErrorBoundary key={(contextKey||"offline")+":"+(selectedJourney||screen)+":"+tasks.join(",")} onBack={closeJourney}><Suspense fallback={<ModuleLoading compact label="Carregando atividade do ACS…"/>}>{!online?<AcsSyncStatus userId={user.id} onWork={()=>navigate("work")} onMap={()=>navigate("territory")}/>:online&&!contextReady?<section role="status" className="acs-desk-panel"><h2>{contextError?"Acesso de campo indisponível":"Confirmando acesso"}</h2><p>{contextError||"Verificando a autorização de campo..."}</p></section>:<AcsGovernanceProvider tasks={selectedTasks}><div key={(contextKey||"offline")+":"+(selectedJourney||screen)+":"+tasks.join(",")}>{draft?<AcsFieldDraftRunner key={draft.id} initial={draft} onClose={()=>setDraft(null)}/>:selectedJourney?<section><h2>{getAcsGovernanceSurface(tasks,"JORNADA").find(t=>t.id===selectedJourney)?.label}</h2><button onClick={closeJourney}>Voltar à mesa</button>{journeyContent}</section>:screen==="territory"?mapView:(["households","families","people"].includes(screen))?<AcsDirectory key={screen} kind={screen==="households"?"DOMICILIO":screen==="families"?"FAMILIA":"PESSOA"} onNew={start} onUpdate={updateHousehold} onFamilyJourney={familyJourney} onMap={()=>navigate("territory")} onTrackDemand={trackDemand}/>:screen==="sync"?<AcsSyncStatus userId={user.id} onWork={()=>navigate("work")} onMap={()=>navigate("territory")}/>:screen==="reports"?<AcsReportsPanel allowExport={tasks.includes("acs.relatorio.exportar")} onTrackDemand={trackDemand}/>:screen==="visits"?history:screen==="missions"?<AcsAgendaPanel allowDemand={tasks.includes("acs.demanda.criar")} onTrackDemand={trackDemand}/>:screen==="followups"?<AcsFollowupPanel onTrackDemand={trackDemand}/>:screen==="search"?<AcsSearchPanel/>:screen==="referrals"?<HealthDemandList focusId={demandFocusId} onBack={demandFocusId?backFromDemand:undefined}/>:screen==="work"?<AcsWorkDeskPage tasks={tasks} context={fieldContext} online={online} busy={busy} summaries={summaries} movements={movements} familyMoves={familyMoves} notices={notices} noticeError={noticeError} noticeLoading={noticeLoading} draftError={draftError} onRefresh={()=>setDeskRevision(r=>r+1)} onNavigate={navigate} onStartJourney={selectJourney} onResume={id=>void openDraft(()=>readFieldDraft(id))}/>:
 <section className="acs-desk-panel"><h2>Atividade indisponível</h2><p>Confira as jornadas liberadas para sua atuação.</p><button onClick={()=>navigate("work")}>Voltar à mesa</button></section>}
</div></AcsGovernanceProvider>}</Suspense></ErrorBoundary>
 </main></div></div>;
}
