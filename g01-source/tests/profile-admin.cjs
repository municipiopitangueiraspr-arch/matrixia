// Synthetic frontend integration, no external accounts or network.
const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),esbuild=require('esbuild')
async function test(){
 const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^\.\/api$/},()=>({namespace:'fixture',path:'data'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 const user={id:'actor',is_anonymous:false}
 const admin={id:'p0',role:'admin',sec:null,section:null,dept:'',department:null,unit:null,journeys:[],configured:false};
 const op={id:'p1',role:'operacional',sec:'saude',section:'Saúde',dept:'ubs',department:'Atenção básica',unit:'UBS',journeys:[],configured:true};
 let target={name:'Servidor exemplo',job:null,preferred:'Nome pessoal de teste',photo:window.samplePhoto,phone:'Telefone pessoal de teste',contexts:[op]};
 const own={name:'Admin exemplo',job:'TI',preferred:null,photo:window.samplePhoto,phone:null,contexts:[admin,op]};
export const privateJourneyApi=async(op)=>op==="desk"?{state:"ready",actions:[]}:{admin:false,secretariats:[]}, privateHistory=async()=>{throw Error("fixture")},privateRecipientLookup=privateHistory;
 export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),signOut:async()=>({error:null})},rpc:async(fn,a)=>{window.profileCalls.push({fn,...a});if(a.p_target){if(a.p_edit?.job!==undefined)target={...target,job:a.p_edit.job};if(a.p_edit?.dept==='odonto')target={...target,contexts:[...target.contexts,{...op,dept:'odonto',department:'Odontologia',unit:null}]};return {data:target,error:null}}return {data:own,error:null}}};
 export const api=async(op,body)=>{if(op==='context')return {state:'ready',name:'Admin exemplo',admin:true,secs:['saude']};if(op==='directory')return {sections:[{code:'saude',name:'Saúde'},{code:'outro',name:'Outro'}],departments:[{code:'ubs',name:'Atenção básica',sec:'saude'},{code:'odonto',name:'Odontologia',sec:'saude'},{code:'externo',name:'Outro departamento',sec:'outro'}],units:[],users:[{subject:'target',name:target.name,login:'servidor',active:true,provisional:false}],roles:[{subject:'target',id:'p1',role:'operacional',sec:'saude',unit:''}],pending:[]};if(op==='layers')return [];if(op==='account_edit'){window.accountEdit=body;target={...target,name:body.name};return {ok:true}}if(op==='account_history')return {events:[{action:'account.edit',happened:'2026-12-30T10:00:00Z',actor:'Admin exemplo',actor_login:'admin_fixture',before_name:'Servidor exemplo',after_name:target.name}],next:null};throw Error('Operação inesperada')};
 `}))
 }}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window
 w.HTMLElement.prototype.scrollIntoView=function(){};w.profileCalls=[];w.samplePhoto='data:image/jpeg;base64,/9j/2Q==';w.fetch=()=>{throw Error('Rede proibida')};w.eval(js)
 const d=w.document;const wait=()=>new Promise(r=>setTimeout(r,55));await wait()
 const button=text=>[...d.querySelectorAll('button')].find(x=>x.textContent.trim()===text)
 const click=async el=>{assert(el);el.click();await wait()}
 const change=async (el,value)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));await wait()}
 d.querySelector('[name=login]').value='admin-fixture';d.querySelector('[name=password]').value=crypto.randomUUID();d.querySelector('form').requestSubmit();await wait()
 assert(d.querySelector('.mia-account-button img'));assert.equal(d.querySelector('.mia-account-button img').getAttribute('src'),w.samplePhoto)
 assert(!button('Governança'))
 await click(d.querySelector('[aria-label="Administração"]'));await click(button('Governança'))
 assert.equal(d.querySelector('h1').textContent,'Governança')
 await click(button('Usuários'));await click([...d.querySelectorAll('.account-person')].find(x=>x.textContent.includes('Servidor exemplo')));assert.match(d.querySelector('.account-drawer').textContent,/Cargo/);assert.doesNotMatch(d.querySelector('.account-drawer').textContent,/Nome de preferência|Telefone|Nome pessoal de teste|Telefone pessoal de teste/);assert(!d.querySelector('.account-drawer .account-avatar img'));await click(button('Vínculos'))
 assert.match(d.querySelector('.profile-admin').textContent,/Identidade funcional/)
 const form=d.querySelector('.profile-admin form');await change(form.querySelector('input'),'Cargo de teste');form.requestSubmit();await wait()
 assert.equal(w.profileCalls.at(-1).p_target,'target');assert.equal(w.profileCalls.at(-1).p_edit.job,'Cargo de teste')
 const lot=d.querySelectorAll('.profile-admin form')[1];await change(lot.querySelectorAll('select')[0],'p1')
 const options=[...lot.querySelectorAll('select')[1].options].map(o=>o.value)
 assert(options.includes('odonto'));assert(!options.includes('externo'));assert(!options.includes('ubs'))
 await change(lot.querySelectorAll('select')[1],'odonto');lot.requestSubmit();await wait()
 assert.equal(w.profileCalls.at(-1).p_target,'target');assert.equal(w.profileCalls.at(-1).p_edit.dept,'odonto');assert.equal(w.profileCalls.at(-1).p_edit.journeys.length,0)
 assert.match(d.querySelector('.profile-admin').textContent,/Odontologia/)
 await click(button('Perfil'));await change(d.querySelector('[name=official_name]'),'Servidor revisado');d.querySelector('[name=official_name]').closest('form').requestSubmit();await wait();assert.equal(w.accountEdit.expected_name,'Servidor exemplo');assert.equal(w.accountEdit.name,'Servidor revisado');assert.match(d.querySelector('.account-drawer').textContent,/Servidor revisado/);
 await click(button('Histórico'));assert.match(d.querySelector('.account-drawer').textContent,/Nome cadastral alterado/);assert.match(d.querySelector('.account-drawer').textContent,/admin_fixture/);assert.match(d.querySelector('.account-drawer').textContent,/Nome anterior: Servidor exemplo/);
 await click(d.querySelector('[aria-label="Fechar ficha de usuário"]'));await click(d.querySelector('[aria-label="Voltar ao Espaço MIA"]'));await click(d.querySelector('[aria-label="Administração"]'));await click([...d.querySelectorAll('.context-choice')].find(x=>x.textContent.includes('Servidor operacional')))
 assert.match(d.querySelector('.mia-current-context').textContent,/Saúde/)
 await click(d.querySelector('[aria-label="Administração"]'));assert(!button('Governança'))
 console.log('PASS foto de perfil no cabeçalho, menu e contexto, cargo e lotações na Governança; fixture sem rede.')
 w.close()
}
test().catch(e=>{console.error(e);process.exitCode=1})

