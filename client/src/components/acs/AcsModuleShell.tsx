import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import {AcsJourneySubject} from "./AcsJourneySubject";
import {AcsContactHub} from "./AcsContactPanel";
import {DemandRunner} from "./HealthDemandPanel";
import {EsusComplement} from "./AcsEsusComplement";
import type {AcsGovernanceTaskId} from "@/lib/acsGovernanceCatalog";
import {AcsGuidedVisit} from "./AcsGuidedVisit";
import {getAcsGovernanceSurface} from "@/lib/acsGovernanceCatalog";
import {AcsSyncStatus} from "./AcsSyncStatus";
import {supabase} from "@/lib/supabase";
import {AcsReportsPanel,AcsDirectory} from "./AcsReportsPanel";
import {AcsSearchPanel} from "./AcsSearchPanel";
import {HealthDemandList} from "./HealthDemandPanel";
import {useEffect,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {CentralHeader} from "@/components/procurement/central/CentralHeader";
import {AcsSidebar,type AcsScreen} from "./AcsSidebar";
import {AcsRecognitionMap} from "./AcsRecognitionMap";
import {AcsFollowupPanel} from "./AcsFollowupPanel";
import {AcsAgendaPanel} from "./AcsAgendaPanel";
import {movementLabel} from "./AcsMovementPanel";
import {AcsFieldDraftRunner} from "./AcsFieldDraftRunner";
import {clearFieldMapCache} from "@/lib/acsFieldTerritory";
import {listFieldDrafts,readFieldDraft,startFieldDraft,startHouseholdUpdate,startFamilyPerson,listMyMovements,listFieldNotifications,listMyFamilyMoves,type FamilyMoveNotice,type AcsFieldNotice,type MovementNotice,type FamilyJourneyTarget,type FieldDraft,type FieldDraftSummary} from "@/lib/acsFieldDrafts";
import "../ProcurementOperationsModule.css";
import "@/acs.css";

export function AcsModuleShell({user,onBack,onLogout}:{user:User;onBack:()=>void;onLogout:()=>void}){
 const [screen,setScreen]=useState<AcsScreen>("work"),[draft,setDraft]=useState<FieldDraft|null>(null),[summaries,setSummaries]=useState<FieldDraftSummary[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [online,setOnline]=useState(navigator.onLine),[contextReady,setContextReady]=useState(false),[contextError,setContextError]=useState(""),[contextKey,setContextKey]=useState("");
 const [tasks,setTasks]=useState<string[]>([]),[journey,setJourney]=useState<AcsGovernanceTaskId|null>(null);
 const tasksRef=useRef<string[]>([]);
 const [familyMoves,setFamilyMoves]=useState<FamilyMoveNotice[]>([]);
 const [notices,setNotices]=useState<AcsFieldNotice[]>([]);
 const [movements,setMovements]=useState<MovementNotice[]>([]);
 const contextKeyRef=useRef("");
 const familyPending=useRef<{target:FamilyJourneyTarget;operation:string}|null>(null);
 const updatePending=useRef<{household:string;map:string;operation:string}|null>(null);
 const alive=useRef(true),request=useRef(0),startPending=useRef<{lot:string;building:string;map:string;operation:string}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current++;startPending.current=null;updatePending.current=null;familyPending.current=null;}},[user.id]);
 useEffect(()=>{const f=()=>{setOnline(navigator.onLine);request.current++;setDraft(null);setSummaries([]);setNotices([]);setMovements([]);setFamilyMoves([]);setContextReady(false);setTasks([]);tasksRef.current=[];setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setError("");setBusy(false);startPending.current=null;updatePending.current=null;familyPending.current=null;};window.addEventListener("online",f);window.addEventListener("offline",f);return()=>{window.removeEventListener("online",f);window.removeEventListener("offline",f)}},[]);
 useEffect(()=>{let live=true;let running=false;setContextReady(false);setContextError("");if(!online)return;
 const check=async()=>{if(running)return;running=true;try{const {data,error}=await supabase.rpc("health_acs_field_context");const effective=await supabase.rpc("municipal_governance_acs_effective_tasks");if(!live)return;const c=Array.isArray(data)?data[0]:data;if(error||effective.error||!Array.isArray(effective.data)||!c?.assignment_id||!c?.microarea_id){setContextReady(false);setTasks([]);tasksRef.current=[];setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setContextKey("");contextKeyRef.current="";request.current++;setDraft(null);clearFieldMapCache();setContextError("Aguardando configuração de acesso. Solicite ao gestor da Saúde a conferência das suas jornadas, lotação profissional e microárea.");return;}const nextTasks=(effective.data as string[]).slice().sort(); if(JSON.stringify(tasksRef.current)!==JSON.stringify(nextTasks)){request.current++;setDraft(null);setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setScreen("work");clearFieldMapCache();} tasksRef.current=nextTasks;setTasks(nextTasks);const k=c.assignment_id+":"+c.microarea_id+":"+c.map_version_id;if(contextKeyRef.current&&contextKeyRef.current!==k){request.current++;setDraft(null);setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setScreen("work");clearFieldMapCache();}contextKeyRef.current=k;setContextKey(k);setContextError("");setContextReady(true);}catch{if(live){setContextReady(false);setTasks([]);tasksRef.current=[];setJourney(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);request.current++;setDraft(null);clearFieldMapCache();setContextError("Não foi possível revalidar a autorização.");}}finally{running=false}};
 void check();const timer=window.setInterval(check,60000);document.addEventListener("visibilitychange",check);return()=>{live=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",check)}},[online,user.id]);
 const active=({work:"Minhas jornadas",territory:"Território e lotes",households:"Domicílios",families:"Famílias",people:"Pessoas",visits:"Visitas",followups:"Acompanhamentos",search:"Buscas ativas",missions:"Missões e agenda",referrals:"Minhas solicitações",occurrences:"Ocorrências territoriais",sync:"Sincronização offline",audit:"Pendências e auditoria",reports:"Relatórios",settings:"Catálogos e configurações"} as Record<AcsScreen,string>)[screen];
 function navigate(next:AcsScreen){request.current++;setJourney(null);setScreen(next);setDraft(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setError("");startPending.current=null;updatePending.current=null;familyPending.current=null;}
 useEffect(()=>{if(screen!=="work"||draft||journey||!online||!contextReady)return;let active=true;if(tasks.includes("acs.cadastro.movimentar")||tasks.includes("acs.cadastro.obito"))listMyMovements().then(x=>{if(active)setMovements(x)}).catch(()=>{if(active)setMovements([])});if(tasks.includes("acs.cadastro.familia_pessoa")||tasks.includes("acs.cadastro.movimentar"))listFieldNotifications().then(x=>{if(active)setNotices(x)}).catch(()=>{if(active)setNotices([])});if(tasks.includes("acs.cadastro.movimentar"))listMyFamilyMoves().then(x=>{if(active)setFamilyMoves(x)}).catch(()=>{if(active)setFamilyMoves([])});return()=>{active=false;};},[screen,draft,journey,user.id,online,contextReady,contextKey,tasks.join(",")]);
 useEffect(()=>{if(screen!=="work"||draft||journey||!online||!contextReady)return;if(!tasks.some(t=>["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa"].includes(t)))return;const ticket=++request.current;setBusy(true);listFieldDrafts().then(data=>{if(alive.current&&request.current===ticket)setSummaries(data)}).catch(e=>{if(alive.current&&request.current===ticket)setError(e instanceof Error?e.message:"Não foi possível consultar.");}).finally(()=>{if(alive.current&&request.current===ticket)setBusy(false)});},[screen,draft,journey,user.id,online,contextReady,contextKey,tasks.join(",")]);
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
 const closeJourney=()=>{request.current++;setBusy(false);setJourney(null);setDraft(null);setError("");setScreen("work")};
 const selectedJourney=journey&&tasks.includes(journey)?journey:null;
 const selectedTasks=selectedJourney?[selectedJourney]:tasks;
 const selectJourney=(id:AcsGovernanceTaskId)=>{if(!tasks.includes(id))return;request.current++;setBusy(false);setError("");setDraft(null);setJourney(id);setScreen("work")};
 const mapJourney=selectedJourney?.startsWith("acs.cadastro.")||selectedJourney==="acs.territorio.reconhecer";
 const mapView=<AcsRecognitionMap userId={user.id} onStartDraft={start} onUpdateHousehold={updateHousehold} onFamilyJourney={familyJourney}/>;
 const visitHistoryTask=tasks.includes("acs.visita.corrigir")?"acs.visita.corrigir":"acs.visita.consultar";
 const history=<AcsJourneySubject task={visitHistoryTask} kinds={["DOMICILIO","FAMILIA","PESSOA"]} onClose={closeJourney}>{subject=><AcsContactHub subject={subject}/>}</AcsJourneySubject>;
 const journeyContent=selectedJourney==="acs.visita.agendar"||selectedJourney==="acs.visita.registrar"?<AcsGuidedVisit mode={selectedJourney==="acs.visita.agendar"?"plan":"record"} onClose={closeJourney}/>:selectedJourney==="acs.visita.reprogramar"?<AcsAgendaPanel/>:mapJourney?mapView:selectedJourney==="acs.busca.registrar"?<AcsSearchPanel/>:selectedJourney==="acs.acompanhamento.registrar"||selectedJourney==="acs.demanda.criar"||selectedJourney==="acs.esus.complementar"?<AcsJourneySubject task={selectedJourney} kinds={selectedJourney==="acs.esus.complementar"?["DOMICILIO","FAMILIA","PESSOA"]:["PESSOA"]} onClose={closeJourney}>{subject=>selectedJourney==="acs.acompanhamento.registrar"?<AcsFollowupPanel person={subject.id} name={subject.label}/>:selectedJourney==="acs.demanda.criar"?<DemandRunner person={subject.id} name={subject.label} onClose={closeJourney}/>:subject.kind!=="LOTE"?<EsusComplement id={subject.id} kind={subject.kind} onClose={closeJourney}/>:null}</AcsJourneySubject>:null;
 return <div className="proc-operations-shell acs-shell">
 <CentralHeader user={user} onLogout={()=>{request.current++;setDraft(null);clearFieldMapCache();onLogout();}} onBack={()=>{request.current++;setDraft(null);clearFieldMapCache();onBack();}} contextArea="Saúde e Vigilância Sanitária" contextTitle="Agente Comunitário de Saúde"/>
 <div className="proc-operations-body acs-operations-body"><AcsSidebar screen={screen} onNavigate={navigate} taskIds={tasks}/><main className="proc-operations-main acs-main">
 <div className="acs-breadcrumb"><span>Saúde e Vigilância Sanitária</span><strong>/</strong><b>{active}</b></div>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Consultando servidor...</p>}
 {!online?<AcsSyncStatus userId={user.id} onWork={()=>navigate("work")} onMap={()=>navigate("territory")}/>:online&&!contextReady?<section role="status">{contextError||"Verificando a autorização de campo..."}</section>:<AcsGovernanceProvider tasks={selectedTasks}><div key={(contextKey||"offline")+":"+(selectedJourney||screen)+":"+tasks.join(",")}>{draft?<AcsFieldDraftRunner key={draft.id} initial={draft} onClose={()=>setDraft(null)}/>:selectedJourney?<section><h2>{getAcsGovernanceSurface(tasks,"JORNADA").find(t=>t.id===selectedJourney)?.label}</h2><button onClick={closeJourney}>Voltar à mesa</button>{journeyContent}</section>:screen==="territory"?mapView:(["households","families","people"].includes(screen))?<AcsDirectory key={screen} kind={screen==="households"?"DOMICILIO":screen==="families"?"FAMILIA":"PESSOA"} onNew={start} onUpdate={updateHousehold} onFamilyJourney={familyJourney} onMap={()=>navigate("territory")}/>:screen==="sync"?<AcsSyncStatus userId={user.id} onWork={()=>navigate("work")} onMap={()=>navigate("territory")}/>:screen==="occurrences"?<section><h2>Ocorrências territoriais</h2><p>Registre o reconhecimento e a ocorrência de campo pelo lote, como contato territorial, sem criar cadastro pessoal.</p><button onClick={()=>navigate("territory")}>Escolher lote no mapa</button></section>:screen==="settings"?<section><h2>Configuração de campo</h2><p>Atribuição, catálogo de serviços e jornadas são definidos pela Secretaria de Saúde. Consulte sua microárea ou a situação da conexão.</p><button onClick={()=>navigate("territory")}>Minha área</button><button onClick={()=>navigate("sync")}>Conexão e segurança</button></section>:screen==="audit"?<section><h2>Pendências do ACS</h2><button onClick={()=>navigate("work")}>Rascunhos e movimentações</button><button onClick={()=>navigate("missions")}>Agenda e retornos</button><button onClick={()=>navigate("search")}>Buscas ativas</button><button onClick={()=>navigate("referrals")}>Minhas solicitações</button></section>:screen==="reports"?<AcsReportsPanel allowExport={tasks.includes("acs.relatorio.exportar")}/>:screen==="visits"?history:screen==="missions"?<AcsAgendaPanel/>:screen==="followups"?<AcsFollowupPanel/>:screen==="search"?<AcsSearchPanel/>:screen==="referrals"?<HealthDemandList/>:screen==="work"?<section><h2>Mesa de Trabalho</h2><p>Escolha uma jornada permitida.</p><div className="acs-action-grid">{getAcsGovernanceSurface(tasks,"JORNADA") .map(t=><button key={t.id} onClick={()=>selectJourney(t.id)}><strong>{t.label}</strong><span>{t.description}</span></button>)}</div>{tasks.some(t=>["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa"].includes(t))&&<><h2>Minhas jornadas salvas</h2><p>Retome entrevistas no dispositivo conectado. A lista não contém dados pessoais.</p>{!summaries.length&&!busy&&<p>Nenhum rascunho disponível.</p>}
 <ul>{summaries.map(d=><li key={d.id}><button disabled={busy} onClick={()=>openDraft(()=>readFieldDraft(d.id))}>Retomar entrevista · {new Date(d.updated_at).toLocaleString("pt-BR")}</button></li>)}</ul></>}{(tasks.includes("acs.cadastro.movimentar")||tasks.includes("acs.cadastro.obito"))&&<><h3>Retorno de movimentações</h3>{movements.map(m=><p key={m.id}>{movementLabel(m.kind)} · {new Date(m.created_at).toLocaleDateString("pt-BR")} · {m.status==="PENDENTE"?"Aguardando decisão":m.status==="REJEITADO"?"Rejeitado":"Registrado"}</p>)}</>}{tasks.includes("acs.cadastro.movimentar")&&<><h3>Mudanças familiares</h3>{familyMoves.map(m=><p key={m.id}>Mudança da família · {new Date(m.created_at).toLocaleDateString("pt-BR")} · {m.status==="PENDENTE"?"Aguardando gestão":m.status==="REJEITADO"?"Rejeitada":"Efetivada"}</p>)}</>}{(tasks.includes("acs.cadastro.movimentar")||tasks.includes("acs.cadastro.familia_pessoa"))&&<><h3>Notificações de cadastro</h3>{notices.map(n=><p key={n.id}>{n.kind==="TRANSFERENCIA_ENCERRADA"?"Vínculo encerrado por transferência":n.kind==="IDENTIDADE_RESOLVIDA"?"Revisão de identidade resolvida":"Revisão de identidade rejeitada"} · {new Date(n.created_at).toLocaleDateString("pt-BR")}</p>)}</>}</section>:
 <section className="acs-placeholder"><h2>{active}</h2><p>Este fluxo está bloqueado até a implantação do contrato de domínio com controle de microárea. Nenhum registro legado será gravado por esta tela.</p><button onClick={()=>navigate("territory")}>Voltar ao mapa</button></section>}
</div></AcsGovernanceProvider>}
 </main></div></div>;
}
