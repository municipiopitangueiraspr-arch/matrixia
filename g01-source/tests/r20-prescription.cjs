const assert=require('node:assert/strict'),fs=require('node:fs'),esbuild=require('esbuild');
const code=esbuild.buildSync({entryPoints:['backend/functions/pu-governanca/pharmacy-s06.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);
const {prescriptionDetails}=m.exports;
const must=(ok,msg)=>{if(!ok)throw Error(msg)};
assert.deepEqual(prescriptionDetails({},must),{dose:null,route:null,frequency:null,duration:null});
assert.deepEqual(prescriptionDetails({dose:'  Registro sintético A ',route:'Registro B',frequency:'Registro C',duration:'Registro D'},must),{dose:'Registro sintético A',route:'Registro B',frequency:'Registro C',duration:'Registro D'});
for(const key of ['dose','route','frequency','duration']){
 for(const invalid of [123,{},'x'.repeat(201),'\u0000']) assert.throws(()=>prescriptionDetails({[key]:invalid},must));
}
console.log('PASS R20: detalhes informados pelo prescritor, sem preenchimento automático; preserva ausência histórica e rejeita tipos/textos inválidos.');
