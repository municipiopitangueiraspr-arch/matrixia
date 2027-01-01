// Read-only projection. Every query goes through its existing authenticated journey.
type Read = (op:string, fields?:Record<string,unknown>)=>Promise<any>;
type Fact = number | Record<string,number>;
type Section = {role:string;label:string;context:string;state:"ready"|"not_configured"|"choose_location"|"unavailable";day?:string;facts:Record<string,Fact>};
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
export async function miaDeskSnapshot(read:Read,admin:boolean){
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
