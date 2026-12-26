import {useEffect,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {MiaAvatar} from "../Mia";
import type {GovIntent} from "./intent";
import {findIdentity,loadSnapshot,govError,validEmail,type Snapshot,type Effective,type GovUser,type Assignment} from "./service";
import {loadScopeContext,saveScopeChange,checkScopeEffective,sameScope,sameScopeSet,validateScopes,scopeReviewKey,type ScopeContextData,type ScopeKey} from "./scopeService";
import "./governance.css";

export function G03ScopeJourney({user,intent,online,onClose}:{user:User;intent:GovIntent;online:boolean;onClose:(completed?:boolean)=>void}){
 const [query,setQuery]=useState(intent.email||intent.name||""),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[searched,setSearched]=useState(false);
 const [person,setPerson]=useState<GovUser|null>(null),[assignment,setAssignment]=useState<Assignment|null>(null);
 const [ctx,setCtx]=useState<ScopeContextData|null>(null),[desired,setDesired]=useState<ScopeKey[]>([]),[selection,setSelection]=useState(""),[why,setWhy]=useState("");
 const [editing,setEditing]=useState(false),[review,setReview]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[uncertain,setUncertain]=useState(false);
 const [effective,setEffective]=useState<Effective[]|null>(null),[completed,setCompleted]=useState(false);
 const alive=useRef(true),generation=useRef(0),gate=useRef(false),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;};},[user.id]);
 useEffect(()=>{if(!online){setReview("");setNotice("Sem conexão ou atividade pausada. Nada será gravado.");}},[online]);
 useEffect(()=>{if(review)heading.current?.focus();},[review]);
 const clearReview=()=>{setReview("");setWhy("");setSelection("");setEditing(false);setUncertain(false);};
 function clearTarget(){setPerson(null);setAssignment(null);setCtx(null);setDesired([]);setEffective(null);clearReview();}
 async function search(){const ticket=++generation.current;clearTarget();setSearched(false);setBusy(true);setError("");setNotice("");
  if(query.includes("@")&&!validEmail(query)){setError("Informe um e-mail válido.");setBusy(false);return;}
  try{const s=await loadSnapshot(user.id);if(alive.current&&ticket===generation.current){setSnapshot(s);setSearched(true);}}
  catch(e){if(alive.current&&ticket===generation.current)setError(govError(e).message);}
  finally{if(alive.current&&ticket===generation.current)setBusy(false);}
 }
 function choosePerson(u:GovUser){clearTarget();setPerson(u);}
 async function chooseAssignment(a:Assignment){const ticket=++generation.current;setAssignment(a);setCtx(null);setEffective(null);clearReview();setBusy(true);setError("");setNotice("");
  try{const result=await loadScopeContext(user.id,a.id);if(alive.current&&ticket===generation.current){setCtx(result);setDesired(result.scopes);}}
  catch(e){if(alive.current&&ticket===generation.current)setError(govError(e).message);}
  finally{if(alive.current&&ticket===generation.current)setBusy(false);}
 }
 async function confirm(){if(!ctx||!person||!assignment||gate.current||!online||uncertain||intent.readOnly||!editing||review!==scopeReviewKey(ctx,desired,why))return;
  gate.current=true;setBusy(true);setError("");setReview("");setNotice("");
  try{const result=await saveScopeChange(user.id,ctx,desired,why,review);if(!alive.current)return;setCtx(result);setDesired(result.scopes);setEditing(false);setWhy("");setCompleted(true);setNotice("Áreas de atuação confirmadas pelo servidor.");
   try{const rows=await checkScopeEffective(user.id,person.user_id,assignment.id);if(alive.current)setEffective(rows);}
   catch{if(alive.current){setEffective(null);setNotice("Áreas registradas. A conferência do acesso efetivo ainda está pendente.");}}
  }catch(e){if(alive.current){setError(govError(e).message);setUncertain(true);setNotice("Não confirmei o resultado. Atualize a área antes de uma nova tentativa.");}}
  finally{gate.current=false;if(alive.current)setBusy(false);}
 }
 function cancel(){if(ctx)setDesired(ctx.scopes);clearReview();setNotice("Seleção cancelada. Nenhuma alteração será feita.");}
 const found=searched&&snapshot&&query.trim()?findIdentity(snapshot,query,intent.name):null;
 const optionLabels=(scope:ScopeKey)=>ctx?.options.find(x=>sameScope(x,scope))?.label||ctx?.scopes.find(x=>sameScope(x,scope))?.label||"Área histórica";
 const typeLabel=(type:string)=>type==="ORG_UNIT"?"Unidade":type==="SECRETARIAT"?"Secretaria":type==="MODULE"?"Módulo":"Escopo histórico";
 const signature=ctx?scopeReviewKey(ctx,desired,why):"";
 const disabled=busy||uncertain||!online;
 const changed=!!ctx&&!sameScopeSet(ctx.scopes,desired);
 async function effectiveRead(){if(!person||!assignment)return;setBusy(true);setError("");try{const rows=await checkScopeEffective(user.id,person.user_id,assignment.id);if(alive.current)setEffective(rows);}catch(e){if(alive.current){setEffective(null);setError(govError(e).message)}}finally{if(alive.current)setBusy(false);}}
 return <section className="mia-gov" aria-label="Jornada de áreas de atuação" data-gov-action={intent.action}>
  <header className="mia-gov-header"><MiaAvatar inline caption={false}/><div><strong>Áreas de atuação com MIA</strong><small>Escolha o vínculo correto e confira o alcance real.</small></div><button disabled={busy} onClick={()=>onClose(completed)}>Voltar ao hall</button></header>
  <div className="mia-gov-main">
   {busy&&<p role="status">Verificando no servidor…</p>}{error&&<p role="alert" className="mia-gov-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
   {!person&&<><h2>Qual pessoa vamos consultar?</h2><label>Nome ou e-mail institucional<input value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);setSearched(false);clearTarget();}}/></label><button disabled={busy||!online||!query.trim()} onClick={()=>void search()}>Consultar pessoa</button>
    {found?.kind==="conflict"&&<p role="alert">Nome e e-mail não correspondem. Corrija a identificação.</p>}
    {found?.kind==="incomplete"&&<p role="alert">Consulta incompleta; atualize antes de prosseguir.</p>}
    {found?.kind==="absent"&&<p>Nenhuma pessoa encontrada com esse identificador.</p>}
    {found?.candidates.map(u=><button className="mia-gov-person" key={u.user_id} disabled={busy||!online} onClick={()=>choosePerson(u)}><b>{u.name||u.email}</b><small>{u.email}</small></button>)}
   </>}
   {person&&<><h2>Qual vínculo de {person.name||"esta pessoa"}?</h2><p>{person.email}</p>
    <label>Vínculo de origem<select value={assignment?.id||""} disabled={busy||!online} onChange={e=>{const a=person.assignments.find(x=>x.id===e.target.value);if(a)void chooseAssignment(a);else{setAssignment(null);setCtx(null);clearReview();}}}><option value="">Selecione</option>{person.assignments.map(a=><option key={a.id} value={a.id}>{a.role_label||snapshot?.roles.find(r=>r.id===a.role_id)?.label||"Papel"} · {a.org_unit_name||snapshot?.units.find(u=>u.id===a.org_unit_id)?.name||"Unidade"} · {a.valid_from}{a.active?"":" (inativo)"}</option>)}</select></label>
    {!person.assignments.length&&<p>Esta pessoa não possui vínculos cadastrados.</p>}
    <button disabled={busy} onClick={clearTarget}>Escolher outra pessoa</button>
   </>}
   {assignment&&ctx&&<><h2>Áreas cadastradas neste vínculo</h2>
    {ctx.scopes.length?<ul>{ctx.scopes.map((s,i)=><li key={i}>{typeLabel(s.scope_type)} · {s.label}{!s.supported?" (preservado; exige revisão especializada)":""}</li>)}</ul>:<p>Não há restrição adicional de área cadastrada neste vínculo. Continuam as regras do município, unidade, papel, módulo e vigência.</p>}
    <p>As áreas administrativas registradas não criam módulos, jornadas ou lotações. O acesso real é calculado pelo servidor.</p>
    {assignment.role_id==="ACS"&&<div><h3>Lotação profissional da Saúde</h3>{ctx.acs_diagnosis?.establishment?<p>Unidade: {ctx.acs_diagnosis.establishment} · Equipe: {ctx.acs_diagnosis.team} · Microárea: {ctx.acs_diagnosis.microarea_code} {ctx.acs_diagnosis.microarea}</p>:<p>Não há lotação ACS validada para este vínculo.</p>}<p>Equipe e microárea são controladas pelo cadastro territorial de Saúde. Este editor não concede acesso a lotes nem substitui a lotação real. Para alterar a lotação, use o cadastro profissional da Saúde, conforme sua autorização.</p></div>}
    {!editing&&!intent.readOnly&&<button disabled={disabled||!snapshot?.complete||!assignment.active||person?.ativo!==true} onClick={()=>{setEditing(true);setDesired(ctx.scopes);setNotice("");}}>Alterar áreas</button>}
    {editing&&!intent.readOnly&&<><h3>Qual área quer adicionar ou retirar?</h3><ul>{desired.map((s,i)=><li key={i}>{typeLabel(s.scope_type)} · {optionLabels(s)} <button disabled={disabled||ctx.scopes.some(x=>sameScope(x,s)&&!x.supported)} onClick={()=>{setDesired(ds=>ds.filter(d=>!sameScope(d,s)));setReview("");}}>Retirar {optionLabels(s)}</button></li>)}</ul>
     <label>Área a adicionar<select disabled={disabled} value={selection} onChange={e=>{setSelection(e.target.value);setReview("");}}><option value="">Selecione</option>{ctx.options.map((s,i)=><option key={i} value={String(i)} disabled={desired.some(d=>sameScope(d,s))}>{typeLabel(s.scope_type)} · {s.label}</option>)}</select></label>
     <button disabled={disabled||selection===""||!ctx.options[Number(selection)]||desired.some(d=>sameScope(d,ctx.options[Number(selection)]))} onClick={()=>{const area=ctx.options[Number(selection)];if(area&&!desired.some(d=>sameScope(d,area)))setDesired(ds=>[...ds,area]);setSelection("");setReview("");}}>Adicionar área</button>
     {ctx.scopes.length>0&&desired.length===0&&<p role="alert">Ao retirar a última área, esta atribuição ficará sem a restrição cadastrada. Isso pode ampliar o alcance em módulos que usam essa restrição; as regras do vínculo permanecem. Revise antes de confirmar.</p>}
     <label>Justificativa<textarea value={why} disabled={disabled} maxLength={400} onChange={e=>{setWhy(e.target.value);setReview("");}}/></label>
     {review===signature&&!disabled?<><h3 ref={heading} tabIndex={-1}>Confira antes de confirmar</h3><p>{person?.name} · {assignment.org_unit_name||snapshot?.units.find(u=>u.id===assignment.org_unit_id)?.name}</p><p>Adicionar: {desired.filter(s=>!ctx.scopes.some(c=>sameScope(c,s))).map(optionLabels).join(", ")||"nenhuma"}</p><p>Retirar: {ctx.scopes.filter(s=>!desired.some(d=>sameScope(d,s))).map(optionLabels).join(", ")||"nenhuma"}</p><p>Os demais vínculos, módulos e jornadas não serão alterados.</p><button onClick={()=>void confirm()} disabled={disabled}>Confirmar áreas</button><button onClick={()=>setReview("")}>Corrigir resumo</button></>:<button disabled={disabled||!changed||why.trim().length<3} onClick={()=>{try{validateScopes(ctx,desired,why);setError("");setReview(signature);}catch(e){setError(govError(e).message);}}}>Revisar áreas</button>}
    </>}
    <button disabled={busy||!online} onClick={()=>void effectiveRead()}>Conferir acesso efetivo</button>
    {effective&&<><h3>Acesso efetivo retornado</h3>{effective.length?effective.map((r,i)=><article key={i}><strong>{r.module_label}</strong><p>{r.role_label} · {r.org_unit_name}</p><p>{r.task_ids?.length||0} jornada(s) efetiva(s)</p>{r.task_ids?.length>0&&<ul>{r.task_ids.map(t=><li key={t}>{snapshot?.tasks.find(x=>x.id===t)?.label||"Jornada não identificada no catálogo atual"}</li>)}</ul>}<small>As áreas acima são registros administrativos; para ACS, consulte a lotação real e as jornadas confirmadas.</small></article>):<p>Nenhum acesso efetivo neste vínculo.</p>}</>}
    <div className="mia-gov-actions"><button disabled={busy||!online} onClick={()=>void chooseAssignment(assignment)}>Atualizar áreas</button>{editing&&<button disabled={busy} onClick={cancel}>Cancelar seleção</button>}</div>
   </>}
  </div>
 </section>;
}
