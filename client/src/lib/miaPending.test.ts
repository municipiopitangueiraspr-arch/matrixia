import {it,expect} from "vitest";
import {operationsIntents} from "@/mia/space/domains/operations";
import {pendingFromProcurement,canQueryProcurementPending} from "@/mia/space/contextualData";
const access={online:true,capabilities:new Set(["ops.compras.mesa","ops.compras.pedidos","ops.compras.pendencias"])};
it("reports only genuine municipal aggregates with authorized destinations, never claims personal assignment",()=>{
 const report={drafts:2,returned:0,blocking_issues:3,late_deliveries:1,person:"not exposed"};
 expect(canQueryProcurementPending(operationsIntents,access)).toBe(true);
 const rows=pendingFromProcurement(report,operationsIntents,access);
 expect(rows.map(r=>r.id)).toEqual(["compras.drafts","compras.blocking_issues","compras.late_deliveries"]);
 expect(rows.every(r=>r.detail?.includes("não é atribuição individual"))).toBe(true);
 expect(JSON.stringify(rows)).not.toContain("not exposed");
});
it("does not offer ungranted links or invent counts from invalid response",()=>{
 const only={online:true,capabilities:new Set(["ops.compras.mesa"])};
 expect(pendingFromProcurement({drafts:1,returned:0,blocking_issues:100,late_deliveries:100},operationsIntents,only)).toHaveLength(1);
 expect(()=>pendingFromProcurement({drafts:null,returned:0},operationsIntents,only)).toThrow();
 expect(canQueryProcurementPending(operationsIntents,{online:false,capabilities:only.capabilities})).toBe(false);
});
