import type {ReactNode} from "react";
import {StatusVisual,type StatusTone} from "./StatusVisual";
type Bucket="overdue"|"today"|"future"|"unknown";
const order:Bucket[]=["overdue","today","future","unknown"];
const labels:Record<Bucket,{label:string;tone:StatusTone}>={overdue:{label:"Atrasados",tone:"attention"},today:{label:"Hoje",tone:"attention"},future:{label:"Futuros",tone:"neutral"},unknown:{label:"Data a conferir",tone:"error"}};
// Classification follows the factual civil day returned by the backend, never browser time.
export function agendaBucket(value:unknown,today:unknown):Bucket{
 const valid=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!valid(value)||!valid(today))return "unknown";
 return value<today?"overdue":value===today?"today":"future";
}
export function agendaTone<T>(rows:T[],today:unknown,date:(row:T)=>unknown):StatusTone{
 const buckets=rows.map(row=>agendaBucket(date(row),today));
 return buckets.includes("unknown")?"error":buckets.some(k=>k==="overdue"||k==="today")?"attention":"neutral";
}
export function groupAgenda<T>(rows:T[],today:unknown,date:(row:T)=>unknown){
 const groups:Record<Bucket,T[]>={overdue:[],today:[],future:[],unknown:[]};
 for(const row of rows)groups[agendaBucket(date(row),today)].push(row);
 return order.filter(k=>groups[k].length>0).map(k=>({kind:k,...labels[k],rows:groups[k]}));
}
export function AgendaDateGroups<T>({rows,today,date,render,emptyText}:{rows:T[];today:unknown;date:(row:T)=>unknown;render:(row:T)=>ReactNode;emptyText:string}){
 const groups=groupAgenda(rows,today,date);
 if(!groups.length)return <p className="acs-empty">{emptyText}</p>;
 return <div className="field-agenda-groups">{groups.map(g=><section className="field-agenda-group" key={g.kind} aria-label={g.label}><h3><StatusVisual tone={g.tone}>{g.label} · {g.rows.length}</StatusVisual></h3>{g.rows.map(render)}</section>)}</div>;
}
