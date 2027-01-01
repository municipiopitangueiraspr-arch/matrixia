import {CheckCircle2,AlertTriangle,XCircle,Info,Circle,ArrowRight} from "lucide-react";
import type {ReactNode} from "react";
export type StatusTone="success"|"attention"|"error"|"neutral"|"info";
// Domain values only; no interpretation of medical observations, diagnosis or severity.
export function operationalTone(state:unknown):StatusTone{
 switch(String(state??"").toLowerCase()){
 case "completed":case "complete":case "closed":case "resolved":case "confirmed":case "inspected":case "delivered":case "applied":case "counted":case "published":case "verified":case "realizada":case "disembarked":case "boarded":case "accepted":case "authorized":return "success";
 case "requested":case "new":case "queued":case "waiting":case "pending":case "partial":case "returned":case "resubmitted":case "attempted":case "absent":case "missing":case "notified":case "ausente":case "recusa":case "not_located":case "requested_return":case "overdue":case "refused":case "pending_review":return "attention";
 case "failed":case "error":case "invalid":case "no_access":case "denied":case "rejected":case "blocked":return "error";
 case "active":case "investigating":case "planned":case "departed":case "triaged":case "scheduled":case "rescheduled":case "booked":case "arrived":case "in_encounter":case "called_triage":case "called_consultation":case "called_vaccination":case "collected":return "info";
 default:return "neutral"; // cancellation/unknown is not a failure
 }
}
const icons={success:CheckCircle2,attention:AlertTriangle,error:XCircle,neutral:Circle,info:Info};
export function StatusVisual({tone,children,className=""}:{tone:StatusTone;children:ReactNode;className?:string}){
 const Icon=icons[tone];return <span className={"status-visual status-"+tone+" "+className}><Icon size={15} aria-hidden="true"/><span>{children}</span></span>;
}
export function acsLotTone(households:unknown,useKind:unknown):"assigned"|"neutral"|"pending"{
 if(Number(households)>0)return "assigned";
 return ["commercial","public","vacant","other"].includes(String(useKind))?"neutral":"pending";
}
export type DeskAttention={title:string;summary:string;actionLabel:string;onAction:()=>void;tone?:StatusTone};
export function AttentionCard({attention}:{attention:DeskAttention}){
 const tone=attention.tone??"attention";return <section className={"mia-attention mia-attention--"+tone} aria-label={tone==="attention"?"Atenção necessária":attention.title}><div><StatusVisual tone={tone}>{tone==="attention"?"Atenção":tone==="info"?"Em andamento":tone==="error"?"Impedimento":tone==="success"?"Confirmado":"Trabalho do dia"}</StatusVisual><strong>{attention.title}</strong><small>{attention.summary}</small></div><button type="button" onClick={attention.onAction}>{attention.actionLabel}<ArrowRight size={17}/></button></section>;
}
