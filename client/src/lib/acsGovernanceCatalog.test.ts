import {describe,it,expect} from "vitest";
import {acsGovernanceCatalog,getAcsGovernanceSurface,hasAcsGovernanceTask} from "./acsGovernanceCatalog";
describe("Governança ACS",()=>{
 it("possui 22 IDs únicos",()=>expect(new Set(acsGovernanceCatalog.map(t=>t.id)).size).toBe(22));
 it("nega por padrão",()=>expect(getAcsGovernanceSurface([],"JORNADA")).toEqual([]));
 it("separa agenda de retaguarda",()=>expect(getAcsGovernanceSurface(["acs.visita.agendar","acs.visita.consultar"],"RETAGUARDA").map(t=>t.id)).toEqual(["acs.visita.consultar"]));
 it("não concede escrita por leitura",()=>expect(hasAcsGovernanceTask(["acs.cadastro.consultar"],"acs.cadastro.familia_pessoa")).toBe(false));
});
