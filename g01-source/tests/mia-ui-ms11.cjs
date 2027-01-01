const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),{buildSync}=require('esbuild');
const js=buildSync({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {Desk} from './web/Desk';
window.sent=0;window.routes=[];
const actions=[{id:'registry:people',label:'Cadastrar cidadãos',description:'Cadastro de pessoas',keywords:'cadastrar cidadão paciente',icon:'profile',journey:true}];
createRoot(document.getElementById('root')).render(<Desk name="Teste" actor="ficticio" actions={actions} open={id=>window.routes.push(id)} chatStatus={async()=>({eligible:true,online:window.online})} chat={async()=>{window.sent++;return {engine:'qwen3.5:4b',kind:window.kind,sections:[],unavailable:[]}}}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',loader:{'.webp':'dataurl'},define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;
(async()=>{
 for(const [online,kind] of [[false,'unsupported'],[true,'unsupported'],[true,'clarify']]){
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window;w.online=online;w.kind=kind;w.eval(js);const d=w.document,wait=async pred=>{for(let i=0;i<150;i++){const x=pred();if(x)return x;await new Promise(r=>setTimeout(r,20));}throw Error('timeout '+kind)};
 const value=(input,text)=>{Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new w.Event('input',{bubbles:true}));};
 (await wait(()=>d.querySelector('.mia-chat-open'))).click();
 if(online){const input=await wait(()=>d.querySelector('.mia-chat-panel input'));value(input,'Onde posso cadastrar uma pessoa?');await wait(()=>!d.querySelector('.mia-chat-panel button[type=submit]').disabled);d.querySelector('.mia-chat-panel form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
 (await wait(()=>[...d.querySelectorAll('.mia-chat-panel button')].find(x=>x.textContent.includes('Encontrar uma jornada')))).click();
 const search=await wait(()=>d.querySelector('.desk-search input'));await wait(()=>!d.querySelector('.mia-chat-panel'));assert.equal(d.activeElement,search);assert.equal(search.value,'');assert.equal(w.sent,online?1:0);assert.equal(w.routes.length,0);
 value(search,'senha secreta fictícia');await wait(()=>d.body.textContent.includes('Nenhuma atividade disponível'));assert.equal(d.querySelectorAll('[role=option]').length,0);
 value(search,'cadastrar paciente');const option=await wait(()=>d.querySelector('[role=option]'));assert.match(option.textContent,/Cadastrar cidadãos/);assert.equal(w.routes.length,0);option.click();assert.deepEqual(Array.from(w.routes),['registry:people']);w.close();
 }console.log('PASS MS11: offline, recusa e esclarecimento usam apenas busca de jornadas autorizadas; sem mensagem fictícia nem abertura automática.');
})().catch(e=>{console.error(e);process.exitCode=1});
