import {useEffect,useState,useRef} from "react";
import {supabase} from "@/lib/supabase";
type RequestRow={id:string;invitee_name:string;invitee_email:string;status:string;requested_at:string;invitation_sent_at:string|null};
type Context={units:{id:string;name:string}[];roles:{id:string;label:string}[];requests:RequestRow[]};
const statusLabel:Record<string,string>={PENDING_ADMIN_APPROVAL:"Aguardando administrador",SENDING:"Aprovado, envio em processamento",APPROVED:"Aprovado e vinculado",REJECTED:"Rejeitado",FAILED:"Envio não confirmado"};
export function DelegatedAccountRequestPanel({moduleId="census"}:{moduleId?:string}){
 const [ctx,setCtx]=useState<Context|null>(null),[name,setName]=useState(""),[email,setEmail]=useState(""),[unit,setUnit]=useState(""),[role,setRole]=useState(""),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const generation=useRef(0),writing=useRef(false);
 async function load(){
  const ticket=++generation.current;
  const r=await supabase.rpc("municipal_governance_delegate_context",{p_module_id:moduleId});
  if(ticket!==generation.current)return;
  if(r.error||!Array.isArray(r.data?.units)||!Array.isArray(r.data?.roles)||!Array.isArray(r.data?.requests)){setCtx(null);return;}
  setCtx(r.data);setUnit(x=>r.data.units.some((v:{id:string})=>v.id===x)?x:"");setRole(x=>r.data.roles.some((v:{id:string})=>v.id===x)?x:"");
 }
 useEffect(()=>{setCtx(null);setName("");setEmail("");setUnit("");setRole("");setConfirm(false);void load();return()=>{generation.current++}},[moduleId]);
 const valid=name.trim().length>=2&&name.trim().length<=160&&email.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())&&!!unit&&!!role;
 async function submit(){
  if(!confirm||!valid||writing.current||!ctx)return;
  writing.current=true;setBusy(true);setError("");setNotice("");
  try{
   const r=await supabase.rpc("municipal_module_invite_request_prepare",{p_name:name.trim(),p_email:email.trim().toLowerCase(),p_org_unit_id:unit,p_role_id:role,p_module_ids:[moduleId],p_task_ids:[]});
   if(r.error||typeof r.data!=="string")throw new Error();
   setNotice("Pedido registrado. Nenhum usuário ou convite foi criado. Aguarde a aprovação do administrador.");
   setName("");setEmail("");setUnit("");setRole("");setConfirm(false);await load();
  }catch{setError("Não foi possível confirmar o pedido. Atualize a lista antes de repetir.");setConfirm(false);}
  finally{writing.current=false;setBusy(false);}
 }
 if(!ctx)return null; // Only an authorized secretary gets the request form.
 return <section className="governance-workflow governance-delegated-requests" aria-label="Solicitações de novos usuários"><span className="governance-panel-kicker">Gestão da equipe</span><h3>Solicitar novo usuário</h3><p>O administrador libera o módulo e cria a conta. Depois da aprovação, você poderá distribuir jornadas na atribuição concedida.</p>
 {notice&&<div role="status" className="governance-feedback governance-feedback--success">{notice}</div>}{error&&<div role="alert" className="governance-feedback governance-feedback--error">{error}</div>}
 <form className="governance-form-grid" onSubmit={e=>{e.preventDefault();setConfirm(true)}}>
 <label>Nome completo<input value={name} onChange={e=>setName(e.target.value)} maxLength={160} required disabled={busy||confirm}/></label>
 <label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} required disabled={busy||confirm}/></label>
 <label>Lotação<select value={unit} onChange={e=>setUnit(e.target.value)} required disabled={busy||confirm}><option value="">Escolha a unidade</option>{ctx.units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
 <label>Perfil profissional<select value={role} onChange={e=>setRole(e.target.value)} required disabled={busy||confirm}><option value="">Escolha o papel</option>{ctx.roles.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
 <div className="governance-form-wide governance-workflow-actions"><button className="governance-primary" disabled={!valid||busy||confirm}>Revisar pedido</button></div>
 </form>
 {confirm&&<section className="governance-workflow-confirm" role="alertdialog" aria-label="Confirmar pedido"><p>{name} ({email}) · {ctx.units.find(u=>u.id===unit)?.name} · {ctx.roles.find(r=>r.id===role)?.label}</p><p>Nenhuma conta será criada agora.</p><div className="governance-workflow-actions"><button className="governance-secondary" disabled={busy} onClick={()=>setConfirm(false)}>Cancelar</button><button className="governance-primary" disabled={busy} onClick={()=>void submit()}>Confirmar solicitação</button></div></section>}
 <div className="governance-workflow-toolbar"><h4>Meus pedidos</h4><button className="governance-secondary" disabled={busy} onClick={()=>void load()}>Atualizar pedidos</button></div>
 {!ctx.requests.length?<p className="governance-workflow-empty">Nenhuma solicitação registrada.</p>:<ul className="governance-workflow-list">{ctx.requests.map(q=><li key={q.id}><strong>{q.invitee_name}</strong> · {statusLabel[q.status]??q.status} · {new Date(q.requested_at).toLocaleDateString("pt-BR")}</li>)}</ul>}
 </section>;
}
