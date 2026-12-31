// UI integration with the published source shape. Only synthetic account and transport.
const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),esbuild=require('esbuild');
(async()=>{
 const js=(await esbuild.build({entryPoints:['web/main.tsx'],bundle:true,write:false,loader:{'.css':'empty','.webp':'dataurl'},jsx:'automatic',plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^\.\/api$/},()=>({namespace:'fixture',path:'data'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 const user={id:'00000000-0000-4000-8000-000000000001',is_anonymous:false};
 const admin={id:'p0',role:'admin',sec:null,section:null,dept:'',department:null,unit:null,journeys:[],configured:false};
 const staff={id:'p1',role:'servidor',sec:'saude',section:'Saúde',dept:'ubs',department:'Atenção básica',unit:'UBS',journeys:[],configured:true};
 const profile={name:'Admin fictício',job:'TI',preferred:null,photo:null,phone:null,contexts:[admin,staff]};
 const summary=()=>({admin:window.adminAllowed,managed:[],catalog:[],offers:[],as_of:'2026-12-31T07:00:00Z',draft_options:[{code:'governanca.unidade',version:1,label:'Consultar minha unidade de atuação',contract_key:'governanca.unidade.v1'}],destinations:[]});
 export const privateJourneyApi=async(op,input)=>{window.calls.push(op);if(op==='desk')return {state:'ready',actions:[]};if(op==='manage_summary'){if(window.down)throw Object.assign(Error('fixture indisponível'),{status:503});return summary()};if(op==='receipt')return {completed:true,operation:'draft'};throw Error('Escrita não esperada')};
 export const privateHistory=async()=>({events:[{action:"request_publish",result:"denied",happened_at:"2026-12-31T07:00:00Z",destination_label:null}],next:null}),privateRecipientLookup=async()=>{throw Error('fixture')};
 export const client={auth:{signInWithPassword:async()=>({data:{session:{},user}}),getUser:async()=>({data:{user}}),signOut:async()=>({error:null})},rpc:async()=>({data:profile,error:null})};
 export const api=async(op)=>{if(op==='context')return {state:'ready',name:'Admin fictício',admin:true,secs:['saude']};if(op==='directory')return {sections:[],departments:[],units:[],users:[],roles:[],pending:[]};if(op==='layers')return [];throw Error('Operação inesperada')};
 `}))
 }}],define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text;
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/',pretendToBeVisual:true}).window;
 try{
 w.HTMLElement.prototype.scrollIntoView=function(){};w.calls=[];w.adminAllowed=true;w.down=false;w.fetch=()=>{throw Error('Rede proibida')};w.eval(js);
 const d=w.document,delay=()=>new Promise(r=>setTimeout(r,30));const until=async(fn,label)=>{for(let i=0;i<100;i++){const v=fn();if(v)return v;await delay()}throw Error('Tempo esgotado: '+label)};
 const button=t=>[...d.querySelectorAll('button')].find(el=>(el.textContent.trim()===t||el.getAttribute("aria-label")===t)&&!el.disabled);
 const click=async(t)=>{const el=await until(()=>button(t),t);el.click();await delay()};
 await until(()=>d.querySelector('[name=login]'),'login');d.querySelector('[name=login]').value='admin_fixture';d.querySelector('[name=password]').value='synthetic-password';d.querySelector('form').requestSubmit();
 await until(()=>d.querySelector('[aria-label="Administração"]'),'menu');d.querySelector('[aria-label="Administração"]').click();await click('Governança');
 await until(()=>d.querySelector('.governance-nav'),'Governança');await click('Jornadas');await until(()=>d.querySelector('[aria-label="Gestão de jornadas"]'),'área de jornadas');
 assert(d.querySelector('.governance-nav [aria-pressed="true"]').textContent.includes('Jornadas'));
 await until(()=>button('Administrar jornadas'),'admin autorizado');await click('Administrar jornadas');
 await until(()=>d.querySelector('[aria-label="Administração privada de jornadas"]'),'formulário original');
 assert(d.body.textContent.includes('Consultar minha unidade de atuação'));
 assert(!d.body.textContent.includes('Laboratório de implementação'));
 w.adminAllowed=false;w.dispatchEvent(new w.Event('focus'));
 await until(()=>!d.querySelector('[aria-label="Administração privada de jornadas"]'),'revogação da competência');
 assert(!button('Administrar jornadas'));assert(!button('Histórico administrativo de jornadas'));
 w.adminAllowed=true;w.dispatchEvent(new w.Event('focus'));await until(()=>button('Administrar jornadas'),'competência reconfirmada');
 await click('Usuários');w.sessionStorage.setItem('matrixia:g03-receipt:v1:municipal-v1:00000000-0000-4000-8000-000000000001',JSON.stringify({intent:'00000000-0000-4000-8000-000000000002',op:'draft'}));
 await click('Jornadas');await until(()=>button('Conferir gravação anterior'),'recibo preservado');assert(!button('Administrar jornadas'));
 await click('Conferir gravação anterior');await until(()=>button('Administrar jornadas'),'recibo confirmado');assert(w.calls.includes('receipt'));
 // No administrative writes occurred from navigation. Same backend read contracts.
 assert(w.calls.every(op=>['desk','manage_summary','receipt'].includes(op)));
 await click('Histórico administrativo de jornadas');await until(()=>d.querySelector('[aria-label="Histórico de jornadas"]'),'histórico original');
 assert(!d.body.textContent.includes('Registros sintéticos'));await until(()=>d.body.textContent.includes("Solicitação de publicação"),"rótulo amigável da recusa");assert(d.body.textContent.includes("Recusada"));
 await click('Voltar às jornadas');
 w.down=true;w.dispatchEvent(new w.Event('focus'));await until(()=>d.body.textContent.includes('Não foi possível confirmar'),'falha tratada');assert(!button('Administrar jornadas'));
 await click('Usuários');d.querySelector('[aria-label="Administração"]').click();const choice=await until(()=>[...d.querySelectorAll('.context-choice')].find(el=>el.textContent.includes('Servidor')),'contexto operacional');choice.click();await delay();
 assert(!d.querySelector('.governance-nav'));d.querySelector('[aria-label="Administração"]').click();await delay();assert(!button('Governança'));
 console.log('PASS G03 Governança → Jornadas • mesma gestão autorizada, recibo entre telas, histórico, revogação e indisponibilidade, sem gravação');
 }finally{w.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
