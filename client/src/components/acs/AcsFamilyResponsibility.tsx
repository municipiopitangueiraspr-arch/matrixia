import {useRef,useState} from "react";
import {supabase} from "@/lib/supabase";
import type {FieldFamily} from "@/lib/acsFieldDrafts";
const labels:Record<string,string>={SPOUSE:"Cônjuge ou companheiro(a)",CHILD:"Filho(a)",PARENT:"Pai ou mãe",MEMBER:"Outro integrante",OTHER:"Outro vínculo",RESPONSIBLE:"Responsável"};
export function AcsFamilyResponsibility({family,onDone,onClose}:{family:FieldFamily;onDone:()=>void;onClose:()=>void}){
 const [newResponsible,setNewResponsible]=useState(""),[relations,setRelations]=useState<Record<string,string>>({}),[step,setStep]=useState(0),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
 const op=useRef<{key:string;id:string}|null>(null);
 const others=family.members.filter(m=>m.id!==newResponsible),member=step>0&&step<=others.length?others[step-1]:null,isReason=step===others.length+1,review=step===others.length+2,total=others.length+3;
 async function save(){if(busy||!newResponsible||reason.trim().length<3||others.some(m=>!relations[m.id]))return;setError("");setBusy(true);const args={p_family:family.id,p_expected:family.version,p_relationships:{...relations,[newResponsible]:"RESPONSIBLE"},p_reason:reason.trim()};const key=JSON.stringify(args);if(op.current?.key!==key)op.current={key,id:crypto.randomUUID()};
 try{const r=await supabase.rpc("health_acs_change_family_responsibility",{...args,p_operation:op.current.id});if(r.error)throw r.error;if(r.data?.status!=="EFETIVADO")throw new Error();setDone(true)}catch(e){setError((e as {code?:string})?.code==="40001"?"A família mudou. Reabra a revisão e confira os integrantes.":"Não foi possível confirmar. Confira se existem revisões de vínculo pendentes.")}finally{setBusy(false)}}
 if(done)return <section role="status"><p>Responsável e vínculos atualizados; histórico preservado.</p><button onClick={onDone}>Voltar à família</button></section>;
 return <section className="acs-journey-card" aria-label="Alterar responsável familiar"><h4>Alterar responsável familiar</h4><p>Passo {step+1} de {total}</p>
 {step===0&&<label>Quem será a pessoa responsável agora?<select value={newResponsible} onChange={e=>{setNewResponsible(e.target.value);setRelations({})}}><option value="">Escolha</option>{family.members.filter(m=>!m.responsible).map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</select></label>}
 {member&&<label>Qual o vínculo de {member.name} com a nova pessoa responsável?<select value={relations[member.id]??""} onChange={e=>setRelations(old=>({...old,[member.id]:e.target.value}))}><option value="">Escolha</option>{Object.entries(labels).filter(([k])=>k!=="RESPONSIBLE").map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>}
 {isReason&&<label>Por que a responsabilidade mudou?<textarea maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
 {review&&<><h5>Confira os novos vínculos</h5><ul>{family.members.map(m=><li key={m.id}>{m.name} · {m.id===newResponsible?labels.RESPONSIBLE:labels[relations[m.id]]}</li>)}</ul><p>{reason}</p><button disabled={busy} onClick={save}>Confirmar alteração</button></>}
 {error&&<p role="alert">{error}</p>}{!review&&<button disabled={busy||(step===0&&!newResponsible)||(!!member&&!relations[member.id])||(isReason&&reason.trim().length<3)} onClick={()=>setStep(s=>s+1)}>Continuar</button>}{step>0&&<button disabled={busy} onClick={()=>setStep(s=>s-1)}>Voltar pergunta</button>}<button disabled={busy} onClick={onClose}>Cancelar</button></section>;
}
