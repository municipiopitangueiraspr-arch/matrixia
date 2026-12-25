import { useEffect, useState } from "react";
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
export function GovernanceCredentialQueue({onCredential,onChanged}:{onCredential:(c:Credential)=>void;onChanged:()=>Promise<void>}){
 const [items,setItems]=useState<QueueItem[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [confirm,setConfirm]=useState<QueueItem|null>(null);
 async function reload(){
  setLoading(true);setError("");
  try{
   const {data,error:failure}=await supabase.functions.invoke("invite-municipal-user",{body:{action:"credential_queue"}});
   if(failure||data?.ok!==true||!Array.isArray(data.items))throw new Error();
   setItems(data.items);
  }catch{setError("Não foi possível consultar as credenciais. Atualize e tente novamente.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void reload();},[]);
 async function apply(item:QueueItem){
  setConfirm(null);setBusy(item.request_id);setNotice("");setError("");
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
  finally{setBusy("");}
 }
 return <section className="governance-panel" aria-label="Recuperação de cadastros e credenciais">
  <h3>Recuperar cadastros e senhas provisórias</h3>
  <p>Somente cadastros pendentes. Contas já ativadas não são alteradas por este fluxo.</p>
  <button type="button" disabled={loading||Boolean(busy)} onClick={()=>void reload()}>{loading?"Consultando…":"Atualizar situação"}</button>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  {!loading&&!error&&items.length===0&&<p>Nenhuma credencial pendente.</p>}
  {items.map(item=><div key={item.request_id} className="governance-pending-row">
   <strong>{item.name}</strong><p>{item.email} · {item.mode==="TEMPORARIA"?"Senha provisória":"Convite"}</p>
   {item.expires_at&&<p>Validade: {new Date(item.expires_at).toLocaleString("pt-BR")}</p>}
   <p>{descriptions[item.action]}</p>
   {["REEMITIR","RECUPERAR","LIBERAR_RESERVA"].includes(item.action)&&<button type="button" disabled={loading||Boolean(busy)} onClick={()=>setConfirm(item)}>{item.action==="REEMITIR"?"Gerar nova senha":item.action==="RECUPERAR"?"Recuperar vínculo":"Liberar reserva"}</button>}
  </div>)}
  {confirm&&<div role="alertdialog" aria-modal="true" aria-label="Confirmar operação de credencial" className="governance-dialog-backdrop"><section className="governance-impact-dialog">
   <h3>Confirmar operação</h3><p>{confirm.name} ({confirm.email})</p><p>{descriptions[confirm.action]}</p>
   <button type="button" onClick={()=>setConfirm(null)}>Cancelar</button><button type="button" onClick={()=>void apply(confirm)}>Confirmar</button>
  </section></div>}
 </section>;
}
