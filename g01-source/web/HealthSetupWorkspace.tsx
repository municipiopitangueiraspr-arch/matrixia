import {StatusVisual,operationalTone} from "./StatusVisual";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,CheckCircle2,RefreshCw,MapPinned,Building2,Users,ClipboardList,Stethoscope,ShieldCheck} from "lucide-react";
import {api} from "./api";
import type {Destination} from "./Desk";
import "./acs-workspace.css";
import "./health-setup-r02.css";

export type SetupCounts={
 departments:number;units:number;configured_units:number;units_with_cnes:number;teams:number;teams_with_ine:number;rooms:number;
 triage_rooms:number;consultation_rooms:number;vaccination_rooms:number;map_published:boolean;lots_shared:boolean;buildings_shared:boolean;
 lots:number|null;buildings:number|null;microareas:number;assigned_lots:number|null;services:number;consultation_services:number;vaccination_services:number;
 procedures:number;exams:number;immunobiologicals:number;conditions:number;pharmacy_products:number;pharmacies:number;professionals:number;journey_offers:number;assignment_records:number;
};
export type SetupData={admin:boolean;counts:SetupCounts;scope:"institutional_setup";notice:string};
type Stage={name:string;done:boolean;description:string;facts:string[];actions:{label:string;id:Destination}[];help?:string;Icon:typeof Building2};
const n=(value:number|null)=>value===null?"Não compartilhado":value.toLocaleString("pt-BR");
export function setupStages({counts:c,admin}:SetupData):Stage[]{
 return [
  {name:"1. Estrutura municipal",done:c.departments>0&&c.units>0,description:"Cadastre os departamentos e as unidades de lotação da Saúde na Governança.",facts:[n(c.departments)+" departamentos ativos",n(c.units)+" unidades ativas"],actions:admin?[{label:"Organizar estrutura",id:"org"}]:[],help:!admin?"A criação de departamentos e unidades é responsabilidade do administrador geral.":undefined,Icon:Building2},
  {name:"2. Unidades e equipes",done:c.configured_units>0&&c.configured_units===c.units&&c.teams>0,description:"Configure as unidades e equipes existentes. Informe CNES e INE quando conferidos.",facts:[n(c.configured_units)+" de "+n(c.units)+" unidades configuradas",n(c.units_with_cnes)+" CNES informados",n(c.teams)+" equipes · "+n(c.teams_with_ine)+" INE informados"],actions:[{label:"Configurar unidades",id:"health:units"},{label:"Organizar equipes",id:"health:teams"}],Icon:Users},
  {name:"3. Recepção e serviços",done:c.triage_rooms>0&&c.consultation_rooms>0&&c.vaccination_rooms>0&&c.consultation_services>0&&c.vaccination_services>0,description:"Defina o destino das solicitações e as salas em que cada atendimento acontece.",facts:[n(c.rooms)+" salas cadastradas",n(c.triage_rooms)+" triagem · "+n(c.consultation_rooms)+" consulta · "+n(c.vaccination_rooms)+" vacinação",n(c.services)+" serviços ativos"],actions:[{label:"Organizar salas",id:"health:rooms"},{label:"Catálogo de serviços",id:"acs:catalog"}],Icon:Stethoscope},
  {name:"4. Mapa compartilhado",done:c.map_published&&c.lots_shared&&c.buildings_shared&&(c.lots??0)>0&&(c.buildings??0)>0,description:"Publique a versão conferida do DXF e compartilhe lotes e edificações com a Saúde, sem alterar o original.",facts:[c.map_published?"Versão publicada":"Nenhuma versão publicada",c.lots_shared?"Lotes compartilhados":"Lotes não compartilhados",c.buildings_shared?"Edificações compartilhadas":"Edificações não compartilhadas",n(c.lots)+" lotes · "+n(c.buildings)+" edificações na versão"],actions:admin?[{label:"Abrir mapa da Governança",id:"map"}]:c.lots_shared||c.buildings_shared?[{label:"Consultar mapa compartilhado",id:"shared-map"}]:[],help:!admin&&!c.lots_shared?"Solicite ao administrador a publicação e o compartilhamento das camadas.":undefined,Icon:MapPinned},
  {name:"5. Território e microáreas",done:c.microareas>0&&(c.assigned_lots??0)>0,description:"Vincule as equipes responsáveis e atribua lotes da versão atual às microáreas. Lotes novos devem ser conferidos.",facts:[n(c.microareas)+" microáreas vinculadas a equipes",n(c.assigned_lots)+" lotes atribuídos na versão atual"],actions:[{label:"Organizar microáreas",id:"health:territory"},...(admin||c.lots_shared?[{label:"Conferir lotes no mapa",id:(admin?"map":"shared-map") as Destination}]:[])],Icon:MapPinned},
  {name:"6. Profissionais e catálogos",done:c.professionals>0&&c.procedures>0&&c.exams>0&&c.immunobiologicals>0&&c.conditions>0&&c.pharmacies>0&&c.pharmacy_products>0,description:"Confirme lotações; prepare catálogos oficiais ou sintéticos de homologação por perfil competente. Não invente códigos nem estoques.",facts:[n(c.professionals)+" profissionais com lotação",n(c.procedures)+" procedimentos · "+n(c.exams)+" exames",n(c.immunobiologicals)+" imunobiológicos · "+n(c.conditions)+" agravos",n(c.pharmacies)+" farmácias · "+n(c.pharmacy_products)+" produtos"],actions:[{label:"Organizar profissionais",id:"registry:professionals"},{label:"Catálogo de exames e serviços",id:"acs:catalog"},{label:"Catálogo de agravos",id:"epi:catalog"}],help:"Os catálogos de medicamentos, vacinas e procedimentos exigem sua própria competência e referência verificada.",Icon:ClipboardList},
  {name:"7. Disponibilidade e atribuições",done:c.journey_offers>0&&c.assignment_records>0,description:"O administrador disponibiliza jornadas e o secretário atribui atividades a servidores já cadastrados. Teste cada competência com contas fictícias.",facts:[n(c.journey_offers)+" disponibilizações com unidades ativas",n(c.assignment_records)+" atribuições registradas no período vigente"],actions:admin?[{label:"Abrir Governança",id:"gov"}]:[],help:"A atribuição registrada não comprova, sozinha, habilitação profissional nem autorização efetiva. Use Administrar jornadas / Distribuir jornadas no Espaço MIA.",Icon:ShieldCheck}
 ];
}
export function HealthSetupWorkspace({actor,back,open}:{actor:string;back:()=>void;open:(id:Destination)=>void}){
 const [data,setData]=useState<SetupData|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 const live=useRef(false),serial=useRef(0);
 async function load(){
  const next=++serial.current;setBusy(true);setError("");setData(null);
  try{const r:SetupData=await api("health_setup",{},undefined,actor);if(live.current&&serial.current===next&&!document.hidden&&r.scope==="institutional_setup")setData(r);}
  catch(e){if(live.current&&serial.current===next)setError((e as Error).message||"Preparação indisponível.");}
  finally{if(live.current&&serial.current===next)setBusy(false);}
 }
 useEffect(()=>{live.current=true;void load();const visibility=()=>{if(document.hidden){++serial.current;setData(null)}else void load()};document.addEventListener("visibilitychange",visibility);window.addEventListener("focus",load);return()=>{live.current=false;++serial.current;document.removeEventListener("visibilitychange",visibility);window.removeEventListener("focus",load)};},[actor]);
 const stages=data?setupStages(data):[],done=stages.filter(x=>x.done).length,next=stages.findIndex(x=>!x.done);
 return <section className="acs-workspace setup-r02" aria-label="Preparar a Secretaria de Saúde">
  <button type="button" className="quiet-back" onClick={back}><ArrowLeft size={18}/> Espaço MIA</button>
  <header className="acs-heading"><div><span className="acs-eyebrow">Saúde · Organização</span><h1>Preparar a Secretaria de Saúde</h1><p>Confira a estrutura necessária e resolva cada pendência na jornada correspondente.</p></div><button type="button" onClick={()=>void load()} disabled={busy} aria-label="Atualizar preparação"><RefreshCw size={18}/></button></header>
  {busy&&<p role="status" className="acs-card">Conferindo a configuração no servidor…</p>}
  {error&&<div role="alert" className="acs-alert"><p>{error}</p><button onClick={()=>void load()}>Tentar novamente</button></div>}
  {data&&<><div className="acs-card setup-r02-progress"><strong>{done} de {stages.length} etapas com registros básicos</strong><progress value={done} max={stages.length} aria-label="Etapas com registros básicos"/><p>Não é percentual de homologação. A equipe ainda precisa conferir cada unidade, catálogo, profissional e jornada.</p></div>
  <div className="setup-r02-list">{stages.map(({Icon,...s},i)=><article key={s.name} className={"acs-card setup-r02-stage"+(i===next?" setup-r02-next":"")}>
    <div className="setup-r02-head"><Icon size={22}/><div><h2>{s.name}</h2><p>{s.description}</p></div><StatusVisual tone={s.done?"success":i===next?"attention":"neutral"}>{s.done?"Registros básicos":i===next?"Próxima etapa":"A preparar"}</StatusVisual></div>
    <ul>{s.facts.map(f=><li key={f}>{f}</li>)}</ul>{s.help&&<p className="setup-r02-help">{s.help}</p>}
    {!!s.actions.length&&<div className="setup-r02-actions">{s.actions.map(a=><button key={a.id} type="button" onClick={()=>open(a.id)}>{a.label}<ArrowRight size={16}/></button>)}</div>}
  </article>)}</div><p className="setup-r02-foot">{data.notice} Este roteiro não cria dados ou permissões automaticamente.</p></>}
 </section>
}
