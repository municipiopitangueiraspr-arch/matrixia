const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom')
const w=new JSDOM('<div id="root"></div>',{url:'https://municipiopitangueiraspr-arch.github.io/MIA/',runScripts:'outside-only'}).window
let requests=0;w.fetch=()=>{requests++;throw Error('rede')};w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder
const file=fs.readdirSync('docs/assets').find(n=>n.endsWith('js'))
const assetURL=new URL('assets/'+file, w.location.href).href
w.eval(fs.readFileSync('docs/assets/'+file,'utf8').replaceAll('import.meta.url',JSON.stringify(assetURL)))
const wait=()=>new Promise(r=>setTimeout(r,45))
async function check(){await wait()
for(const name of ['Conhecer as telas','Governança','Estrutura','Mapa compartilhado','Mesa da MIA','Voltar ao login']){
 const a=[...w.document.querySelectorAll('button')].find(x=>x.textContent.includes(name));assert(a,name);a.click();await wait();if(name==='Conhecer as telas'||name==='Mesa da MIA'){assert(w.document.querySelector('.desk .mia-art svg clipPath'));assert(!w.document.querySelector('.desk .bot'))};console.log(name,w.document.querySelector('h1').textContent)}
 assert.equal(requests,0);assert(w.document.querySelector('[type=password]'));console.log('PASS');w.close()}
check().catch(e=>{console.log(e.message);w.close();process.exitCode=1})
