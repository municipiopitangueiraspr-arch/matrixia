const assert=require('node:assert/strict'),esbuild=require('esbuild');
const code=esbuild.buildSync({entryPoints:['backend/functions/pu-governanca/pharmacy-s06.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);
const {catalogMetadata,pharmacyAllowed,CATALOG_FIELDS}=m.exports;
const must=(ok,msg)=>{if(!ok)throw Error(msg)};
const empty=Object.fromEntries(CATALOG_FIELDS.map(k=>[k,null]));
assert.deepEqual(catalogMetadata({},must),empty);
const source='Embalagem fictícia conferida';
const values=catalogMetadata({active_ingredient:' Registro A ',standard_name:'Registro B',source_document:source},must);
assert.equal(values.active_ingredient,'Registro A');assert.equal(values.standard_name,'Registro B');assert.equal(values.source_document,source);
assert.throws(()=>catalogMetadata({active_ingredient:'Registro A'},must));
assert.throws(()=>catalogMetadata({official_catalog_code:'Teste',source_document:source},must));
assert.throws(()=>catalogMetadata({official_catalog_code:'Teste',official_catalog_system:'Catálogo fictício',official_catalog_version:'v1'},must));
assert.equal(catalogMetadata({official_catalog_code:'Teste',official_catalog_system:'Catálogo fictício',official_catalog_version:'v1',source_document:source},must).official_catalog_code,'Teste');
for(const value of [1,{},'x'.repeat(501),'\u0000'])assert.throws(()=>catalogMetadata({storage_conditions:value,source_document:source},must));
for(const role of ['consultation','dental','reception','pharmacy_dispense','nursing','triage','panel']){assert(!pharmacyAllowed('ubs_pharmacy_metadata',role));assert(!pharmacyAllowed('ubs_pharmacy_metadata_history',role))}
assert(pharmacyAllowed('ubs_pharmacy_metadata','pharmacy_manage'));assert(pharmacyAllowed('ubs_pharmacy_metadata_history','pharmacy_manage'));
console.log('PASS R23: metadata documental, fonte explícita, referência completa, ausência preservada e competência de gestão específica.');
