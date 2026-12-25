import {describeNavigationTool} from "./extensions";
import {describe,it,expect} from "vitest";
import {consolidateCatalogue,isIntentAvailable,miaCatalogue,availableIntents} from "./catalogue";
import {interpretWithCatalogue,interpretIntent,extractIntentParameters,normalizeIntentText} from "./resolver";
import {adminIntents} from "./domains/admin";
import {operationsIntents} from "./domains/operations";
import {acsIntents} from "./domains/acs";
import type {MiaAccess,MiaIntent} from "./contracts";
const make=(id:string,label:string,examples:string[],config:Partial<MiaIntent>={}):MiaIntent=>({id,label,description:label,domain:"test",module:"test",keywords:[],synonyms:[],examples,requiredCapabilities:[id],destination:{kind:"acs"},availability:"operational",offline:false,confirmation:"navigation",sensitivity:"ordinary",version:1,...config});
const fixture=[
 make("family","Cadastrar família",["Quero cadastrar uma família"],{keywords:["família","cadastrar"],parameters:["logradouro","numero"]}),
 make("visit","Registrar visita",["Quero iniciar uma visita"],{keywords:["visita"],synonyms:["iniciar visita domiciliar"]}),
 make("users","Gestão de usuários",["Quero cadastrar um usuário"],{keywords:["usuário","cadastrar"]}),
 make("permission","Liberar permissão",["Preciso liberar uma permissão"],{keywords:["permissão","liberar"],confirmation:"explicit"}),
 make("receiving","Conferir recebimento",["Quero conferir o recebimento do pedido"],{keywords:["pedido","recebimento","conferir"],parameters:["pedido"]}),
 make("orders","Consultar pedidos",["Quero consultar os pedidos"],{keywords:["pedido","consultar"],parameters:["fornecedor","pedido"]}),
 make("unready","Consultar vacinação",["Quero consultar vacinação"],{availability:"development",keywords:["vacinação"]}),
];
const access=(...ids:string[]):MiaAccess=>({capabilities:new Set(ids),online:true});
const all=access(...fixture.map(x=>x.id));
const resolve=(q:string,a=all,recent?:string)=>interpretWithCatalogue(q,a,fixture,recent);
describe("MIA central resolver",()=>{
 it("normalizes accents, punctuation and casing",()=>expect(normalizeIntentText("  VISÍTA, família!  ")).toBe("visita familia"));
 it("recognizes natural examples directly and extracts supported parameters",()=>{
  expect(resolve("Quero cadastrar uma família na Rua das Palmeiras, número 125.")).toMatchObject({kind:"direct",intent:{id:"family"},parameters:{logradouro:"Rua das Palmeiras",numero:"125"}});
  expect(resolve("Quero conferir o recebimento do pedido 154.")).toMatchObject({kind:"direct",intent:{id:"receiving"},parameters:{pedido:"154"}});
  expect(resolve("Quero consultar os pedidos da Papelaria Central.")).toMatchObject({kind:"direct",intent:{id:"orders"},parameters:{fornecedor:"Papelaria Central"}});
 });
 it("tolerates typos without forcing low confidence or arbitrary navigation",()=>{
  expect(resolve("Quero iniciar uma vizita")).toMatchObject({kind:"direct",intent:{id:"visit"}});
  expect(resolve("pedido")).not.toMatchObject({kind:"direct"});
  expect(resolve("xyz desconhecido")).toMatchObject({kind:"clarify"});
 });
 it("uses recent context only as a small boost, not authorization or a new intent",()=>{
  expect(resolve("xyz",all,"visit")).toMatchObject({kind:"clarify"});
  expect(resolve("Quero iniciar uma visita",access("family"),"visit").kind).not.toBe("direct");
 });
 it("filters before presentation and prevents inaccessible nearest intent from redirecting",()=>{
  const r=resolve("Quero cadastrar um usuário",access("family"));
  expect(r.kind).toBe("clarify");expect(JSON.stringify(r)).not.toContain("users");
  expect(resolve("Quero consultar vacinação")).toMatchObject({kind:"clarify"});
 });
 it("never directly confirms explicit actions or destructive text",()=>{
  expect(resolve("Preciso liberar uma permissão")).toMatchObject({kind:"options",intents:[{id:"permission"}]});
  expect(resolve("Excluir usuário")).not.toMatchObject({kind:"direct"});
  expect(resolve("Não quero cadastrar um usuário")).toMatchObject({kind:"clarify"});
  expect(describeNavigationTool(fixture[3])).toMatchObject({effect:"navigation-only",confirmation:"explicit",requiredCapabilities:["permission"]});
 });
 it("does not return parameters for destinations not declaring them",()=>expect(resolve("Quero iniciar uma visita na Rua das Palmeiras, número 125.")).toMatchObject({kind:"direct",intent:{id:"visit"},parameters:{}}));
 it("rejects oversized input, uses no storage and only exposes declared parameters",()=>{
  expect(resolve("a".repeat(501))).toMatchObject({kind:"clarify"});
  expect(extractIntentParameters("CPF 12345678900 senha segredo")).toEqual({});
  expect(resolve("Consultar pedido da Papelaria CPF 12345678900")).toMatchObject({kind:"clarify"});
 });
});
describe("MIA catalogue authorization",()=>{
 it("fails closed for no explicit grants, incomplete grant set, unavailable status or unsupported offline",()=>{
  const i=make("x","x",[],{requiredCapabilities:["a","b"]});
  expect(isIntentAvailable(i,access("a"))).toBe(false);
  expect(isIntentAvailable({...i,requiredCapabilities:[]},access("a","b"))).toBe(false);
  expect(isIntentAvailable(i,{capabilities:new Set(["a","b"]),online:false})).toBe(false);
  expect(isIntentAvailable({...i,offline:true},{capabilities:new Set(["a","b"]),online:false})).toBe(true);
  expect(isIntentAvailable({...i,availability:"experimental"},access("a","b"))).toBe(false);
 });
 it("removes duplicate IDs rather than overriding security",()=>expect(consolidateCatalogue([fixture[0]],[fixture[0],fixture[1]])).toEqual([fixture[1]]));
 it("validates production catalogue entries and denies all when grants missing",()=>{
  expect(miaCatalogue.length).toBeGreaterThan(0);
  expect(new Set(miaCatalogue.map(i=>i.id)).size).toBe(miaCatalogue.length);
  expect(miaCatalogue.length).toBe(adminIntents.length+operationsIntents.length+acsIntents.length);
  for(const i of miaCatalogue){expect(i.requiredCapabilities.length,i.id).toBeGreaterThan(0);expect(i.examples.length,i.id).toBeGreaterThan(0);expect(i.version,i.id).toBeGreaterThan(0);}
  expect(availableIntents(access())).toEqual([]);
  expect(interpretIntent("Quero cadastrar um usuário",access())).toMatchObject({kind:"clarify"});
  const admin=access(...adminIntents.flatMap(i=>i.requiredCapabilities));
  for(const [query,id] of [["Quero cadastrar um usuário","gov.invite"],["Preciso liberar uma permissão","gov.assign"],["Quero ver o mapa da cidade","territory.map"],["Quero cadastrar uma microárea","health.admin.areas"]]){
   const result=interpretIntent(query,admin);
   if(result.kind==="direct")expect(result.intent.id,query).toBe(id);
   else {expect(result.kind,query).toBe("options");expect(result.intents?.map(i=>i.id),query).toContain(id);}
  }
  const ops=access("ops.compras.atas","ops.compras.pedidos","ops.recebimentos");
  expect(interpretIntent("Chegou uma mercadoria",ops)).toMatchObject({kind:"direct",intent:{id:"recebimento.mesa"}});
  expect(interpretIntent("Quero conferir o recebimento do pedido 154",ops)).toMatchObject({kind:"direct",intent:{id:"recebimento.mesa"},parameters:{pedido:"154"}});
  expect(interpretIntent("Quero consultar os pedidos da Papelaria Central",ops)).toMatchObject({kind:"direct",intent:{id:"compras.pedidos"},parameters:{fornecedor:"Papelaria Central"}});
  expect(interpretIntent("Preciso consultar uma ata",ops)).toMatchObject({kind:"direct",intent:{id:"compras.atas"}});
  const every=access(...miaCatalogue.flatMap(i=>i.requiredCapabilities));
  for(const query of ["Quero anexar uma nota fiscal","Preciso registrar uma manutenção","Quero ver minhas tarefas"])expect(interpretIntent(query,every),query).not.toMatchObject({kind:"direct"});
  const ambiguous=interpretIntent("Quero conferir um pedido",ops);
  expect(ambiguous.kind).toBe("options");if(ambiguous.kind==="options")expect(ambiguous.intents.map(i=>i.id)).toEqual(expect.arrayContaining(["compras.pedidos","recebimento.mesa"]));
  for(const [query,id] of [["Quero conhecer meu território","acs.territorio.reconhecer"],["Quero iniciar uma visita","acs.visita.registrar"],["Preciso cadastrar uma família","acs.cadastro.familia_pessoa"],["Quero atualizar um morador","acs.cadastro.familia_pessoa"],["Quero fazer uma busca ativa","acs.busca.registrar"],["Quero ver minhas solicitações","acs.demanda.consultar"]]){
   const entry=miaCatalogue.find(i=>i.id===id)!;
   expect(entry,id).toBeDefined();
   expect(interpretIntent(query,access(...entry.requiredCapabilities)),query).toMatchObject({kind:"direct",intent:{id}});
  }
 });
});
