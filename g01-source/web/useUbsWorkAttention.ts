import {useEffect,useState} from "react";
import {api} from "./api";
import type {StatusTone} from "./StatusVisual";
const labels={reception:"Recepção",triage:"Triagem",consultation:"Consultório",nursing:"Enfermagem",vaccination:"Vacinação",dental:"Saúde bucal",psychology:"Psicologia",physiotherapy:"Fisioterapia",nutrition:"Nutrição",pharmacy_dispense:"Dispensação na farmácia",pharmacy_manage:"Medicamentos e estoque",exam_collection:"Coleta de exames",exam_result:"Resultados de exames",epi_investigate:"Investigação epidemiológica",sanitary_inspect:"Inspeções e retornos sanitários",regulation_review:"Avaliação da regulação",regulation_ops:"Agenda da regulação",transport_manage:"Organização de viagens",transport_driver:"Minhas viagens"} as const;
type Role=keyof typeof labels;
export type WorkStart="agenda"|"resume"|"trips"|"stock_attention"|"exam_first_sample"|"exam_first_result"|"exam_association_review"|"epi_notified"|"epi_investigating"|"epi_followups"|"visa_agenda";
export type WorkAttention={title:string;summary:string;actionLabel:string;destination:`ubs:${Exclude<Role,"epi_investigate"|"sanitary_inspect">}`|"epi:epi_investigate"|"visa:sanitary_inspect";tone:StatusTone;start?:WorkStart};
const destinationFor=(role:Role):WorkAttention["destination"]=>role==="epi_investigate"?"epi:epi_investigate":role==="sanitary_inspect"?"visa:sanitary_inspect":`ubs:${role}`;
const isRole=(s:string):s is Role=>Object.prototype.hasOwnProperty.call(labels,s);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const plural=(n:number,one:string,many:string)=>n+" "+(n===1?one:many);
export async function ubsWorkAttention(actor:string,roles:string[],request=api):Promise<WorkAttention[]>{
 const wanted=[...new Set(roles.filter(isRole))];
 if(!wanted.length)return [];
 const context=await request("ubs_context",{},undefined,actor);
 if(!Array.isArray(context?.scopes))throw Error("Não foi possível conferir as jornadas.");
 const results=await Promise.allSettled(wanted.map(async(role):Promise<WorkAttention|null>=>{
  const items=context.scopes.filter((s:any)=>s.role===role);
  if(!items.length)return null; // current backend no longer authorizes this role
  const base={title:labels[role],destination:destinationFor(role)};
  if(items.length!==1)return {...base,summary:"Escolha sua lotação para conferir o trabalho disponível.",actionLabel:"Escolher lotação",tone:"neutral" as const};
  const {assignment,posting}=items[0];
  if(typeof assignment!=="string"||!(posting===null||typeof posting==="string"))throw Error("Contexto incompleto.");
  const op=role==="epi_investigate"?"epi_work_summary":role==="sanitary_inspect"?"visa_work_summary":role==="exam_collection"||role==="exam_result"?"ubs_exam_lab_work_summary":role==="pharmacy_manage"?"ubs_pharmacy_stock_summary":role==="pharmacy_dispense"?"ubs_pharmacy_work_summary":role.startsWith("regulation_")?"ubs_regulation_work_summary":role.startsWith("transport_")?"ubs_transport_work_summary":"ubs_work_summary";
  const data=await request(op,{assignment,posting},undefined,actor);
  if(data?.role!==role||typeof data.today!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(data.today))throw Error("Resumo indisponível.");
  if(role==="epi_investigate"||role==="sanitary_inspect"){
   const dates=role==="epi_investigate"?data.followups:data.pending;
   if(!dates||!count(dates.overdue)||!count(dates.today)||!count(dates.future))throw Error("Resumo indisponível.");
   const suffix=role==="epi_investigate"?"acompanhamento":"pendência",pluralSuffix=role==="epi_investigate"?"acompanhamentos":"pendências";
   const pieces=[dates.overdue?plural(dates.overdue,suffix+" em atraso",pluralSuffix+" em atraso"):null,dates.today?plural(dates.today,suffix+" para hoje",pluralSuffix+" para hoje"):null,dates.future?plural(dates.future,suffix+" "+(role==="epi_investigate"?"futuro":"futura"),pluralSuffix+" "+(role==="epi_investigate"?"futuros":"futuras")):null];
   if(role==="sanitary_inspect")return {...base,summary:pieces.filter(Boolean).join(" · ")||"Nenhum retorno ou correção pendente nesta unidade.",actionLabel:"Abrir agenda sanitária",tone:dates.overdue||dates.today?"attention":"neutral",start:"visa_agenda"};
   if(!count(data.to_receive)||!count(data.investigating))throw Error("Resumo indisponível.");
   const follow=dates.overdue||dates.today||dates.future;
   const start:WorkStart|undefined=data.to_receive?"epi_notified":follow?"epi_followups":data.investigating?"epi_investigating":undefined;
   const summary=[data.to_receive?plural(data.to_receive,"notificação a receber","notificações a receber"):null,data.investigating?plural(data.investigating,"investigação em andamento","investigações em andamento"):null,...pieces].filter(Boolean).join(" · ")||"Nenhuma notificação ou investigação em aberto nesta unidade.";
   return {...base,summary,actionLabel:start==="epi_notified"?"Ver notificações a receber":start==="epi_followups"?"Ver acompanhamentos":start==="epi_investigating"?"Abrir investigações":"Abrir investigação",tone:data.to_receive||dates.overdue||dates.today?"attention":data.investigating?"info":"neutral",start};
  }
  if(role==="exam_collection"||role==="exam_result"){
   const dateCounts=(v:any)=>v&&count(v.through_today)&&count(v.future)&&count(v.undated);
   if(!dateCounts(data.samples)||!count(data.association_review)||(role==="exam_result"&&!dateCounts(data.results)))throw Error("Resumo indisponível.");
   const parts=(x:any,kind:string)=>[x.through_today?plural(x.through_today,"agendado até hoje "+kind,"agendados até hoje "+kind):null,x.future?plural(x.future,"futuro "+kind,"futuros "+kind):null,x.undated?plural(x.undated,"sem data de agendamento "+kind,"sem data de agendamento "+kind):null];
   const has=(x:any)=>x&&(x.through_today||x.future||x.undated);
   const result=role==="exam_result"?data.results:null,sample=data.samples;
   const start:WorkStart|undefined=has(result)?"exam_first_result":has(sample)?"exam_first_sample":data.association_review?"exam_association_review":undefined;
   const actionLabel=start==="exam_first_result"?"Ver resultados a registrar":start==="exam_first_sample"?"Ver pedidos sem coleta":start==="exam_association_review"?"Conferir vínculos":"Abrir pedidos de exames";
   const summary=[...(result?parts(result,"sem resultado registrado"):[]),...parts(sample,"sem primeira coleta"),data.association_review?plural(data.association_review,"pedido exige conferência de vínculo","pedidos exigem conferência de vínculo"):null].filter(Boolean).join(" · ")|| (role==="exam_result"?"Nenhuma pendência de primeira coleta ou registro inicial de resultado identificada.":"Nenhum pedido agendado sem primeira coleta registrada.");
   return {...base,summary,actionLabel,tone:sample.through_today||sample.undated||result?.through_today||result?.undated||data.association_review?"attention":"neutral",start};
  }
  if(role==="pharmacy_manage"){
   if(data.state==="not_configured")return {...base,summary:"Nenhuma farmácia cadastrada nesta unidade. Configure o local para conferir o estoque.",actionLabel:"Abrir gestão farmacêutica",tone:"attention"};
   if(data.state==="choose_location")return {...base,summary:"Selecione a farmácia para conferir seus lotes e saldos.",actionLabel:"Escolher farmácia",tone:"neutral"};
   if(data.state!=="ready"||!count(data.expired_with_balance)||!count(data.reconciliation_required))throw Error("Resumo indisponível.");
   const pending=data.expired_with_balance||data.reconciliation_required;
   return {...base,summary:[data.expired_with_balance?plural(data.expired_with_balance,"lote vencido com saldo registrado","lotes vencidos com saldo registrado"):null,data.reconciliation_required?plural(data.reconciliation_required,"lote para conferência","lotes para conferência"):null].filter(Boolean).join(" · ")||"Nenhum lote vencido com saldo registrado ou pendência de conferência identificada.",actionLabel:pending?"Conferir estoque":"Abrir estoque",tone:pending?"attention":"neutral",start:pending?"stock_attention":undefined};
  }
  if(role==="pharmacy_dispense"){
   if(data.state==="not_configured")return {...base,summary:"Nenhuma farmácia cadastrada nesta unidade. Solicite a configuração à gestão.",actionLabel:"Abrir farmácia",tone:"attention"};
   if(data.state==="choose_location")return {...base,summary:"Há mais de uma farmácia nesta unidade. Confira a farmácia selecionada na jornada.",actionLabel:"Abrir farmácia",tone:"neutral"};
   if(data.state!=="ready"||!count(data.pending)||!count(data.partial))throw Error("Resumo indisponível.");
   const summary=[data.pending?plural(data.pending,"receita aguardando entrega","receitas aguardando entrega"):null,data.partial?plural(data.partial,"receita parcialmente atendida","receitas parcialmente atendidas"):null].filter(Boolean).join(" · ")||"Nenhuma receita aguardando dispensação nesta farmácia.";
   return {...base,summary,actionLabel:data.pending||data.partial?"Ver receitas pendentes":"Abrir farmácia",tone:data.pending||data.partial?"attention":"neutral"};
  }
  if(role==="regulation_review"||role==="regulation_ops"){
   if(!count(data.awaiting_receipt))throw Error("Resumo indisponível.");
   const first=data.awaiting_receipt?plural(data.awaiting_receipt,"solicitação a receber","solicitações a receber"):null;
   if(role==="regulation_review"){
    if(!count(data.awaiting_review))throw Error("Resumo indisponível.");
    return {...base,summary:[first,data.awaiting_review?plural(data.awaiting_review,"solicitação em análise","solicitações em análise"):null].filter(Boolean).join(" · ")||"Nenhuma solicitação nova ou em análise nesta competência.",actionLabel:"Abrir avaliação",tone:data.awaiting_receipt||data.awaiting_review?"attention":"neutral"};
   }
   if(!count(data.awaiting_booking)||!count(data.booked_today))throw Error("Resumo indisponível.");
   return {...base,summary:[first,data.awaiting_booking?plural(data.awaiting_booking,"solicitação autorizada para agendar","solicitações autorizadas para agendar"):null,data.booked_today?plural(data.booked_today,"agendamento de hoje","agendamentos de hoje"):null].filter(Boolean).join(" · ")||"Nenhuma solicitação nova, autorização para agendar ou agendamento de hoje.",actionLabel:"Abrir regulação",tone:data.awaiting_receipt||data.awaiting_booking?"attention":"neutral"};
  }
  if(role==="transport_manage"||role==="transport_driver"){
   if(!count(data.planned_today)||!count(data.in_progress))throw Error("Resumo indisponível.");
   const trips=[data.planned_today?plural(data.planned_today,"viagem planejada para hoje","viagens planejadas para hoje"):null,data.in_progress?plural(data.in_progress,"viagem em andamento","viagens em andamento"):null];
   if(role==="transport_manage"){
    if(!count(data.awaiting_trip)||!count(data.awaiting_return)||!count(data.requires_review))throw Error("Resumo indisponível.");
    const requests=data.awaiting_trip||data.awaiting_return||data.requires_review;
    return {...base,summary:[data.requires_review?plural(data.requires_review,"agendamento alterado para revisar","agendamentos alterados para revisar"):null,data.awaiting_trip?plural(data.awaiting_trip,"solicitação aguardando viagem","solicitações aguardando viagem"):null,data.awaiting_return?plural(data.awaiting_return,"retorno aguardando planejamento","retornos aguardando planejamento"):null,...trips].filter(Boolean).join(" · ")||"Nenhuma solicitação aguardando planejamento ou revisão; nenhuma viagem de hoje ou em andamento.",actionLabel:requests?"Ver solicitações":"Ver viagens",tone:requests?"attention":data.in_progress?"info":"neutral",start:requests?undefined:"trips"};
   }
   return {...base,summary:trips.filter(Boolean).join(" · ")||"Nenhuma viagem planejada para hoje ou em andamento.",actionLabel:"Ver minhas viagens",tone:data.in_progress?"info":"neutral"};
  }
  if(role==="reception"){
   if(!count(data.new_requests)||!count(data.awaiting_arrival))throw Error("Resumo indisponível.");
   const summary=[data.new_requests?plural(data.new_requests,"nova solicitação","novas solicitações"):null,data.awaiting_arrival?plural(data.awaiting_arrival,"agendamento aguardando chegada hoje","agendamentos aguardando chegada hoje"):null].filter(Boolean).join(" · ")||"Nenhuma nova solicitação ou chegada agendada pendente.";
   return {...base,summary,actionLabel:data.new_requests?"Ver solicitações":data.awaiting_arrival?"Abrir agenda de hoje":"Abrir recepção",tone:data.new_requests||data.awaiting_arrival?"attention" as const:"neutral" as const,start:(!data.new_requests&&data.awaiting_arrival?"agenda":undefined) as WorkStart|undefined};
  }
  if(!count(data.waiting)||!count(data.in_progress))throw Error("Resumo indisponível.");
  return {...base,summary:[data.in_progress?plural(data.in_progress,"atividade em andamento","atividades em andamento"):null,data.waiting?plural(data.waiting,"pessoa aguardando","pessoas aguardando"):null].filter(Boolean).join(" · ")||"Nenhuma pessoa aguardando nesta competência.",actionLabel:data.in_progress===1?"Retomar atividade":"Abrir fila",tone:data.in_progress?"info" as const:data.waiting?"attention" as const:"neutral" as const,start:(data.in_progress===1?"resume":undefined) as WorkStart|undefined};
 }));
 // A failed source is unavailable, not a zero. A revoked scope disappears.
 return results.flatMap<WorkAttention>((r,i)=>r.status==="fulfilled"?(r.value?[r.value]:[]):[{title:labels[wanted[i]],summary:"Não foi possível conferir as pendências agora. Tente abrir a jornada.",destination:destinationFor(wanted[i]),actionLabel:"Abrir jornada",tone:"attention" as const}]);
}
export function useUbsWorkAttention({actor,context,active,roles,epoch}:{actor:string;context:string;active:boolean;roles:string[];epoch:number}){
 const roleKey=[...new Set(roles.filter(isRole))].sort().join(",");
 const key=JSON.stringify([actor,context,active,roleKey,epoch]);
 const [state,setState]=useState<{key:string;alerts:WorkAttention[]}>({key:"",alerts:[]});
 useEffect(()=>{
  let live=true,serial=0;
  setState({key,alerts:[]});
  if(!actor||!active||!roleKey)return;
  const refresh=async()=>{
   const n=++serial;
   if(document.hidden){setState({key,alerts:[]});return;}
   try{const alerts=await ubsWorkAttention(actor,roleKey.split(","));if(live&&n===serial&&!document.hidden)setState({key,alerts});}
   catch{if(live&&n===serial&&!document.hidden)setState({key,alerts:roleKey.split(",").filter(isRole).map(role=>({title:labels[role],summary:"Não foi possível conferir o trabalho de hoje. Tente abrir a jornada.",actionLabel:"Abrir jornada",destination:destinationFor(role),tone:"attention"}))});}
  };
  void refresh();
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",refresh);
  const timer=window.setInterval(refresh,30000);
  return()=>{live=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)};
 },[key,actor,active,roleKey]);
 return active&&state.key===key?state.alerts:[];
}
