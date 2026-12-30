// Verifica apenas a composição local da tela. Sem credenciais ou rede.
const {JSDOM}=require('jsdom'),assert=require('node:assert/strict')
const esbuild=require('esbuild')
async function run(){
const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'dados-de-teste',setup(build){
build.onResolve({filter:/^\.\/api$/},()=>({namespace:'local',path:'isolado'}))
build.onLoad({filter:/.*/,namespace:'local'},()=>({contents:`
const user={id:'exemplo',is_anonymous:false}
export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),signOut:async()=>{window.calls.push('signOut');return {error:null}}}}
export const api=async (op)=>{window.calls.push(op);if(op==='context')return {state:window.changed?'ready':'change',name:'Pessoa Fictícia',admin:false,secs:[]};if(op==='change'){if(window.rejectChange)throw Error('Alteração não confirmada em teste');window.changed=true;return {}; }if(op==='layers')return [];throw Error('Operação inesperada')}`}))
}}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text
const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid'}).window
w.fetch=()=>{throw Error('Rede proibida')};w.calls=[]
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
assert.equal(d.querySelector('.mia-account-button').textContent.trim(),'PF')
assert(!d.querySelector('[aria-label="Administração"]'))
assert(d.querySelector('[aria-label="Comunicados institucionais"]').disabled)
d.querySelector('.mia-account-button').click();await wait()
assert.match(d.querySelector('.mia-account-menu').textContent,/Pessoa Fictícia/)
d.querySelector('.mia-account-menu button').click();await wait()
assert(d.querySelector('[name=login]'))
assert.equal(w.calls.at(-1),'signOut')

console.log('PASS mesa da MIA utiliza o recorte SVG original.')
w.close()

// Resposta de falha: nunca apresentar a confirmação.
const e=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid'}).window
e.fetch=()=>{throw Error('Rede proibida')};e.calls=[];e.rejectChange=true;e.eval(js);await wait()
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
