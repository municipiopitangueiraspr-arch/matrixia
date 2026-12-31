const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom')
// Unit checks for municipal local-time greeting and conventional authorized search.
const unitBundle=require('esbuild').buildSync({entryPoints:['web/Desk.tsx'],bundle:true,format:'cjs',platform:'node',write:false,loader:{'.webp':'dataurl'},jsx:'automatic'}).outputFiles[0].text
const unitModule={exports:{}};new Function('module','exports','require',unitBundle)(unitModule,unitModule.exports,require)
const {greetingAt,deskActions,searchActions}=unitModule.exports
assert.equal(greetingAt(new Date('2026-12-30T12:00:00Z')),'Bom dia')
assert.equal(greetingAt(new Date('2026-12-30T17:00:00Z')),'Boa tarde')
assert.equal(greetingAt(new Date('2026-12-30T22:00:00Z')),'Boa noite')
assert.equal(searchActions(deskActions(true,false),'cadastrar usuário')[0].id,'users')
assert.equal(searchActions(deskActions(false,false),'cadastrar usuário').length,0)
assert.equal(searchActions(deskActions(false,true),'mapa')[0].id,'shared-map')
console.log('PASS horários civis municipais, pesquisa por acentos e opções reais')
const w=new JSDOM('<div id="root"></div>',{url:'https://municipiopitangueiraspr-arch.github.io/MIA/',runScripts:'outside-only'}).window
let requests=0;w.fetch=()=>{requests++;throw Error('rede')};w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder
// Use the actual entry named in Vite's HTML. With lazy journeys there are multiple
// ESM chunks; rebundle the built entry for JSDOM's script-only evaluator.
const html=fs.readFileSync('docs/index.html','utf8');
const file=html.match(/src="\.\/assets\/([^"]+\.js)"/)?.[1];assert(file,'Entrada compilada ausente');
const assetURL=new URL('assets/'+file, w.location.href).href
const built=require('esbuild').buildSync({entryPoints:['docs/assets/'+file],bundle:true,format:'iife',platform:'browser',write:false,define:{'import.meta.url':JSON.stringify(assetURL)},loader:{'.css':'empty'}}).outputFiles[0].text
w.eval(built)
const wait=()=>new Promise(r=>setTimeout(r,45))
async function check(){await wait()
assert(w.document.querySelector('.mia-space-header .mia-logo svg'), 'Logo original ausente');
const button=label=>[...w.document.querySelectorAll('button')].find(x=>x.textContent.trim()===label)
const click=async el=>{assert(el);el.click();await wait()}
await click(button('Conhecer as telas sem entrar'))
assert(w.document.querySelector('.desk .mia-head .mia-blink'));assert.match(w.document.querySelector('.desk h1').textContent,/^(Bom dia|Boa tarde|Boa noite), Equipe!$/);assert.match(w.document.querySelector('.desk-journeys').textContent,/Suas jornadas aparecerão/);assert(!button('Atualizar mesa'));assert(!w.document.querySelector('.desk .mia-spin'))
await click(w.document.querySelector('.mia-account-button'));await click(button('Meu Perfil'))
assert.equal(w.document.querySelector('h1').textContent,'Meu Perfil')
assert(w.document.querySelector('[name=preferred]').disabled)
assert(!button('Salvar meu perfil'))
await click(w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]'))
await click(w.document.querySelector('[aria-label="Administração"]'));await click(button('Governança'))
assert.equal(w.document.querySelector('h1').textContent,'Usuários')
assert(w.document.querySelector('.accounts-summary'));await click(button('Novo usuário'));assert(w.document.querySelector('.account-drawer'));await click(w.document.querySelector('[aria-label="Fechar ficha de usuário"]'));
await click(button('Estrutura'));assert.equal(w.document.querySelector('h1').textContent,'Estrutura municipal');assert(w.document.querySelector('.org-tree'));assert(!w.document.querySelector('.org-unit'));await click(w.document.querySelector('[aria-label="Adicionar departamento em Administração e Finanças"]'));assert.match(w.document.querySelector('.org-drawer').textContent,/Vinculado a Administração e Finanças/);assert(w.document.querySelector('.org-drawer [name=acronym]').disabled);await click(w.document.querySelector('[aria-label="Fechar painel"]'));await click(button('Mapa compartilhado'));assert(!w.document.querySelector('.governance-compact-main'));await click(w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]'))
const search=async q=>{let input=w.document.querySelector('[role=combobox]');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(input,q);input.dispatchEvent(new w.Event('input',{bubbles:true}));await wait();return input}
let input=await search('cadastrar usuário');assert.match(w.document.querySelector('.desk-results').textContent,/Gerenciar usuários/);assert(!w.document.querySelector('.desk-results').textContent.includes('Mapa compartilhado'));input.closest('form').requestSubmit();await wait();assert.equal(w.document.querySelector('h1').textContent,'Usuários')
await click(w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]'))
await click(w.document.querySelector('[aria-label="Administração"]'));await click([...w.document.querySelectorAll('.context-choice')].find(x=>x.textContent.includes('Servidor operacional')))
assert.match(w.document.querySelector('.mia-current-context').textContent,/Saúde/);await search('governança');assert.match(w.document.querySelector('.desk-results').textContent,/Nenhuma atividade disponível/);assert(!w.document.querySelector('.desk-results [role=option]'));await search('Meu Perfil');assert.match(w.document.querySelector('.desk-results').textContent,/Meu Perfil/)
await click(w.document.querySelector('[aria-label="Administração"]'));assert(!button('Governança'))
await click(w.document.querySelector('[aria-label="Administração"]'))
await click(w.document.querySelector('.mia-account-button'));await click(button('Voltar ao login'))
 const css=fs.readFileSync('docs/assets/'+html.match(/href="\.\/assets\/([^"]+\.css)"/)?.[1],'utf8')
assert.match(css,/miaHeadLook/);assert.doesNotMatch(css,/miaOccasionalSpin|miaBalletHop|miaSoftLandingShadow/);assert.match(css,/prefers-reduced-motion/)
assert.equal(requests,0);assert(w.document.querySelector('[type=password]'));console.log('PASS');w.close()}
check().catch(e=>{console.log(e.message);w.close();process.exitCode=1})
