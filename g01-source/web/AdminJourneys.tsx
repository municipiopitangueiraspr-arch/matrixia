import { ArrowRight, Building2, Layers, Users } from "lucide-react";
import type { DeskAction, Destination } from "./Desk";

const groups = {
  users: {label:"Usuários e acessos", icon:Users},
  org: {label:"Estrutura municipal", icon:Building2},
  map: {label:"Mapa compartilhado", icon:Layers},
} as const;
const routes = {
  "create-user":"users", "recover-user":"users", "edit-user":"users",
  "reset-password":"users", "account-status":"users", "assign-role":"users",
  "transfer-user":"users", "remove-link":"users", "origin-review":"users",
  "account-history":"users", "create-section":"org", "create-department":"org",
  "create-unit":"org", "edit-structure":"org", "structure-status":"org",
  "structure-history":"org", "structure-members":"org", "import-map":"map", "share-map":"map",
} as const;
export type JourneyId=keyof typeof routes;
export type AdminJourney={id:JourneyId;group:keyof typeof groups;label:string;description:string;keywords:string};
// Server catalogue is authoritative for discovery; the client only accepts
// known routes, never executes an action supplied as arbitrary navigation.
export function adminJourneys(value:unknown):AdminJourney[]{
 if(!Array.isArray(value))return [];
 const result:AdminJourney[]=[];
 for(const item of value){
  if(!item||typeof item!=="object"||!Object.hasOwn(routes,item.id)||routes[item.id as JourneyId]!==item.group||!["label","description","keywords"].every(k=>typeof item[k]==="string"&&item[k].trim().length>0)||result.some(x=>x.id===item.id)) return [];
  result.push(item);
 }
 return result;
}
export function administrativeActions(catalog:AdminJourney[]):DeskAction[]{
 return catalog.map(j=>({id:`admin:${j.id}`,label:j.label,description:j.description,keywords:j.keywords,icon:j.group==="org"?"org":j.group==="map"?"map":"users",journey:["create-user","create-section","create-department","create-unit"].includes(j.id)}));
}
export function AdminJourneysPanel({catalog,open}:{catalog:AdminJourney[];open:(id:Destination)=>void}){
 return <section className="card governance-start" aria-label="Jornadas administrativas">
  <h2>Jornadas administrativas</h2>
  <p>Escolha uma atividade. A MIA abre o fluxo correspondente para você.</p>
  {!catalog.length?<p role="status">Nenhuma jornada administrativa confirmada neste momento. Atualize o ambiente.</p>:
  Object.entries(groups).map(([id,{label,icon:Icon}])=>{
   const rows=catalog.filter(j=>j.group===id);if(!rows.length)return null;
   return <details key={id} className="admin-journey-group" open={id==="users"}><summary><Icon size={20}/><strong>{label}</strong><span>{rows.length} atividades</span></summary><div className="governance-options">{rows.map(j=><button key={j.id} onClick={()=>open(`admin:${j.id}`)}><Icon size={20}/><span>{j.label}<small>{j.description}</small></span><ArrowRight size={18}/></button>)}</div></details>;
  })}
 </section>;
}
