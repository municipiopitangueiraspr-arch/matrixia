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
 const [screen,setScreen]=useState<AcsScreen>("territory"),[draft,setDraft]=useState<FieldDraft|null>(null),[summaries,setSummaries]=useState<FieldDraftSummary[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [online,setOnline]=useState(navigator.onLine),[contextReady,setContextReady]=useState(false),[contextError,setContextError]=useState(""),[contextKey,setContextKey]=useState("");
 const [familyMoves,setFamilyMoves]=useState<FamilyMoveNotice[]>([]);
 const [notices,setNotices]=useState<AcsFieldNotice[]>([]);
 const [movements,setMovements]=useState<MovementNotice[]>([]);
 const contextKeyRef=useRef("");
 const familyPending=useRef<{target:FamilyJourneyTarget;operation:string}|null>(null);
 const updatePending=useRef<{household:string;map:string;operation:string}|null>(null);
 const alive=useRef(true),request=useRef(0),startPending=useRef<{lot:string;building:string;map:string;operation:string}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current++;startPending.current=null;updatePending.current=null;familyPending.current=null;}},[user.id]);
 useEffect(()=>{const f=()=>{setOnline(navigator.onLine);request.current++;setDraft(null);setSummaries([]);setNotices([]);setMovements([]);setFamilyMoves([]);setContextReady(false);setError("");setBusy(false);startPending.current=null;updatePending.current=null;familyPending.current=null;};window.addEventListener("online",f);window.addEventListener("offline",f);return()=>{window.removeEventListener("online",f);window.removeEventListener("offline",f)}},[]);
 useEffect(()=>{let live=true;let running=false;setContextReady(false);setContextError("");if(!online)return;
 const check=async()=>{if(running)return;running=true;try{const {data,error}=await supabase.rpc("health_acs_field_context");if(!live)return;const c=Array.isArray(data)?data[0]:data;if(error||!c?.assignment_id||!c?.microarea_id){setContextReady(false);setContextKey("");contextKeyRef.current="";request.current++;setDraft(null);clearFieldMapCache();setContextError("Acesso de campo indisponível. Confira o vínculo com a Secretaria de Saúde.");return;}const k=c.assignment_id+":"+c.microarea_id+":"+c.map_version_id;if(contextKeyRef.current&&contextKeyRef.current!==k){request.current++;setDraft(null);clearFieldMapCache();}contextKeyRef.current=k;setContextKey(k);setContextError("");setContextReady(true);}catch{if(live){setContextReady(false);request.current++;setDraft(null);clearFieldMapCache();setContextError("Não foi possível revalidar a autorização.");}}finally{running=false}};
 void check();const timer=window.setInterval(check,60000);document.addEventListener("visibilitychange",check);return()=>{live=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",check)}},[online,user.id]);
 const active=({work:"Minhas jornadas",territory:"Território e lotes",households:"Domicílios",families:"Famílias",people:"Pessoas",visits:"Visitas",followups:"Acompanhamentos",search:"Buscas ativas",missions:"Missões e agenda",referrals:"Minhas solicitações",occurrences:"Ocorrências territoriais",sync:"Sincronização offline",audit:"Pendências e auditoria",reports:"Relatórios",settings:"Catálogos e configurações"} as Record<AcsScreen,string>)[screen];
 function navigate(next:AcsScreen){request.current++;setScreen(next);setDraft(null);setSummaries([]);setMovements([]);setNotices([]);setFamilyMoves([]);setBusy(false);setError("");startPending.current=null;updatePending.current=null;familyPending.current=null;}
 useEffect(()=>{if(screen!=="work"||draft||!online||!contextReady)return;let active=true;listMyMovements().then(x=>{if(active)setMovements(x)}).catch(()=>{if(active)setMovements([])});listFieldNotifications().then(x=>{if(active)setNotices(x)}).catch(()=>{if(active)setNotices([])});listMyFamilyMoves().then(x=>{if(active)setFamilyMoves(x)}).catch(()=>{if(active)setFamilyMoves([])});return()=>{active=false;};},[screen,draft,user.id,online,contextReady,contextKey]);
 useEffect(()=>{if(screen!=="work"||draft||!online||!contextReady)return;const ticket=++request.current;setBusy(true);listFieldDrafts().then(data=>{if(alive.current&&request.current===ticket)setSummaries(data)}).catch(e=>{if(alive.current&&request.current===ticket)setError(e instanceof Error?e.message:"Não foi possível consultar.");}).finally(()=>{if(alive.current&&request.current===ticket)setBusy(false)});},[screen,draft,user.id,online,contextReady,contextKey]);
 async function openDraft(action:()=>Promise<FieldDraft>){
  if(busy||!online||!contextReady)return;const ticket=++request.current;setBusy(true);setError("");
  try{const d=await action();if(alive.current&&request.current===ticket){setDraft(d);startPending.current=null;updatePending.current=null;familyPending.current=null;}}
  catch(e){if(alive.current&&request.current===ticket)setError(e instanceof Error?e.message:"Não foi possível iniciar.");}
  finally{if(alive.current&&request.current===ticket)setBusy(false);}
 }
 function start(lot:string,building:string,map:string){
  if(!navigator.onLine){setError("Reconecte para iniciar uma entrevista.");return;}
  const p=startPending.current;if(!p||p.lot!==lot||p.building!==building||p.map!==map)startPending.current={lot,building,map,operation:crypto.randomUUID()};
  void openDraft(()=>startFieldDraft(startPending.current!.operation,lot,building,map));
 }
 function updateHousehold(household:string,map:string){
  if(!navigator.onLine){setError("Reconecte para atualizar o domicílio.");return;}
  const p=updatePending.current;if(!p||p.household!==household||p.map!==map)updatePending.current={household,map,operation:crypto.randomUUID()};
  void openDraft(()=>startHouseholdUpdate(updatePending.current!.operation,household,map));
 }
 function familyJourney(target:FamilyJourneyTarget){
  if(!navigator.onLine){setError("Reconecte para iniciar a entrevista.");return;}
  const p=familyPending.current;if(!p||JSON.stringify(p.target)!==JSON.stringify(target))familyPending.current={target,operation:crypto.randomUUID()};
  void openDraft(()=>startFamilyPerson(familyPending.current!.operation,target));
 }
 return <div className="proc-operations-shell acs-shell">
 <CentralHeader user={user} onLogout={()=>{request.current++;setDraft(null);clearFieldMapCache();onLogout();}} onBack={()=>{request.current++;setDraft(null);clearFieldMapCache();onBack();}} contextArea="Saúde e Vigilância Sanitária" contextTitle="Agente Comunitário de Saúde"/>
 <div className="proc-operations-body acs-operations-body"><AcsSidebar screen={screen} onNavigate={navigate}/><main className="proc-operations-main acs-main">
 <div className="acs-breadcrumb"><span>Saúde e Vigilância Sanitária</span><strong>/</strong><b>{active}</b></div>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Consultando servidor...</p>}
 {!online&&screen!=="territory"&&screen!=="sync"?<AcsSyncStatus userId={user.id} onWork={()=>navigate("work")} onMap={()=>navigate("territory")}/>:online&&!contextReady?<section role="status">{contextError||"Verificando a autorização de campo..."}</section>:<div key={contextKey||"offline"}>{draft?<AcsFieldDraftRunner key={draft.id} initial={draft} onClose={()=>setDraft(null)}/>:screen==="territory"?<AcsRecognitionMap userId={user.id} onStartDraft={start} onUpdateHousehold={updateHousehold} onFamilyJourney={familyJourney}/>:(["households","families","people"].includes(screen))?<AcsDirectory key={screen} kind={screen==="households"?"DOMICILIO":screen==="families"?"FAMILIA":"PESSOA"} onNew={start} onUpdate={updateHousehold} onFamilyJourney={familyJourney} onMap={()=>navigate("territory")}/>:screen==="sync"?<AcsSyncStatus userId={user.id} onWork={()=>navigate("work")} onMap={()=>navigate("territory")}/>:screen==="occurrences"?<section><h2>Ocorrências territoriais</h2><p>Registre o reconhecimento e a ocorrência de campo pelo lote, como contato territorial, sem criar cadastro pessoal.</p><button onClick={()=>navigate("territory")}>Escolher lote no mapa</button></section>:screen==="settings"?<section><h2>Configuração de campo</h2><p>Atribuição, catálogo de serviços e jornadas são definidos pela Secretaria de Saúde. Consulte sua microárea ou a situação da conexão.</p><button onClick={()=>navigate("territory")}>Minha área</button><button onClick={()=>navigate("sync")}>Conexão e segurança</button></section>:screen==="audit"?<section><h2>Pendências do ACS</h2><button onClick={()=>navigate("work")}>Rascunhos e movimentações</button><button onClick={()=>navigate("missions")}>Agenda e retornos</button><button onClick={()=>navigate("search")}>Buscas ativas</button><button onClick={()=>navigate("referrals")}>Minhas solicitações</button></section>:screen==="reports"?<AcsReportsPanel/>:(screen==="visits"||screen==="missions")?<AcsAgendaPanel/>:screen==="followups"?<AcsFollowupPanel/>:screen==="search"?<AcsSearchPanel/>:screen==="referrals"?<HealthDemandList/>:screen==="work"?<section><h2>Minhas jornadas salvas</h2><p>Retome entrevistas no dispositivo conectado. A lista não contém dados pessoais.</p>{!summaries.length&&!busy&&<p>Nenhum rascunho disponível.</p>}
 <ul>{summaries.map(d=><li key={d.id}><button disabled={busy} onClick={()=>openDraft(()=>readFieldDraft(d.id))}>Retomar entrevista · {new Date(d.updated_at).toLocaleString("pt-BR")}</button></li>)}</ul><button onClick={()=>navigate("territory")}>Iniciar pelo mapa</button><h3>Retorno de movimentações</h3>{movements.map(m=><p key={m.id}>{movementLabel(m.kind)} · {new Date(m.created_at).toLocaleDateString("pt-BR")} · {m.status==="PENDENTE"?"Aguardando decisão":m.status==="REJEITADO"?"Rejeitado":"Registrado"}</p>)}<h3>Mudanças familiares</h3>{familyMoves.map(m=><p key={m.id}>Mudança da família · {new Date(m.created_at).toLocaleDateString("pt-BR")} · {m.status==="PENDENTE"?"Aguardando gestão":m.status==="REJEITADO"?"Rejeitada":"Efetivada"}</p>)}<h3>Notificações de cadastro</h3>{notices.map(n=><p key={n.id}>{n.kind==="TRANSFERENCIA_ENCERRADA"?"Vínculo encerrado por transferência":n.kind==="IDENTIDADE_RESOLVIDA"?"Revisão de identidade resolvida":"Revisão de identidade rejeitada"} · {new Date(n.created_at).toLocaleDateString("pt-BR")}</p>)}</section>:
 <section className="acs-placeholder"><h2>{active}</h2><p>Este fluxo está bloqueado até a implantação do contrato de domínio com controle de microárea. Nenhum registro legado será gravado por esta tela.</p><button onClick={()=>navigate("territory")}>Voltar ao mapa</button></section>}
</div>}
 </main></div></div>;
}
