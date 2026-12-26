import {useEffect,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {MiaAvatar} from "../Mia";
import {governanceCommand,type GovIntent} from "./intent";
import * as service from "./service";
import type {DelegableModule,ScopeContext} from "./service";

export function G03DelegatedJourney({user,intent,online,onClose}:{user:User;intent:GovIntent;online:boolean;onClose:(completed?:boolean)=>void}){
 const [modules,setModules]=useState<DelegableModule[]>([]),[moduleId,setModuleId]=useState("");
 const [context,setContext]=useState<ScopeContext|null>(null),[id,setId]=useState(""),[ids,setIds]=useState<string[]>([]),[original,setOriginal]=useState<string[]>([]);
 const [why,setWhy]=useState(""),[review,setReview]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[paused,setPaused]=useState(false),[uncertain,setUncertain]=useState(false),[orientation,setOrientation]=useState("");
 const gate=useRef(false),live=useRef(true),revision=useRef(0),heading=useRef<HTMLHeadingElement>(null);
 const deny=!["assign","tasks","effective"].includes(intent.action);
 const current=modules.find(m=>m.id===moduleId),target=context?.assignments.find(x=>x.id===id);
 const signature=JSON.stringify([moduleId,id,[...ids].sort(),[...original].sort(),why.trim()]);
 const readOnly=intent.action==="effective"||intent.readOnly===true;
 function clearSelection(){setId("");setIds([]);setOriginal([]);setWhy("");setReview("");setPaused(false);setUncertain(false);}
 async function loadContext(next:string){const ticket=++revision.current;setContext(null);setModuleId(next);clearSelection();setError("");setNotice("");setBusy(true);
  try{const d=await service.loadScoped(user.id,next);if(live.current&&ticket===revision.current)setContext(d);}
  catch(e){if(live.current&&ticket===revision.current)setError(service.govError(e).message);}
  finally{if(live.current&&ticket===revision.current)setBusy(false);}
 }
 async function refresh(){const ticket=++revision.current;setReview("");setContext(null);clearSelection();setError("");setNotice("");setBusy(true);
  try{const list=await service.loadDelegableModules(user.id);if(!live.current||ticket!==revision.current)return;setModules(list);
   const norm=(x:string)=>x.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
   const hint=norm(intent.moduleHint||"");
   const matches=hint?list.filter(x=>norm(x.id)===hint||norm(x.label)===hint):[];
   const next=list.some(x=>x.id===moduleId)?moduleId:matches.length===1?matches[0].id:list.length===1?list[0].id:"";
   setModuleId(next);
   if(next)await loadContext(next);
  }catch(e){if(live.current&&ticket===revision.current){setModules([]);setModuleId("");setError(service.govError(e).message);}}
  finally{if(live.current&&ticket===revision.current)setBusy(false);}
 }
 useEffect(()=>{live.current=true;if(!deny)void refresh();return()=>{live.current=false;revision.current++;};},[user.id,deny]);
 useEffect(()=>{if(!online){setReview("");setPaused(true);setNotice("Sem conexão. Nenhuma alteração será feita.");}},[online]);
 useEffect(()=>{if(review)heading.current?.focus();},[review]);
 async function save(){if(gate.current||!online||paused||uncertain||readOnly||review!==signature||!target||!context)return;
  gate.current=true;setBusy(true);setReview("");setError("");setNotice("");
  try{const after=await service.saveScoped(user.id,moduleId,id,ids,original,why);if(!live.current)return;setContext(after);
   const a=after.assignments.find(x=>x.id===id);setOriginal(a?.task_ids||[]);setIds(a?.task_ids||[]);setWhy("");
   setNotice("Concessões confirmadas no escopo delegado. O acesso efetivo depende das demais condições da atribuição.");
  }catch(e){if(live.current){setError(service.govError(e).message);setUncertain(true);setNotice("A alteração não está confirmada. Atualize e confira antes de tentar novamente.");}}
  finally{gate.current=false;if(live.current)setBusy(false);}
 }
 function cancel(){clearSelection();setNotice("Seleção cancelada. Nenhuma alteração será feita.");}
 function orient(){const a=governanceCommand(orientation);setOrientation("");setReview("");
  if(a.kind==="cancel"){cancel();return;}
  if(a.kind==="pause"||a.kind==="wait"||a.kind==="partialInvite"){setPaused(true);setNotice("Vou aguardar. Nada será gravado.");return;}
  if(a.kind==="correct"){cancel();setNotice("Escolha novamente o profissional antes de seguir.");return;}
  if(a.kind==="resume"&&paused){setPaused(false);setNotice("Atividade retomada. Revise os dados novamente.");return;}
  setNotice("Use os controles para revisar ou cancelar. Texto livre não confirma alterações.");
 }
 const changed=JSON.stringify([...ids].sort())!==JSON.stringify([...original].sort());
 const labels=(taskIds:string[])=>taskIds.map(x=>context?.catalog.find(t=>t.id===x)?.label||"Jornada indisponível").join(", ")||"nenhuma";
 return <section className="mia-gov" aria-label="Jornada de delegação" data-gov-action={intent.action}>
  <header className="mia-gov-header"><MiaAvatar inline caption={false}/><strong>Permissões delegadas</strong><button onClick={()=>onClose(false)} disabled={busy}>Voltar</button></header>
  <div className="mia-gov-main">
   {deny?<p role="alert">Seu perfil não permite criar ou listar contas municipais. Solicite ao administrador. Você pode distribuir as jornadas delegáveis do seu módulo.</p>:null}
   {error&&<p role="alert" className="mia-gov-error">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Aguarde…</p>}
   {!deny&&<><h2>De qual módulo vamos cuidar?</h2>
    <label>Módulo delegado<select value={moduleId} disabled={busy||!online} onChange={e=>{if(e.target.value)void loadContext(e.target.value);else{revision.current++;setModuleId("");setContext(null);clearSelection();}}}><option value="">Selecione</option>{modules.map(m=><option value={m.id} key={m.id}>{m.label}{!m.is_ready?" (indisponível)":""}</option>)}</select></label>
    {!busy&&!error&&!modules.length&&<p>Nenhum módulo delegável foi confirmado para seu perfil.</p>}
    {context&&<><h2>Quem terá as jornadas revisadas?</h2>{current?.is_ready===false&&<p role="status">Módulo indisponível. Você só pode retirar concessões existentes, sem liberar novas.</p>}
     <label>Profissional do seu escopo<select aria-label="Profissional do seu escopo" value={id} disabled={busy||!online||uncertain} onChange={e=>{const a=context.assignments.find(x=>x.id===e.target.value);clearSelection();setId(e.target.value);setIds(a?.task_ids||[]);setOriginal(a?.task_ids||[]);}}><option value="">Selecione</option>{context.assignments.map(a=><option value={a.id} key={a.id}>{a.name} · {a.unit} · {a.role} · {a.email}</option>)}</select></label>
     {!context.assignments.length&&<p>Nenhuma atribuição elegível foi retornada neste módulo.</p>}
     {!context.catalog.some(t=>t.active)&&<p>Não há jornadas ativas neste módulo.</p>}
     {target&&<><h2>Quais jornadas ficam liberadas?</h2><p>{target.name} · {target.unit} · {target.role}</p>{target.pending_first_access&&<p>Primeiro acesso pendente. As concessões não significam acesso efetivo agora.</p>}
      <fieldset disabled={busy||paused||uncertain||readOnly||!online}><legend>Jornadas disponíveis</legend>{context.catalog.filter(x=>x.active).map(x=><label className="mia-gov-check" key={x.id}><input type="checkbox" checked={ids.includes(x.id)} disabled={context.module_ready!==true&&!original.includes(x.id)} onChange={e=>{setIds(e.target.checked?[...ids,x.id]:ids.filter(v=>v!==x.id));setReview("");}}/>{x.label}</label>)}</fieldset>
      {!readOnly&&<><label>Justificativa<textarea value={why} maxLength={400} disabled={busy||paused||uncertain||!online} onChange={e=>{setWhy(e.target.value);setReview("");}}/></label>
       {review===signature&&!paused&&!uncertain?<><h3 ref={heading} tabIndex={-1}>Confira antes de confirmar</h3><p>{current?.label} · {target.name} · {target.unit}</p><p>Conceder: {labels(ids.filter(x=>!original.includes(x)))} · Revogar: {labels(original.filter(x=>!ids.includes(x)))}</p><p>As concessões dos demais módulos não serão alteradas.</p><button disabled={!online||busy} onClick={()=>void save()}>Confirmar concessões</button><button disabled={busy} onClick={()=>setReview("")}>Corrigir resumo</button></>:<button disabled={!online||busy||paused||uncertain||!changed||why.trim().length<3} onClick={()=>setReview(signature)}>Revisar concessões</button>}
      </>}</>}
    </>}
    <div className="mia-gov-actions"><button disabled={busy||!online} onClick={()=>void refresh()}>Atualizar</button><button disabled={busy} onClick={cancel}>Cancelar seleção</button>{paused?<button disabled={busy||!online} onClick={()=>{setPaused(false);setNotice("Atividade retomada. Revise antes de confirmar.");}}>Retomar atividade</button>:<button disabled={busy} onClick={()=>{setPaused(true);setReview("");setNotice("Atividade pausada. Nada será gravado.");}}>Pausar</button>}</div>
    <div className="mia-gov-command"><label>Orientação à MIA<input value={orientation} disabled={busy} onChange={e=>setOrientation(e.target.value)}/></label><button disabled={busy||!orientation.trim()} onClick={orient}>Enviar orientação</button></div>
   </>}
  </div>
 </section>;
}
