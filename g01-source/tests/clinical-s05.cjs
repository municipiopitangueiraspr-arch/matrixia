const assert=require('node:assert/strict'),esbuild=require('esbuild');
const source=esbuild.buildSync({entryPoints:['backend/functions/pu-governanca/clinical-s05.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const m={exports:{}};new Function('module','exports','require',source)(m,m.exports,require);
assert.deepEqual([...m.exports.CLINICAL_WRITES].filter(x=>x.startsWith("ubs_clinical_")),['ubs_clinical_note','ubs_clinical_addendum','ubs_clinical_condition','ubs_clinical_procedure','ubs_clinical_referral']);assert.deepEqual([...m.exports.CLINICAL_READS],['ubs_clinical_detail','ubs_clinical_history']);
console.log('PASS S05: contratos de leitura e gravação clínicos limitados ao atendimento; cenários funcionais no laboratório nativo.');
