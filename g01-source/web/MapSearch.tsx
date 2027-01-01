import {useMemo,useState} from "react";
import {Search, X} from "lucide-react";
import type {MapFeature,Sheet} from "./MapDrawing";
export type MapRecord={label:string;source_reference:string;registry_code:string;lot_id?:string;microarea_id?:string|null;microarea_name?:string|null};
export type MapPick={label:string;feature:MapFeature;index:number};
export const featureKey=(label:string,source?:string)=>label+"\0"+(source??"");
export const elementNumber=(f:MapFeature,index:number)=>f.source&&/:[0-9]+$/.test(f.source)?Number(f.source.split(":").at(-1))+1:index+1;
export function buildingReferenceLabel(record:{source_reference?:string;registry_code?:string},index:number){
 const match=record.source_reference?.match(/:(\d+)$/);
 if(match)return "Edificação · elemento "+(Number(match[1])+1);
 const code=record.registry_code?.trim();return code&&!/^(?:LOT-|EDI-)?[0-9a-f-]{36}$/i.test(code)?"Edificação · "+code:"Edificação vinculada "+(index+1);
}
export function featureTitle(label:string,f:MapFeature,index:number,display:(label:string)=>string){
 return (label==="Lotes_Urbanos"?"Lote":label==="Edificacoes"?"Edificação":display(label))+" · elemento "+elementNumber(f,index);
}
const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function searchFeatures(sheets:Sheet[],query:string,records:ReadonlyMap<string,MapRecord>,filterPending?:ReadonlySet<string>){
 const term=fold(query);if(!term)return [];
 const digits=term.replace(/^(lote|elemento|#)\s*/,"");const numeric=/^\d+$/.test(digits);
 const found:MapPick[]=[];
 for(const sheet of sheets)for(const [index,f] of sheet.features.entries()){
  if(filterPending&&sheet.label==="Lotes_Urbanos"&&(!f.source||!filterPending.has(f.source)))continue;
  const record=records.get(featureKey(sheet.label,f.source));
  const matches=numeric?elementNumber(f,index)===Number(digits):[f.text,f.ref,f.block,record?.registry_code,record?.microarea_name].some(v=>!!v&&fold(v).includes(term));
  if(matches)found.push({label:sheet.label,feature:f,index});
  if(found.length>=12)return found;
 }
 return found;
}
export function MapSearch({sheets,records,display,select,filterPending,fieldLots=false}:{sheets:Sheet[];records:ReadonlyMap<string,MapRecord>;display:(label:string)=>string;select:(p:MapPick)=>void;filterPending?:ReadonlySet<string>;fieldLots?:boolean}){
 const [query,setQuery]=useState(""),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const results=useMemo(()=>searchFeatures(sheets,query,records,filterPending),[sheets,query,records,filterPending]);
 const pick=(p:MapPick)=>{select(p);setOpen(false);setQuery("");setActive(0)};
 return <div className="m03-search">
  <div className="m03-search-field"><Search size={20}/><input type="search" role="combobox" aria-label="Buscar no mapa" aria-expanded={open&&!!query.trim()} aria-controls="m03-search-results" aria-activedescendant={open&&results.length?"m03-result-"+Math.min(active,results.length-1):undefined} placeholder={fieldLots?"Buscar lote pelo número":"Buscar nº do elemento, registro ou texto"} value={query} disabled={!sheets.length} onChange={e=>{setQuery(e.target.value);setOpen(true);setActive(0)}} onFocus={()=>setOpen(true)} onKeyDown={e=>{if(e.key==="Escape"){setOpen(false);return;}if(e.key==="ArrowDown"){e.preventDefault();setOpen(true);setActive(n=>Math.min(Math.max(0,results.length-1),n+1));}if(e.key==="ArrowUp"){e.preventDefault();setActive(n=>Math.max(0,n-1));}if(e.key==="Enter"){e.preventDefault();if(results.length)pick(results[Math.min(active,results.length-1)]);}}}/>{query&&<button type="button" aria-label="Limpar busca" onClick={()=>{setQuery("");setOpen(false)}}><X size={16}/></button>}</div>
  {open&&query.trim()&&<div id="m03-search-results" className="m03-search-results" role="listbox" aria-label="Resultados no mapa">{results.length?results.map((p,i)=><button type="button" key={p.label+":"+p.index} id={"m03-result-"+i} role="option" aria-selected={i===active} onClick={()=>pick(p)}><strong>{fieldLots&&p.label==="Lotes_Urbanos"?"Lote "+elementNumber(p.feature,p.index):featureTitle(p.label,p.feature,p.index,display)}</strong><small>{[records.get(featureKey(p.label,p.feature.source))?.microarea_name??p.feature.text??display(p.label),(code=>code&&!/^(?:LOT-|EDI-)?[0-9a-f-]{36}$/i.test(code)?code:null)(records.get(featureKey(p.label,p.feature.source))?.registry_code)].filter(Boolean).join(" · ")}</small></button>):<p role="status">{fieldLots?"Nenhum lote encontrado nesta área.":"Nenhum elemento localizado nas camadas visíveis."}</p>}</div>}
 </div>;
}
