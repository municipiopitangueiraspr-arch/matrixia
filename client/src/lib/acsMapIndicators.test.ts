import {describe,it,expect,vi} from "vitest";
import {fetchMapIndicators,indicatorStatus,type LotIndicators} from "./acsMapIndicators";
import type {FieldSnapshot} from "./acsFieldTerritory";
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
describe("indicadores do mapa ACS",()=>{
 it("não presume conclusão, distingue registro existente, atraso e pendência",()=>{
  const row:LotIndicators={lot_id:"L",cadastro:{updates:1},visitas:{realized:2,planned:1,overdue:1},retornos:{open:0,done:0,overdue:0},acompanhamentos:{open:2,done:3},buscas:{open:0,done:1,overdue:0}};
  expect(indicatorStatus(undefined,"visitas")).toBe("NAO_AVALIADO");
  expect(indicatorStatus(row,"cadastro")).toBe("REGISTRADO");
  expect(indicatorStatus(row,"visitas")).toBe("ATRASADO");
  expect(indicatorStatus(row,"retornos")).toBe("NAO_AVALIADO");
  expect(indicatorStatus(row,"acompanhamentos")).toBe("PENDENTE");
  expect(indicatorStatus(row,"buscas")).toBe("CONCLUIDO");
  expect(indicatorStatus({...row,visitas:{realized:1,planned:0}},"visitas")).toBe("REGISTRADO");
 });
 it("paginado, rejeita contexto divergente ou lote extra e nunca retorna parcial",async()=>{
  const snap={context:{map_version_id:"map",microarea_id:"area",assignment_id:"assignment"},lots:[{id:"lot"}]} as FieldSnapshot;
  rpc.mockReset();rpc.mockResolvedValueOnce({data:{map_version_id:"other",microarea_id:"area",assignment_id:"assignment",items:[{lot_id:"lot"}]},error:null});
  await expect(fetchMapIndicators(snap)).rejects.toThrow("Indicadores");
  rpc.mockResolvedValueOnce({data:{map_version_id:"map",microarea_id:"area",assignment_id:"assignment",items:[{lot_id:"foreign"}]},error:null});
  await expect(fetchMapIndicators(snap)).rejects.toThrow("lotes");
  rpc.mockResolvedValueOnce({data:{map_version_id:"map",microarea_id:"area",assignment_id:"assignment",items:[{lot_id:"lot",cadastro:{updates:2}}]},error:null});
  await expect(fetchMapIndicators(snap)).resolves.toEqual({lot:{lot_id:"lot",cadastro:{updates:2}}});
 });
});
