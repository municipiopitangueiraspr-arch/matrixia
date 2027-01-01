import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
const {chromium}=await import(process.env.MATRIXIA_PLAYWRIGHT_MODULE||'playwright');
const stage=process.argv[2]||'before';
const root=path.resolve('docs'),out=path.resolve('audit',stage);fs.mkdirSync(out,{recursive:true});
const server=createServer((req,res)=>{let name=new URL(req.url,'http://127.0.0.1').pathname; if(name==='/')name='/index.html';const f=path.join(root,name);if(!f.startsWith(root+'/')||!fs.existsSync(f)){res.statusCode=404;res.end();return}res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':f.endsWith('.webp')?'image/webp':'application/octet-stream');res.end(fs.readFileSync(f))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const b=await chromium.launch({executablePath:process.env.MATRIXIA_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const results=[];
try{
 for(const [device,width,height] of [['desktop',1348,926],['tablet-h',1280,800],['tablet-v',800,1280],['mobile',390,844]])for(const locale of ['en-US','pt-BR']){
  const p=await b.newPage({viewport:{width,height},locale,hasTouch:device!=='desktop'});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin);await p.getByRole('button',{name:'Conhecer as telas sem entrar'}).click();
  const query=p.getByRole('combobox',{name:'Qual atividade você deseja realizar?'});await query.fill('usuarios');await query.press('Enter');await p.getByRole('heading',{name:'Usuários',exact:true}).waitFor();
  const row=()=>p.locator('.account-table-row:not(.account-table-labels)');
  const tab=n=>p.getByRole('navigation').getByRole('button',{name:n,exact:true});
  const filter=n=>p.getByRole('button',{name:new RegExp('^'+n+'\\s*[0-9]+$')});
  await filter('Inativos').click();assert.equal(await row().count(),1);await p.screenshot({path:out+'/'+device+'-'+locale+'-inativos.png'});
  await tab('Estrutura').click();await tab('Usuários').click();const afterOrg=await row().count();
  if(stage==='after')assert.equal(afterOrg,1);else assert.equal(afterOrg,3);
  if(stage!=='after')await filter('Inativos').click();
  await tab('Mapa compartilhado').click();await tab('Usuários').click();const afterMap=await row().count();if(stage==='after')assert.equal(afterMap,1);else assert.equal(afterMap,3);
  await p.screenshot({path:out+'/'+device+'-'+locale+'-retorno.png'});
  if(stage==='after')await p.getByRole('button',{name:'Limpar filtros',exact:true}).click();else await filter('Todos').click();
  assert.equal(await row().count(),3);
  const caio=row().filter({hasText:'Caio Luz'});const badge=caio.locator('.account-location .status-attention');const originVisual=await badge.count();
  if(stage==='after'){assert.equal(originVisual,1);assert(await badge.locator('svg').count());assert.match(await caio.innerText(),/Primeiro acesso/);assert.equal(await row().filter({hasText:'Maria Oliveira'}).locator('.account-state.status-neutral').count(),1)}
  else assert.equal(originVisual,0);
  await p.screenshot({path:out+'/'+device+'-'+locale+'-origem.png'});
  await p.getByRole('button',{name:'Novo usuário',exact:true}).click();const form=p.getByRole('dialog');await form.getByRole('button',{name:'Continuar'}).click();
  const name=form.getByRole('textbox',{name:'Nome completo'});const validation=await name.evaluate(e=>({message:e.validationMessage,invalid:e.getAttribute('aria-invalid'),described:e.getAttribute('aria-describedby'),focused:document.activeElement===e,noValidate:e.form.noValidate}));
  if(stage==='after'){assert.equal(validation.invalid,'true');assert(validation.described);assert(validation.focused);assert(validation.noValidate);assert(await form.getByRole('alert').filter({hasText:'Informe o nome completo'}).isVisible());assert.equal(await form.getByRole('heading',{name:/Identificação/}).count(),1);await p.screenshot({path:out+'/'+device+'-'+locale+'-nome-invalido.png'});await name.fill('Pessoa de Teste');assert.equal(await name.getAttribute('aria-invalid'),'false');assert.equal(await form.getByRole('alert').count(),0);await form.getByRole('button',{name:'Continuar'}).click();assert(await form.getByRole('heading',{name:/Responsabilidade/}).isVisible())}
  else {assert.equal(validation.noValidate,false);assert(validation.message);assert.equal(validation.invalid,null);await p.screenshot({path:out+'/'+device+'-'+locale+'-nome-invalido.png'})}
  await form.getByRole('button',{name:'Fechar ficha de usuário'}).click();if(stage==='after'){await p.getByRole('textbox',{name:'Buscar usuário'}).fill('Maria');await filter('Inativos').click();await tab('Estrutura').click();await tab('Usuários').click();assert.equal(await row().count(),1);assert.equal(await p.getByRole('textbox',{name:'Buscar usuário'}).inputValue(),'Maria');await p.getByRole('button',{name:'Limpar filtros',exact:true}).click();assert.equal(await row().count(),3);}
  assert.deepEqual(errors,[]);const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(overflow<=2);
  results.push({device,locale,afterOrg,afterMap,originVisual,validation,overflow});console.log('PASS',stage,device,locale,JSON.stringify(results.at(-1)));await p.close();
 }
}finally{fs.writeFileSync(out+'/metrics.json',JSON.stringify(results,null,2));await b.close();server.close()}
