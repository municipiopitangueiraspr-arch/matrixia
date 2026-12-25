// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsAuditDetail} from "./AcsAuditDetail";
import type {AuditItem} from "@/lib/acsReports";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const event:AuditItem={id:"event",entity_id:"record",entity_type:"PESSOA",actor_uid:null,actor_name:null,action:"UPDATE",occurred_at:"2026-12-25T12:00:00Z"};
beforeEach(()=>{rpc.mockReset();el=document.createElement("div");document.body.append(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("exposes approved comparison and masks protected content",async()=>{
 rpc.mockResolvedValue({data:{before:{version:1,cpf:"SENTINEL"},after:{version:2,cpf:"SENTINEL_2"},changed_keys:["version","cpf"],protected_content:true,origin:"ONLINE",synchronized_at:null},error:null});
 await act(async()=>root.render(<AcsAuditDetail event={event} onClose={vi.fn()}/>));
 expect(el.textContent).toContain("Versão do registro");expect(el.textContent).toContain("informações protegidas");expect(el.textContent).not.toContain("SENTINEL");
 expect(rpc).toHaveBeenCalledWith("health_acs_audit_detail",{p_entity:"PESSOA",p_event:"event",p_record:"record",p_action:"UPDATE"});
});
it("failure remains explicit and no fabricated history is shown",async()=>{
 rpc.mockResolvedValue({data:null,error:{code:"42501",message:"denied"}});
 await act(async()=>root.render(<AcsAuditDetail event={event} onClose={vi.fn()}/>));
 expect(el.querySelector("[role=alert]")?.textContent).toContain("Não foi possível");expect(el.querySelector("table")).toBeNull();
});
it("renders no comparable metadata as a distinct state",async()=>{
 rpc.mockResolvedValue({data:{before:{},after:{},changed_keys:[],protected_content:true,origin:null,synchronized_at:null},error:null});
 await act(async()=>root.render(<AcsAuditDetail event={event} onClose={vi.fn()}/>));
 expect(el.textContent).toContain("Não há alteração comparável");expect(el.textContent).toContain("Não registrada");expect(el.querySelector("table")).toBeNull();
});
