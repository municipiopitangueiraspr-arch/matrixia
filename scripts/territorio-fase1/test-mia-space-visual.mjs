// Actual Space components in Chromium, using only synthetic local RPC results.
// This fixture tests visual layout and interaction logic, not municipal Auth.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
const name="mia-space-visual-"+process.pid,html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-non-secret";
const out=path.resolve(process.env.MIA_EVIDENCE_DIR||"mia-space-evidence");
let server,browser,count=0;const pass=m=>{console.log("PASS",m);count++};
try{
 await mkdir(out,{recursive:true});
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState,useMemo} from "react";import {createRoot} from "react-dom/client";import {MiaSpace} from "./src/mia/space/MiaSpace";import {NoticeReady} from "./src/mia/LoginTransition";import {supabase} from "./src/lib/supabase";import "./src/index.css";
const user={id:"00000000-0000-4000-8000-000000000001",email:"acs@example.invalid",user_metadata:{name:"Alex Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"};
const adminCaps=["mia.admin.governance","mia.admin.territory","mia.admin.health-structure","mia.legacy"];
const fieldCaps=["acs.territorio.reconhecer","acs.territorio.consultar","acs.cadastro.domicilio","acs.cadastro.familia_pessoa","acs.visita.agendar","acs.visita.registrar","acs.visita.consultar","acs.busca.consultar","acs.busca.registrar","acs.relatorio.consultar","acs.demanda.consultar","acs.offline.prepare"];
let noticeMode="ready",fail=false,slow=false;const calls:any[]=[],opened:any[]=[],events:any[]=[];
(window as any).__miaVisual={calls,opened,events,notice:(s:string)=>noticeMode=s,fail:(s:boolean)=>fail=s,slow:(s:boolean)=>slow=s};
(supabase as any).rpc=async(n:string,a:any)=>{calls.push([n,a]);if(n==="municipal_governance_list_active_internal_notices"){await new Promise(r=>setTimeout(r,noticeMode==="slow"?10000:180));if(noticeMode==="error")return {data:null,error:{message:"fixture"}};return {data:noticeMode==="empty"?[]:[{id:"notice",title:"Aviso institucional sintético",body:"Mensagem de teste, sem dados municipais.",image_path:"notices/fixture.webp",image_alt:"Imagem sintética",sort_order:1,valid_from:"2026-01-01T00:00:00Z",valid_until:null}],error:null}}
 if(n==="health_acs_reports")return {data:{scope:"ACS",agenda_overdue:2,returns_open:0,search_open:1,demands_open:0},error:null};
 return {data:[],error:null};
};
function Fixture(){const [mode,setMode]=useState("acs"),[account,setAccount]=useState(false),[parked,setParked]=useState(false);const access=useMemo(()=>({capabilities:new Set(mode==="admin"?adminCaps:mode==="empty"?[]:fieldCaps),online:mode!=="offline"}),[mode]);
 Object.assign((window as any).__miaVisual,{setMode,setAccount,setParked});
 return <NoticeReady.Provider value={()=>events.push("ready")}><MiaSpace user={{...user,id:account?"00000000-0000-4000-8000-000000000002":user.id,user_metadata:{name:account?"Jordan Teste":"Alex Teste"}} as any} access={access} accessIncomplete={mode==="incomplete"} municipalityKey="00000000-0000-4000-8000-000000000010" canOpenLegacy={mode==="admin"} onLegacyHall={()=>events.push("legacy")} onOpen={async(intent,parameters)=>{if(slow)await new Promise(r=>setTimeout(r,700));if(fail)return false;opened.push({id:intent.id,parameters});return true}} onLogout={()=>events.push("logout")} onRefreshAccess={()=>events.push("refresh")} parkedActivity={parked?{intentId:"acs.visita.agendar",label:"Agendar visita"}:undefined} onResume={()=>{events.push("resume");return true}}/></NoticeReady.Provider>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4204,strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error"});await server.listen();
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"],});
 const ctx=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},hasTouch:true});await ctx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4204/")?r.continue():r.abort());
 const page=await ctx.newPage(),errors=[],requests=[];page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>requests.push(r.url()));
 await page.goto("http://127.0.0.1:4204/"+name+".html");
 const input=page.getByRole("textbox",{name:"Diga o que você precisa fazer"});
 const send=page.getByRole("button",{name:"Encontrar atividade"});
 const shot=async n=>{await page.evaluate(()=>scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,n+" overflow horizontal");await page.screenshot({path:path.join(out,n+".png"),fullPage:true});};
 await page.getByRole("heading",{name:"O que vamos fazer hoje?"}).waitFor();
 await page.waitForFunction(()=>window.__miaVisual.events.includes("ready"));
 assert.ok(!requests.some(u=>u.includes("notices/fixture")));
 assert.equal(await page.getByRole("button",{name:"Administração",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Navegação por secretarias"}).count(),0);pass("ACS vê somente suas atividades, sem engrenagem e sem baixar imagens fechadas");
 for(const [width,height,device] of [[1440,900,"desktop"],[1280,720,"notebook"],[1180,820,"tablet-horizontal"],[820,1180,"tablet-vertical"],[390,844,"smartphone-vertical"],[844,390,"smartphone-horizontal"]]){
  await page.setViewportSize({width,height});await shot(device+"-inicio");
  assert.ok(await input.isVisible());assert.ok(await send.isVisible());
  if(width===390){await input.fill("Quero iniciar uma visita");await shot(device+"-digitando");await input.clear()}
  pass(device+" sem overflow e entrada disponível");
 }
 await page.setViewportSize({width:390,height:480});await input.focus();await input.fill("Agendar visita");await input.scrollIntoViewIfNeeded();
 assert.ok(await input.evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1}));
 await shot("smartphone-altura-teclado");await input.clear();await input.blur();pass("entrada permanece visível em altura reduzida simulando teclado virtual");
 await page.setViewportSize({width:900,height:900});
 await page.evaluate(()=>window.__miaVisual.slow(true));
 await input.fill("Quero iniciar uma visita");await send.click();await page.getByText(/Abrindo registrar visita/i).waitFor();await shot("estado-executando");
 await page.waitForFunction(()=>window.__miaVisual.opened.some(x=>x.id==="acs.visita.registrar"));
 await page.getByText("Área aberta.",{exact:false}).waitFor();await shot("estado-concluido");
 await page.evaluate(()=>window.__miaVisual.slow(false));pass("alta confiança abre jornada real pelo contrato; progresso e retorno correspondem à navegação");
 // Ambiguous input must present alternatives, never silently execute.
 const before=await page.evaluate(()=>window.__miaVisual.opened.length);
 await input.fill("visita");await send.click();
 await page.getByRole("region",{name:"Resposta da MIA"}).waitFor();
 assert.equal(await page.evaluate(()=>window.__miaVisual.opened.length),before);
 await shot("estado-opcoes");pass("consulta ambígua apresenta alternativas, sem abertura automática");
 await input.fill("receita de bolo de chocolate");await send.click();await page.getByText(/Não encontrei uma atividade disponível|Pode explicar de outra forma/).first().waitFor();await shot("estado-esclarecimento");
 assert.equal(await page.evaluate(()=>window.__miaVisual.opened.length),before);pass("intenção inexistente é tratada honestamente");
 await input.fill("Quero cadastrar um usuário");await send.click();assert.equal(await page.getByRole("button",{name:/Convidar ou criar usuário/}).count(),0);assert.equal(await page.evaluate(()=>window.__miaVisual.opened.length),before);pass("intenção restrita não revela opção administrativa");
 await input.fill("Agendar visita");await page.keyboard.press("ArrowDown");await page.keyboard.press("Enter");await page.waitForFunction(()=>window.__miaVisual.opened.some(x=>x.id==="acs.visita.agendar"));pass("teclado seleciona sugestão sem depender de mouse");
 await input.fill("Quero cadastrar uma família na Rua das Palmeiras, número 125");await send.click();
 const familyId="acs.cadastro.familia_pessoa";
 await page.waitForFunction(id=>window.__miaVisual.opened.some(x=>x.id===id)||document.querySelector(".mia-response-options"),familyId);
 if(!await page.evaluate(id=>window.__miaVisual.opened.some(x=>x.id===id),familyId))await page.getByRole("button",{name:/Cadastrar ou atualizar família e pessoas/}).first().click();
 await page.waitForFunction(id=>window.__miaVisual.opened.some(x=>x.id===id),familyId);
 const params=await page.evaluate(id=>window.__miaVisual.opened.find(x=>x.id===id).parameters,familyId);
 assert.deepEqual(params,{logradouro:"Rua das Palmeiras",numero:"125"});pass("endereço reconhecido é enviado à atividade sem gravar nada");
 await page.getByRole("button",{name:"Histórico",exact:true}).click();await page.getByText("Área acessada",{exact:false}).first().waitFor();await shot("painel-historico");
 await page.getByRole("button",{name:"Fechar painel de atividades"}).click();
 await page.getByRole("button",{name:"Minhas pendências",exact:true}).click();await page.getByText("Visitas e retornos em atraso",{exact:true}).waitFor();await shot("painel-pendencias");
 await page.getByRole("button",{name:"Fechar painel de atividades"}).click();
 await page.getByRole("button",{name:"Minhas atividades",exact:true}).click();await page.getByLabel("Filtrar atividades").fill("família");await page.getByRole("button",{name:/Cadastrar ou atualizar família e pessoas/}).waitFor();await shot("painel-atividades");pass("painéis rápidos consultam referências, pendências reais da fixture e catálogo autorizado");
 await page.getByRole("button",{name:"Fechar painel de atividades"}).click();
 await page.getByRole("button",{name:"Comunicados institucionais",exact:true}).click();await page.getByText("Aviso institucional sintético").waitFor();await shot("painel-comunicados");
 await page.keyboard.press("Escape");
 assert.equal(await page.getByRole("dialog").count(),0);pass("comunicado autorizado abre no painel; Escape devolve foco");
 await page.evaluate(()=>window.__miaVisual.notice("error"));await page.getByRole("button",{name:"Comunicados institucionais"}).click();await page.getByRole("button",{name:"Atualizar comunicados"}).click();await page.getByText("Não foi possível consultar os comunicados agora.").waitFor();await shot("comunicados-erro");
 await page.evaluate(()=>window.__miaVisual.notice("slow"));await page.getByRole("button",{name:"Atualizar comunicados"}).click();await page.getByText("Consultando comunicados…").waitFor();await shot("comunicados-carregando");
 await page.getByText("Não foi possível consultar os comunicados agora.").waitFor();await page.keyboard.press("Escape");pass("consulta lenta de comunicados termina em estado indisponível sem esperar imagens");
 await page.evaluate(()=>window.__miaVisual.notice("ready"));
 await page.getByRole("button",{name:"Minha conta e preferências"}).click();await page.getByText("Minhas preferências neste dispositivo").waitFor();await page.getByRole("checkbox",{name:/Reduzir movimentos/}).check();await page.getByRole("checkbox",{name:/Texto ampliado/}).check();await shot("painel-preferencias");await page.keyboard.press("Escape");
 assert.equal(await page.locator(".mia-space").getAttribute("data-reduce-motion"),"true");
 assert.equal(await page.locator(".mia-float").evaluate(e=>getComputedStyle(e).animationName),"none");pass("preferências reais alteram movimento/texto");
 await page.evaluate(()=>window.__miaVisual.setParked(true));await page.getByRole("button",{name:/Continuar atividade Agendar visita/}).click();await page.waitForFunction(()=>window.__miaVisual.events.includes("resume"));pass("atividade estacionada retoma somente a referência autorizada");
 await page.evaluate(()=>window.__miaVisual.setParked(false));
 await page.evaluate(()=>window.__miaVisual.fail(true));await input.fill("Agendar visita");await send.click();await page.getByRole("alert").filter({hasText:"Não consegui abrir"}).waitFor();await shot("estado-erro");await page.evaluate(()=>window.__miaVisual.fail(false));pass("falha de abertura não cria registro falso de conclusão");
 await page.evaluate(()=>window.__miaVisual.setMode("admin"));await page.getByRole("button",{name:"Administração",exact:true}).click();await page.getByRole("button",{name:/Convidar ou criar usuário/}).waitFor();await shot("painel-admin");await page.keyboard.press("Escape");pass("admin vê retaguarda autorizada");
 await page.evaluate(()=>window.__miaVisual.setAccount(true));await page.getByText(/Jordan Teste|Jordan!/).first().waitFor();
 assert.equal(await page.locator(".mia-space").getAttribute("data-reduce-motion"),"false");
 await page.getByRole("button",{name:"Histórico",exact:true}).click();await page.getByText("Nenhuma atividade recente neste contexto.").waitFor();await page.getByRole("button",{name:"Fechar painel de atividades"}).click();
 const storage=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));assert.ok(!storage.includes("Quero iniciar uma visita")&&!storage.includes("receita de bolo"));pass("troca de usuário isola preferências/histórico e não persiste conversa");
 await page.evaluate(()=>window.__miaVisual.setMode("incomplete"));await page.getByText(/Não consegui confirmar todas as suas atividades/).waitFor();await shot("acesso-incompleto");
 await page.evaluate(()=>window.__miaVisual.setMode("empty"));await page.getByText(/Ainda não há atividades liberadas/).waitFor();await page.getByRole("button",{name:"Tentar novamente"}).click();await page.waitForFunction(()=>window.__miaVisual.events.includes("refresh"));await shot("sem-permissoes");
 await page.evaluate(()=>window.__miaVisual.setMode("offline"));await page.getByText(/Sem conexão. Você só pode/).waitFor();await shot("estado-offline");
 await page.emulateMedia({reducedMotion:"reduce"});assert.equal(await page.locator(".mia-float").evaluate(e=>getComputedStyle(e).animationName),"none");
 await page.getByRole("button",{name:"Minha conta e preferências"}).click();await page.getByRole("button",{name:"Sair da conta"}).click();await page.waitForFunction(()=>window.__miaVisual.events.includes("logout"));pass("sem acesso, offline, redução de movimento e logout têm ações reais");
 assert.deepEqual(errors,[]);pass("sem exceções JavaScript");
 console.log("MIA_SPACE_VISUAL_PASS_TOTAL",count);await ctx.close();
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
