import {describe,it,expect} from "vitest";
import {acsGovernanceCatalog,getAcsGovernanceSurface,hasAcsGovernanceTask,acsContextualJourneyTasks} from "./acsGovernanceCatalog";
describe("Governança ACS",()=>{
 it("possui 22 IDs únicos",()=>expect(new Set(acsGovernanceCatalog.map(t=>t.id)).size).toBe(22));
 it("diferencia reconhecimento com observação de consulta do mapa",()=>{expect(acsGovernanceCatalog.find(t=>t.id==="acs.territorio.reconhecer")?.operation).toBe("write");expect(acsGovernanceCatalog.find(t=>t.id==="acs.territorio.consultar")?.operation).toBe("read")});
 it("jornada contextual mantém apenas grants efetivos e independentes",()=>{
  expect(acsContextualJourneyTasks(["acs.acompanhamento.registrar","acs.demanda.criar","acs.visita.consultar","acs.relatorio.exportar"],"acs.acompanhamento.registrar")).toEqual(["acs.acompanhamento.registrar","acs.demanda.criar","acs.visita.consultar"]);
  expect(acsContextualJourneyTasks(["acs.busca.registrar","acs.demanda.criar"],"acs.busca.registrar")).toEqual(["acs.busca.registrar","acs.demanda.criar"]);
  expect(acsContextualJourneyTasks(["acs.acompanhamento.registrar"],"acs.acompanhamento.registrar")).toEqual(["acs.acompanhamento.registrar"]);
  expect(acsContextualJourneyTasks(["acs.visita.consultar"],"acs.acompanhamento.registrar")).toEqual([]);
 });
 it("nega por padrão",()=>expect(getAcsGovernanceSurface([],"JORNADA")).toEqual([]));
 it("separa agenda de retaguarda",()=>expect(getAcsGovernanceSurface(["acs.visita.agendar","acs.visita.consultar"],"RETAGUARDA").map(t=>t.id)).toEqual(["acs.visita.consultar"]));
 it("não concede escrita por leitura",()=>expect(hasAcsGovernanceTask(["acs.cadastro.consultar"],"acs.cadastro.familia_pessoa")).toBe(false));
});
