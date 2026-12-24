// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {webcrypto,createHash} from "node:crypto";
import {describe,it,expect,vi,beforeEach,afterEach} from "vitest";
import {DialogProvider} from "@/contexts/DialogContext";
import {CartographyAdminWorkspace,conferirManifestoCartografico} from "./CartographyAdminWorkspace";

(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const {rpcMock,state}=vi.hoisted(()=>({rpcMock:vi.fn(),state:{denied:false}}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc:rpcMock}}));
const hash="a".repeat(64),version="00000000-0000-4000-8000-000000000101",lot="00000000-0000-4000-8000-000000000102";
const geometry={type:"Polygon",coordinates:[[[0,0],[0,1],[1,1],[1,0],[0,0]]]};
const summary={importacoes:[{arquivo_sha256:hash,parser_versao:"1.1.0",arquivo_nome:"fixture.dxf",srid_candidato:31982,total:1}],versoes:[{id:version,arquivo_sha256:hash,parser_versao:"1.1.0",estado:"RASCUNHO",versao_estado:2,srid_confirmado:4326,revisadas:0,base_publicada_id:null}],publicada:null,tipos:[{code:"DOMICILIO",label:"Domicílio",permite_edificacao:true}]};
const feature={entidade_indice:7,camada:"Lotes_Urbanos",handle:"H",valida:true,status_extracao:"extraido",motivo_revisao:null,geometria_bruta:geometry,lote_id:lot,lote_version:1,lote_uso:null,edificacao_id:null,decisao:null};
let container:HTMLDivElement;let root:Root;
const flush=async()=>{await act(async()=>{await Promise.resolve();await Promise.resolve();});};
const click=async(el:HTMLElement)=>{await act(async()=>{el.click();});await flush();};
const byText=(fragment:string)=>{const e=Array.from(container.querySelectorAll("button")).find(b=>b.textContent?.trim().includes(fragment));if(!e)throw new Error("Button missing: "+fragment);return e;};
async function select(label:string,value:string){
 const l=Array.from(container.querySelectorAll("label")).find(x=>x.textContent?.startsWith(label));
 const el=l?.querySelector("select");if(!el)throw new Error("Select missing "+label);
 await act(async()=>{el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));});await flush();
}
async function textarea(value:string){
 const el=container.querySelector("textarea")!;const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")?.set;
 await act(async()=>{setter?.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));});await flush();
}
beforeEach(async()=>{
 state.denied=false;
 rpcMock.mockReset();
 rpcMock.mockImplementation(async(name:string,args:Record<string,any>)=>{
  if(name==="territorio_admin_consultar"){
   if(state.denied)return {data:null,error:{message:"Gestão cartográfica exige usuário gestor autenticado."}};
   if(args.p_tipo==="RESUMO")return {data:summary,error:null};
   if(args.p_tipo==="FEICOES")return {data:{items:[feature],total:1,offset:0},error:null};
   if(args.p_tipo==="OMISSOES")return {data:{items:[],total:0,offset:0},error:null};
   if(args.p_tipo==="COMPARAR")return {data:{comparacao:[{tipo:"LOTE",mudanca:"ADICIONADA",total:1}]},error:null};
   if(args.p_tipo==="PUBLICADA")return {data:{items:[],total:0,offset:0},error:null};
   return {data:null,error:{message:"not mocked"}};
  }
  return {data:{ok:true},error:null};
 });
 container=document.createElement("div");document.body.appendChild(container);root=createRoot(container);
});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();});
async function render(){await act(async()=>root.render(<DialogProvider><CartographyAdminWorkspace/></DialogProvider>));await flush();}
describe("Cartography administration workspace",()=>{
 it("reads scoped admin API, differentiates raw from published, no writes by opening",async()=>{
  await render();
  expect(container.textContent).toContain("Prévia geométrica da página");
  expect(container.textContent).toContain("Sem decisão");
  expect(rpcMock.mock.calls.every(c=>c[0]==="territorio_admin_consultar")).toBe(true);
  await click(byText("Mapa vigente"));
  expect(container.textContent).toContain("Nenhuma versão PostGIS publicada");
  expect(rpcMock.mock.calls.every(c=>c[0]==="territorio_admin_consultar")).toBe(true);
 });
 it("denies unauthorized access without displaying import/review controls",async()=>{
  state.denied=true;await render();
  expect(container.textContent).toContain("Gestão cartográfica exige usuário gestor autenticado.");
  expect(container.textContent).not.toContain("Abrir nova versão");
  expect(rpcMock.mock.calls.filter(c=>c[0]==="territorio_admin_comando")).toHaveLength(0);
 });
 it("batch inclusion requires selected version, explicit reason and confirmation",async()=>{
  await render();await select("Versão de revisão",version);
  const box=container.querySelector<HTMLInputElement>('input[aria-label="Selecionar feição 7"]')!;
  await click(box);
  const include=byText("Incluir seleção revisada");
  expect(include.disabled).toBe(true);
  await textarea("Conferida individualmente");
  expect(byText("Incluir seleção revisada").disabled).toBe(false);
  await click(byText("Incluir seleção revisada"));
  expect(container.textContent).toContain("Confirma revisão individual");
  // Closing a confirmation is a refusal, not permission to mutate.
  await click(container.querySelector<HTMLButtonElement>('button.global-dialog-close')!);
  expect(rpcMock.mock.calls.filter(c=>c[0]==="territorio_admin_comando")).toHaveLength(0);
  await click(byText("Incluir seleção revisada"));
  await click(container.querySelector<HTMLButtonElement>("button.dialog-primary")!);
  const calls=rpcMock.mock.calls.filter(c=>c[0]==="territorio_admin_comando");
  expect(calls).toHaveLength(1);
  expect(calls[0][1]).toEqual({p_acao:"REVISAR_FEICOES_EM_LOTE",p_payload:{versao_id:version,confirmacao:"REVISAR_SELECAO",decisoes:[{entidade_indice:7,decisao:"INCLUIR",lote_id:lot,edificacao_id:null,justificativa:"Conferida individualmente"}]}});
 });
 it("validates local DXF SHA before sending a manifest or any bytes",async()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,"crypto");
  Object.defineProperty(globalThis,"crypto",{value:webcrypto,configurable:true});
  try {
   const bytes=new TextEncoder().encode("synthetic DXF");
   const dxf={name:"fixture.dxf",size:bytes.length,arrayBuffer:async()=>bytes.buffer} as File;
   const m={arquivo_sha256:createHash("sha256").update(bytes).digest("hex"),arquivo_nome:dxf.name,arquivo_tamanho:dxf.size,srid_original:0,parser_versao:"1.1.0",contornos:[{}]};
   const mf=(x:unknown)=>({name:"manifest.json",size:JSON.stringify(x).length,text:async()=>JSON.stringify(x)} as File);
   await expect(conferirManifestoCartografico(dxf,mf(m))).resolves.toMatchObject({arquivo_sha256:m.arquivo_sha256});
   await expect(conferirManifestoCartografico(dxf,mf({...m,arquivo_sha256:"b".repeat(64)}))).rejects.toThrow("SHA-256");
   expect(rpcMock).not.toHaveBeenCalled();
  }finally{if(old)Object.defineProperty(globalThis,"crypto",old);}
 });
});
