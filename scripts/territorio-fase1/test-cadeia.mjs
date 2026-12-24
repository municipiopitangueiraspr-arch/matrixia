// Runs territorial suites sequentially. No remote credentials; raw coordinate
// hypothesis output is intentionally suppressed in aggregated evidence.
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const manifest=process.argv[2]?path.resolve(process.argv[2]):null;
const suites=[["test-postgis.mjs",true],["test-lotes.mjs",true],["test-edificacoes.mjs",true],["test-vinculos.mjs",true],["test-classificacao.mjs",false],["test-versoes.mjs",false],["test-admin-cartografia.mjs",false],["test-territorio-integrado.mjs",true]];
const summary=[];
for(const [script,accepts] of suites){
 const args=[path.join(dir,script),...(manifest&&accepts?[manifest]:[])];
 const r=spawnSync(process.execPath,args,{cwd:dir,encoding:"utf8",maxBuffer:24*1024*1024});
 const out=(r.stdout||"").split("\n").map(l=>l.startsWith("CRS_HYPOTHESIS_TRANSFORM")?"CRS_HYPOTHESIS_TRANSFORM [coordenada privada omitida]":l).join("\n");
 console.log("SUITE",script);console.log(out);
 const match=out.match(/^PASS_TOTAL (\d+)$/m);
 if(r.error||r.status!==0||!match){console.error("SUITE_FAILED",script,r.status,r.error?.message??"");console.error(r.stderr||"");process.exit(1);}
 summary.push({suite:script,checks:Number(match[1]),used_private_manifest:Boolean(manifest&&accepts)});
}
console.log("CHAIN_SUMMARY",JSON.stringify(summary));
console.log("CHAIN_PASS_TOTAL",summary.reduce((a,s)=>a+s.checks,0));
