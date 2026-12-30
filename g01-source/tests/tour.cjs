const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom')
const w=new JSDOM('<div id="root"></div>',{url:'https://municipiopitangueiraspr-arch.github.io/MIA/',runScripts:'outside-only'}).window
let requests=0;w.fetch=()=>{requests++;throw Error('rede')};w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder
const file=fs.readdirSync('docs/assets').find(n=>n.endsWith('js'))
const assetURL=new URL('assets/'+file, w.location.href).href
w.eval(fs.readFileSync('docs/assets/'+file,'utf8').replaceAll('import.meta.url',JSON.stringify(assetURL)))
const wait=()=>new Promise(r=>setTimeout(r,45))
async function check(){await wait()
assert(w.document.querySelector('.mia-space-header .mia-logo svg'), 'Logo original ausente');
for(const name of ['Conhecer as telas','Governança','Estrutura','Mapa compartilhado','Mesa da MIA','Voltar ao login']){
 if(name==='Voltar ao login') {w.document.querySelector('.mia-account-button').click(); await wait()}
 const a=[...w.document.querySelectorAll('button')].find(x=>x.textContent.includes(name));assert(a,name);a.click();await wait();if(name==='Conhecer as telas'||name==='Mesa da MIA'){assert(w.document.querySelector('.desk .mia-art svg clipPath'));assert(!w.document.querySelector('.desk .bot'));assert(w.document.querySelector('.desk .mia-spin .mia-head .mia-blink'), 'Cabeça independente do giro');assert(w.document.querySelector('.mia-space-header .mia-logo svg'));assert(w.document.querySelector('.mia-account-button'));assert(w.document.querySelector('[aria-label="Comunicados institucionais"]').disabled)};if(name==='Conhecer as telas'){const admin=w.document.querySelector('[aria-label="Administração"]');assert(admin);admin.click();await wait();assert.equal(w.document.querySelector('h1').textContent,'Governança');w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]').click();await wait();assert(w.document.querySelector('.desk'))};console.log(name,w.document.querySelector('h1').textContent)}
 const css=fs.readFileSync('docs/assets/'+fs.readdirSync('docs/assets').find(n=>n.endsWith('.css')),'utf8')
assert.match(css,/miaHeadLook/);assert.match(css,/miaOccasionalSpin/);const dance=css.match(/@keyframes miaOccasionalSpin\{([^]*?)\}\}/)?.[1]||'';assert.match(dance,/rotateY\(360deg\)/, 'Rodopio deve terminar no eixo vertical');assert.match(css.match(/@keyframes miaBalletHop\{([^]*?)\}\}/)?.[1]||'',/translateY\(-[0-9.]+px\)/,'Salto ausente');assert.doesNotMatch(dance, /(?:rotate|rotateZ)\(/, 'Proibido giro que inverta a mascote');assert.match(css,/miaSoftLandingShadow/);assert.match(css,/prefers-reduced-motion/)
assert.equal(requests,0);assert(w.document.querySelector('[type=password]'));console.log('PASS');w.close()}
check().catch(e=>{console.log(e.message);w.close();process.exitCode=1})
