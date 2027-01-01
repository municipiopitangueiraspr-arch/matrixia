const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),{buildSync}=require('esbuild');
const js=buildSync({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {Desk} from './web/Desk';
window.sent=0;window.routes=[];
const actions=[{id:'registry:people',label:'Cadastrar cidadãos',description:'Cadastro de pessoas',keywords:'cadastrar cidadão paciente',icon:'profile',journey:true}];
createRoot(document.getElementById('root')).render(<Desk name="Teste" actor="ficticio" actions={actions} open={id=>window.routes.push(id)} chatStatus={async()=>({eligible:true,online:window.online})} chat={async()=>{window.sent++;return {engine:'qwen3.5:4b',kind:window.kind,sections:[],unavailable:[]}}}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',loader:{'.webp':'dataurl'},define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;
(async()=>{
 for(const [question,kind,expect] of [
  ['Onde posso cadastrar uma pessoa?','unsupported',true],
  ['Onde cadastro paciente?','clarify',true],
  ['Onde posso cadastrar um usuário?','unsupported',false],
  ['Onde cadastrar paciente Fulano Fictício?','unsupported',false],
  ['Não quero cadastrar paciente','unsupported',false],
  ['Onde cadastrar paciente?','metric',false],
 ]){
 const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window;w.online=true;w.kind=kind;w.eval(js);const d=w.document,wait=async pred=>{for(let i=0;i<150;i++){const x=pred();if(x)return x;await new Promise(r=>setTimeout(r,20));}throw Error('timeout '+question)};
 const value=(input,text)=>{Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new w.Event('input',{bubbles:true}));};
 (await wait(()=>d.querySelector('.mia-chat-open'))).click();
 const input=await wait(()=>d.querySelector('.mia-chat-panel input'));value(input,question);await wait(()=>!d.querySelector('.mia-chat-panel button[type=submit]').disabled);d.querySelector('.mia-chat-panel form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 await wait(()=>d.querySelector('.mia-source'));assert.equal(w.sent,1);assert.equal(w.routes.length,0);
 const options=[...d.querySelectorAll('.mia-related-journeys button')];
 assert.equal(options.length,expect?1:0,question);assert.equal(d.querySelector('.desk-search input'),null,'A pesquisa de jornadas não deve ocupar a tela dedicada');
 if(expect){assert.equal(options[0].textContent,'Cadastrar cidadãos');options[0].click();await wait(()=>!d.querySelector('.mia-chat-panel'));assert.deepEqual(Array.from(w.routes),['registry:people']);}
 [...d.querySelectorAll('button')].find(b=>b.textContent.trim()==='Início').click();await wait(()=>d.querySelector('.desk-search input'));assert.equal(d.querySelector('.desk-search input').value,'');
 w.close();
 }console.log('PASS MS13: sugestões de navegação explícita, somente jornadas disponíveis, pergunta não preenchida na busca e abertura por escolha.');
})().catch(e=>{console.error(e);process.exitCode=1});
