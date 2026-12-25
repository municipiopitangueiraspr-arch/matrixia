import { useEffect, useState, useRef } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, KeyRound, LoaderCircle, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase";

type QueueItem = {request_id:string;name:string;email:string;mode:"CONVITE"|"TEMPORARIA";created_at:string;expires_at:string|null;action:"AGUARDAR"|"LIBERAR_RESERVA"|"RECUPERAR"|"REEMITIR"|"BLOQUEADO"};
type Credential = {email:string;password:string;expires:string};
const descriptions:Record<QueueItem["action"],string>={
 AGUARDAR:"A criação pode estar em andamento. Atualize após dez minutos.",
 LIBERAR_RESERVA:"Não existe identidade criada. Libere a reserva antes de cadastrar novamente.",
 RECUPERAR:"Identidade encontrada; faltam os vínculos institucionais originais.",
 REEMITIR:"Conta pendente de primeiro acesso. Uma nova senha invalidará a anterior.",
 BLOQUEADO:"Identidade conflitante. Não será substituída automaticamente.",
};
async function credentialErrorCode(failure:unknown,data:unknown):Promise<string>{
 const direct=data&&typeof data==="object"&&"code" in data?String(data.code):"";
 if(direct)return direct;
 const response=failure&&typeof failure==="object"&&"context" in failure?failure.context:null;
 if(response instanceof Response){try{const body=await response.clone().json();return typeof body?.code==="string"?body.code:response.status===403?"ACESSO_NEGADO":"";}catch{return response.status===403?"ACESSO_NEGADO":"";}}
 return "";
}
export function GovernanceCredentialQueue({onCredential,onChanged}:{onCredential:(c:Credential)=>void;onChanged:()=>Promise<void>}){
 const [items,setItems]=useState<QueueItem[]>([]);
 const [open,setOpen]=useState(false);
 const [loading,setLoading]=useState(false);
 const writing=useRef(false);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [confirm,setConfirm]=useState<QueueItem|null>(null);
 async function reload(){
  setLoading(true);setError("");
  try{
   const {data,error:failure}=await supabase.functions.invoke("invite-municipal-user",{body:{action:"credential_queue"}});
   if(failure||data?.ok!==true||!Array.isArray(data.items))throw new Error(await credentialErrorCode(failure,data));
   setItems(data.items);
  }catch(failure){setItems([]);setError(failure instanceof Error&&failure.message==="ACESSO_NEGADO"?"Você não tem permissão para consultar estes cadastros. Confira seu acesso administrativo com o responsável.":"Não foi possível consultar os cadastros pendentes. Atualize a lista; se o problema continuar, informe a equipe de TI.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{if(open)void reload();},[open]);
 useEffect(()=>{if(!confirm)return;const key=(event:KeyboardEvent)=>{if(event.key==="Escape")setConfirm(null);};document.addEventListener("keydown",key);return()=>document.removeEventListener("keydown",key);},[confirm]);
 async function apply(item:QueueItem){
  if(writing.current)return;
  writing.current=true;setConfirm(null);setBusy(item.request_id);setNotice("");setError("");
  try{
   const action=item.action==="REEMITIR"?"reissue_credential":"recover_provision";
   const result=await supabase.functions.invoke("invite-municipal-user",{body:{action,request_id:item.request_id}});
   if(result.error||result.data?.ok!==true)throw new Error();
   if(action==="reissue_credential"){
    if(typeof result.data.temporary_password!=="string"||typeof result.data.credential_expires_at!=="string")throw new Error();
    onCredential({email:item.email,password:result.data.temporary_password,expires:result.data.credential_expires_at});
    setNotice("Nova credencial criada. A anterior deixou de ser válida.");
   }else setNotice(result.data.action==="RESERVA_LIBERADA"?"Reserva liberada. Você pode cadastrar o usuário novamente.":result.data.action==="REEMISSAO_NECESSARIA"?"Vínculos recuperados. Reemita a senha para entregar ao usuário.":"Vínculos originais recuperados.");
   await reload();await onChanged();
  }catch{setError("Não foi possível confirmar a operação. Atualize a lista; se a senha estiver bloqueada, aguarde dez minutos antes de reemitir.");}
  finally{writing.current=false;setBusy("");}
 }
 return <section className="governance-workflow governance-credential-queue" aria-label="Recuperação de cadastros e credenciais">
  <button type="button" className="governance-disclosure" aria-expanded={open} aria-controls="credential-queue-content" disabled={Boolean(busy)} onClick={()=>setOpen(value=>!value)}>
   <span className="governance-workflow-icon"><KeyRound size={21}/></span><span><strong>Recuperar cadastros e senhas provisórias</strong><small>Somente para cadastros pendentes de conclusão. As contas ativas não são alteradas.</small></span><ChevronDown size={19} className={open?"is-expanded":""}/>
  </button>
  {open&&<div id="credential-queue-content" className="governance-workflow-content" aria-busy={loading||Boolean(busy)}>
   <div className="governance-workflow-toolbar"><p>Consulte o estado de um cadastro antes de tentar criá-lo novamente.</p><button className="governance-secondary" type="button" disabled={loading||Boolean(busy)} onClick={()=>void reload()}><RefreshCw size={15} className={loading?"governance-spin":""}/>{loading?"Consultando…":"Atualizar situação"}</button></div>
   {notice&&<div role="status" className="governance-feedback governance-feedback--success"><CheckCircle2 size={18}/><span>{notice}</span></div>}{error&&<div role="alert" className="governance-feedback governance-feedback--error"><AlertCircle size={18}/><span>{error}</span></div>}
   {loading&&<div role="status" className="governance-workflow-empty"><LoaderCircle size={19} className="governance-spin"/> Consultando cadastros pendentes…</div>}
   {!loading&&!error&&items.length===0&&<div className="governance-workflow-empty"><CheckCircle2 size={20}/> Nenhuma credencial pendente.</div>}
   {!loading&&!error&&<div className="governance-workflow-list">{items.map(item=><article key={item.request_id} className="governance-workflow-row">
    <div><strong>{item.name}</strong><small>{item.email}</small><span className="governance-pill governance-pill--blue">{item.mode==="TEMPORARIA"?"Senha provisória":"Convite"}</span>
    {item.expires_at&&<small>Validade: {new Date(item.expires_at).toLocaleString("pt-BR")}</small>}
    <p>{descriptions[item.action]}</p></div>
    {["REEMITIR","RECUPERAR","LIBERAR_RESERVA"].includes(item.action)&&<button className="governance-secondary" type="button" disabled={loading||Boolean(busy)} onClick={()=>setConfirm(item)}>{busy===item.request_id?"Processando…":item.action==="REEMITIR"?"Gerar nova senha":item.action==="RECUPERAR"?"Recuperar vínculo":"Liberar reserva"}</button>}
   </article>)}</div>}
  </div>}
  {confirm&&<div role="alertdialog" aria-modal="true" aria-labelledby="credential-confirm-title" className="governance-dialog-backdrop"><section className="governance-impact-dialog">
   <h2 id="credential-confirm-title">Confirmar operação</h2><p><strong>{confirm.name}</strong> · {confirm.email}</p><div className="governance-feedback governance-feedback--warning"><AlertCircle size={18}/><span>{descriptions[confirm.action]}</span></div>
   <div className="governance-workflow-actions"><button className="governance-secondary" type="button" autoFocus onClick={()=>setConfirm(null)}>Cancelar</button><button className="governance-primary" type="button" onClick={()=>void apply(confirm)}>Confirmar</button></div>
  </section></div>}
 </section>;
}
