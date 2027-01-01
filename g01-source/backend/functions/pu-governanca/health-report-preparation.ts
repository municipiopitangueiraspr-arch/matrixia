export type HealthPreparation=Record<string,boolean>;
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
