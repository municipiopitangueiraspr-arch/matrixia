const assert=require('node:assert/strict'),{build}=require('esbuild');
(async()=>{
 const source=(await build({entryPoints:['web/mia-chat-api.ts'],bundle:true,format:'cjs',platform:'node',write:false,plugins:[{name:'synthetic-api-fixture',setup(b){b.onResolve({filter:/^\.\/api$/},()=>({path:'api',namespace:'fake'}));b.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:'export const api=(...args)=>globalThis.__miaFake(...args);',loader:'js'}))}}]})).outputFiles[0].text;
 const m={exports:{}};new Function('module','exports',source)(m,m.exports);
 const {miaChat}=m.exports;
 const calls=[];const controller=new AbortController();
 globalThis.__miaFake=async(op,input,file,actor)=>{calls.push({op,input,actor});assert.equal(actor,'ficticio');if(op==='mia_chat_start')return {state:'pending',id:'opaque-local-job'};if(op==='mia_chat_poll'){queueMicrotask(()=>controller.abort());return {state:'pending'}};if(op==='mia_chat_cancel')return {state:'cancelled'};throw Error('unexpected');};
 await assert.rejects(miaChat('Pergunta fictícia','ficticio',controller.signal),/Conversa cancelada/);
 assert.deepEqual(calls.map(c=>c.op),['mia_chat_start','mia_chat_poll','mia_chat_cancel']);
 assert.equal(calls[2].input.id,'opaque-local-job');
 calls.length=0;
 await assert.rejects(miaChat('Pergunta fictícia','ficticio',controller.signal),/Conversa cancelada/);
 assert.equal(calls.length,0);
 globalThis.__miaFake=async(op,input,file,actor)=>{calls.push({op,input,actor});if(op==='mia_chat_start')return {state:'pending',id:'opaque-job-2'};if(op==='mia_chat_poll')return {state:'complete',engine:'qwen3.5:4b',kind:'metric',sections:[],unavailable:[]};throw Error('unexpected');};
 const complete=await miaChat('Pergunta fictícia','ficticio',new AbortController().signal);
 assert.equal(complete.conversationId,'opaque-job-2');assert.deepEqual(calls.map(c=>c.op),['mia_chat_start','mia_chat_poll']);
 console.log('PASS MS14: API de chat ignora início cancelado, cancela job aberto e preserva resposta concluída; fixture local.');
})().catch(e=>{console.error(e);process.exitCode=1});
