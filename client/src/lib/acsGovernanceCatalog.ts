// Catálogo de interface; a autorização é sempre server-side.
export type AcsGovernanceSurface = "JORNADA" | "RETAGUARDA";
export const acsGovernanceCatalog = [
  {
    "id": "acs.territorio.reconhecer",
    "label": "Reconhecer minha microárea",
    "description": "Identificar lotes e edificações da área atribuída e registrar observações territoriais para revisão, sem alterar a cartografia oficial.",
    "group": "territorio",
    "surface": "JORNADA",
    "operation": "write"
  },
  {
    "id": "acs.territorio.consultar",
    "label": "Consultar o mapa territorial",
    "description": "Consultar o mapa da microárea de atuação.",
    "group": "territorio",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.cadastro.domicilio",
    "label": "Cadastrar domicílio",
    "description": "Iniciar e concluir o cadastro domiciliar da própria microárea.",
    "group": "cadastros",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.cadastro.atualizar_domicilio",
    "label": "Atualizar domicílio",
    "description": "Atualizar o registro domiciliar existente.",
    "group": "cadastros",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.cadastro.familia_pessoa",
    "label": "Cadastrar ou atualizar família e pessoas",
    "description": "Gerenciar a composição familiar e o cadastro individual autorizado.",
    "group": "cadastros",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.cadastro.movimentar",
    "label": "Registrar movimentação de família ou pessoa",
    "description": "Registrar entrada, saída ou mudança conforme as regras de transferência.",
    "group": "cadastros",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.cadastro.obito",
    "label": "Comunicar óbito",
    "description": "Comunicar à instância de revisão, sem confirmação automática.",
    "group": "cadastros",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.cadastro.consultar",
    "label": "Consultar domicílios, famílias e pessoas",
    "description": "Consultar diretório da área de atuação.",
    "group": "cadastros",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.visita.agendar",
    "label": "Agendar visita",
    "description": "Programar visita ou contato futuro, sem registrá-lo como realizado.",
    "group": "visitas",
    "surface": "JORNADA",
    "operation": "write"
  },
  {
    "id": "acs.visita.registrar",
    "label": "Registrar visita ou contato",
    "description": "Registrar o contato efetivamente realizado ou tentado.",
    "group": "visitas",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.visita.reprogramar",
    "label": "Reagendar ou cancelar visita e retorno",
    "description": "Alterar tarefa aberta com justificativa.",
    "group": "visitas",
    "surface": "JORNADA",
    "operation": "status"
  },
  {
    "id": "acs.visita.corrigir",
    "label": "Corrigir registro de contato",
    "description": "Registrar correção autorizada e auditada.",
    "group": "visitas",
    "surface": "RETAGUARDA",
    "operation": "sensitive"
  },
  {
    "id": "acs.visita.consultar",
    "label": "Consultar agenda e histórico de contatos",
    "description": "Consultar agenda e histórico próprios dentro da área.",
    "group": "visitas",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.acompanhamento.registrar",
    "label": "Registrar acompanhamento e barreiras",
    "description": "Iniciar ou atualizar acompanhamento e orientação.",
    "group": "acompanhamentos",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.acompanhamento.consultar",
    "label": "Consultar meus acompanhamentos",
    "description": "Consultar acompanhamentos e pendências da área.",
    "group": "acompanhamentos",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.busca.registrar",
    "label": "Tratar busca ativa",
    "description": "Registrar tentativa, recusa, retorno ou reprogramação.",
    "group": "busca",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.busca.consultar",
    "label": "Consultar missões de busca ativa",
    "description": "Acompanhar tarefas da própria microárea.",
    "group": "busca",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.demanda.criar",
    "label": "Solicitar serviço de Saúde",
    "description": "Abrir demanda para serviço publicado por gestor.",
    "group": "busca",
    "surface": "JORNADA",
    "operation": "sensitive"
  },
  {
    "id": "acs.demanda.consultar",
    "label": "Acompanhar minhas solicitações",
    "description": "Consultar protocolos próprios e seus estados autorizados.",
    "group": "busca",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.relatorio.consultar",
    "label": "Consultar relatórios operacionais",
    "description": "Consultar indicadores da área, conforme escopo.",
    "group": "relatorios",
    "surface": "RETAGUARDA",
    "operation": "read"
  },
  {
    "id": "acs.relatorio.exportar",
    "label": "Exportar relatório operacional",
    "description": "Exportar relatório autorizado; não é transmissão ao e-SUS.",
    "group": "relatorios",
    "surface": "RETAGUARDA",
    "operation": "export"
  },
  {
    "id": "acs.esus.complementar",
    "label": "Completar dados de preparação e-SUS",
    "description": "Completar atributos preparatórios, sem transmissão oficial.",
    "group": "cadastros",
    "surface": "JORNADA",
    "operation": "sensitive"
  }
] as const;
export type AcsGovernanceTaskId = (typeof acsGovernanceCatalog)[number]["id"];
export function getAcsGovernanceSurface(effectiveTaskIds: readonly string[], surface: AcsGovernanceSurface) {
  const granted = new Set(effectiveTaskIds);
  return acsGovernanceCatalog.filter(entry => entry.surface === surface && granted.has(entry.id));
}
export function hasAcsGovernanceTask(effectiveTaskIds: readonly string[], id: AcsGovernanceTaskId) {
  return effectiveTaskIds.includes(id);
}

/**
 * A guided activity exposes only the primary task and its independently
 * authorized contextual actions; it never grants another capability.
 */
export function acsContextualJourneyTasks(effectiveTaskIds:readonly string[], journey:AcsGovernanceTaskId|null):readonly string[]{
  if(!journey)return effectiveTaskIds;
  if(!effectiveTaskIds.includes(journey))return [];
  const contextual:AcsGovernanceTaskId[]=journey==="acs.acompanhamento.registrar"
    ?["acs.demanda.criar","acs.visita.consultar","acs.visita.corrigir"]
    :journey==="acs.busca.registrar"?["acs.demanda.criar"]:[];
  return [journey,...contextual.filter(id=>effectiveTaskIds.includes(id))];
}
