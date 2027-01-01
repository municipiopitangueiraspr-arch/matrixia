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
// The demonstration is no longer part of the published entry. Mount it only in
// this isolated regression fixture, preserving the same component checks.
const html=fs.readFileSync('docs/index.html','utf8');
const built=require('esbuild').buildSync({stdin:{contents:`import {createRoot} from 'react-dom/client';import {Tour} from './web/Tour';const root=createRoot(document.getElementById('root'));root.render(<Tour close={()=>{window.tourClosed=true;root.unmount()}}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,format:'iife',platform:'browser',write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env.VITE_PU_PUBLISHABLE_KEY':'"sb_publishable_LOCAL_TEST_ONLY"'},loader:{'.css':'empty','.webp':'dataurl'}}).outputFiles[0].text
w.eval(built)
const wait=()=>new Promise(r=>setTimeout(r,45))
async function check(){await wait()
assert(w.document.querySelector('.mia-space-header .mia-logo svg'), 'Logo original ausente');
const button=label=>[...w.document.querySelectorAll('button')].find(x=>x.textContent.trim()===label)
const click=async el=>{assert(el);el.click();await wait()}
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
// R09: the exact independent visual audit scenarios.
const inactivos=()=>w.document.querySelector('.account-metric.inactive');
const rows=()=>w.document.querySelectorAll('.account-table-row:not(.account-table-labels)');
const queryUser=w.document.querySelector('[aria-label="Buscar usuário"]');
Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(queryUser,'Maria');queryUser.dispatchEvent(new w.Event('input',{bubbles:true}));await wait();
await click(inactivos());assert.equal(rows().length,1);await click(button('Estrutura'));await click(button('Usuários'));assert.equal(rows().length,1);assert.equal(w.document.querySelector('[aria-label="Buscar usuário"]').value,'Maria');assert.equal(inactivos().getAttribute('aria-pressed'),'true');
await click(button('Mapa compartilhado'));await click(button('Usuários'));assert.equal(rows().length,1);await click(button('Limpar filtros'));assert.equal(rows().length,3);
const caio=[...rows()].find(r=>r.textContent.includes('Caio Luz'));assert(caio.querySelector('.account-origin-pending.status-attention svg'));assert(caio.querySelector('.account-state.status-attention'));assert([...rows()].find(r=>r.textContent.includes('Maria Oliveira')).querySelector('.account-state.status-neutral'));
await click(button('Novo usuário'));await click(button('Continuar'));const name=w.document.querySelector('input[name="name"]');assert.equal(name.getAttribute('aria-invalid'),'true');assert.equal(w.document.activeElement,name);assert.match(w.document.getElementById('account-name-error').textContent,/Informe o nome completo/);
Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(name,'Pessoa de Teste');name.dispatchEvent(new w.Event('input',{bubbles:true}));await wait();assert.equal(name.getAttribute('aria-invalid'),'false');assert(!w.document.getElementById('account-name-error'));await click(button('Continuar'));assert.match(w.document.querySelector('.account-wizard h3').textContent,/Responsabilidade/);await click(w.document.querySelector('[aria-label="Fechar ficha de usuário"]'));
await click(inactivos());
await click(w.document.querySelector('[aria-label="Voltar ao Espaço MIA"]'))
await click(w.document.querySelector('[aria-label="Administração"]'));await click([...w.document.querySelectorAll('.context-choice')].find(x=>x.textContent.includes('Servidor operacional')))
assert.match(w.document.querySelector('.mia-current-context').textContent,/Saúde/);await search('governança');assert.match(w.document.querySelector('.desk-results').textContent,/Nenhuma atividade disponível/);assert(!w.document.querySelector('.desk-results [role=option]'));await search('Meu Perfil');assert.match(w.document.querySelector('.desk-results').textContent,/Meu Perfil/)
await click(w.document.querySelector('[aria-label="Administração"]'));assert(!button('Governança'))
await click(w.document.querySelector('[aria-label="Administração"]'))
await click(w.document.querySelector('[aria-label="Administração"]'));await click([...w.document.querySelectorAll('.context-choice')].find(x=>x.textContent.includes('Administrador do sistema')));
await click(w.document.querySelector('[aria-label="Administração"]'));await click(button('Governança'));assert.equal(rows().length,3);assert.equal(w.document.querySelector('.account-metric.all').getAttribute('aria-pressed'),'true');assert.equal(w.document.querySelector('[aria-label="Buscar usuário"]').value,'');
await click(w.document.querySelector('.mia-account-button'));await click(button('Voltar ao login'))
 const css=fs.readFileSync('docs/assets/'+html.match(/href="\.\/assets\/([^"]+\.css)"/)?.[1],'utf8')
assert.match(css,/miaHeadLook/);assert.doesNotMatch(css,/miaOccasionalSpin|miaBalletHop|miaSoftLandingShadow/);assert.match(css,/prefers-reduced-motion/)
assert.equal(requests,0);assert(w.tourClosed===true);assert(!w.document.querySelector('.desk'));console.log('PASS demonstração isolada, não exposta no login');w.close()}
check().catch(e=>{console.log(e.message);w.close();process.exitCode=1})
