export type MetricValue=number|null;
export type HealthPreparation=Record<string,boolean>;
export type TerritorialReturns={linked:number;review:number};
export type HealthReport={from:string;to:string;today:string;scope:"municipal";period:Record<string,MetricValue>;current:Record<string,MetricValue>;preparation?:HealthPreparation;territorial_returns?:TerritorialReturns|null};
type Metric=readonly [string,string];
type Group={title:string;description:string;metrics:readonly Metric[]};
export const periodGroups:Group[]=[
 {title:"Território e ACS",description:"Contatos e busca ativa, sem duplicar o cadastro do cidadão.",metrics:[["acs_contacts","Contatos registrados"],["acs_completed","Contatos realizados"],["acs_search_opened","Buscas ativas abertas"]]},
 {title:"Demandas e recepção",description:"Eventos efetivos da central, chegada e triagem.",metrics:[["demands_created","Demandas recebidas"],["demands_completed","Demandas concluídas"],["absence_events","Faltas registradas"],["arrivals","Chegadas registradas"],["triaged","Episódios triados"],["episodes_closed","Episódios encerrados"]]},
 {title:"Atendimentos e procedimentos",description:"Encontros encerrados por área profissional. Revisões do prontuário não geram novos atendimentos.",metrics:[["encounters_medical","Atendimentos médicos"],["encounters_nursing","Atendimentos de enfermagem (encontros)"],["encounters_specialist","Atendimentos especializados (locais)"],["encounters_dental","Atendimentos odontológicos"],["procedures","Registros de procedimentos"]]},
 {title:"Farmácia",description:"Receitas locais emitidas e dispensações efetivas (não é quantidade de medicamentos).",metrics:[["local_prescriptions","Receitas locais emitidas"],["dispensations","Dispensações registradas"]]},
 {title:"Vacinação",description:"Aplicações e transcrições são fatos diferentes; histórico não equivale a nova dose.",metrics:[["vaccines_applied","Doses aplicadas"],["vaccines_historical","Registros históricos inseridos"]]},
 {title:"Exames e regulação",description:"Pedidos, coletas e primeiros laudos recebidos; revisão não conta como novo laudo.",metrics:[["exam_orders","Pedidos de exames"],["exam_samples","Coletas registradas"],["exam_reports","Primeiros laudos recebidos"],["regulation_requests","Casos de regulação abertos"],["regulation_completed","Casos de regulação concluídos"]]},
 {title:"Transporte sanitário",description:"Cada viagem (trecho) tem seu próprio evento e não equivale a uma consulta.",metrics:[["transport_requests","Solicitações de transporte"],["transport_departures","Viagens iniciadas"],["transport_closed","Viagens encerradas"]]},
 {title:"Atendimento multiprofissional",description:"Encontros encerrados, por área profissional.",metrics:[["encounters_psychology","Atendimentos de psicologia"],["encounters_physiotherapy","Atendimentos de fisioterapia"],["encounters_nutrition","Atendimentos de nutrição"]]},
 {title:"Endemias",description:"Visitas, inspeções e ciclos com coleta registrada.",metrics:[["ace_visits","Visitas do ACE registradas"],["ace_inspected","Inspeções realizadas"],["ovitrap_collections","Coletas de ovitrampas"]]},
 {title:"Vigilância Epidemiológica",description:"Faixa agregada de notificações (inclui registros posteriormente reclassificados). Não representa incidência, diagnóstico ou transmissão oficial.",metrics:[["epidemiology_notifications","Notificações registradas (faixa)"]]},
 {title:"Vigilância Sanitária",description:"Inspeções registradas e efetivamente realizadas, sem confundir tentativas com fiscalização concluída.",metrics:[["sanitary_inspections","Registros de inspeção"],["sanitary_completed","Inspeções realizadas"]]},
];
export const currentGroups:Group[]=[
 {title:"Filas e demandas",description:"Situação atual, independente do período de produção selecionado.",metrics:[["open_demands","Demandas em aberto"],["open_episodes","Episódios em aberto"],["regulation_open","Casos de regulação em andamento"],["search_open","Buscas ativas em aberto"]]},
 {title:"Retornos e atrasos",description:"Somente pendências dos fluxos implementados, com prazo anterior ao dia municipal.",metrics:[["acs_returns_overdue","Retornos do ACS atrasados"],["acs_followups_overdue","Acompanhamentos do ACS atrasados"],["vaccination_overdue","Retornos vacinais atrasados"],["ace_returns_overdue","Retornos do ACE atrasados"],["sanitary_pending","Pendências sanitárias abertas"],["sanitary_overdue","Pendências sanitárias atrasadas"]]},
];
export const structureGroups:Group[]=[
 {title:"Rede municipal",description:"Unidades configuradas ativas, equipes nelas cadastradas e vínculos vigentes.",metrics:[["units","Unidades de saúde ativas"],["teams","Equipes cadastradas em unidades ativas"],["microareas","Microáreas vinculadas"],["professionals_with_posting","Profissionais com lotação vigente"]]},
 {title:"Cadastro territorial compartilhado",description:"Vínculos familiares e residenciais vigentes. Não é um censo populacional nem cobertura oficial.",metrics:[["households_with_families","Domicílios com família vinculada"],["families","Famílias com moradia vinculada"],["registered_residents","Moradores vinculados às famílias"]]},
];
export const numberText=(key:string,value:MetricValue|undefined)=>{
 if(key==="epidemiology_notifications"){
  if(value===null)return "0 a 4 (reservado)";
  if(typeof value==="number"&&Number.isSafeInteger(value)&&value>=5&&value%5===0)return value.toLocaleString("pt-BR")+" a "+(value+4).toLocaleString("pt-BR");
  return "Indisponível";
 }
 return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0?value.toLocaleString("pt-BR"):"Indisponível";
};
// A preparation signal proves only these municipal configuration facts at the time
// of consultation, NOT the clinical workflow, current operator's permission or historical readiness.
const preparationLabels:Record<string,string>={
 unit:"Unidade de Saúde ativa",team:"Equipe",map_published:"Mapa publicado",lots_shared:"Camada de lotes compartilhada",buildings_shared:"Camada de edificações compartilhada",lots_available:"Lotes no mapa vigente",assigned_lots:"Lote ligado a microárea/equipe",service:"Serviço ativo",consultation_service:"Serviço de consulta",triage_room:"Sala de triagem",consultation_room:"Sala de consulta",nursing_service:"Serviço de enfermagem",nursing_room:"Sala de enfermagem",dental_service:"Serviço odontológico",psychology_service:"Serviço de psicologia",physiotherapy_service:"Serviço de fisioterapia",nutrition_service:"Serviço de nutrição",procedure_catalog:"Catálogo de procedimentos",pharmacy_location:"Farmácia vinculada",pharmacy_product:"Medicamento ordinário classificado",vaccination_service:"Serviço de vacinação",vaccination_catalog:"Imunobiológico vinculado",exam_service:"Serviço de exames",exam_catalog:"Exame vinculado a serviço ativo",regulation_service:"Serviço de regulação",transport_vehicle:"Veículo ativo",transport_driver:"Motorista com cadastro vigente",ovitrap_site:"Ponto de ovitrampa ativo",epi_catalog:"Agravo ativo no catálogo",visa_authority:"Designação sanitária vigente"
};
const mapFacts=["map_published","lots_shared","buildings_shared","lots_available","assigned_lots"];
const groupFacts:Record<string,string[]>={
 acs_contacts:mapFacts,acs_completed:mapFacts,acs_search_opened:mapFacts,acs_returns_overdue:mapFacts,acs_followups_overdue:mapFacts,search_open:mapFacts,
 microareas:mapFacts,households_with_families:mapFacts,families:mapFacts,registered_residents:mapFacts,
 demands_created:["unit","service"],demands_completed:["unit","service"],absence_events:["unit","service"],arrivals:["unit","service"],episodes_closed:["unit","service"],open_demands:["unit","service"],open_episodes:["unit","service"],
 triaged:["unit","consultation_service","triage_room"],encounters_medical:["unit","consultation_service","consultation_room"],encounters_nursing:["unit","nursing_service","nursing_room"],encounters_dental:["unit","dental_service"],encounters_psychology:["unit","psychology_service"],encounters_physiotherapy:["unit","physiotherapy_service"],encounters_nutrition:["unit","nutrition_service"],procedures:["unit","service","procedure_catalog"],
 local_prescriptions:["unit","consultation_service"],dispensations:["unit","pharmacy_location","pharmacy_product"],vaccines_applied:["unit","vaccination_service","vaccination_catalog","pharmacy_location"],vaccines_historical:["unit","vaccination_service","vaccination_catalog"],vaccination_overdue:["unit","vaccination_service","vaccination_catalog"],
 exam_orders:["unit","exam_service","exam_catalog"],exam_samples:["unit","exam_service","exam_catalog"],exam_reports:["unit","exam_service","exam_catalog"],regulation_requests:["unit","regulation_service"],regulation_completed:["unit","regulation_service"],regulation_open:["unit","regulation_service"],
 transport_requests:["unit","regulation_service"],transport_departures:["unit","transport_vehicle","transport_driver"],transport_closed:["unit","transport_vehicle","transport_driver"],
 ace_visits:mapFacts,ace_inspected:mapFacts,ace_returns_overdue:mapFacts,ovitrap_collections:[...mapFacts,"ovitrap_site"],
 epidemiology_notifications:["unit","epi_catalog"],sanitary_inspections:["unit","visa_authority"],sanitary_completed:["unit","visa_authority"],sanitary_pending:["unit","visa_authority"],sanitary_overdue:["unit","visa_authority"],
 units:["unit"],teams:["unit","team"],professionals_with_posting:["unit"]
};
type PreparationStatus="configured"|"not-configured"|"no-source"|"unknown";
export function metricPreparation(key:string,source?:HealthPreparation):{status:PreparationStatus;label:string;detail:string}{
 if(key==="encounters_specialist")return {status:"no-source",label:"Sem jornada própria",detail:"Não há fluxo local próprio implantado para produzir este indicador. Eventuais registros existentes permanecem no relatório."};
 const facts=groupFacts[key]??[];
 if(!source||facts.some(f=>typeof source[f]!=="boolean"))return {status:"unknown",label:"Preparo não conferido",detail:"A configuração atual não foi confirmada."};
 const missing=facts.filter(f=>!source[f]);
 if(missing.length)return {status:"not-configured",label:"A configurar",detail:"Pré-requisitos cadastrais atuais não encontrados: "+missing.map(f=>preparationLabels[f]).join("; ")+". Não mede atividade fora da MatrixIA."};
 return {status:"configured",label:"Bases cadastrais presentes",detail:"Pré-requisitos cadastrais atuais encontrados. Não certifica fluxo operacional, vigência do profissional ou exportação."};
}
export function reportMetricText(key:string,value:MetricValue|undefined,source?:HealthPreparation){
 const prep=metricPreparation(key,source);
 // The protected epidemiology faixa must not be disclosed through preparation status
 // or different formatting; nonzero historical facts also remain visible.
 if(key!=="epidemiology_notifications"&&value===0&&prep.status!=="configured")return "—";
 return numberText(key,value);
}
export function reportCsv(r:HealthReport){
 const rows:string[][]=[["MatrixIA · Relatório operacional da Saúde"],["Período",r.from,r.to],["Fotografia atual",r.today],["Escopo","Município · registros na MatrixIA, não atividade fora do sistema"],["Natureza","Dados operacionais locais; não é exportação oficial SUS"],["Preparo","Situação dos pré-requisitos cadastrais na data da consulta; não corresponde à cobertura histórica"],["Recorte","Área","Indicador","Valor registrado","Preparo atual","Observação"]];
 for(const [type,groups,data] of [["Produção",periodGroups,r.period],["Situação atual",currentGroups,r.current],["Estrutura atual",structureGroups,r.current]] as const)
  for(const group of groups)for(const [key,label] of group.metrics){
   const status=metricPreparation(key,r.preparation);
   rows.push([type,group.title,label,key==="epidemiology_notifications"?numberText(key,data[key]):typeof data[key]==="number"&&Number.isSafeInteger(data[key])&&data[key]!>=0?String(data[key]):"Indisponível",status.label,status.detail]);
  }
 if(r.territorial_returns){
  rows.push(["Situação atual","Retornos e atrasos","Retornos ACS: vínculo territorial compatível",String(r.territorial_returns.linked),"Referência territorial","Não representa permissão de executar a visita."],["Situação atual","Retornos e atrasos","Retornos ACS: conferir vínculo territorial",String(r.territorial_returns.review),"Revisão territorial","Não transfere nem encerra tarefas automaticamente."]);
 }else rows.push(["Situação atual","Retornos e atrasos","Retornos ACS: conciliação territorial","Indisponível","Mapa/camadas não conferidos","A contagem de atrasos permanece factual."]);
 return "\ufeff"+rows.map(row=>row.map(c=>'"'+c.replace(/"/g,'""')+'"').join(";")).join("\r\n")+"\r\n";
}
