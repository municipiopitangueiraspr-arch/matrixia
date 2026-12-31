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
 export const api=async(op)=>{if(op==='context')return {state:'ready',name:'Admin exemplo',admin:true,secs:['saude']};if(op==='directory'&&window.failRead)throw Error("fixture leitura indisponível");if(op==='directory')return {sections:[{code:'saude',name:'Saúde'},{code:'outro',name:'Outro'}],departments:[{code:'ubs',name:'Atenção básica',sec:'saude'},{code:'odonto',name:'Odontologia',sec:'saude'},{code:'externo',name:'Outro departamento',sec:'outro'}],units:[],users:[{subject:'target',name:'Servidor exemplo',login:'servidor',active:true,provisional:false}],roles:[{subject:'target',id:'p1',role:'operacional',sec:'saude',unit:''}],pending:[{name:"Reserva de teste",login:"reserva",intent:"intent-fixture",recoverable:true},{name:"Reserva antiga",login:"antiga",recoverable:false}]};if(op==='layers')return [];if(["place","resume_enrollment"].includes(op)){window.mutations.push(op);if(op==="resume_enrollment")return {needsPassword:true,login:"reserva"};if(window.mode==="unknown")throw Error("fixture resposta perdida");window.failRead=true;return {ok:true}}throw Error('Operação inesperada')};
 `}))
 }}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window
 w.HTMLElement.prototype.scrollIntoView=function(){};w.profileCalls=[];w.mutations=[];w.mode="unknown";w.failRead=false;w.samplePhoto='data:image/jpeg;base64,/9j/2Q==';w.fetch=()=>{throw Error('Rede proibida')};w.eval(js)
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
 // Legacy reservation remains informational; eligible reservation has a real resume action.
 assert(!button("Conferir cadastro de Reserva antiga"));
 await click(button("Conferir cadastro de Reserva de teste"));
 await click(button("Conferir reserva"));assert(d.querySelector('.account-drawer [name=password]'));assert.deepEqual(w.mutations,['resume_enrollment']);
 await click(d.querySelector('[aria-label="Fechar ficha de usuário"]'));
 async function add(){await click(d.querySelector('[aria-label="Opções de Servidor exemplo"]'));await click(button("Gerenciar acessos"));await change(d.querySelector('.account-drawer select[name=role]'),'prefeito');d.querySelector('.account-drawer form').requestSubmit();await wait()}
 await add();assert.match(d.querySelector('.matrix-toast').textContent,/Não foi possível confirmar/);assert(button('Adicionar vínculo').disabled);assert.deepEqual(w.mutations,['resume_enrollment','place']);
 await click(d.querySelector('[aria-label="Fechar ficha de usuário"]'));
 w.mode='confirmed_stale';await add();assert.match(d.querySelector('.matrix-toast').textContent,/Alteração confirmada, mas a lista não atualizou/);assert(button('Consultar novamente'));assert(!d.querySelector('.accounts-surface'));assert.deepEqual(w.mutations,['resume_enrollment','place','place']);
 w.failRead=false;await click(button('Consultar novamente'));assert.equal(w.mutations.length,3);
 console.log('PASS D4: recuperação elegível, reserva antiga sem ação, resultado desconhecido bloqueia repetição, confirmação preservada após falha de leitura, recarga sem escrita.');
 w.close()
}
test().catch(e=>{console.error(e);process.exitCode=1})

