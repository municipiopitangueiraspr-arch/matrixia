import {useState,useRef,useEffect} from "react";
import {Search,X,CheckCircle2} from "lucide-react";
import {api} from "./api";
export type Row=Record<string,any>;
export type LookupKind="person"|"household"|"family"|"lot"|"building"|"account";
export const rowLabel=(kind:LookupKind,r:Row)=>kind==="person"?r.full_name:kind==="household"?[r.unit_reference,r.address_line,r.address_number,r.neighborhood].filter(Boolean).join(" · "):kind==="family"?[r.display_name,r.responsible].filter(Boolean).join(" · "):kind==="account"?r.name+" · "+r.login: (kind==="lot"?"Lote":"Edificação")+" · elemento "+(Number(String(r.source_reference).split(":").at(-1))+1);
export const rowId=(kind:LookupKind,r:Row)=>kind==="account"?r.subject:r.id;
export const rowSub=(kind:LookupKind,r:Row)=>kind==="person"?[r.birth_date?formatDate(r.birth_date):"Nascimento não informado",...(r.documents??[]).map((d:Row)=>d.kind+" "+d.masked)].join(" · "):kind==="family"?(r.closed_at?"Família encerrada":"Família ativa"):kind==="lot"?(r.use_kind??"Classificação pendente"):kind==="account"?"Conta institucional existente":"";
export const formatDate=(v:string)=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split("-").reverse().join("/"):v?new Date(v).toLocaleString("pt-BR"):"Não informado";
export async function lookupRows(kind:LookupKind,query:string,docKind="name"):Promise<Row[]>{
 if(kind==="person")return api("registry_person_search",{kind:docKind,query});
 if(kind==="lot"||kind==="building")return api("registry_territory_search",{kind,query});
 return api("registry_"+kind+"_search",{query});
}
export function RegistryLookup({kind,title,value,onPick,optional=false}:{kind:LookupKind;title:string;value:Row|null;onPick:(x:Row|null)=>void;optional?:boolean}){
 const [query,setQuery]=useState(""),[mode,setMode]=useState("name"),[rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[searched,setSearched]=useState(false),[error,setError]=useState("");const seq=useRef(0);
 useEffect(()=>()=>{seq.current++},[]);
 async function search(){const n=++seq.current;setBusy(true);setError("");setRows([]);setSearched(false);try{const r=await lookupRows(kind,query,mode);if(seq.current===n){setRows(r);setSearched(true)}}catch(e){if(seq.current===n)setError((e as Error).message)}finally{if(seq.current===n)setBusy(false)}}
 return <section className="s02-lookup"><div className="s02-field-heading">{title}{optional&&<small>Opcional</small>}</div>
 {value?<div className="s02-selected"><CheckCircle2 size={18}/><div><strong>{rowLabel(kind,value)}</strong><small>{rowSub(kind,value)}</small></div><button type="button" aria-label={"Remover seleção: "+title} onClick={()=>{onPick(null);setRows([]);setSearched(false);setQuery("")}}><X size={16}/></button></div>:<>
 <div className="s02-search-row">{kind==="person"&&<select aria-label={title+" — tipo de busca"} value={mode} onChange={e=>setMode(e.target.value)}><option value="name">Nome</option><option value="CPF">CPF</option><option value="CNS">CNS</option></select>}<input aria-label={"Buscar "+title.toLowerCase()} type="search" value={query} onChange={e=>{setQuery(e.target.value);setRows([]);setSearched(false)}} placeholder={kind==="lot"||kind==="building"?"Nº do elemento no mapa":"Digite para pesquisar"} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(query.trim())void search()}}}/><button type="button" disabled={busy||!query.trim()} onClick={()=>void search()}><Search size={16}/> Buscar</button></div>
 {error&&<p role="alert" className="s02-error">{error}</p>}{searched&&!rows.length&&<p className="s02-muted">Nenhum cadastro encontrado.</p>}
 <div className="s02-lookup-results">{rows.map(r=><button key={rowId(kind,r)} type="button" onClick={()=>{onPick(r);setRows([]);setSearched(false);}}><span><strong>{rowLabel(kind,r)}</strong><small>{rowSub(kind,r)}</small></span><span>Selecionar</span></button>)}</div></>}
 </section>
}
