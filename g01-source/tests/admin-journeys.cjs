// Synthetic account and API transport; real application components and real backend catalog.
const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),esbuild=require('esbuild');
(async()=>{
 const registry=(await esbuild.build({entryPoints:['backend/functions/pu-governanca/admin-journeys.ts'],bundle:true,write:false,format:'cjs',platform:'node'})).outputFiles[0].text;
 const m={exports:{}};new Function('module','exports',registry)(m,m.exports);
 const catalog=m.exports.ADMIN_JOURNEYS;
 const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^\.\/api$/},()=>({namespace:'fixture',path:'data'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 const user={id:'00000000-0000-4000-8000-000000000001',is_anonymous:false};
 const admin={id:'p0',role:'admin',sec:null,section:null,dept:'',department:null,unit:null,journeys:[],configured:false};
 const staff={id:'p1',role:'servidor',sec:'saude',section:'Saúde',dept:'ubs',department:'Atenção básica',unit:'UBS',journeys:[],configured:true};
 const profile=()=>({name:'Administrador fictício',job:'TI',preferred:null,photo:null,phone:null,contexts:window.adminAllowed?[admin]:[staff]});
 const registry=${JSON.stringify(catalog)};
 const section={code:'saude',name:'Secretaria teste',acronym:'SMS',active:true};
 const directory={sections:[section],departments:[],units:[],users:[{subject:'u1',name:'Pessoa fictícia',login:'pessoa_teste',active:true,provisional:false,origin_status:'global_only',activation_revision:'0'}],roles:[],pending:[{name:'Cadastro fictício',login:'cadastro_teste',intent:'pending-id',recoverable:true}]};
 export const privateJourneyApi=async(op)=>{if(op==='desk')return {state:'ready',actions:[]};if(op==='manage_summary')return {admin:window.adminAllowed,managed:[],catalog:[],offers:[]};throw Error('Não deveria escrever')};
 export const privateHistory=async()=>({events:[],next:null}),privateRecipientLookup=async()=>{throw Error('fixture')};
 export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),signOut:async()=>({error:null})},rpc:async()=>({data:profile(),error:null})};
 export const api=async(op)=>{window.calls.push(op);if(op==='context')return {state:'ready',name:'Pessoa fictícia',admin:window.adminAllowed,health_foundation:window.adminAllowed,secs:['saude'],...(window.adminAllowed?{admin_journeys:window.omitCatalog?[]:registry}:{})};if(op==='directory')return directory;if(op==='health_foundation')return {units:[],teams:[],rooms:[],microareas:[],map_visible:false,territory_history:[],admin:true};if(op==='layers')return [{id:'map1',label:'Lote sintético',version:'Teste',total:1,scopes:[]}];if(op==='map_status')return {current:'v1',selected:'v1',versions:[],revision:'0',layers:[{id:'map1',label:'Lote sintético',version:'Teste',total:1,scopes:[]}],comparison:[]};if(op==='map_review')return [];if(op==='structure_detail')return {history:[],members:[]};if(op==='account_history')return {events:[],next:null};if(op==='account_placement_history')return {links:[],origins:[]};throw Error('Operação inesperada: '+op)};
 `}))
 }}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text;
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/',pretendToBeVisual:true}).window;
 try{
 w.HTMLElement.prototype.scrollIntoView=function(){};w.calls=[];w.adminAllowed=true;w.omitCatalog=false;w.fetch=()=>{throw Error('Rede proibida')};w.eval(js);
 const d=w.document,delay=()=>new Promise(r=>setTimeout(r,20));
 const until=async(fn,label)=>{for(let i=0;i<120;i++){const v=fn();if(v)return v;await delay()}throw Error('Tempo esgotado: '+label+' :: '+d.body.textContent.slice(-600))};
 const button=t=>[...d.querySelectorAll('button')].find(el=>(el.textContent.trim()===t||el.getAttribute('aria-label')===t)&&!el.disabled);
 const click=async(t)=>{(await until(()=>button(t),t)).click();await delay()};
 const panel=()=>d.querySelector('[aria-label="Jornadas administrativas"]');
 const task=j=>[...panel().querySelectorAll('button')].find(el=>el.querySelector('span')?.firstChild?.textContent===j.label);
 const login=async()=>{await until(()=>d.querySelector('[name=login]'),'login');d.querySelector('[name=login]').value='admin_fixture';d.querySelector('[name=password]').value='synthetic-password';d.querySelector('form').requestSubmit();await until(()=>d.querySelector('[aria-label="Administração"]'),'menu')};
 const gov=async()=>{d.querySelector('[aria-label="Administração"]').click();await click('Governança');await until(panel,'catálogo')};
 await login();await gov();
 assert.equal(panel().querySelectorAll('button').length,catalog.length);
 // Navigate each administrative journey, without mock writes masquerading as real operations.
 for(const j of catalog){
  assert(task(j),j.id);
  task(j).click();await until(()=>[...d.querySelectorAll('.governance-heading h2')].some(h=>h.textContent===j.label),j.label);
  if(j.id==='create-user')await until(()=>d.querySelector('.account-drawer'),'cadastro');
  else if(j.id==='recover-user'){assert(d.body.textContent.includes('Cadastro fictício'));assert(!d.querySelector('.account-table'))}
  else if(j.group==='users'){
   const person=await until(()=>d.querySelector('.account-person'),'selecionar pessoa');person.click();
   await until(()=>d.querySelector('.account-detail-tabs'),'ficha');
   const expected=j.id==='account-history'?'Histórico':['transfer-user','remove-link','origin-review'].includes(j.id)?'Vínculos':['assign-role','reset-password','account-status'].includes(j.id)?'Acessos':'Perfil';
   assert.equal(d.querySelector('.account-detail-tabs [aria-pressed="true"]').textContent,expected);
   if(j.id==='reset-password')assert(d.querySelector('[name=reset_password]'));
   if(j.id==='account-status')assert(button('Confirmar desativação'));
  }else if(j.id==='create-section')await until(()=>d.querySelector('[role=dialog]'),'nova secretaria');
  else if(j.group==='org'){
   (await until(()=>d.querySelector('.org-row-name:not(:disabled)'),'estrutura')).click();await until(()=>d.querySelector('[role=dialog]'),'painel de estrutura');
   const titles={ 'create-department':'Novo cadastro de departamento','create-unit':'Novo cadastro de unidade','edit-structure':'Editar secretaria','structure-status':'Desativar secretaria','structure-history':'Histórico de alterações','structure-members':'Servidores vinculados'};
   assert.equal(d.querySelector('#org-drawer-title').textContent,titles[j.id]);
  }else if(j.id==='import-map'){assert(d.querySelector('input[type=file]'));assert(!d.body.textContent.includes('Camadas disponíveis'))}
  else if(j.id==='share-map'){assert(!d.querySelector('input[type=file]'));assert(d.body.textContent.includes('Lote sintético'))}
  if(d.querySelector('[aria-label="Fechar ficha de usuário"]'))await click('Fechar ficha de usuário');
  if(d.querySelector('[aria-label="Fechar painel"]'))await click('Fechar painel');
  await click('Voltar às jornadas administrativas');await until(panel,'retorno');
 }
 // A catalogue that changes between selection and refresh does not open the activity.
 w.omitCatalog=true;task(catalog[0]).click();
 await until(()=>panel().textContent.includes('Nenhuma jornada administrativa'),'indisponível após consulta');
 assert(!d.querySelector('[role=dialog]'));w.omitCatalog=false;await click("Minha conta");await click("Atualizar ambiente");await until(()=>panel().querySelectorAll("button").length===19,"catálogo recuperado");
 await click('Espaço MIA');await until(()=>d.querySelector('[role=combobox]'),'busca');
 const healthSearch=d.querySelector('[role=combobox]');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(healthSearch,'organizar equipes');healthSearch.dispatchEvent(new w.Event('input',{bubbles:true}));await until(()=>[...d.querySelectorAll('[role=option]')].find(e=>e.querySelector('strong')?.textContent==='Organizar equipes de saúde'),'jornada S01');
 [...d.querySelectorAll('[role=option]')].find(e=>e.querySelector('strong')?.textContent==='Organizar equipes de saúde').click();await until(()=>d.querySelector('.s01 h1')?.textContent==='Organização da Saúde','abertura S01');await until(()=>d.querySelector('.s01-tabs [aria-pressed="true"]')?.textContent.includes('Equipes'),'aba da jornada S01');
 assert(w.calls.includes('health_foundation'));await click('Espaço MIA');await until(()=>d.querySelector('[role=combobox]'),'retorno S01');console.log('PASS S01 UI: busca MIA abre a jornada de equipes no contexto autorizado, sem gravação automática.');

 const input=d.querySelector('[role=combobox]');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(input,'Cadastrar secretaria');
 input.dispatchEvent(new w.Event('input',{bubbles:true}));await until(()=>[...d.querySelectorAll('[role=option]')].find(e=>e.querySelector('strong')?.textContent==='Cadastrar secretaria'),'busca administrativa');
 [...d.querySelectorAll('[role=option]')].find(e=>e.querySelector('strong')?.textContent==='Cadastrar secretaria').click();
 await until(()=>d.querySelector('#org-drawer-title'),'fluxo pela MIA');assert.equal(d.querySelector('#org-drawer-title').textContent,'Novo cadastro de secretaria');
 await click('Fechar painel');
 w.adminAllowed=false;
 // A fresh context refresh must hide administrative controls.
 await click("Minha conta");await click("Atualizar ambiente");
 await until(()=>!d.querySelector('.governance-nav'),'competência retirada');
 assert(!d.querySelector('[aria-label="Jornadas administrativas"]'));
 assert(w.calls.every(op=>['context','directory','layers','structure_detail','account_history','account_placement_history','map_status','map_review','map_notices','health_foundation','mia_chat_status'].includes(op)));
 console.log('PASS D02 UI: 19 jornadas com destino real, busca MIA, contexto atualizado e catálogo indisponível; nenhum clique administrativo grava sem confirmação.');
 }finally{w.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
