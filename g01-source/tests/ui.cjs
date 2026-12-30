const { JSDOM, VirtualConsole } = require("jsdom"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const bundle = require("esbuild").buildSync({
  stdin: {
    contents: `
 import {createRoot} from 'react-dom/client'
 import {Accounts,Structure,Maps} from './web/main'
 const dir={users:[],pending:[],roles:[],sections:[{code:'saude',name:'Saúde'},{code:'outra',name:'Outra'}],departments:[{code:'ubs',name:'Equipe',sec:'saude'}],units:[{id:'u1',name:'Norte',sec:'saude',dept:'ubs'},{id:'u2',name:'Sul',sec:'outra'}]}
 const run=async(op,data)=>{window.requests.push([op,Object.keys(data)]);return false}
 createRoot(document.getElementById('parts')).render(<><Accounts dir={dir} run={run}/><Structure dir={dir} run={run}/><Maps dir={null} layers={[]} run={run}/></>)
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
  await select("#parts .grid:nth-child(2) select", "unit");
  await select("#parts .grid:nth-child(2) [name=sec]", "saude");
  assert(d.querySelector("[name=dept]").textContent.includes("Equipe"));
  await select("#parts .grid:nth-child(2) [name=sec]", "outra");
  assert(!d.querySelector("[name=dept]").textContent.includes("Equipe"));
  assert(!d.querySelector("[type=file]"));
  const structure=d.querySelector("#parts .grid:nth-child(2)");
  assert(!structure.querySelector('[name=code]'));
  assert(structure.querySelector('[name=acronym]').required);
  await select("#parts .grid:nth-child(2) select","department");
  await select("#parts .grid:nth-child(2) [name=sec]","saude");
  const form=structure.querySelector("form");form.querySelector('[name=name]').value="Tecnologia";
  const sigla=form.querySelector('[name=acronym]');sigla.value="ti";sigla.dispatchEvent(new w.Event("input",{bubbles:true}));
  assert.equal(sigla.value,"TI");
  form.requestSubmit();await tick();
  assert.equal(w.requests.length,1);assert.equal(w.requests[0][0],"department");assert(w.requests[0][1].includes("acronym"));assert(!w.requests[0][1].includes("code"));w.requests.length=0;
  assert.deepEqual(errors, []);
  assert.equal(w.requests.length, 0);
  console.log(
    "PASS departamentos da pasta, sem importação na leitura, sem chamadas externas ou gravações",
  );
  w.close();
}
runTests().catch((e) => {
  console.error(e.message, errors);
  process.exitCode = 1;
  w.close();
});
