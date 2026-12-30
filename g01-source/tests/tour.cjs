const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom')
const w=new JSDOM('<div id="root"></div>',{url:'https://municipiopitangueiraspr-arch.github.io/MIA/',runScripts:'outside-only'}).window
let requests=0;w.fetch=()=>{requests++;throw Error('rede')};w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder
const file=fs.readdirSync('docs/assets').find(n=>n.endsWith('js'))
const assetURL=new URL('assets/'+file, w.location.href).href
w.eval(fs.readFileSync('docs/assets/'+file,'utf8').replaceAll('import.meta.url',JSON.stringify(assetURL)))
const wait=()=>new Promise(r=>setTimeout(r,45))
async function check(){await wait()
assert(w.document.querySelector('.mia-space-header .mia-logo svg'), 'Logo original ausente');
const button=label=>[...w.document.querySelectorAll('button')].find(x=>x.textContent.trim()===label)
const click=async el=>{assert(el);el.click();await wait()}
await click(button('Conhecer as telas sem entrar'))
assert(w.document.querySelector('.desk .mia-head .mia-blink'));assert(!w.document.querySelector('.desk .mia-spin'))
await click(w.document.querySelector('.mia-account-button'));await click(button('Meu Perfil'))
assert.equal(w.document.querySelector('h1').textContent,'Meu Perfil')
assert(w.document.querySelector('[name=preferred]').disabled)
assert(!button('Salvar meu perfil'))
await click(w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]'))
await click(w.document.querySelector('[aria-label="Administração"]'));await click(button('Governança'))
assert.equal(w.document.querySelector('h1').textContent,'Governança')
await click(button('Estrutura'));await click(button('Mapa compartilhado'));await click(w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]'))
await click(w.document.querySelector('[aria-label="Administração"]'));await click([...w.document.querySelectorAll('.context-choice')].find(x=>x.textContent.includes('Servidor operacional')))
assert.match(w.document.querySelector('.desk-context').textContent,/Saúde/)
await click(w.document.querySelector('[aria-label="Administração"]'));assert(!button('Governança'))
await click(w.document.querySelector('[aria-label="Administração"]'))
await click(w.document.querySelector('.mia-account-button'));await click(button('Voltar ao login'))
 const css=fs.readFileSync('docs/assets/'+fs.readdirSync('docs/assets').find(n=>n.endsWith('.css')),'utf8')
assert.match(css,/miaHeadLook/);assert.doesNotMatch(css,/miaOccasionalSpin|miaBalletHop|miaSoftLandingShadow/);assert.match(css,/prefers-reduced-motion/)
assert.equal(requests,0);assert(w.document.querySelector('[type=password]'));console.log('PASS');w.close()}
check().catch(e=>{console.log(e.message);w.close();process.exitCode=1})
