import {useAcsGovernance} from "./AcsGovernanceContext";
import {useEffect,useRef,useState} from "react";
import {listMoveTargets,recordMovement,type FieldMember,type MoveTarget,type MovementKind} from "@/lib/acsFieldDrafts";
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export const movementLabel=(k:string)=>({TRANSFERENCIA:"Transferência",SAIDA:"Saída",OBITO:"Relato de óbito"} as Record<string,string>)[k]??k;
export function AcsMovementPanel({member,members,onDone,onCancel}:{member:FieldMember;members:FieldMember[];onDone:()=>void;onCancel:()=>void}){
 const can=useAcsGovernance();
 const [kind,setKind]=useState<MovementKind>(can("acs.cadastro.movimentar")?"TRANSFERENCIA":"OBITO"),[targets,setTargets]=useState<MoveTarget[]>([]),[target,setTarget]=useState(""),[relationship,setRelationship]=useState("MEMBER"),[replacement,setReplacement]=useState(""),[date,setDate]=useState(today()),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[error,setError]=useState(""),[result,setResult]=useState(""),[step,setStep]=useState(0);
 const steps=["tipo",...(kind==="TRANSFERENCIA"?["destino"]:[]),...(member.responsible&&members.some(m=>m.id!==member.id)?["responsavel"]:[]),...(kind==="OBITO"?["data"]:[]),"motivo","revisao"];
 const current=steps[step];
 const operation=useRef<{hash:string;id:string}|null>(null);
 const other=members.filter(m=>m.id!==member.id),requiresReplacement=member.responsible&&other.length>0;
 useEffect(()=>{let alive=true;if(kind==="TRANSFERENCIA"){listMoveTargets(member.id).then(x=>{if(alive)setTargets(x)}).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Destinos indisponíveis.");});}return()=>{alive=false};},[kind,member.id]);
 async function save(){
  if(!navigator.onLine){setError("Reconecte para gravar.");return;}
  if(!confirmed||busy||reason.trim().length<3||(requiresReplacement&&!replacement)||(kind==="TRANSFERENCIA"&&!target))return;
  const values=[member.id,kind,target,relationship,replacement,date,reason.trim()],hash=JSON.stringify(values);if(operation.current?.hash!==hash)operation.current={hash,id:crypto.randomUUID()};
  setBusy(true);setError("");
  try{const r=await recordMovement(operation.current.id,member.id,kind,kind==="TRANSFERENCIA"?target:null,kind==="TRANSFERENCIA"?relationship:null,requiresReplacement?replacement:null,kind==="OBITO"?date:null,reason.trim());setResult(r.status==="PENDENTE"?"Relato enviado. O cadastro permanece ativo até decisão da Secretaria.":"Movimento registrado com histórico preservado.");}catch(e){setError(e instanceof Error?e.message:"Não foi possível gravar.");}finally{setBusy(false);}
 }
 if(result)return <section role="status"><p>{result}</p><button onClick={onDone}>Voltar à família</button></section>;
 return <section className="acs-journey-card" aria-label="Movimentação de integrante"><h4>{member.name}</h4><p>Passo {step+1} de {steps.length}</p>
 {current==="tipo"&&<label>O que aconteceu?<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as MovementKind);setTarget("");setConfirmed(false);setError("");}}>{can("acs.cadastro.movimentar")&&<><option value="TRANSFERENCIA">Mudou para outra família da minha microárea</option><option value="SAIDA">Não mora mais aqui</option></>}{can("acs.cadastro.obito")&&<option value="OBITO">Foi relatado um falecimento</option>}</select></label>}
 {current==="destino"&&<><label>Família de destino<select value={target} onChange={e=>{setTarget(e.target.value);setConfirmed(false)}}><option value="">Escolha</option>{targets.map(t=><option key={t.id} value={t.id}>{t.reference} · {t.household}{t.lot?" · "+t.lot:""}</option>)}</select></label><label>Vínculo na nova família<select value={relationship} onChange={e=>{setRelationship(e.target.value);setConfirmed(false)}}><option value="MEMBER">Integrante</option><option value="RESPONSIBLE">Responsável</option><option value="SPOUSE">Cônjuge</option><option value="CHILD">Filho(a)</option><option value="PARENT">Pai/mãe</option><option value="OTHER">Outro</option></select></label></>}
 {current==="responsavel"&&<label>Quem será responsável pela família anterior?<select value={replacement} onChange={e=>{setReplacement(e.target.value);setConfirmed(false)}}><option value="">Escolha</option>{other.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
 {current==="data"&&<label>Data relatada<input type="date" value={date} max={today()} onChange={e=>{setDate(e.target.value);setConfirmed(false)}}/></label>}
 {current==="motivo"&&<label>Qual é o motivo ou informação recebida?<textarea value={reason} maxLength={1000} onChange={e=>{setReason(e.target.value);setConfirmed(false)}}/></label>}
 {error&&<p role="alert">{error}</p>}
 {current==="revisao"&&<><h4>Confira a movimentação</h4><p>{movementLabel(kind)} · {reason}</p>{kind==="TRANSFERENCIA"&&<p>Destino: {targets.find(t=>t.id===target)?.reference||"Não selecionado"} · {targets.find(t=>t.id===target)?.household}</p>}{requiresReplacement&&<p>Novo responsável: {other.find(m=>m.id===replacement)?.name}</p>}{kind==="OBITO"&&<p>Data relatada: {date}</p>}{confirmed?<><p>{kind==="OBITO"?"Somente a Secretaria pode confirmar o óbito.":"O vínculo atual será encerrado e o histórico será mantido."}</p><button className="acs-primary" disabled={busy} onClick={save}>{busy?"Gravando...":"Confirmar registro"}</button></>:<button disabled={busy||reason.trim().length<3||(requiresReplacement&&!replacement)||(kind==="TRANSFERENCIA"&&!target)} onClick={()=>setConfirmed(true)}>Revisar e confirmar</button>}</>}
 {current!=="revisao"&&<button className="acs-primary" disabled={busy||(current==="destino"&&!target)||(current==="responsavel"&&!replacement)||(current==="data"&&(!date||date>today()))||(current==="motivo"&&reason.trim().length<3)} onClick={()=>{setConfirmed(false);setStep(s=>s+1)}}>Continuar</button>}
 {step>0&&<button disabled={busy} onClick={()=>{setConfirmed(false);setStep(s=>s-1)}}>Voltar pergunta</button>}
 <button disabled={busy} onClick={onCancel}>Cancelar</button></section>;
}
