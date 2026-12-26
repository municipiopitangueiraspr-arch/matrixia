import {useEffect,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {MiaAvatar} from "../Mia";
import type {GovIntent} from "./intent";
import type {GovUser,Effective} from "./service";
import type {GovernanceInvite} from "@/lib/governanceInvites";
import * as api from "./g03IdentityService";
import type {IdentityReview,QueueItem,CredentialStatus,RequestReview} from "./g03IdentityService";
import "./governance.css";
type Props={user:User;intent:GovIntent;online:boolean;onClose:(completed?:boolean)=>void};
type Step="search"|"choose"|"details"|"edit"|"review"|"result"|"paused"|"cancelled";
type Action="active"|"queue"|"delivery"|"approve"|"reject"|"tasks";
const states:Record<CredentialStatus["state"],string>={SUSPENDED:"Conta suspensa",ACTIVE:"Conta ativa",TEMPORARY:"Senha provisória / primeiro acesso pendente",INVITED:"Convite pendente",FIRST_ACCESS:"Primeiro acesso incompleto"};
const queueLabels:Record<QueueItem["action"],string>={AGUARDAR:"Aguardando conclusão. Atualize após dez minutos.",LIBERAR_RESERVA:"Reserva sem identidade criada; liberar para novo cadastro.",RECUPERAR:"Identidade localizada; recuperar somente dados institucionais originais.",REEMITIR:"Primeiro acesso pendente; a nova senha invalida a anterior.",BLOQUEADO:"Identidade conflitante. Não será substituída."};
const queueActions:Record<QueueItem["action"],string>={AGUARDAR:"Aguardar",LIBERAR_RESERVA:"Liberar reserva",RECUPERAR:"Recuperar cadastro",REEMITIR:"Gerar nova senha provisória",BLOQUEADO:"Bloqueado"};
const localTime=(value?:string|null)=>value?new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Não informado";
const normalize=(v:string)=>v.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
export function G03IdentityJourney({user,intent,online,onClose}:Props){
 const kind=String(intent.action),activation=kind==="activation",credentials=kind==="credentials",readOnly=Boolean(intent.readOnly);
 const [step,setStep]=useState<Step>("search");
 const [query,setQuery]=useState(intent.email||intent.name),[users,setUsers]=useState<GovUser[]>([]),[invites,setInvites]=useState<GovernanceInvite[]>([]),[queue,setQueue]=useState<QueueItem[]>([]);
 const [selected,setSelected]=useState<GovUser|null>(null),[identity,setIdentity]=useState<IdentityReview|null>(null),[credential,setCredential]=useState<CredentialStatus|null>(null),[queueItem,setQueueItem]=useState<QueueItem|null>(null),[request,setRequest]=useState<RequestReview|null>(null);
 const [taskIds,setTaskIds]=useState<string[]>([]),[nextActive,setNextActive]=useState<boolean|undefined>(intent.desiredActive),[action,setAction]=useState<Action|null>(null),[reason,setReason]=useState(""),[latch,setLatch]=useState("");
 const [secret,setSecret]=useState<{password:string;expires:string}|null>(null),[reveal,setReveal]=useState(false),[effective,setEffective]=useState<Effective[]|null>(null);
 const [message,setMessage]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const live=useRef(true),pending=useRef(false),heading=useRef<HTMLHeadingElement>(null),searchInput=useRef<HTMLInputElement>(null);
 const target=selected?.user_id;
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[user.id]);
 useEffect(()=>{heading.current?.focus();},[step]);
 useEffect(()=>{if(!online){setLatch("");setReveal(false);setSecret(null);setError("Sem conexão. Nenhuma gravação será enfileirada.");if(step==="review")setStep("edit");}},[online]);
 const canAct=!busy&&online&&!readOnly;
 const invalidate=()=>{setLatch("");setError("");setMessage("");setSecret(null);setReveal(false);setEffective(null);};
 const clearSelection=()=>{invalidate();setSelected(null);setIdentity(null);setCredential(null);setQueueItem(null);setRequest(null);setTaskIds([]);setReason("");setAction(null);};
 const start=()=>{clearSelection();setUsers([]);setInvites([]);setQueue([]);setUncertain(false);setStep("search");};
 async function perform(work:()=>Promise<void>){
  if(pending.current||!online)return;
  pending.current=true;setBusy(true);setError("");
  try{await work()}catch(e){if(live.current)setError(api.govError(e).message)}finally{pending.current=false;if(live.current)setBusy(false)}
 }
 async function search(){
  if(pending.current||!online)return;
  clearSelection();setUncertain(false);
  await perform(async()=>{
   if(!activation&&!credentials){const data=await api.loadRequests(user.id);if(live.current){setInvites(query.trim()?data.filter(x=>normalize(x.invitee_name+" "+x.invitee_email).includes(normalize(query.trim()))):data);setStep("choose");}return;}
   // Credential queue may include a reservation with no public identity yet.
   const items=credentials?await api.loadQueue(user.id):[];
   const result=query.trim()?await api.searchAccounts(user.id,query):{users:[],pending:[],complete:true};
   if(live.current){setQueue(items.filter(q=>!query.trim()||normalize(q.name+" "+q.email).includes(normalize(query.trim()))));setUsers(result.users);setInvites(result.pending);setStep("choose");if(!result.complete)setMessage("Consulta incompleta. Não é possível concluir ausência.");}
  });
 }
 useEffect(()=>{if(online&&!activation&&!credentials)void search()},[user.id]);
 function selectUser(u:GovUser){
  clearSelection();setSelected(u);
  void perform(async()=>{const s=activation?await api.identityReview(user.id,u.user_id):null;const c=credentials?await api.loadCredentialStatus(user.id,u.user_id):null;
   if(live.current){setIdentity(s);setCredential(c);setStep("details");}});
 }
 function selectRequest(id:string){
  clearSelection();
  void perform(async()=>{const r=await api.loadRequestReview(user.id,id);if(live.current){setRequest(r);setTaskIds(r.tasks.filter(t=>t.valid&&t.active).map(t=>t.id));setStep("details");}});
 }
 function selectQueue(item:QueueItem){clearSelection();setQueueItem(item);setStep("details")}
 function chooseAction(a:Action){if(!canAct)return;invalidate();setAction(a);setReason("");setStep("edit")}
 function key(){return JSON.stringify([action,target,identity?.token,credential?.token,queueItem,request?.token,taskIds.slice().sort(),nextActive,reason.trim()])}
 function review(){if(!canAct||!action||!api.validReason(reason))return;setLatch(key());setStep("review")}
 async function reconcile(){
  invalidate();
  await perform(async()=>{
   if(activation&&target){const r=await api.identityReview(user.id,target);if(live.current){setIdentity(r);setEffective(await api.loadEffective(user.id,target));setStep("details");}}
   else if(credentials&&target){const c=await api.loadCredentialStatus(user.id,target);if(live.current){setCredential(c);setStep("details");}}
   else if(credentials&&queueItem){const q=await api.loadQueue(user.id);const item=q.find(x=>x.request_id===queueItem.request_id);if(live.current){setQueue(q);setQueueItem(item||null);setStep(item?"details":"choose");}}
   else if(request){const r=await api.loadRequestReview(user.id,request.id);if(live.current){setRequest(r);setTaskIds(r.tasks.filter(t=>t.valid&&t.active).map(t=>t.id));setStep("details");}}
   if(live.current){setUncertain(false);setMessage("Estado reconsultado. Nenhuma operação foi repetida.");}
  });
 }
 async function confirm(){
  if(!canAct||!latch||latch!==key()||step!=="review"||pending.current)return;
  setLatch("");setMessage("");setSecret(null);setReveal(false);setUncertain(false);
  pending.current=true;setBusy(true);setError("");
  let writeAccepted=false;
  try{
   if(action==="active"&&target&&identity&&nextActive!==undefined){
    const r=await api.applyActive(user.id,target,identity,nextActive,reason);writeAccepted=true;
    if(live.current)setMessage(r.already?"A conta já está no estado desejado; nenhuma alteração adicional.":"Alteração de conta confirmada pelo servidor.");
    const after=await api.identityReview(user.id,target);
    if(after.active!==nextActive)throw new Error();
    const access=await api.loadEffective(user.id,target);
    if(!nextActive&&access.length)throw new Error();
    if(live.current){setIdentity(after);setEffective(access);}
   }else if(action==="queue"&&queueItem){
    const r=await api.applyQueue(user.id,queueItem,reason);writeAccepted=true;
    if(live.current){if(r.temporary_password&&r.credential_expires_at){setSecret({password:r.temporary_password,expires:r.credential_expires_at});setMessage("Nova senha provisória criada. A anterior deixou de ser válida. Abra a área protegida para entregar ao usuário.");}
     else setMessage(r.action==="RESERVA_LIBERADA"?"Reserva liberada. Um novo cadastro poderá ser iniciado.":r.action==="REEMISSAO_NECESSARIA"?"Cadastro recuperado. A senha anterior não pode ser recuperada; reemita em nova revisão.":r.action==="CONTA_RECUPERADA"?"Conta recuperada sem atribuição de acesso.":"Cadastro institucional recuperado.");}
    const q=await api.loadQueue(user.id);if(live.current)setQueue(q);
   }else if(action==="delivery"&&credential&&target){
    await api.applyDelivery(user.id,target,credential,reason);writeAccepted=true;
    if(live.current)setMessage("Solicitação de envio aceita pelo serviço. Entrega ao destinatário não comprovada.");
    const c=await api.loadCredentialStatus(user.id,target);if(live.current)setCredential(c);
   }else if((action==="approve"||action==="reject"||action==="tasks")&&request){
    const r=await api.applyRequest(user.id,request,action,reason,taskIds);writeAccepted=true;
    if(live.current)setMessage(action==="tasks"?"Revisão das jornadas registrada. A solicitação ainda precisa de uma decisão própria.":action==="approve"?"Aprovação aceita pelo serviço. O primeiro acesso e a entrega de e-mail são independentes.":"Recusa registrada.");
    const after=await api.loadRequestReview(user.id,request.id);
    if(after.status!==r.status)throw new Error();
    if(live.current){setRequest(after);setTaskIds(after.tasks.filter(t=>t.active&&t.valid).map(t=>t.id));}
   }else throw new Error();
  }catch(e){if(live.current){setUncertain(true);setError(writeAccepted?"O serviço confirmou a alteração, mas a conferência posterior não terminou. Consulte antes de repetir.":api.govError(e).message);if(!writeAccepted)setMessage("Resultado não confirmado. Não repetirei a operação automaticamente.");}}
  finally{pending.current=false;if(live.current){setBusy(false);setStep("result");}}
 }
 const description=action==="active"?(nextActive?"Reativar a conta (não renova permissões vencidas).":"Suspender a conta, preservando histórico e bloqueando acessos."):action==="queue"&&queueItem?queueLabels[queueItem.action]:action==="delivery"?credential?.can_resend?"Reenviar convite para o mesmo endereço.":"Solicitar redefinição ao endereço confirmado.":action==="approve"?request?.invitation_sent_at?"Aprovar as concessões do convite já enviado, sem reenviar.":"Aprovar a solicitação e iniciar o convite com as concessões pendentes.":action==="reject"?"Recusar apenas esta solicitação. Nenhuma identidade será apagada.":"Salvar somente a revisão de jornadas desta solicitação.";
 const title=activation?"Ativar ou suspender conta":credentials?"Recuperar acesso e convites":"Analisar solicitações de acesso";
 return <section className="mia-gov" aria-label="Jornada guiada da Governança" data-gov-action={kind}>
  <header className="mia-gov-header"><MiaAvatar inline caption={false}/><div><strong>Governança com MIA</strong><small>{title}</small></div>{step==="result"&&!uncertain&&<button disabled={busy} onClick={()=>{setSecret(null);setReveal(false);onClose(true)}}>Concluir atividade</button>}</header>
  <div className="mia-gov-grid"><div className="mia-gov-main" role="region" aria-label="Etapa da atividade">
   <h2 ref={heading} tabIndex={-1}>{{search:activation?"Quem vamos consultar?":credentials?"Qual conta ou convite vamos verificar?":"Quem aguarda liberação?",choose:"Escolha o cadastro correto",details:"Confira a situação atual",edit:"Qual o motivo desta operação?",review:"Confira antes de confirmar",result:"Resultado da atividade",paused:"Atividade pausada",cancelled:"Atividade encerrada"}[step]}</h2>
   {busy&&<p role="status">Confirmando dados com o servidor…</p>}{error&&<p role="alert" className="mia-gov-error">{error}</p>}{message&&<p role="status">{message}</p>}
   {step==="search"&&<><label>Nome ou e-mail institucional<input ref={searchInput} value={query} onChange={e=>{setQuery(e.target.value);setLatch("")}} disabled={busy}/></label><button disabled={!online||busy||activation&&!query.trim()} onClick={()=>void search()}>Consultar</button></>}
   {step==="choose"&&<>
    {users.map(u=><button key={u.user_id} className="mia-gov-person" disabled={busy||!online} onClick={()=>selectUser(u)}><strong>{u.name||"Sem nome"}</strong><small>{credentials?api.maskEmail(u.email):u.email} · {u.ativo===false?"Suspensa":u.primeiro_acesso?"Primeiro acesso pendente":"Ativa"}</small></button>)}
    {queue.map(q=><button key={q.request_id} className="mia-gov-person" disabled={busy} onClick={()=>selectQueue(q)}><strong>{q.name}</strong><small>{api.maskEmail(q.email)} · {queueActions[q.action]}</small></button>)}
    {invites.map(i=>activation||credentials?<article key={i.id}><b>{i.invitee_name}</b><p>{api.maskEmail(i.invitee_email)} · solicitação em análise. {i.invitation_sent_at?"Convite já enviado.":"Convite ainda não enviado."}</p></article>:<button key={i.id} className="mia-gov-person" disabled={!online||busy} onClick={()=>selectRequest(i.id)}><b>{i.invitee_name}</b><small>{api.maskEmail(i.invitee_email)} · {i.invitation_sent_at?"Convite enviado":"Solicitação aguardando decisão"}</small></button>)}
    {!users.length&&!queue.length&&!invites.length&&<p>Nenhum registro nesta consulta.</p>}<button onClick={start} disabled={busy}>Nova consulta</button>
   </>}
   {step==="details"&&identity&&<><h3>{identity.name} · {identity.email}</h3><p>{identity.active?"Conta ativa":"Conta suspensa"} · {identity.pending?"Primeiro acesso pendente":"Primeiro acesso concluído"}</p><p>{identity.assignments} atribuição(ões) registrada(s). A suspensão mantém o histórico e impede o uso de sessões anteriores. A reativação não renova vigências nem concessões revogadas.</p>
    {identity.self&&identity.active&&<p>Esta é sua própria conta administrativa. A suspensão é protegida.</p>}
    {intent.desiredActive===identity.active&&<p>Esta conta já está no estado solicitado.</p>}
    {!identity.self&&identity.active&&<button disabled={!canAct||intent.desiredActive===true} onClick={()=>{setNextActive(false);chooseAction("active")}}>Revisar suspensão</button>}
    {!identity.active&&<button disabled={!canAct||intent.desiredActive===false} onClick={()=>{setNextActive(true);chooseAction("active")}}>Revisar reativação</button>}
   </>}
   {step==="details"&&credential&&selected&&<><h3>{selected.name}</h3><p>{api.maskEmail(selected.email)} · {states[credential.state]}</p>
    {credential.state==="INVITED"&&<p>{credential.expires_at?(Date.parse(credential.expires_at)<Date.now()?"Convite expirado.":"Convite dentro da validade.")+" Validade: "+localTime(credential.expires_at):"O prazo de validade não foi informado pelo serviço Auth; não posso afirmar que o convite expirou."}</p>}
    {credential.last_attempt&&<p>Última solicitação: {localTime(credential.last_attempt)}. {credential.last_accepted?"Aceita pelo serviço, entrega não comprovada.":"Resultado de envio ainda não confirmado."}</p>}
    {credential.can_resend&&<button disabled={!canAct} onClick={()=>chooseAction("delivery")}>Revisar reenvio do convite</button>}
    {credential.can_recover&&<button disabled={!canAct} onClick={()=>chooseAction("delivery")}>Revisar recuperação por e-mail</button>}
    {credential.state==="TEMPORARY"&&<p>Selecione o cadastro correspondente na fila para reemitir a senha.</p>}
   </>}
   {step==="details"&&queueItem&&<><h3>{queueItem.name}</h3><p>{api.maskEmail(queueItem.email)} · {queueLabels[queueItem.action]}</p>{queueItem.expires_at&&<p>Validade: {localTime(queueItem.expires_at)}</p>}
    {["RECUPERAR","LIBERAR_RESERVA","REEMITIR"].includes(queueItem.action)&&<button disabled={!canAct} onClick={()=>chooseAction("queue")}>Revisar {queueActions[queueItem.action].toLowerCase()}</button>}
   </>}
   {step==="details"&&request&&<><h3>{request.name} · {api.maskEmail(request.email)}</h3><p>Origem: {request.requested_by} · {localTime(request.requested_at)}</p><p>{request.status==="PENDING_ADMIN_APPROVAL"?(request.invitation_sent_at?"Convite já enviado; aguarda decisão sobre acesso":"Solicitação aguardando aprovação; convite ainda não enviado"):request.status==="APPROVED"?"Solicitação aprovada":request.status==="REJECTED"?"Solicitação recusada":"Envio ou processamento pendente"}</p>
    {request.accesses.map((a,i)=><article key={i}><b>{a.module_label||"Módulo indisponível"}</b><p>{a.role_label||"Papel indisponível"} · {a.unit_label||"Unidade indisponível"}</p></article>)}
    <h3>Jornadas solicitadas</h3>{request.tasks.length?request.tasks.map(t=><p key={t.id}>{t.label}{!t.valid?" · indisponível":""}</p>):<p>Nenhuma jornada solicitada.</p>}
    {request.status==="PENDING_ADMIN_APPROVAL"&&<><button disabled={!canAct} onClick={()=>chooseAction("tasks")}>Revisar jornadas</button><button disabled={!canAct||request.tasks.some(t=>!t.valid)} onClick={()=>chooseAction("approve")}>Revisar aprovação</button><button disabled={!canAct} onClick={()=>chooseAction("reject")}>Revisar recusa</button></>}
   </>}
   {step==="details"&&<button disabled={busy} onClick={start}>Nova consulta</button>}
   {step==="edit"&&<>
    {action==="tasks"&&request&&<fieldset><legend>Quais jornadas devem permanecer?</legend>{request.tasks.map(t=><label className="mia-gov-check" key={t.id}><input type="checkbox" checked={taskIds.includes(t.id)} disabled={!t.valid||!canAct} onChange={e=>{setLatch("");setTaskIds(prev=>e.target.checked?[...prev,t.id]:prev.filter(x=>x!==t.id))}}/>{t.label}{!t.valid?" (indisponível)":""}</label>)}</fieldset>}
    <p>{description}</p><label>Justificativa<textarea maxLength={400} disabled={!canAct} value={reason} onChange={e=>{setLatch("");setReason(e.target.value)}}/></label><button disabled={!canAct||!api.validReason(reason)} onClick={review}>Revisar operação</button><button disabled={busy} onClick={()=>{setLatch("");setStep("details")}}>Voltar à consulta</button>
   </>}
   {step==="review"&&<><p>{description}</p><p>Motivo: {reason}</p>{action==="tasks"&&request&&<p>Jornadas que permanecerão: {request.tasks.filter(t=>taskIds.includes(t.id)).map(t=>t.label).join(", ")||"nenhuma"}</p>}
    <button disabled={!canAct||!latch||latch!==key()} onClick={()=>void confirm()}>Confirmar {action==="active"?nextActive?"reativação":"suspensão":action==="approve"?"aprovação":action==="reject"?"recusa":action==="delivery"?"envio":action==="tasks"?"jornadas":"recuperação"}</button><button disabled={busy} onClick={()=>{setLatch("");setStep("edit")}}>Corrigir resumo</button>
   </>}
   {step==="result"&&<>
    {effective&&<><h3>Acesso efetivo conferido</h3>{effective.length?effective.map((e,i)=><p key={i}>{e.module_label} · {e.role_label} · {e.org_unit_name}</p>):<p>Nenhum acesso efetivo retornado.</p>}</>}
    {secret&&<section aria-label="Área protegida de entrega de credencial"><h3>Entrega individual protegida</h3><p>Validade: {localTime(secret.expires)}. Entregue apenas ao titular. A senha não fica no histórico da MIA.</p><button onClick={()=>setReveal(x=>!x)}>{reveal?"Ocultar senha":"Mostrar senha provisória"}</button>{reveal&&<label>Senha provisória<input type="text" readOnly autoComplete="off" value={secret.password}/></label>}<button onClick={()=>{setSecret(null);setReveal(false)}}>Encerrar exibição</button></section>}
    <button disabled={!online||busy} onClick={()=>{setSecret(null);setReveal(false);void reconcile()}}>{uncertain?"Consultar situação antes de repetir":"Consultar situação atual"}</button>
    <button disabled={busy} onClick={start}>Nova consulta</button>
   </>}
   {step==="cancelled"&&<button onClick={start}>Começar nova consulta</button>}
   
   
  </div><aside className="mia-gov-summary"><details open><summary>Resumo da atividade</summary><dl><dt>Pessoa</dt><dd>{identity?.name||selected?.name||queueItem?.name||request?.name||"Ainda não selecionada"}</dd><dt>Destino</dt><dd>{identity?identity.email:api.maskEmail(selected?.email||queueItem?.email||request?.email||"")}</dd><dt>Operação</dt><dd>{action?description:"Somente consulta"}</dd>{reason&&<><dt>Motivo</dt><dd>{reason}</dd></>}</dl></details></aside></div>
 </section>
}
