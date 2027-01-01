import type {MiaSearchTarget} from "../backend/functions/pu-governanca/mia-acs";
export type {MiaSearchTarget};
export type MiaSearchAction="reschedule"|"attempt"|"resolve";
// A selection from a chat answer is only a locator; the canonical API must
// confirm the same scope, day and record before an editor is displayed.
export async function confirmMiaSearch(target:MiaSearchTarget,read:(op:string,b?:Record<string,unknown>)=>Promise<any>){
 const c=await read("acs_care_context");
 if(!Array.isArray(c?.scopes)||!c.scopes.some((s:any)=>s.assignment===target.assignment&&s.posting===target.posting))throw Error("Sua microárea mudou. Consulte a busca novamente.");
 const scope={assignment:target.assignment,posting:target.posting};
 const [d,r]=await Promise.all([read("acs_care_list",{...scope,offset:0}),read("acs_care_search_detail",{...scope,case:target.case})]);
 const s=r?.search;
 if(d?.today!==target.today||s?.id!==target.case||s?.revision!==target.revision||s?.source_kind!==(target.source??"missed_appointment")||["refused","resolved"].includes(s.status))throw Error("Essa busca mudou. Faça uma nova consulta antes de registrar a atividade.");
 return {search:s,today:d.today};
}
