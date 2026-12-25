import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

export type FirstAccessState = {status:"PENDENTE"|"LIBERADO"|"BLOQUEADO"|"SEM_VINCULO"|"NOVA_SESSAO"|"CREDENCIAL_EXPIRADA";nome?:string;telefone?:string};
export function GovernanceFirstAccess({state,onDone,onLogout}:{state:FirstAccessState;onDone:()=>Promise<void>;onLogout:()=>Promise<void>}) {
 const [name,setName]=useState(state.nome||"");
 const [phone,setPhone]=useState(state.telefone||"");
 const [password,setPassword]=useState("");
 const [confirmation,setConfirmation]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 async function submit(e:FormEvent) {
  e.preventDefault();
  if(busy)return;
  if(password!==confirmation){setError("As senhas precisam ser iguais.");return;}
  setBusy(true);setError("");
  try {
   const result=await supabase.functions.invoke("governance-first-access",{body:{nome:name,telefone:phone,nova_senha:password}});
   if(result.error||result.data?.ok!==true){setError("Não foi possível concluir. Se a senha já mudou, entre novamente com a nova senha.");return;}
   setPassword("");setConfirmation("");await onDone();
  } catch {setError("Falha de conexão. Tente novamente.");} finally {setBusy(false);}
 }
 return <main className="app-shell governance-first-access"><section className="governance-workflow">
 <h1>Complete seu primeiro acesso</h1>
 <p>Confirme seus dados e crie sua senha definitiva. Os módulos serão liberados conforme suas permissões.</p>
 <form className="governance-first-access-form" onSubmit={submit}>
 <label htmlFor="first-name">Nome completo</label><input id="first-name" value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={160}/>
 <label htmlFor="first-phone">Telefone (opcional)</label><input id="first-phone" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30}/>
 <label htmlFor="first-password">Nova senha</label><input id="first-password" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={12}/>
 <p>Use 12 caracteres ou mais, com maiúsculas, minúsculas e números.</p>
 <label htmlFor="first-confirm">Confirme a senha</label><input id="first-confirm" type="password" autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} required minLength={12}/>
 {error&&<div role="alert" className="governance-feedback governance-feedback--error">{error}</div>}
 <button type="submit" className="governance-primary" disabled={busy}>{busy?"Salvando…":"Concluir primeiro acesso"}</button>
 </form>
 <button type="button" className="governance-secondary" onClick={()=>void onLogout()} disabled={busy}>Sair</button>
 </section></main>;
}
