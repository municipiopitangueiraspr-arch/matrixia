const assert=require('node:assert/strict'),{buildSync}=require('esbuild');
function load(entry){const code=buildSync({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;const m={exports:{}};new Function('module','exports',code)(m,m.exports);return m.exports;}
const {delta,geometryKey,summarize}=load('backend/functions/pu-governanca/map-delta.ts');
const {parseDxf}=load('backend/functions/pu-governanca/dxf.ts');
const a={kind:'LWPOLYLINE',xy:[0,0,2,0,2,2,0,2],closed:true,ref:'A',source:'lot:0'};
const b={...a,xy:[2,2,2,0,0,0,0,2],ref:'B'};
const item=f=>({...f,fingerprint:geometryKey(f)});
assert.equal(geometryKey(a),geometryKey(b));
assert.equal(geometryKey(a),geometryKey({...a,xy:[...a.xy,0,0]}));
assert.deepEqual(summarize(delta([item(a)],[item(b)])),{unchanged:1,added:0,absent:0,changed:0,ambiguous:0});
assert.equal(summarize(delta([item(a)],[item(a),item({...a,source:'lot:1'})])).ambiguous,1);
assert.equal(summarize(delta([item(a)],[item({...a,xy:[0,0,3,0,3,2,0,2]})])).changed,1);
const dxf=['0','SECTION','2','ENTITIES','0','LWPOLYLINE','5','A','8','Lotes_Urbanos','90','4','70','1','10','0','20','0','10','2','20','0','10','2','20','2','10','0','20','2','0','HATCH','8','Lotes_Urbanos','0','ENDSEC','0','EOF',''].join('\n');
const result=parseDxf(new TextEncoder().encode(dxf));assert.equal(result.layers.get('Lotes_Urbanos').length,1);assert.equal(result.inventory.Lotes_Urbanos.HATCH,1);assert.equal(result.skipped.HATCH,1);assert.equal(result.layers.get('Lotes_Urbanos')[0].ref,'A');
console.log('PASS M02: equivalência exata, vértice inicial, sentido, duplicidade ambígua, alteração, HATCH arquivado sem duplicar lote.');
// Streaming reader handles the same DXF pairs across newline conventions.
for(const sep of ['\r\n','\r']){const converted=dxf.replace(/\n/g,sep);const parsed=parseDxf(new TextEncoder().encode(converted));assert.deepEqual([...parsed.layers],[...result.layers]);assert.deepEqual(parsed.inventory,result.inventory);}
const declared=['0','SECTION','2','TABLES','0','LAYER','2','Camada vazia','0','ENDSEC',''].join('\n')+dxf;
assert.deepEqual(parseDxf(new TextEncoder().encode(declared)).inventory['Camada vazia'],{});
assert.throws(()=>parseDxf(new TextEncoder().encode(dxf.replace('0\nEOF','0\nBROKEN'))));
console.log('PASS M02: leitura incremental preserva camadas declaradas e formatos CRLF/CR, rejeita DXF incompleto.');
