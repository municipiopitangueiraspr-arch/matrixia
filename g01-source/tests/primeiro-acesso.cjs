// Verifica apenas a composição local da tela. Sem credenciais ou rede.
const {JSDOM}=require('jsdom'),assert=require('node:assert/strict')
const esbuild=require('esbuild')
async function run(){
const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'dados-de-teste',setup(build){
build.onResolve({filter:/^\.\/api$/},()=>({namespace:'local',path:'isolado'}))
build.onLoad({filter:/.*/,namespace:'local'},()=>({contents:`
const user={id:'exemplo',is_anonymous:false}
const sample={name:'Pessoa Fictícia',job:'Servidor de teste',preferred:null,phone:null,photo:null,contexts:[{id:'p1',role:'operacional',sec:'saude',section:'Saúde',dept:'ubs',department:'Atenção básica',unit:'UBS modelo',journeys:[],configured:true}]}
export const privateJourneyApi=async(op)=>op==="desk"?{state:"ready",actions:[]}:{admin:false,secretariats:[]}, privateHistory=async()=>{throw Error("fixture")},privateRecipientLookup=privateHistory;
export const client={rpc:async(name,args)=>{window.profileCalls.push([name,args]);if(args.p_edit){if(window.rejectProfile)return {data:null,error:{code:'42501'}};Object.assign(sample,args.p_edit)}return {data:{...sample},error:null}},auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),updateUser:async(args)=>{window.passwordCalls.push(args);return window.rejectRegular?{error:{code:'wrong_password'},data:{user:null}}:{error:null,data:{user}}},signOut:async()=>{window.calls.push('signOut');return {error:null}}}}
export const api=async (op)=>{window.calls.push(op);if(op==='context')return {state:window.changed?'ready':'change',name:'Pessoa Fictícia',admin:false,secs:[]};if(op==='change'){if(window.rejectChange)throw Error('Alteração não confirmada em teste');window.changed=true;return {}; }if(op==='layers')return [];throw Error('Operação inesperada')}`}))
}}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text
const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid'}).window
w.fetch=()=>{throw Error('Rede proibida')};w.calls=[];w.profileCalls=[];w.passwordCalls=[]
w.eval(js)
const wait=()=>new Promise(r=>setTimeout(r,60))
await wait()
const d=w.document
d.querySelector('[name=login]').value='pessoa-ficticia';d.querySelector('[name=password]').value=crypto.randomUUID()
d.querySelector('form').requestSubmit();await wait()
assert.match(d.querySelector('h1').textContent,/Troque sua senha provisória/)
assert(d.querySelector('.entry--password .mia-art[aria-hidden=true] svg clipPath'))
assert(d.querySelector('.entry--password .mia-head .mia-blink'))
assert.equal(d.querySelectorAll('input[type=password]').length,3)
assert(!d.querySelector('nav'));assert.deepEqual(w.calls,['context'])
console.log('PASS contexto provisional em teste de componente leva à troca, sem consultar diretório ou mapa.')
for(const input of d.querySelectorAll('input'))input.value=crypto.randomUUID()
d.querySelector('form').requestSubmit();await wait()
assert.match(d.body.textContent,/confirmação está diferente/);assert.deepEqual(w.calls,['context'])
console.log('PASS confirmação diferente bloqueada. Nenhuma alteração ou login no provedor real.')
// Somente uma resposta de sucesso do servidor local deve abrir a confirmação.
const submitChange=async()=>{
 const next=crypto.randomUUID();
 d.querySelector('[name=current]').value=crypto.randomUUID();
 d.querySelector('[name=next]').value=next;
 d.querySelector('[name=repeat]').value=next;
 d.querySelector('form').requestSubmit();await wait();
}
await submitChange()
const dialog=d.querySelector('[role=dialog][aria-modal=true]')
assert(dialog, 'Confirmação modal ausente')
assert.match(dialog.textContent,/Senha alterada com sucesso/)
assert.equal(d.activeElement,dialog.querySelector('button'))
assert(!d.querySelector('[name=login]'), 'Login não pode ser interativo antes do OK')
assert.deepEqual(w.calls,['context','change','signOut'])
assert(!d.querySelector('.notice'), 'Sucesso não é alerta laranja')
dialog.querySelector('button').click();await wait()
assert(d.querySelector('[name=login]'));assert(!d.querySelector('[role=dialog]'))
assert.equal(d.activeElement,d.querySelector('[name=login]'))
console.log('PASS sucesso confirmado, sessão encerrada e OK retorna ao login.')
d.querySelector('[name=login]').value='pessoa-ficticia';d.querySelector('[name=password]').value=crypto.randomUUID()
d.querySelector('form').requestSubmit();await wait()
assert(d.querySelector('.desk .mia-art svg clipPath'))
assert(!d.querySelector('.desk .bot'))
assert(d.querySelector('.mia-space-header .mia-logo svg'))
assert.equal(d.querySelector('.mia-account-button .profile-initials').textContent.trim(),'PF');assert.match(d.querySelector('.mia-account-copy').textContent,/Pessoa Fictícia/)
assert(!d.querySelector('[aria-label="Administração"]'))
assert(d.querySelector('[aria-label="Comunicados institucionais"]').disabled)
d.querySelector('.mia-account-button').click();await wait()
assert.match(d.querySelector('.mia-account-menu').textContent,/Pessoa Fictícia/)
assert.equal(w.profileCalls[0][0],'mia_profile_g01')
assert.equal(w.profileCalls[0][1].p_target,null)
assert.equal(w.profileCalls[0][1].p_edit,null)
const byText=label=>[...d.querySelectorAll('button')].find(x=>x.textContent.trim()===label)
byText('Meu Perfil').click();await wait()
assert.equal(d.querySelector('h1').textContent,'Meu Perfil')
assert.match(d.querySelector('.profile-contexts').textContent,/Atenção básica/)
assert(d.querySelector('input[value="Servidor de teste"]').readOnly)
const set=(el,val)=>{Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(el,val);el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}))}
set(d.querySelector('[name=preferred]'),'Nome de teste')
set(d.querySelector('[name=phone]'),'41999990000')
d.querySelector('.profile-page form').requestSubmit();await wait()
assert.match(d.querySelector('.profile-success')?.textContent||'',/Perfil atualizado/)
let edit=w.profileCalls.at(-1)[1];assert.equal(edit.p_target,null);assert.deepEqual(Object.keys(edit.p_edit).sort(),['phone','photo','preferred']);assert.equal(edit.p_edit.preferred,'Nome de teste');assert.equal(edit.p_edit.phone,'41999990000');assert.match(d.querySelector('.profile-person h2').textContent,/Nome de teste/)
// React event dispatch in this isolated fixture is exercised by the real UI; preview never writes.
w.rejectProfile=true;d.querySelector('.profile-page form').requestSubmit();await wait()
assert(d.querySelector('.profile-error'));assert(!d.querySelector('.profile-success'))
w.rejectProfile=false;
d.querySelector('.mia-account-button').click();await wait()
byText('Sair da conta').click();await wait()
assert(d.querySelector('[name=login]'))
assert.equal(w.calls.at(-1),'signOut')

// Normal password change is handled by Supabase Auth, not by the provisional operation.
d.querySelector('[name=login]').value='pessoa-ficticia';d.querySelector('[name=password]').value=crypto.randomUUID();d.querySelector('form').requestSubmit();await wait()
assert.match(d.querySelector('.intelligent-desk h1').textContent,/^(Bom dia|Boa tarde|Boa noite), Nome!$/)
d.querySelector('.mia-account-button').click();await wait();byText('Alterar senha').click();await wait()
assert.equal(d.querySelector('h1').textContent,'Alterar senha')
const ordinaryChange=async()=>{const current=crypto.randomUUID(),next=crypto.randomUUID();d.querySelector('[name=current]').value=current;d.querySelector('[name=next]').value=next;d.querySelector('[name=repeat]').value=next;d.querySelector('form').requestSubmit();await wait();return {current,next}}
w.rejectRegular=true;await ordinaryChange();assert(!d.querySelector('[role=dialog]'));assert.equal(d.querySelector('h1').textContent,'Alterar senha')
w.rejectRegular=false;const changed=await ordinaryChange();assert.equal(w.passwordCalls.length,2);assert.equal(w.passwordCalls.at(-1).current_password,changed.current);assert.equal(w.passwordCalls.at(-1).password,changed.next)
assert(d.querySelector('[role=dialog]'));assert.equal(w.calls.at(-1),'signOut')
console.log('PASS troca voluntária confirma senha no provedor simulado, erros não exibem sucesso e o fluxo termina no login.')
console.log('PASS mesa da MIA utiliza o recorte SVG original.')
w.close()

// Resposta de falha: nunca apresentar a confirmação.
const e=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid'}).window
e.fetch=()=>{throw Error('Rede proibida')};e.calls=[];e.profileCalls=[];e.passwordCalls=[];e.rejectChange=true;e.eval(js);await wait()
const ed=e.document;
ed.querySelector('[name=login]').value='pessoa-ficticia';ed.querySelector('[name=password]').value=crypto.randomUUID()
ed.querySelector('form').requestSubmit();await wait()
const secret=crypto.randomUUID()
ed.querySelector('[name=current]').value=crypto.randomUUID()
ed.querySelector('[name=next]').value=secret;ed.querySelector('[name=repeat]').value=secret
ed.querySelector('form').requestSubmit();await wait()
assert.equal(ed.querySelector('[role=dialog]'),null)
assert.match(ed.body.textContent,/Alteração não confirmada em teste/)
assert.deepEqual(e.calls,['context','change'])
console.log('PASS falha do serviço não gera confirmação de sucesso.')
e.close()
}
run().catch(e=>{console.error(e.message);process.exitCode=1})

