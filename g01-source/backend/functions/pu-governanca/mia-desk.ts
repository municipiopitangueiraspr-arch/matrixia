import {metricPreparation} from "./health-report-preparation.ts";
// Read-only projection. Every query goes through its existing authenticated journey.
type Read = (op:string, fields?:Record<string,unknown>)=>Promise<any>;
type Fact = number | Record<string,number>;
export type Section = {role:string;label:string;context:string;state:"ready"|"not_configured"|"choose_location"|"unavailable";day?:string;facts:Record<string,Fact>;unprepared?:string[]};
const dates=["overdue","today","future"],careDates=[...dates,"undated"],examDates=["through_today","future","undated"];
type Shape = Record<string,true|string[]>;
type Contract={op:string;label:string;fields:Shape};
const standard=(label:string):Contract=>({op:"ubs_work_summary",label,fields:{waiting:true,in_progress:true}});
const contracts:Record<string,Contract>={
 acs:{op:"acs_work_summary",label:"Retornos do ACS",fields:{returns:dates}},
 acs_care:{op:"acs_care_work_summary",label:"Acompanhamentos e busca ativa",fields:{followups:careDates,searches:careDates,demands:["returned","other_pending"]}},
 ace:{op:"ace_work_summary",label:"Retornos e coletas do ACE",fields:{returns:dates,collections:dates}},
 reception:{op:"ubs_work_summary",label:"Recepção",fields:{new_requests:true,awaiting_arrival:true}},
 triage:standard("Triagem"),consultation:standard("Consultório"),nursing:standard("Enfermagem"),vaccination:standard("Vacinação"),dental:standard("Saúde Bucal"),
 psychology:standard("Psicologia"),physiotherapy:standard("Fisioterapia"),nutrition:standard("Nutrição"),
 pharmacy_manage:{op:"ubs_pharmacy_stock_summary",label:"Estoque da farmácia",fields:{expired_with_balance:true,reconciliation_required:true}},
 pharmacy_dispense:{op:"ubs_pharmacy_work_summary",label:"Dispensação",fields:{pending:true,partial:true}},
 exam_collection:{op:"ubs_exam_lab_work_summary",label:"Coleta de exames",fields:{samples:examDates,association_review:true}},
 exam_result:{op:"ubs_exam_lab_work_summary",label:"Resultados de exames",fields:{samples:examDates,results:examDates,association_review:true}},
 regulation_review:{op:"ubs_regulation_work_summary",label:"Avaliação da regulação",fields:{awaiting_receipt:true,awaiting_review:true}},
 regulation_ops:{op:"ubs_regulation_work_summary",label:"Agenda da regulação",fields:{awaiting_receipt:true,awaiting_booking:true,booked_today:true}},
 transport_manage:{op:"ubs_transport_work_summary",label:"Organização de viagens",fields:{planned_today:true,in_progress:true,awaiting_trip:true,awaiting_return:true,requires_review:true}},
 transport_driver:{op:"ubs_transport_work_summary",label:"Minhas viagens",fields:{planned_today:true,in_progress:true}},
 epi_investigate:{op:"epi_work_summary",label:"Investigação epidemiológica",fields:{to_receive:true,investigating:true,followups:dates}},
 sanitary_inspect:{op:"visa_work_summary",label:"Inspeções sanitárias",fields:{pending:dates}},
};
function count(v:unknown):number{
 if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw Error("Resumo indisponível");
 return v;
}
function project(raw:any,shape:Shape){return Object.fromEntries(Object.entries(shape).map(([k,keys])=>[k,keys===true?count(raw?.[k]):Object.fromEntries(keys.map(key=>[key,count(raw?.[k]?.[key])]))]));}
function label(v:unknown){return typeof v==="string"?v.slice(0,120):"";}
// Management uses the same S15 report as the graphical journey. A zero is
// shown only from a configured source, and no suppressed epidemiology is exposed.
const healthGroups:{label:string;shape:Shape}[]=[
 {label:"Gestão da Saúde · Rede municipal",shape:{open_demands:true,open_episodes:true}},
 {label:"Gestão da Saúde · ACS",shape:{acs_returns_overdue:true,acs_followups_overdue:true,search_open:true}},
 {label:"Gestão da Saúde · Vacinação",shape:{vaccination_overdue:true}},
 {label:"Gestão da Saúde · ACE",shape:{ace_returns_overdue:true}},
 {label:"Gestão da Saúde · Regulação",shape:{regulation_open:true}},
 {label:"Gestão da Saúde · Vigilância Sanitária",shape:{sanitary_pending:true,sanitary_overdue:true}},
 ];
export async function miaDeskSnapshot(read:Read,admin:boolean,healthManager=false){
 const sections:Section[]=[],unavailable:string[]=[];
 if(admin){
  const base={role:"governance",label:"Governança",context:"Administração geral",facts:{}};
  try{
   const d=await read("directory");
   for(const k of ["users","pending","sections","departments","units"])if(!Array.isArray(d?.[k]))throw Error("Diretório indisponível");
   if(!d.users.every((u:any)=>typeof u.active==="boolean"))throw Error("Diretório indisponível");
   sections.push({...base,state:"ready",facts:{users:d.users.length,active:d.users.filter((u:any)=>u.active).length,provisional:d.users.filter((u:any)=>u.provisional===true).length,pending:d.pending.length,sections:d.sections.length,departments:d.departments.length,units:d.units.length}});
  }catch{sections.push({...base,state:"unavailable"});}
 }
 if(healthManager){
  const role="health_management",context="Secretaria de Saúde · Prefeitura Única";
  try{
   const r=await read("health_integrated_report");
   if(r?.scope!=="municipal"||typeof r.today!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.today)||!r.preparation||!r.current)throw Error("Relatório indisponível");
   const group=(label:string,source:any,shape:Shape,groupContext=context)=>{
    const base={role,context:groupContext,label,day:r.today,facts:{}};
    try{
     const facts:Record<string,Fact>={},unprepared:string[]=[];let unchecked=false;
     for(const k of Object.keys(shape)){
      const value=count(source?.[k]),prep=metricPreparation(k,r.preparation);
      if(prep.status!=="configured")unprepared.push(k);if(prep.status==="unknown")unchecked=true;
      // S15 displays registered nonzero facts even if current preparation is
      // absent. A zero without confirmed configuration must not imply no work.
      if(value!==0||prep.status==="configured")facts[k]=value;
     }
     sections.push({...base,state:Object.keys(facts).length?"ready":unchecked?"unavailable":"not_configured",facts,...(unprepared.length?{unprepared}:{})});
    }catch{sections.push({...base,state:"unavailable"});}
   };
   for(const g of healthGroups)group(g.label,r.current,g.shape);
   if(typeof r.from==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(r.from)&&r.to===r.today){
    group("Produção registrada no mês",r.period,{demands_created:true,demands_completed:true,absence_events:true,arrivals:true,triaged:true,encounters_medical:true,encounters_nursing:true},context+" · "+r.from.split("-").reverse().join("/")+" a "+r.to.split("-").reverse().join("/"));
   }
  }catch{sections.push({role,label:"Gestão da Saúde",context,state:"unavailable",facts:{}});}
 }
 for(const [kind,op] of [["acs","acs_context"],["acs_care","acs_care_context"],["ace","ace_context"],["ubs","ubs_context"]] as const){
  let scopes:any[];
  try{const d=await read(op);if(!Array.isArray(d?.scopes))throw Error("Contexto indisponível");scopes=d.scopes;}catch{unavailable.push(kind);continue;}
  for(const scope of scopes){
   const role=kind==="ubs"?scope.role:kind;
   if(kind==="ace"&&scope.role!=="field")continue;
   if(typeof role!=="string"||!Object.hasOwn(contracts,role))continue;
   const c=contracts[role],context=[label(scope.area_name),label(scope.unit_name)].filter(Boolean).join(" · ");
   const base={role,label:c.label,context,facts:{}};
   try{
    if(typeof scope.assignment!=="string"||!(scope.posting===null||typeof scope.posting==="string"))throw Error("Contexto incompleto");
    const d=await read(c.op,{assignment:scope.assignment,posting:scope.posting});
    if(d?.role!==role||typeof d.today!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d.today))throw Error("Resumo indisponível");
    const day=d.today;
    if(d.state==="not_configured"||d.state==="choose_location"){sections.push({...base,day,state:d.state});continue;}
    if(d.state!==undefined&&d.state!=="ready")throw Error("Resumo indisponível");
    sections.push({...base,day,state:"ready",facts:project(d,c.fields)});
   }catch{sections.push({...base,state:"unavailable"});}
  }
 }
 return {sections,unavailable};
}

// Select only the canonical fact from the freshly authorized snapshot.
export function focusMiaMetric(sections:Section[],role:string,metric:string):Section[]{
 const eligible=sections.filter(s=>s.role===role);
 const matches=eligible.filter(s=>Object.hasOwn(s.facts,metric)||s.unprepared?.includes(metric));
 if(matches.length)return matches.map(s=>({...s,facts:Object.hasOwn(s.facts,metric)?{[metric]:s.facts[metric]}:{},state:Object.hasOwn(s.facts,metric)?s.state:s.state==="ready"?"not_configured":s.state,...(s.unprepared?{unprepared:s.unprepared.filter(k=>k===metric)}:{})}));
 return [{role,label:role==="governance"?"Governança":"Gestão da Saúde",context:eligible[0]?.context??"",state:"unavailable",facts:{}}];
}
