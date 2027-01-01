import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
const {chromium}=await import(process.env.MATRIXIA_PLAYWRIGHT_MODULE||'playwright');
const stage='entry-final';
const root=path.resolve('docs'),out=path.resolve('audit',stage);fs.mkdirSync(out,{recursive:true});
const server=createServer((req,res)=>{let name=new URL(req.url,'http://127.0.0.1').pathname; if(name==='/')name='/index.html';const f=path.join(root,name);if(!f.startsWith(root+'/')||!fs.existsSync(f)){res.statusCode=404;res.end();return}res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':f.endsWith('.webp')?'image/webp':'application/octet-stream');res.end(fs.readFileSync(f))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const b=await chromium.launch({executablePath:process.env.MATRIXIA_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const [device,width,height] of [['desktop',1348,926],['tablet-h',1280,800],['tablet-v',800,1280],['mobile',390,844]]){
  const p=await b.newPage({viewport:{width,height},locale:'pt-BR',hasTouch:device!=='desktop'});const errors=[],external=[];
  p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{if(r.request().url().startsWith(origin))return r.continue();external.push(r.request().url());return r.abort()});await p.goto(origin);
  assert.equal(await p.getByRole('button',{name:'Conhecer as telas sem entrar'}).count(),0);
  assert.equal(await p.getByRole('button',{name:'Redefinir senha',exact:true}).count(),0);
  assert.equal(await p.locator('main form button').count(),1);
  assert(await p.getByRole('textbox',{name:'Login'}).isVisible());assert(await p.locator('[name=password]').isVisible());
  assert.match(await p.locator('main').innerText(),/Eu sou a MIA/);assert(await p.getByRole('button',{name:'Entrar',exact:true}).isVisible());
  assert((await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=2);await p.screenshot({path:out+'/'+device+'-login-simplificado.png'});
  assert.deepEqual(errors,[]);assert(external.every(u=>new URL(u).hostname==='fonts.googleapis.com'),'Não deve efetuar chamadas de autenticação antes do login');console.log('PASS entrada',device);await p.close();
 }
}finally{await b.close();server.close()}
