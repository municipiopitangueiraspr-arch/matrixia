// Synthetic frontend integration, no external accounts or network.
const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),esbuild=require('esbuild')
async function test(){
 const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^\.\/api$/},()=>({namespace:'fixture',path:'data'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 const user={id:'actor',is_anonymous:false}
 const admin={id:'p0',role:'admin',sec:null,section:null,dept:'',department:null,unit:null,journeys:[],configured:false};
 const op={id:'p1',role:'operacional',sec:'saude',section:'Saúde',dept:'ubs',department:'Atenção básica',unit:'UBS',journeys:[],configured:true};
 let active=true,provisional=false,originId=null,originPlacement=null,originSec=null,rev=0,claimable=true,links=[{subject:'target',id:'p1',role:'operacional',sec:'saude',unit:''}];let target={name:'Servidor exemplo',job:null,preferred:'Nome pessoal de teste',photo:window.samplePhoto,phone:'Telefone pessoal de teste',contexts:[op]};
 const own={name:'Admin exemplo',job:'TI',preferred:null,photo:window.samplePhoto,phone:null,contexts:[admin,op]};
export const privateJourneyApi=async(op)=>op==="desk"?{state:"ready",actions:[]}:{admin:false,secretariats:[]}, privateHistory=async()=>{throw Error("fixture")},privateRecipientLookup=privateHistory;
 export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),signOut:async()=>({error:null})},rpc:async(fn,a)=>{window.profileCalls.push({fn,...a});if(a.p_target){if(a.p_edit?.job!==undefined)target={...target,job:a.p_edit.job};if(a.p_edit?.dept==='odonto')target={...target,contexts:[...target.contexts,{...op,dept:'odonto',department:'Odontologia',unit:null}]};return {data:target,error:null}}return {data:own,error:null}}};
 export const api=async(op,body)=>{if(op==='context')return {state:'ready',name:'Admin exemplo',admin:true,secs:['saude']};if(op==='directory')return {sections:[{code:'saude',name:'Saúde'},{code:'outro',name:'Outro'}],departments:[{code:'ubs',name:'Atenção básica',sec:'saude'},{code:'odonto',name:'Odontologia',sec:'saude'},{code:'externo',name:'Outro departamento',sec:'outro'}],units:[],users:[{subject:'target',name:target.name,login:'servidor',active,provisional,origin_id:originId,origin_placement:originPlacement,origin_sec:originSec,origin_status:originId?'verified':'pending_review',activation_revision:String(rev)}],roles:links,pending:claimable?[{name:'Reserva de exemplo',login:'reserva',claim_intent:'reserva-1',requested_role:'servidor',requested_sec:'saude'}]:[{name:'Reserva de exemplo',login:'reserva',recoverable:true,intent:'reserva-1'}]};if(op==='layers')return [];if(op==='claim_pending'){window.calls.push([op,body]);claimable=false;return {ok:true}}if(op==='account_origin_set'){window.calls.push([op,body]);originId='origin-1';originPlacement=body.placement;originSec='saude';return {ok:true}}if(op==='account_placement_history')return {links:[{id:'p0',role:'servidor',section:'Saúde',recorded_at:'2026-12-30T10:00:00Z',opened_at:null,closed_at:'2026-12-30T11:00:00Z',close_reason:'Revisão de teste'}],origins:[{id:'origin-1',placement_id:'p1',section:'Saúde',valid_from:'2026-12-30T10:00:00Z',valid_until:null,reason:'Origem comprovada'}]};if(op==='account_status'){window.calls.push([op,body]);active=body.active==='yes';rev++;return {ok:true}}if(op==='transfer'){window.calls.push([op,body]);links=[{subject:'target',id:'p2',role:body.role,sec:body.sec,unit:body.unit}];originId='origin-2';originPlacement='p2';originSec=body.sec;return {ok:true}}if(op==='account_password_reset'){window.calls.push([op,{subject:body.subject,intent:body.intent,passwordLength:body.password.length}]);provisional=true;return {ok:true}}if(op==='account_edit'){window.accountEdit=body;target={...target,name:body.name};return {ok:true}}if(op==='account_history')return {events:[{action:'account.edit',happened:'2026-12-30T10:00:00Z',actor:'Admin exemplo',actor_login:'admin_fixture',before_name:'Servidor exemplo',after_name:target.name}],next:null};throw Error('Operação inesperada')};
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
 await click(button('Usuários'));
 assert.match(d.querySelector('.accounts-surface').textContent,/Origem funcional a conferir/);
 await click(button("Assumir revisão de Reserva de exemplo"));let claim=button("Assumir revisão").closest("form");await change(claim.querySelector('input'),'Responsável sem competência');claim.requestSubmit();await wait();assert.equal(w.calls[0][0],'claim_pending');assert.equal(w.calls[0][1].intent,'reserva-1');assert(button("Conferir cadastro de Reserva de exemplo"));
 await click(d.querySelector('[aria-label="Opções de Servidor exemplo"]'));await click(button("Gerenciar vínculos"));
 const form=button("Confirmar origem funcional").closest("form");await change(form.querySelector("select"),"p1");await change(form.querySelector("input"),"Lotação comprovada");form.requestSubmit();await wait();assert.equal(w.calls[1][0],"account_origin_set");assert.equal(w.calls[1][1].placement,"p1");
 assert.match(d.querySelector('.account-drawer').textContent,/Origem funcional/);await click(button("Consultar histórico de lotações"));assert.match(d.querySelector('.account-drawer').textContent,/Início: Não registrado/);assert.match(d.querySelector('.account-drawer').textContent,/Lotação comprovada|Origem comprovada/);
 await click(button("Transferir vínculo"));const transfer=button("Confirmar transferência").closest('form');await change(transfer.querySelector('[name=sec]'),'outro');await change(transfer.querySelector('input'),'Mudança de lotação fictícia');transfer.requestSubmit();await wait();assert.equal(w.calls[2][0],'transfer');
 await click(button("Acessos"));await click(button("Desativar conta"));let status=button("Confirmar desativação").closest("form");await change(status.querySelector("input"),"Suspensão fictícia");status.requestSubmit();await wait();assert.equal(w.calls[3][1].expected_origin,"origin-2");assert.equal(w.calls[3][1].expected_activation_revision,"0");
 await click(button("Reativar conta"));status=button("Confirmar reativação").closest("form");await change(status.querySelector("input"),"Revisão fictícia");status.requestSubmit();await wait();assert.equal(w.calls[4][1].expected_activation_revision,"1");
 console.log("PASS R3 UI: revisão de pendência, origem selecionada explicitamente, histórico sem data inventada, transferência e confirmação de geração na reativação; fixture sem rede.");
 w.close()
}
test().catch(e=>{console.error(e);process.exitCode=1})

