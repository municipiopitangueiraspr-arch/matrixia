// Synthetic frontend integration, no external accounts or network.
const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),esbuild=require('esbuild')
async function test(){
 const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^\.\/api$/},()=>({namespace:'fixture',path:'data'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 const user={id:'actor',is_anonymous:false}
 const admin={id:'p0',role:'admin',sec:null,section:null,dept:'',department:null,unit:null,journeys:[],configured:false};
 const op={id:'p1',role:'operacional',sec:'saude',section:'Saúde',dept:'ubs',department:'Atenção básica',unit:'UBS',journeys:[],configured:true};
 let active=true,provisional=false,links=[{subject:'target',id:'p1',role:'operacional',sec:'saude',unit:''}];let target={name:'Servidor exemplo',job:null,preferred:'Nome pessoal de teste',photo:window.samplePhoto,phone:'Telefone pessoal de teste',contexts:[op]};
 const own={name:'Admin exemplo',job:'TI',preferred:null,photo:window.samplePhoto,phone:null,contexts:[admin,op]};
export const privateJourneyApi=async(op)=>op==="desk"?{state:"ready",actions:[]}:{admin:false,secretariats:[]}, privateHistory=async()=>{throw Error("fixture")},privateRecipientLookup=privateHistory;
 export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),signOut:async()=>({error:null})},rpc:async(fn,a)=>{window.profileCalls.push({fn,...a});if(a.p_target){if(a.p_edit?.job!==undefined)target={...target,job:a.p_edit.job};if(a.p_edit?.dept==='odonto')target={...target,contexts:[...target.contexts,{...op,dept:'odonto',department:'Odontologia',unit:null}]};return {data:target,error:null}}return {data:own,error:null}}};
 export const api=async(op,body)=>{if(op==='context')return {state:'ready',name:'Admin exemplo',admin:true,secs:['saude']};if(op==='directory')return {sections:[{code:'saude',name:'Saúde'},{code:'outro',name:'Outro'}],departments:[{code:'ubs',name:'Atenção básica',sec:'saude'},{code:'odonto',name:'Odontologia',sec:'saude'},{code:'externo',name:'Outro departamento',sec:'outro'}],units:[],users:[{subject:'target',name:target.name,login:'servidor',active,provisional}],roles:links,pending:[]};if(op==='layers')return [];if(op==='account_status'){window.calls.push([op,body]);active=body.active==='yes';return {ok:true}}if(op==='transfer'){window.calls.push([op,body]);links=[{subject:'target',id:'p2',role:body.role,sec:body.sec,unit:body.unit}];return {ok:true}}if(op==='account_password_reset'){window.calls.push([op,{subject:body.subject,intent:body.intent,passwordLength:body.password.length}]);provisional=true;return {ok:true}}if(op==='account_edit'){window.accountEdit=body;target={...target,name:body.name};return {ok:true}}if(op==='account_history')return {events:[{action:'account.edit',happened:'2026-12-30T10:00:00Z',actor:'Admin exemplo',actor_login:'admin_fixture',before_name:'Servidor exemplo',after_name:target.name}],next:null};throw Error('Operação inesperada')};
 `}))
 }}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window
 w.HTMLElement.prototype.scrollIntoView=function(){};w.profileCalls=[];w.calls=[];w.confirm=()=>true;w.samplePhoto='data:image/jpeg;base64,/9j/2Q==';w.fetch=()=>{throw Error('Rede proibida')};w.eval(js)
 const d=w.document;const wait=()=>new Promise(r=>setTimeout(r,55));await wait()
 const button=text=>[...d.querySelectorAll('button')].find(x=>x.textContent.trim()===text)
 const click=async el=>{assert(el);el.click();await wait()}
 const change=async (el,value)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));await wait()}
 d.querySelector('[name=login]').value='admin-fixture';d.querySelector('[name=password]').value=crypto.randomUUID();d.querySelector('form').requestSubmit();await wait()
 assert(d.querySelector('.mia-account-button img'));assert.equal(d.querySelector('.mia-account-button img').getAttribute('src'),w.samplePhoto)
 assert(!button('Governança'))
 await click(d.querySelector('[aria-label="Administração"]'));await click(button('Governança'))
 assert.equal(d.querySelector('h1').textContent,'Governança')
 await click(button('Usuários'));await click(d.querySelector('[aria-label="Opções de Servidor exemplo"]'));await click(button("Gerenciar vínculos"));
 await click(button("Transferir vínculo"));const transfer=button("Confirmar transferência").closest('form');
 await change(transfer.querySelector('[name=sec]'),'outro');await change(transfer.querySelector('input'),'Mudança de lotação fictícia');transfer.requestSubmit();await wait();
 assert.equal(w.calls[0][0],'transfer');assert.equal(w.calls[0][1].source,'p1');assert.equal(w.calls[0][1].sec,'outro');
 await click(button("Acessos"));await click(button("Desativar conta"));const status=button("Confirmar desativação").closest('form');await change(status.querySelector('input'),'Suspensão de teste');status.requestSubmit();await wait();
 assert.equal(w.calls[1][0],'account_status');assert.equal(w.calls[1][1].expected_active,'yes');assert.equal(w.calls[1][1].active,'no');assert.match(w.calls[1][1].expected_links,/p2/);assert.match(d.querySelector('.account-drawer').textContent,/Inativa/);
 await click(button("Reativar conta"));const activate=button("Confirmar reativação").closest('form');await change(activate.querySelector('input'),'Revisão de teste');activate.requestSubmit();await wait();assert.equal(w.calls[2][1].active,'yes');assert.equal(w.calls[2][1].expected_active,'no');
 await click(button("Redefinir senha provisória"));const reset=button("Confirmar redefinição").closest('form');await change(reset.querySelector('[name=reset_password]'),'FixtureOnly123456');reset.requestSubmit();await wait();assert.equal(w.calls[3][0],'account_password_reset');assert.equal(w.calls[3][1].passwordLength,17);assert(!d.querySelector('[name=reset_password]'));assert.match(d.querySelector('.account-drawer').textContent,/Senha provisória redefinida/);
 console.log('PASS E2/E3/E4 UI: transferência explícita, revisão de vínculo na suspensão/reativação, nova senha provisória sem persistência e primeiro acesso na conta. Fixture sem rede.');
 w.close()
}
test().catch(e=>{console.error(e);process.exitCode=1})

