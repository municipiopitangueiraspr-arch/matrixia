import {lazy,Suspense,useEffect,useState,type ComponentProps} from "react";
import type {User} from "@supabase/supabase-js";
import type {MiaIntent,MiaParameters} from "./contracts";
import {canOpenDemandInbox} from "@/lib/healthDemands";
import {canOpenSectorNeeds} from "@/lib/healthSearch";
import ErrorBoundary from "@/components/ErrorBoundary";
import {ModuleLoading} from "@/components/ModuleLoading";

const Governance=lazy(()=>import("@/components/GovernanceModule").then(m=>({default:m.GovernanceModule})));
const Territory=lazy(()=>import("@/components/IntegratedTerritoryModule").then(m=>({default:m.IntegratedTerritoryModule})));
const HealthTerritory=lazy(()=>import("@/components/HealthTerritoryModule").then(m=>({default:m.TerritoryModule})));
const Acs=lazy(()=>import("@/components/acs/AcsModuleShell").then(m=>({default:m.AcsModuleShell})));
const Procurement=lazy(()=>import("@/components/procurement/CentralFluxosComprasModule").then(m=>({default:m.CentralFluxosComprasModule})));
const Receiving=lazy(()=>import("@/components/procurement/receiving/ReceivingAlmoxarifadoModule").then(m=>({default:m.ReceivingAlmoxarifadoModule})));
const Library=lazy(()=>import("@/components/LibraryManagementModule").then(m=>({default:m.LibraryManagementModule})));
const HealthObligations=lazy(()=>import("@/components/HealthObligationsModule").then(m=>({default:m.HealthObligationsModule})));
const HealthQuestionnaires=lazy(()=>import("@/components/HealthQuestionnairesModule").then(m=>({default:m.HealthQuestionnairesModule})));
const HealthDemandList=lazy(()=>import("@/components/acs/HealthDemandPanel").then(m=>({default:m.HealthDemandList})));
const SectorNeedsPanel=lazy(()=>import("@/components/acs/AcsSearchPanel").then(m=>({default:m.SectorNeedsPanel})));

function HealthInbox({user,onBack,onLogout}:{user:User;onBack:()=>void;onLogout:()=>void}){
 const [state,setState]=useState<{allowed:boolean;clinical:boolean}|null>(null);
 useEffect(()=>{
  let live=true;
  const check=async()=>{try{
   const [allowed,clinical]=await Promise.all([canOpenDemandInbox(),canOpenSectorNeeds()]);
   if(live)setState({allowed,clinical:allowed&&clinical});
  }catch{if(live)setState({allowed:false,clinical:false})}};
  void check();const timer=window.setInterval(check,60000);window.addEventListener("focus",check);
  return()=>{live=false;window.clearInterval(timer);window.removeEventListener("focus",check)};
 },[user.id]);
 return <main className="dashboard-shell">
  <header className="app-header"><button type="button" className="header-back-button" onClick={onBack}>Voltar ao Espaço MIA</button><button type="button" className="header-back-button" onClick={onLogout}>Sair</button></header>
  <section className="dashboard-main"><h1>Solicitações recebidas pela Saúde</h1>{state===null?<ModuleLoading label="Verificando seu acesso…"/>:state.allowed?<><HealthDemandList inbox/>{state.clinical&&<SectorNeedsPanel/>}</>:<p role="alert">A caixa do setor não está disponível para seu acesso atual.</p>}</section>
 </main>
}
interface Props{user:User;intent:MiaIntent;parameters:MiaParameters;onBack:()=>void;onLogout:()=>void}
/** A closed registry of navigation targets. No URLs, code or executable
 * actions from natural language or model output enter this component. */
export function MiaDestinationView({user,intent,parameters,onBack,onLogout}:Props){
 const d=intent.destination;
 const common={user,onBack,onLogout};
 let page;
 switch(d.kind){
  case "governance": page=<Governance {...common} initialScreen={d.screen} initialJourney={d.journey}/>;break;
  case "territory": page=<Territory {...common} initialScreen={d.screen}/>;break;
  case "health-territory": page=<HealthTerritory {...common} initialScreen={d.screen}/>;break;
  case "acs": page=<Acs {...common} initialDestination={d} initialIntentId={intent.id} initialParameters={parameters}/>;break;
  case "procurement":page=<Procurement {...common} initialScreen={d.screen as ComponentProps<typeof Procurement>["initialScreen"]} initialSearch={parameters.pedido??""} initialSupplier={parameters.fornecedor??""}/>;break;
  case "receiving": page=<Receiving {...common} initialSearch={parameters.pedido??parameters.fornecedor??""}/>;break;
  case "library":page=<Library {...common} initialScreen={d.screen as ComponentProps<typeof Library>["initialScreen"]}/>;break;
  case "health-obligations": page=<HealthObligations {...common}/>;break;
  case "health-questionnaires": page=<HealthQuestionnaires {...common}/>;break;
  case "health":
   page=d.screen==="demandas"?<HealthInbox {...common}/>:null;break;
  default: page=null;
 }
 return <ErrorBoundary onBack={onBack}><Suspense fallback={<ModuleLoading label="Preparando sua atividade…"/>}>
  {page??<main className="app-shell"><h1>Atividade indisponível</h1><p>Esta atividade ainda não tem um caminho operacional disponível.</p><button onClick={onBack}>Voltar ao Espaço MIA</button></main>}
 </Suspense></ErrorBoundary>;
}
