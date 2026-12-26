import {readFileSync,writeFileSync} from 'node:fs';
import {resolveGovernanceRequest} from '../../client/src/mia/governance/intent.ts';
const rows=JSON.parse(readFileSync(process.argv[2]||new URL('./reserva-36.json',import.meta.url)));
const results=rows.map(x=>{const result=resolveGovernanceRequest(x.text,x.context);const checks={kind:result.kind===(x.result||'route')};for(const f of ['action','name','readOnly','desiredActive','accountOnly','moduleHint'])if(f in x)checks[f]=(result.intent?.[f]??result[f])===x[f];return {...x,actual:result,checks,pass:Object.values(checks).every(Boolean)}});
writeFileSync(process.argv[3],JSON.stringify(results,null,2));console.log('PASS_TOTAL',results.filter(x=>x.pass).length,'/',results.length);for(const v of results.filter(x=>!x.pass))console.log(v.id,JSON.stringify(v.actual));
