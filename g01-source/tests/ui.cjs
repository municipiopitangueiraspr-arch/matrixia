const { JSDOM, VirtualConsole } = require("jsdom"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const bundle = require("esbuild").buildSync({
  stdin: {
    contents: `
 import {createRoot} from 'react-dom/client'
 import {Accounts,Structure,Maps} from './web/main'
 const dir={users:[{subject:'a',name:'Ana Silva',login:'ana',active:true,provisional:false},{subject:'b',name:'Bruno Souza',login:'bruno',active:true,provisional:true},{subject:'c',name:'Clara Lima',login:'clara',active:false,provisional:false}],pending:[{name:'Cadastro reservado',login:'reservado'}],roles:[{subject:'a',id:'a1',role:'servidor',sec:'saude',unit:'u1'},{subject:'b',id:'b1',role:'operacional',sec:'outra',unit:'u2'}],sections:[{code:'saude',name:'Saúde'},{code:'outra',name:'Outra'}],departments:[{code:'ubs',name:'Equipe',sec:'saude'}],units:[{id:'u1',name:'Norte',sec:'saude',dept:'ubs'},{id:'u2',name:'Sul',sec:'outra'}]}
 const detail=async()=>({members:[{name:'Servidor de exemplo',login:'homonimo_um',role:'servidor',active:true},{name:'Servidor de exemplo',login:'homonimo_dois',role:'servidor',active:true}],history:[{happened:'2026-12-30T10:00:00Z',action:'org.edit',actor:'Admin exemplo',name:'Equipe'}]});
 const run=async(op,data)=>{window.requests.push([op,data]);return window.accept===true};const accountRun=async(op,data)=>{window.requests.push([op,data]);return window.accept?{status:'confirmed',login:data.login,providerCreated:true}:{status:'unknown'}}
 createRoot(document.getElementById('parts')).render(<><Accounts dir={dir} run={accountRun}/><Structure dir={dir} run={run} detail={detail}/><Maps dir={null} layers={[]} run={run}/></>)
 `,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  jsx: "automatic",
  loader: { ".css": "empty", ".webp": "dataurl" },
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env.VITE_PU_PUBLISHABLE_KEY": JSON.stringify(
      "sb_publishable_LOCAL_TEST_ONLY",
    ),
  },
}).outputFiles[0].text;
const errors = [];
const { window: w } = new JSDOM('<div id="root"></div><div id="parts"></div>', {
  url: "https://example.invalid/",
  runScripts: "outside-only",
  virtualConsole: new VirtualConsole().on("jsdomError", (e) =>
    errors.push(e.message),
  ),
});
const d = w.document;
w.requests = [];
w.fetch = () => {
  errors.push("tentativa de rede");
  throw Error("offline");
};
w.eval(bundle);
const tick = () => new Promise((r) => setTimeout(r, 65));
async function select(sel, value) {
  const x = d.querySelector(sel);
  assert(x);
  x.value = value;
  x.dispatchEvent(new w.Event("change", { bubbles: true }));
  await tick();
}
async function runTests() {
  await tick();
  assert(d.querySelector("#root .entry--login .mia-art[aria-hidden=true] svg clipPath"));
  assert(d.querySelector("#root .entry--login .mia-float image"));
  assert(d.querySelector("#root input[name=login]"));
  assert(d.querySelector("#root input[type=password]"));
  assert(!d.querySelector("#root nav"));
  console.log(
    "PASS entrada sem sessão apresenta somente login. Login não submetido.",
  );
  const accounts=d.querySelector(".accounts-surface");assert(accounts);assert(!accounts.querySelector("form"));
  const clickAccount=async el=>{assert(el);el.click();await tick()};
  const accountButton=(t,root=accounts)=>[...root.querySelectorAll("button")].find(x=>x.textContent.trim()===t);
  const setValue=async (el,value)=>{assert(el);Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,"value").set.call(el,value);el.dispatchEvent(new w.Event("input",{bubbles:true}));await tick()};
  const rows=()=>accounts.querySelectorAll(".account-table-row:not(.account-table-labels)");
  assert.equal(rows().length,3);
  assert.equal(accounts.querySelector('.accounts-summary').getAttribute('role'),'group');
  assert(!accounts.querySelector('.account-table-heading'));
  assert(accounts.querySelector('.account-location-copy strong'));
  assert(accounts.querySelector('details.account-pending'));
  assert.equal(accounts.querySelector('details.account-pending').open,false);
  assert.deepEqual([...accounts.querySelectorAll('.account-metric strong')].map(n=>n.textContent),['3','1','1','1']);
  await clickAccount(accounts.querySelector('.account-metric.pending'));assert.equal(rows().length,1);assert.match(rows()[0].textContent,/Bruno Souza/);
  await clickAccount(accounts.querySelector('.account-metric.all'));await setValue(accounts.querySelector('[aria-label="Buscar usuário"]'),'ana');assert.equal(rows().length,1);await setValue(accounts.querySelector('[aria-label="Buscar usuário"]'),'');
  await clickAccount(accountButton('Filtros'));const selects=accounts.querySelectorAll('.account-filters select');assert.equal(selects.length,3);await select('.account-filters select','saude');assert.equal(rows().length,1);await clickAccount(accountButton('Limpar filtros'));assert.equal(rows().length,3);
  await clickAccount(accounts.querySelector('[aria-label="Opções de Ana Silva"]'));await clickAccount(accountButton('Gerenciar acessos'));let accountDrawer=accounts.querySelector('.account-drawer');assert.match(accountDrawer.textContent,/Servidor comum/);await select('.account-drawer select[name=role]','prefeito');assert(!accountDrawer.querySelector('[name=sec]'));await select('.account-drawer select[name=role]','secretario');assert(accountDrawer.querySelector('[name=sec]').required);await select('.account-drawer [name=sec]','saude');assert.match(accountDrawer.querySelector('[name=unit]').textContent,/Norte/);assert(!accountDrawer.querySelector('[name=unit]').textContent.includes('Sul'));await clickAccount(accounts.querySelector('[aria-label="Fechar ficha de usuário"]'));
  await clickAccount(accountButton('Novo usuário'));accountDrawer=accounts.querySelector('.account-drawer');
  await setValue(accountDrawer.querySelector('[name=name]'),'Joana Exemplo');
  accountDrawer.querySelector('form').requestSubmit();await tick();
  assert.equal(accountDrawer.querySelectorAll('[name=role]').length,5);await clickAccount(accountDrawer.querySelector('[name=role][value=operacional]'));
  accountDrawer.querySelector('form').requestSubmit();await tick();await select('.account-drawer [name=sec]','saude');await select('.account-drawer [name=unit]','u1');
  accountDrawer.querySelector('form').requestSubmit();await tick();assert.equal(accountDrawer.querySelector('[name=login]').value,'joana_exemplo');
  await clickAccount(accountButton('Gerar senha segura',accountDrawer));assert.equal(accountDrawer.querySelector('[name=password]').value.length,18);w.accept=false;
  accountDrawer.querySelector('form').requestSubmit();await tick();assert.equal(w.requests.length,1);assert.equal(w.requests[0][0],'create');assert.equal(w.requests[0][1].role,'operacional');assert.equal(w.requests[0][1].unit,'u1');assert.equal(accountDrawer.querySelector('[name=password]').value,'');assert(accountDrawer.querySelector('[role=alert]'));
  assert(accountButton('Criar conta',accountDrawer).disabled);accountDrawer.querySelector('form').requestSubmit();await tick();assert.equal(w.requests.length,1);
  await clickAccount(accounts.querySelector('[aria-label="Fechar ficha de usuário"]'));
  await clickAccount(accountButton('Novo usuário'));accountDrawer=accounts.querySelector('.account-drawer');await setValue(accountDrawer.querySelector('[name=name]'),'Joana Exemplo Dois');accountDrawer.querySelector('form').requestSubmit();await tick();await clickAccount(accountDrawer.querySelector('[name=role][value=operacional]'));accountDrawer.querySelector('form').requestSubmit();await tick();await select('.account-drawer [name=sec]','saude');await select('.account-drawer [name=unit]','u1');accountDrawer.querySelector('form').requestSubmit();await tick();
  await setValue(accountDrawer.querySelector('[name=password]'),'ExamplePass1234');w.accept=true;accountDrawer.querySelector('form').requestSubmit();await tick();assert.match(accounts.querySelector('.account-drawer').textContent,/O cadastro foi confirmado/);
  await clickAccount(accountButton('Concluir'));assert(!accounts.querySelector('.account-drawer'));w.requests.length=0;w.accept=false;
  console.log("PASS lista, métricas exclusivas, filtros, ficha, cinco papéis, lotação, quatro etapas, confirmação e erro sem falso sucesso");
  const structure=d.querySelector(".org-surface:not(.accounts-surface)");assert(structure);assert(!structure.querySelector("form"));assert(!structure.querySelector('[name=code]'));
  const click=async el=>{assert(el);el.click();await tick()}
  const menuButton=t=>[...structure.querySelectorAll(".org-more-menu button")].find(x=>x.textContent.trim()===t)
  assert(!structure.querySelector('[aria-label="Adicionar unidade em Equipe"]'));
  assert.equal(structure.querySelector('[aria-label="Expandir Saúde"]').getAttribute("aria-expanded"),"false");
  await click(structure.querySelector('[aria-label="Expandir Saúde"]'));
  assert(structure.querySelector('[aria-label="Adicionar unidade em Equipe"]'));
  await click(structure.querySelector('[aria-label="Adicionar departamento em Saúde"]'));
  let dialog=d.querySelector('.org-drawer');assert(dialog);assert.match(dialog.textContent,/Vinculado a Saúde/);assert(!dialog.querySelector('[name=sec]'));assert(!dialog.querySelector('[name=code]'));
  let form=dialog.querySelector("form");form.querySelector('[name=name]').value="Tecnologia";
  const sigla=form.querySelector('[name=acronym]');sigla.value="ti";sigla.dispatchEvent(new w.Event("input",{bubbles:true}));assert.equal(sigla.value,"TI");
  form.requestSubmit();await tick();
  assert.equal(w.requests.length,1);assert.equal(w.requests[0][0],"department");assert.equal(w.requests[0][1].sec,"saude");assert.equal(w.requests[0][1].acronym,"TI");assert(!("code" in w.requests[0][1]));assert(d.querySelector('.org-drawer [role=alert]'));
  await click(d.querySelector('[aria-label="Fechar painel"]'));
  await click(structure.querySelector('[aria-label="Adicionar unidade em Equipe"]'));
  dialog=d.querySelector('.org-drawer');assert.match(dialog.textContent,/Vinculado a Saúde/);assert.match(dialog.textContent,/Equipe/);
  form=dialog.querySelector('form');form.querySelector('[name=name]').value="Unidade exemplo";form.querySelector('[name=acronym]').value="UBS";
  w.accept=true;form.requestSubmit();await tick();assert(!d.querySelector('.org-drawer'));assert.equal(w.requests[1][1].dept,'ubs');assert.equal(w.requests[1][1].sec,'saude');
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Editar'));dialog=d.querySelector('.org-drawer');
  assert.equal(dialog.querySelector('[name=name]').value,'Equipe');dialog.querySelector('[name=acronym]').value='EQ';dialog.querySelector('form').requestSubmit();await tick();
  assert.equal(w.requests[2][0],'structure_edit');assert.equal(w.requests[2][1].code,'ubs');assert.equal(w.requests[2][1].sec,'saude');assert(!d.querySelector('.org-drawer'));
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Servidores vinculados'));assert.match(d.querySelector('.org-drawer').textContent,/Servidor de exemplo/);assert.match(d.querySelector('.org-drawer').textContent,/homonimo_um/);assert.match(d.querySelector('.org-drawer').textContent,/homonimo_dois/);await click(d.querySelector('[aria-label="Fechar painel"]'));
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Histórico de alterações'));assert.match(d.querySelector('.org-drawer').textContent,/Dados alterados/);await click(d.querySelector('[aria-label="Fechar painel"]'));
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Desativar'));assert.match(d.querySelector('.org-drawer').textContent,/não há dependências/);d.querySelector('.org-drawer form').requestSubmit();await tick();assert.equal(w.requests[3][0],'structure_status');assert.equal(w.requests[3][1].active,'no');
  const search=structure.querySelector('.org-search input');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(search,'Norte');search.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();
  assert.match(structure.querySelector('.org-tree').textContent,/Saúde/);assert.match(structure.querySelector('.org-tree').textContent,/Equipe/);assert.match(structure.querySelector('.org-tree').textContent,/Norte/);assert(!structure.querySelector('.org-tree').textContent.includes('Sul'));
  assert(!d.querySelector('[type=file]'));w.requests.length=0;
  // A text search opens a path automatically and clearing preserves the user's tree state.
  await setValue(search,'');assert(structure.querySelector('[aria-label="Recolher Saúde"]'));
  await click([...structure.querySelectorAll('button')].find(b=>b.textContent==='Expandir todas'));
  assert(structure.querySelector('[aria-label="Recolher Outra"]'));
  await click([...structure.querySelectorAll('button')].find(b=>b.textContent==='Recolher todas'));
  assert(!structure.querySelector('[aria-label="Adicionar unidade em Equipe"]'));
  console.log("PASS D03 compactação, filtros, pendências recolhíveis, árvore recolhida e expansão reversível.");
  assert.deepEqual(errors, []);
  assert.equal(w.requests.length, 0);
  console.log(
    "PASS árvore contextual, sigla, edição, histórico, membros, estado e pesquisa sem chamadas externas",
  );
  w.close();
}
runTests().catch((e) => {
  console.error(e.stack, errors);
  process.exitCode = 1;
  w.close();
});
