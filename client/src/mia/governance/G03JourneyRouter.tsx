import {lazy,Suspense,useEffect,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {MiaGovernanceJourney} from "./GovernanceJourney";
import {governanceCommand,resolveGovernanceRequest,type GovIntent} from "./intent";
import "./governance.css";

const Identity=lazy(()=>import("./G03IdentityJourney").then(m=>({default:m.G03IdentityJourney})));
const Scope=lazy(()=>import("./G03ScopeJourney").then(m=>({default:m.G03ScopeJourney})));
const Structure=lazy(()=>import("./G03StructureJourney").then(m=>({default:m.G03StructureJourney})));
const Transfer=lazy(()=>import("./G03TransferJourney").then(m=>({default:m.G03TransferJourney})));

export const isG03Standalone=(intent:GovIntent)=>["activation","credentials","requests","scopes","organization","availability","transfer","directoryAccess","weeklyAudit"].includes(intent.action);
type Props={user:User;intent:GovIntent;admin:boolean;online:boolean;parked?:boolean;onClose:(completed?:boolean)=>void;onLogout:()=>void};
export function G03JourneyRouter(props:Props){
 const [current,setCurrent]=useState(props.intent),[revision,setRevision]=useState(0),[paused,setPaused]=useState(false),[cancelled,setCancelled]=useState(false),[command,setCommand]=useState(""),[notice,setNotice]=useState("");
 const standalone=isG03Standalone(current);
 useEffect(()=>{if(props.parked&&standalone)setPaused(true)},[props.parked,standalone]);
 if(!standalone)return <MiaGovernanceJourney key={revision} {...props} onSwitchIntent={next=>{setCurrent(next);setRevision(v=>v+1);setPaused(false);setCancelled(false);}} intent={current} online={props.online&&(!props.parked||props.admin)}/>;
 // Standalone administrative journeys are never reachable by a merely delegated role.
 if(!props.admin)return <section className="mia-gov"><div className="mia-gov-main"><h2>Esta atividade precisa do administrador</h2><p role="alert">Seu perfil não permite criar ou listar contas municipais ou modificar esta configuração.</p><button onClick={()=>props.onClose(true)}>Voltar ao hall</button></div></section>;
 const Component=["activation","credentials","requests"].includes(current.action)?Identity:current.action==="scopes"?Scope:["organization","availability"].includes(current.action)?Structure:Transfer;
 const newJourney=(intent:GovIntent)=>{setCurrent(intent);setRevision(n=>n+1);setPaused(false);setCancelled(false);};
 function orient(){
  const value=command;setCommand("");
  const c=governanceCommand(value),r=resolveGovernanceRequest(value,{inGovernance:true});
  if(c.kind==="cancel"){setCancelled(true);setPaused(false);setNotice("Atividade cancelada. Nenhuma proposta pendente será retomada. Se uma operação já foi enviada, consulte seu resultado antes de repetir.");return;}
  if(cancelled){setNotice("Não há atividade pendente. Volte ao Hall para iniciar outra.");return;}
  if(c.kind==="pause"||c.kind==="wait"||c.kind==="partialInvite"||r.kind==="hold"){setPaused(true);setNotice("Vou aguardar sua decisão. Nenhuma nova alteração será enviada.");return;}
  if(c.kind==="resume"&&paused){setPaused(false);setNotice("Retomando. Revise novamente antes de confirmar.");return;}
  if(c.kind==="correct"&&c.name){newJourney({...current,name:c.name,email:""});setNotice("Nova identificação. A autorização anterior foi descartada.");return;}
  if(r.kind==="route"){newJourney(r.intent);setNotice("Nova solicitação. O resumo anterior foi descartado; nenhuma alteração é automática.");return;}
  setPaused(true);setNotice("A orientação não confirma gravações. Retome e confira o resumo, ou cancele.");
 }
 return <div data-g03-control={current.action}>
  {cancelled?<section className="mia-gov"><div className="mia-gov-main"><h2>Atividade encerrada</h2><button onClick={()=>props.onClose(true)}>Voltar ao hall</button></div></section>:
  <div hidden={paused}><Suspense fallback={<p role="status">Carregando atividade…</p>}><Component key={props.user.id+":"+revision} user={props.user} intent={current} online={props.online&&!props.parked&&!paused} onClose={props.onClose}/></Suspense></div>}
  <section className="mia-gov g03-orientation" aria-label="Continuidade da atividade"><div className="mia-gov-main">
   {paused&&<><h2>Atividade pausada</h2><p>O rascunho fica nesta sessão; a autorização anterior não vale.</p><button onClick={()=>{setPaused(false);setNotice("Retomando. Revise novamente antes de confirmar.")}} disabled={!props.online}>Retomar atividade</button></>}
   {notice&&<p role="status">{notice}</p>}
   {!cancelled&&<><form className="mia-gov-command" onSubmit={e=>{e.preventDefault();orient()}}><label>Orientação para esta atividade<input value={command} maxLength={300} onChange={e=>setCommand(e.target.value)}/></label><button type="submit" disabled={!command.trim()}>Enviar orientação</button></form><div className="mia-gov-actions"><button onClick={()=>{setPaused(true);setNotice("Atividade pausada; nenhuma nova operação será enviada.")}}>Pausar atividade</button><button onClick={()=>{setCancelled(true);setNotice("Atividade cancelada. Se já enviou uma alteração, consulte seu resultado antes de repetir.")}}>Cancelar atividade</button>{(paused||!["scopes","transfer","directoryAccess","weeklyAudit"].includes(current.action))&&<button onClick={()=>props.onClose(false)}>Voltar ao hall</button>}</div></>}
  </div></section>
 </div>;
}
