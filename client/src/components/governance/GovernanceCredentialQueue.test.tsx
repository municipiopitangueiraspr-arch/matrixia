// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {GovernanceCredentialQueue} from "./GovernanceCredentialQueue";
const invoke=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{functions:{invoke}}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:Root;
const onCredential=vi.fn(),onChanged=vi.fn(async()=>{});
const click=async(label:string)=>{const button=Array.from(el.querySelectorAll("button")).find(b=>b.textContent?.includes(label));expect(button).toBeTruthy();await act(async()=>button!.click())};
beforeEach(()=>{invoke.mockReset();onCredential.mockClear();onChanged.mockClear();el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
const render=()=>act(async()=>root.render(<GovernanceCredentialQueue onCredential={onCredential} onChanged={onChanged}/>));
const item={request_id:"test-request",name:"Servidor sintético",email:"synthetic@example.invalid",mode:"TEMPORARIA",created_at:"2026-01-01",expires_at:null,action:"REEMITIR"};
it("does not query the credential queue until the administrator expands the dedicated panel",async()=>{
 invoke.mockResolvedValueOnce({data:{ok:true,items:[]},error:null});
 await render();expect(invoke).not.toHaveBeenCalled();expect(el.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
 await click("Recuperar cadastros");expect(invoke).toHaveBeenCalledWith("invite-municipal-user",{body:{action:"credential_queue"}});expect(el.textContent).toContain("Nenhuma credencial pendente.");
});
it("clears stale actions after failed refresh and explains next step",async()=>{
 invoke.mockResolvedValueOnce({data:{ok:true,items:[item]},error:null}).mockResolvedValueOnce({error:{message:"unavailable"}});
 await render();await click("Recuperar cadastros");expect(el.textContent).toContain("Gerar nova senha");
 await click("Atualizar situação");expect(el.querySelector('[role="alert"]')?.textContent).toContain("informe a equipe de TI");expect(el.textContent).not.toContain("Gerar nova senha");
});
it("requires confirmation before reissuing and returns the new secret only through the credential callback",async()=>{
 invoke.mockResolvedValueOnce({data:{ok:true,items:[item]},error:null});
 await render();await click("Recuperar cadastros");await click("Gerar nova senha");expect(invoke).toHaveBeenCalledTimes(1);
 expect(el.querySelector('[role="alertdialog"]')).toBeTruthy();await click("Cancelar");expect(invoke).toHaveBeenCalledTimes(1);
 await click("Gerar nova senha");invoke.mockResolvedValueOnce({data:{ok:true,temporary_password:"synthetic-only",credential_expires_at:"2026-01-02"},error:null}).mockResolvedValueOnce({data:{ok:true,items:[]},error:null});
 await click("Confirmar");expect(invoke).toHaveBeenNthCalledWith(2,"invite-municipal-user",{body:{action:"reissue_credential",request_id:"test-request"}});
 expect(onCredential).toHaveBeenCalledWith({email:item.email,password:"synthetic-only",expires:"2026-01-02"});expect(onChanged).toHaveBeenCalledTimes(1);expect(el.textContent).not.toContain("synthetic-only");
});
it("maps an Edge HTTP 403 code to friendly text without exposing raw SQL or context",async()=>{
 const context=new Response(JSON.stringify({code:"ACESSO_NEGADO",error:"detalhe técnico reservado"}),{status:403,headers:{"Content-Type":"application/json"}});
 invoke.mockResolvedValueOnce({error:{context}});
 await render();await click("Recuperar cadastros");expect(el.querySelector('[role="alert"]')?.textContent).toContain("Você não tem permissão");expect(el.textContent).not.toContain("detalhe técnico reservado");
});
