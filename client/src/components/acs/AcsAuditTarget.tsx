import {useState} from "react";
import {auditTargets,type AuditTarget} from "@/lib/acsReports";
type Kind="PESSOA"|"FAMILIA"|"DOMICILIO";
const kinds:Record<Kind,string>={PESSOA:"Pessoa",FAMILIA:"Família",DOMICILIO:"Domicílio"};
export function AcsAuditTarget({onSelect,onClear}:{onSelect:(kind:Kind,target:AuditTarget)=>void;onClear:()=>void}){
 const [kind,setKind]=useState<Kind>("PESSOA"),[query,setQuery]=useState(""),[items,setItems]=useState<AuditTarget[]|null>(null),[selected,setSelected]=useState<AuditTarget|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function search(){const q=query.trim();if(q.length<3)return;setBusy(true);setError("");setItems(null);try{setItems(await auditTargets(kind,q))}catch{setError("Não foi possível pesquisar os cadastros autorizados.")}finally{setBusy(false)}}
 return <section aria-label="Localizar cadastro para auditoria">
 <h3>Pesquisar um cadastro</h3><p>Encontre pelo nome ou referência do cadastro atual. O filtro mostra os registros de auditoria diretamente associados à entidade escolhida; não é uma busca de prontuário.</p>
 <form onSubmit={e=>{e.preventDefault();void search()}}><label>Tipo de cadastro<select disabled={busy} value={kind} onChange={e=>{setKind(e.target.value as Kind);setItems(null);setSelected(null);onClear()}}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Nome ou referência<input disabled={busy} value={query} onChange={e=>{setQuery(e.target.value);setItems(null)}} minLength={3} maxLength={100} required/></label><button disabled={busy||query.trim().length<3}>Buscar cadastro</button></form>
 {busy&&<p role="status">Consultando...</p>}{error&&<p role="alert">{error}</p>}
 {items&&<>{!items.length?<p>Nenhum cadastro encontrado. Revise o texto ou use o filtro de referência histórica.</p>:<ul>{items.map(x=><li key={x.id}><button aria-pressed={selected?.id===x.id} onClick={()=>{setSelected(x);onSelect(kind,x);setItems(null)}}>{x.label}{x.context?" · "+x.context:""}</button></li>)}</ul>}</>}
 {selected&&<p>Selecionado: {selected.label} <button onClick={()=>{setSelected(null);onClear()}}>Limpar seleção</button></p>}
 </section>;
}
