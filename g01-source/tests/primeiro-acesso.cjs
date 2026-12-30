// Verifica apenas a composição local da tela. Sem credenciais ou rede.
const {JSDOM}=require('jsdom'),assert=require('node:assert/strict')
const esbuild=require('esbuild')
async function run(){
const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'dados-de-teste',setup(build){
build.onResolve({filter:/^\.\/api$/},()=>({namespace:'local',path:'isolado'}))
build.onLoad({filter:/.*/,namespace:'local'},()=>({contents:`
const user={id:'exemplo',is_anonymous:false}
export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}})}}
export const api=async (op)=>{window.calls.push(op);if(op==='context')return {state:'change',admin:false,secs:[]};throw Error('Operação inesperada')}`}))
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
assert.equal(d.querySelectorAll('input[type=password]').length,3)
assert(!d.querySelector('nav'));assert.deepEqual(w.calls,['context'])
console.log('PASS contexto provisional em teste de componente leva à troca, sem consultar diretório ou mapa.')
for(const input of d.querySelectorAll('input'))input.value=crypto.randomUUID()
d.querySelector('form').requestSubmit();await wait()
assert.match(d.body.textContent,/confirmação está diferente/);assert.deepEqual(w.calls,['context'])
console.log('PASS confirmação diferente bloqueada. Nenhuma alteração ou login no provedor real.')
w.close()
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
