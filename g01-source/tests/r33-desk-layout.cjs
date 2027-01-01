const assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),{buildSync}=require('esbuild');
const js=buildSync({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {Desk} from './web/Desk';
window.clicked=[];
const cards=[{title:'Futuro',tone:'neutral'},{title:'Retomar',tone:'info'},{title:'Pendente',tone:'attention'},{title:'Impedimento',tone:'error'},{title:'Confirmado',tone:'success'}].map(a=>({...a,summary:'Informação fictícia',actionLabel:'Abrir '+a.title,onAction:()=>window.clicked.push(a.title)}));
const actions=[{id:'acs:territory',label:'Meu território e visitas',description:'Atividade fictícia',keywords:'mapa território visita',icon:'map',journey:true}];
createRoot(document.getElementById('root')).render(<Desk name="Servidor sintético" actor="teste" actions={actions} attention={cards} warning="Conferência necessária" open={id=>window.clicked.push(id)}/>);
`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty','.webp':'dataurl'},define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;
(async()=>{const w=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'https://example.invalid/'}).window;w.eval(js);for(let i=0;i<40&&w.document.querySelectorAll('.mia-attention').length<5;i++)await new Promise(r=>setTimeout(r,50));
const d=w.document,search=d.querySelector('[role=search]'),cards=[...d.querySelectorAll('.mia-attention')];
assert.equal(cards.length,5);
assert(search.compareDocumentPosition(cards[0])&w.Node.DOCUMENT_POSITION_FOLLOWING,'A pesquisa precisa anteceder a lista de pendências na ordem visual e de teclado');
assert.deepEqual(cards.map(c=>c.querySelector('strong').textContent),['Impedimento','Pendente','Retomar','Futuro','Confirmado']);
for(const c of cards)c.querySelector('button').click();
assert.deepEqual(Array.from(w.clicked),['Impedimento','Pendente','Retomar','Futuro','Confirmado']);
assert.equal(d.querySelectorAll('.desk-journey').length,1);
console.log('PASS R33: pesquisa antes dos cartões, impedimentos e atenção primeiro, todas as cinco ações mantidas e nenhuma jornada adicional.');w.close();
})().catch(e=>{console.error(e);process.exitCode=1});
