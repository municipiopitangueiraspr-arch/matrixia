const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),{buildSync}=require('esbuild');
const js=buildSync({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {StatusVisual,AttentionCard,operationalTone,acsLotTone} from './web/StatusVisual';
window.operationalTone=operationalTone;window.acsLotTone=acsLotTone;window.clicks=0;createRoot(document.getElementById('root')).render(<><StatusVisual tone="success">Confirmada</StatusVisual><StatusVisual tone="error">Impedimento</StatusVisual><StatusVisual tone="attention">Pendente</StatusVisual><StatusVisual tone="neutral">Sem registro</StatusVisual><StatusVisual tone="info">Em atendimento</StatusVisual><AttentionCard attention={{title:'Mapa municipal atualizado',summary:'2 camadas precisam de conferência.',actionLabel:'Conferir mapa',onAction:()=>window.clicks++}}/></>);
`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;
const fs=require('node:fs');
const css=fs.readFileSync('web/status-visual.css','utf8');
const hex=name=>{const match=css.match(new RegExp('--'+name+':#([0-9a-f]{6})','i'));assert(match,name);return match[1]};
const channel=x=>{const c=x/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4};
const luminance=s=>.2126*channel(parseInt(s.slice(0,2),16))+.7152*channel(parseInt(s.slice(2,4),16))+.0722*channel(parseInt(s.slice(4,6),16));
const contrast=(a,b)=>{const [l,h]=[luminance(a),luminance(b)].sort((x,y)=>x-y);return(h+.05)/(l+.05)};
(async()=>{const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window;w.eval(js);for(let i=0;i<40&&w.document.querySelectorAll('.status-visual').length<6;i++)await new Promise(r=>setTimeout(r,50));
for(const [households,use,tone] of [[1,'residential','assigned'],[0,'vacant','neutral'],[0,'commercial','neutral'],[0,'public','neutral'],[0,'residential','pending'],[0,'mixed','pending'],[0,'unclassified','pending']])assert.equal(w.acsLotTone(households,use),tone);
for(const [input,tone] of [['completed','success'],['pending','attention'],['denied','error'],['cancelled','neutral'],['unknown','neutral'],['active','info'],['inspected','success'],['ausente','attention']])assert.equal(w.operationalTone(input),tone);
for(const [t,n] of [['success','ok'],['attention','attention'],['error','error'],['neutral','neutral'],['info','info']]){const el=w.document.querySelector('.status-'+t);assert(el?.textContent.trim()&&el.querySelector('svg[aria-hidden=true]'));assert(contrast(hex('status-'+n),hex('status-'+n+'-bg'))>=4.5,t+' contrast');}
const card=w.document.querySelector('.mia-attention');assert(card.textContent.includes('2 camadas'));card.querySelector('button').click();assert.equal(w.clicks,1);w.close();console.log('PASS estados semânticos: cores de alto contraste, ícones independentes, situações neutras e ação contextual da MIA.');
})().catch(e=>{console.error(e);process.exitCode=1});

const code=buildSync({stdin:{contents:"export {fieldAttention} from './web/useFieldAttention';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',define:{'import.meta.env.VITE_PU_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text;
const mod={exports:{}};new Function('module','exports','require',code)(mod,mod.exports,require);
(async()=>{const calls=[];const scoped=async(op,fields,file,actor)=>{calls.push({op,fields,actor});assert.equal(actor,'ficticio');return op.endsWith('_context')?{scopes:[{assignment:'a',posting:'p',role:'field'}]}:{role:op.startsWith('ace')?'ace':'acs',today:'2027-01-01',state:'ready',returns:{overdue:1,today:0,future:0},collections:{overdue:0,today:1,future:0},unused:'NÃO EXIBIR'};};
const acs=await mod.exports.fieldAttention('acs','ficticio',scoped);assert.equal(acs.destination,'acs:agenda');assert.match(acs.summary,/^1 em atraso/);assert(!JSON.stringify(acs).includes('NÃO EXIBIR'));assert.deepEqual(calls[1].fields,{assignment:'a',posting:'p'});
const ace=await mod.exports.fieldAttention('ace','ficticio',scoped);assert.match(ace.summary,/^1 em atraso · 1 para hoje/);assert.equal(ace.destination,'ace:agenda');
let n=0;assert.match((await mod.exports.fieldAttention('acs','ficticio',async()=>{n++;return {scopes:[{},{}]}})).summary,/Escolha sua microárea/);assert.equal(n,1);
assert.equal(await mod.exports.fieldAttention('ace','ficticio',async()=>({scopes:[{role:'entomology'}]})),null);
await assert.rejects(()=>mod.exports.fieldAttention('acs','ficticio',async()=>{throw Error('indisponível')}));
console.log('PASS MIA: resumo das agendas reais por área, sem nomes, sem agregar escopo ambíguo e sem inventar contagem.');
})().catch(e=>{console.error(e);process.exitCode=1});
