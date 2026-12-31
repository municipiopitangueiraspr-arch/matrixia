import {useEffect,useRef,useState} from "react";
export type CatalogVersion={code:string;state:string;current_version:number|null;version:number;label:string;available:boolean};
type OfferSummary={label:string;version:number;destination:string;starts_at:string;ends_at:string;active_units:number;available:boolean};
export type SecretaryOffer={id:string;label:string;version:number;destination:string;destination_code:string;available:boolean;starts_at:string;ends_at:string;units:{id:string;label:string}[]};
export type LifecycleOption={code:string;version:number;label:string;state:string;op:"suspend"|"resume_review"|"block"|"retire"};
export type WithdrawOption={id:string;label:string;version:number;destination:string};
export type PrivateSummary={admin:boolean;managed:string[];catalog:CatalogVersion[];offers:OfferSummary[];as_of:string;managed_destinations?:{code:string;label:string}[];lifecycle_options?:LifecycleOption[];withdraw_options?:WithdrawOption[];secretary_offers?:SecretaryOffer[];draft_options?:{code:string;version:number;label:string;contract_key:string}[];destinations?:{code:string;label:string;units:{id:string;label:string}[]}[]};
const states:Record<string,string>={development:"Em preparação",published:"Publicada",updating:"Atualização em preparação",suspended:"Suspensa",retired:"Encerrada"};
export function PrivateJourneySummary({load,sectionName}:{load:()=>Promise<PrivateSummary>;sectionName:(code:string)=>string}){
 const [snapshot,set]=useState<PrivateSummary|null>(null),[status,setStatus]=useState("Consultando…"),[busy,setBusy]=useState(true);
 const seq=useRef(0);
 async function refresh(){
  const request=++seq.current;setBusy(true);set(null);setStatus("Consultando…");
  try{const value=await load();if(seq.current!==request)return;set(value);setStatus("");}
  catch{if(seq.current===request)setStatus("Não foi possível confirmar as informações disponíveis. Atualize para consultar novamente.");}
  finally{if(seq.current===request)setBusy(false)}
 }
 useEffect(()=>{void refresh();return()=>{seq.current++}},[load]);
 return <section className="card g03-management" aria-label="Consulta de jornadas" aria-busy={busy}>
 <header><h2>Jornadas disponibilizadas</h2><button type="button" disabled={busy} onClick={()=>void refresh()}>Atualizar consulta</button></header>
 <p>Consulte versões e ofertas. A disponibilidade não concede acesso automaticamente.</p>
 {status&&<p role="status">{status}</p>}
 {snapshot&&<>
 {snapshot.admin&&<section><h3>Catálogo e versões</h3>{snapshot.catalog.length?snapshot.catalog.map(c=><div className="g03-row" key={c.code+":"+c.version}><span>{c.label} · Versão {c.version}</span><span>{c.available?states[c.state]||"Em revisão":"Indisponível"}{c.current_version===c.version?" · Versão atual":""}</span></div>):<p>Nenhuma versão disponível para consulta.</p>}</section>}
 <section><h3>Disponibilização institucional</h3>{snapshot.offers.length?snapshot.offers.map((o,i)=><div className="g03-row" key={i}><span>{o.label} · Versão {o.version}<small> · {sectionName(o.destination)}</small></span><span>{o.available?"Disponível":"Indisponível"} · {o.active_units} {o.active_units===1?"unidade ativa":"unidades ativas"}</span></div>):<p>Nenhuma oferta disponível para consulta.</p>}</section>
 </>}
 </section>;
}
