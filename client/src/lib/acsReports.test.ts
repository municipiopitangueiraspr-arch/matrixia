import {describe,it,expect} from "vitest";
import {aggregateCsv,reportRows,type Report} from "./acsReports";
const r={from:"2026-12-01",to:"2026-12-24",as_of:"2026-12-24",scope:"ACS",area_id:"fixture",lots:4,lot_stages:{etapa1:{CONCLUIDO:2,PARCIAL:1,NAO_RESIDENCIAL:1},etapa2:{CONCLUIDO:1,PARCIAL:2,NAO_RESIDENCIAL:1}},households:3,families:4,people:8,declared_residents:9,contacts:5,contacts_by_mode:{PRESENCIAL:2,TELEFONE:3},contacts_by_outcome:{REALIZADA:3,RECUSA:2},visits_realized:1,returns_open:0,visits_planned:1,agenda_overdue:0,followups_open:0,needs_pending:1,needs_verification:0,search_open:1,search_overdue:0,demands_open:1,demands_by_status:{AGENDADA:1},needs_unassigned:null,agenda_unassigned:null,unlinked_households:null,scope_note:"Local"} satisfies Report;
describe("relatório local ACS",()=>{
 it("preserva zeros, não confunde restrição de escopo com zero",()=>{expect(reportRows(r)).toContainEqual({label:"Retornos abertos",value:0});expect(reportRows(r).some(x=>x.label==="Necessidades sem atribuição")).toBe(false)});
 it("gera CSV local agregado, não usa identificador nem PII",()=>{const csv=aggregateCsv(r);expect(csv).toContain("Visitas presenciais realizadas no período;1");expect(csv).toContain("Modalidade TELEFONE;3");expect(csv).not.toContain("fixture");expect(csv).not.toContain("CPF")});
});
