const { JSDOM, VirtualConsole } = require("jsdom"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const bundle = require("esbuild").buildSync({
  stdin: {
    contents: `
 import {createRoot} from 'react-dom/client'
 import {Accounts,Structure,Maps} from './web/main'
 const dir={users:[],pending:[],roles:[],sections:[{code:'saude',name:'Saúde'},{code:'outra',name:'Outra'}],departments:[{code:'ubs',name:'Equipe',sec:'saude'}],units:[{id:'u1',name:'Norte',sec:'saude',dept:'ubs'},{id:'u2',name:'Sul',sec:'outra'}]}
 const detail=async()=>({members:[{name:'Servidor de exemplo',role:'servidor',active:true}],history:[{happened:'2026-12-30T10:00:00Z',action:'org.edit',actor:'Admin exemplo',name:'Equipe'}]});
 const run=async(op,data)=>{window.requests.push([op,data]);return window.accept===true}
 createRoot(document.getElementById('parts')).render(<><Accounts dir={dir} run={run}/><Structure dir={dir} run={run} detail={detail}/><Maps dir={null} layers={[]} run={run}/></>)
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
  const role = "select[name=role]";
  assert.equal(d.querySelector(role).options.length, 5);
  await select("#accountCard [name=sec]", "saude");
  assert(d.querySelector("[name=unit]").textContent.includes("Norte"));
  assert(!d.querySelector("[name=unit]").textContent.includes("Sul"));
  await select(role, "prefeito");
  assert(!d.querySelector("#accountCard [name=unit]"));
  await select(role, "admin");
  assert(d.querySelector("#accountCard .warn"));
  await select(role, "secretario");
  assert(d.querySelector("#accountCard [name=sec]").required);
  console.log(
    "PASS cinco papéis, unidade por secretaria e diferenças de perfis nos formulários isolados",
  );
  const structure=d.querySelector(".org-surface");assert(structure);assert(!structure.querySelector("form"));assert(!structure.querySelector('[name=code]'));
  const click=async el=>{assert(el);el.click();await tick()}
  const menuButton=t=>[...structure.querySelectorAll(".org-more-menu button")].find(x=>x.textContent.trim()===t)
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
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Servidores vinculados'));assert.match(d.querySelector('.org-drawer').textContent,/Servidor de exemplo/);await click(d.querySelector('[aria-label="Fechar painel"]'));
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Histórico de alterações'));assert.match(d.querySelector('.org-drawer').textContent,/Dados alterados/);await click(d.querySelector('[aria-label="Fechar painel"]'));
  await click(structure.querySelector('[aria-label="Opções de Equipe"]'));await click(menuButton('Desativar'));assert.match(d.querySelector('.org-drawer').textContent,/não há dependências/);d.querySelector('.org-drawer form').requestSubmit();await tick();assert.equal(w.requests[3][0],'structure_status');assert.equal(w.requests[3][1].active,'no');
  const search=structure.querySelector('.org-search input');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(search,'Norte');search.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();
  assert.match(structure.querySelector('.org-tree').textContent,/Saúde/);assert.match(structure.querySelector('.org-tree').textContent,/Equipe/);assert.match(structure.querySelector('.org-tree').textContent,/Norte/);assert(!structure.querySelector('.org-tree').textContent.includes('Sul'));
  assert(!d.querySelector('[type=file]'));w.requests.length=0;
  assert.deepEqual(errors, []);
  assert.equal(w.requests.length, 0);
  console.log(
    "PASS árvore contextual, sigla, edição, histórico, membros, estado e pesquisa sem chamadas externas",
  );
  w.close();
}
runTests().catch((e) => {
  console.error(e.message, errors);
  process.exitCode = 1;
  w.close();
});
