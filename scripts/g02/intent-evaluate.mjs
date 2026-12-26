import * as engine from "../../client/src/mia/governance/intent.ts";
import {readFileSync,writeFileSync} from "node:fs";
const items=JSON.parse(readFileSync(process.argv[2]||new URL("./supervision.json",import.meta.url)));
const rows=items.map(c=>{
 const old=engine.governanceIntent(c.text);
 const result=engine.resolveGovernanceRequest?.(c.text,c.context)||{kind:old?"route":"none",intent:old};
 const wanted=c.result||"route";
 const checks={kind:result.kind===wanted};
 if(c.action)checks.action=result.intent?.action===c.action;
 for(const field of ["name","roleHint","unitHint","visitOnly"])if(field in c)checks[field]=(result.intent?.[field]??result[field])===c[field];
 return {id:c.id,input:c.text,expected:c,result,legacy:old,checks,pass:Object.values(checks).every(Boolean)};
});
writeFileSync(process.argv[3],JSON.stringify(rows,null,2));
console.log("PASS_TOTAL",rows.filter(x=>x.pass).length,"TOTAL",rows.length);
for(const row of rows.filter(x=>!x.pass))console.log(row.id,JSON.stringify(row.result));
