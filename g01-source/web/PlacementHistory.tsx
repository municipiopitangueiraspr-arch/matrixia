import { useEffect, useState } from "react";
import { api } from "./api";
import { roleNames } from "./Profile";
type LinkRecord={id:string;role:string;section:string|null;unit_name:string|null;recorded_at:string;opened_at:string|null;closed_at:string|null;close_reason:string|null;closed_departments:string[]|null};
type OriginRecord={id:string;placement_id:string;section:string|null;valid_from:string;valid_until:string|null;reason:string;close_reason:string|null};
const date=(value:string|null)=>{if(!value)return "Não registrado";const d=new Date(value);return Number.isNaN(d.getTime())?"Data indisponível":new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(d)};
export function PlacementHistory({subject}:{subject:string}){
 const [data,setData]=useState<{links:LinkRecord[];origins:OriginRecord[]}>(),[error,setError]=useState("");
 useEffect(()=>{let current=true;setData(undefined);setError("");api("account_placement_history",{subject}).then(r=>{if(current&&Array.isArray(r?.links)&&Array.isArray(r?.origins))setData(r);else if(current)setError("Histórico indisponível.")}).catch(()=>{if(current)setError("Não foi possível consultar o histórico.")});return()=>{current=false}},[subject]);
 if(error)return <p role="alert">{error}</p>;
 if(!data)return <p role="status">Consultando histórico de lotações…</p>;
 return <section className="org-detail-row" aria-label="Histórico de lotações"><h3>Origens funcionais registradas</h3>{data.origins.length?data.origins.map(o=><div key={o.id} className="org-detail-row"><strong>{o.section||"Secretaria não disponível"} · {o.valid_until?"Encerrada":"Vigente"}</strong><span>Início: {date(o.valid_from)}{o.valid_until?" · Encerramento: "+date(o.valid_until):""}</span><span>Motivo: {o.reason}</span>{o.close_reason&&<span>Encerramento: {o.close_reason}</span>}</div>):<p>Nenhuma origem comprovada registrada.</p>}
 <h3>Vínculos institucionais</h3>{data.links.length?data.links.map(r=><div key={r.id} className="org-detail-row"><strong>{r.section||"Papel global"} · {roleNames[r.role]||r.role}</strong>{r.unit_name&&<span>{r.unit_name}</span>}<span>{r.closed_at?"Encerrado: "+date(r.closed_at):"Vigente"} · Início: {date(r.opened_at)}</span>{!r.opened_at&&<span>Vínculo preexistente. Registro da evidência: {date(r.recorded_at)}.</span>}{r.close_reason&&<span>Motivo: {r.close_reason}</span>}</div>):<p>Nenhum vínculo registrado.</p>}</section>
}
