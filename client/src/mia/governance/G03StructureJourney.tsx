import {useEffect,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {MiaAvatar} from "../Mia";
import type {GovIntent} from "./intent";
import {govError,GovError} from "./service";
import {loadStructure,newUnitDraft,unitDraft,descendants,unitValidation,moduleValidation,
 prepareStructure,persistStructure,matchesStructure,structureFilter,structureKey,UNIT_TYPES,
 type StructureSnapshot,type StructureReview,type UnitRecord,type ModuleRecord,type UnitKind,type StructureDraft} from "./structureService";
import "./governance.css";

type Step="list"|"detail"|"name"|"code"|"type"|"parent"|"description"|"active"|"reason"|"review"|"paused"|"cancelled"|"result";
export function G03StructureJourney({user,intent,online,onClose}:{user:User;intent:GovIntent;online:boolean;onClose:(completed?:boolean)=>void}){
 const mode=intent.action==="availability"?"availability":"organization";
 const hints=intent as GovIntent&{readOnly?:boolean;moduleHint?:string;operationHint?:string;desiredActive?:boolean};
 const readOnly=hints.readOnly===true;
 const [step,setStep]=useState<Step>("list"),[snapshot,setSnapshot]=useState<StructureSnapshot|null>(null);
 const [draft,setDraft]=useState<StructureDraft|null>(null),[selectedId,setSelectedId]=useState(""),[reason,setReason]=useState(""),[review,setReview]=useState<StructureReview|null>(null);
 const [query,setQuery]=useState(mode==="availability"?hints.moduleHint||"":intent.unitHint||"");
 const [feedback,setFeedback]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[completed,setCompleted]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null),pending=useRef(false),alive=useRef(true),generation=useRef(0);
 const refresh=async()=>{
  const stamp=++generation.current;setBusy(true);setError("");
  try {const data=await loadStructure(user.id);if(alive.current&&stamp===generation.current){setSnapshot(data);return data;}}
  catch(e){if(alive.current&&stamp===generation.current){setSnapshot(null);setError(govError(e).message);}}
  finally{if(alive.current&&stamp===generation.current)setBusy(false);}
  return null;
 };
 useEffect(()=>{alive.current=true;if(online)void refresh();return()=>{alive.current=false;generation.current++;}},[user.id]);
 useEffect(()=>{heading.current?.focus();},[step]);
 useEffect(()=>{if(!online){setReview(null);setError("Sem conexão. Nenhuma alteração será enfileirada.");if(step==="review")setStep("reason");}},[online]);
 const unit=mode==="organization"?snapshot?.units.find(u=>u.id===selectedId):undefined;
 const module=mode==="availability"?snapshot?.modules.find(m=>m.id===selectedId):undefined;
 const updateUnit=(patch:Partial<ReturnType<typeof newUnitDraft>>)=>{
  setDraft(d=>d?.kind==="organization"?{...d,unit:{...d.unit,...patch}}:d);setReview(null);setError("");
 };
 const editable=online&&!busy&&!readOnly&&!uncertain;
 const choose=(id:string)=>{setCompleted(false);setDraft(null);setReason("");setReview(null);setSelectedId(id);setError("");setFeedback("");setStep("detail");};
 function startUnit(newUnit:boolean,stateOnly=false){if(!editable)return;const u=newUnit?newUnitDraft():unit?unitDraft(unit):null;if(!u)return;if(hints.desiredActive!==undefined)u.is_active=hints.desiredActive;if(stateOnly&&unit)u.is_active=hints.desiredActive??!unit.is_active;setDraft({kind:"organization",unit:u});setReason("");setReview(null);setStep(stateOnly?"active":"name");setError("");setFeedback("");}
 function startModule(m:ModuleRecord){if(!editable||!snapshot)return;const d={id:m.id,is_ready:hints.desiredActive??!m.is_ready};const issue=moduleValidation(d,snapshot);if(issue){setError(issue);return;}setDraft({kind:"availability",module:d});setReason("");setReview(null);setStep("reason");setError("");}
 function nextUnit(s:Step){if(!draft||draft.kind!=="organization"||!snapshot)return;
  const d=draft.unit;
  if(step==="name"&&(d.name.trim().length<2||d.name.trim().length>160)){setError("Informe um nome de 2 a 160 caracteres.");return;}
  if(step==="code"&&(!d.code.trim()||d.code.trim().length>40)){setError("Informe o código oficial, até 40 caracteres.");return;}
  if(step==="active"){const issue=unitValidation(d,snapshot);if(issue){setError(issue);return;}}
  setStep(s);setError("");
 }
 async function reviewDraft(){if(!draft||!snapshot||!editable||pending.current)return;pending.current=true;setBusy(true);setReview(null);setError("");
  try{const r=await prepareStructure(user.id,draft,snapshot,reason);if(alive.current){setReview(r);setStep("review");}}
  catch(e){if(alive.current){setError(govError(e).message);if(e instanceof GovError&&e.code==="conflict"){setDraft(null);setStep("list");await refresh();setError("A estrutura mudou. Selecione novamente para revisar.");}}}
  finally{pending.current=false;if(alive.current)setBusy(false);}
 }
 async function confirm(){if(!draft||!review||!editable||step!=="review"||pending.current||review.key!==structureKey(draft,review.version,reason))return;
  const current=review;setCompleted(false);pending.current=true;setReview(null);setBusy(true);setError("");setFeedback("");
  try{const next=await persistStructure(user.id,draft,current,current.key);if(!alive.current)return;setSnapshot(next);setCompleted(true);setUncertain(false);
   setSelectedId(draft.kind==="organization"?draft.unit.id:draft.module.id);
   setFeedback("Alteração confirmada pelo servidor. A situação e os acessos efetivos foram consultados novamente.");setStep("result");
  }catch(e){if(alive.current){setUncertain(true);setError(govError(e).message);setFeedback("Não consegui confirmar a alteração. Confira a situação antes de repetir.");setStep("result");}}
  finally{pending.current=false;if(alive.current)setBusy(false);}
 }
 async function reconcile(){
  if(busy||!draft)return;const s=await refresh();if(!s||!alive.current)return;
  setUncertain(false);setCompleted(false);setReview(null);setFeedback(matchesStructure(draft,s)?"A situação desejada consta na consulta. Não repeti a operação.":"A situação desejada não consta na consulta. Revise o cadastro antes de fazer uma nova tentativa.");setStep("result");
 }
 const ud=draft?.kind==="organization"?draft.unit:null;
 const md=draft?.kind==="availability"?draft.module:null;
 const resultUnit=ud?snapshot?.units.find(u=>u.id===ud.id):null;
 const resultModule=md?snapshot?.modules.find(m=>m.id===md.id):null;
 const title:Record<Step,string>={list:mode==="organization"?"Qual unidade você quer consultar?":"Qual módulo você quer consultar?",detail:"Confira a situação atual",name:"Como se chama a unidade?",code:"Qual é o código oficial?",type:"Que tipo de unidade é?",parent:"A qual unidade ela pertence?",description:"Quer adicionar uma descrição?",active:"Qual será a situação da unidade?",reason:"Qual é o motivo desta mudança?",review:"Confira antes de confirmar",paused:"Atividade pausada",cancelled:"Atividade encerrada",result:"Resultado da atividade"};
 const unitLabel=(id:string|null)=>id?snapshot?.units.find(u=>u.id===id)?.name||"Unidade indisponível":"Sem unidade superior";
 const summaryUnit=ud||unit,summaryModule=md?snapshot?.modules.find(m=>m.id===md.id):module;
 const unitTypeLabel=(type:string)=>UNIT_TYPES.find(([id])=>id===type)?.[1]||"Tipo não reconhecido";
 const backToList=()=>{setCompleted(false);setDraft(null);setReview(null);setSelectedId("");setReason("");setFeedback("");setError("");setUncertain(false);setStep("list");void refresh();};
 return <section className="mia-gov" aria-label="Jornada guiada da Governança" data-gov-action={intent.action}>
  <header className="mia-gov-header"><MiaAvatar inline caption={false}/><div><strong>Governança com MIA</strong><small>{mode==="organization"?"Estrutura organizacional":"Disponibilidade de módulos"}</small></div></header>
  <div className="mia-gov-grid"><div className="mia-gov-main" role="region" aria-label="Etapa da atividade">
   <h2 ref={heading} tabIndex={-1}>{title[step]}</h2>
   {busy&&<p role="status">Confirmando dados no servidor…</p>}{error&&<p role="alert" className="mia-gov-error">{error}</p>}{feedback&&<p role="status">{feedback}</p>}
   {readOnly&&<p>Somente consulta. Nenhuma mudança será preparada.</p>}
   {step==="list"&&<><label>{mode==="organization"?"Nome da secretaria ou unidade":"Nome do módulo"}<input value={query} disabled={busy} onChange={e=>setQuery(e.target.value)}/></label>
    {!snapshot&&!busy&&<button onClick={()=>void refresh()} disabled={!online}>Consultar novamente</button>}
    {snapshot&&(mode==="organization"?structureFilter(snapshot.units,u=>u.name+" "+u.code,query).map(u=><button className="mia-gov-person" key={u.id} disabled={busy} onClick={()=>choose(u.id)}><b>{u.name}</b><small>{unitTypeLabel(u.unit_type)} · {u.is_active?"Ativa":"Inativa"} · {unitLabel(u.parent_id)}</small></button>):structureFilter(snapshot.modules,m=>m.label,query).map(m=><button className="mia-gov-person" key={m.id} disabled={busy} onClick={()=>choose(m.id)}><b>{m.label}</b><small>{m.is_ready?"Disponível":"Indisponível"}</small></button>))}
    {snapshot&&mode==="organization"&&!readOnly&&<button onClick={()=>startUnit(true)} disabled={!editable}>Criar nova unidade</button>}
    {snapshot&&((mode==="organization"&&structureFilter(snapshot.units,u=>u.name+" "+u.code,query).length===0)||(mode==="availability"&&structureFilter(snapshot.modules,m=>m.label,query).length===0))&&<p>Nenhum registro encontrado com este filtro.</p>}
   </>}
   {step==="detail"&&unit&&<><article><strong>{unit.name}</strong><p>{unitTypeLabel(unit.unit_type)} · {unit.is_active?"Ativa":"Inativa"}</p><p>Código: {unit.code}</p><p>Unidade superior: {unitLabel(unit.parent_id)}</p><p>{unit.child_count} unidade(s) subordinada(s) ativas; {unit.assignment_count} vínculo(s) ativo(s) ou programado(s); {unit.effective_count} acesso(s) efetivo(s).</p><p>{unit.team_count} equipe(s) e {unit.establishment_count} estabelecimento(s) de Saúde com vínculo ativo.</p></article>{!readOnly&&<><button disabled={!editable} onClick={()=>startUnit(false)}>Revisar dados e situação</button><button disabled={!editable||(hints.desiredActive!==undefined&&hints.desiredActive===unit.is_active)} onClick={()=>startUnit(false,true)}>{(hints.desiredActive??!unit.is_active)?"Revisar ativação da unidade":"Revisar inativação da unidade"}</button></>}<button onClick={backToList} disabled={busy}>Consultar outra unidade</button></>}
   {step==="detail"&&module&&<><article><strong>{module.label}</strong><p>{module.is_ready?"Disponível":"Indisponível"} · {module.assignment_count} vínculo(s) vigente(s) ou programado(s); {module.effective_count} acesso(s) efetivo(s).</p><p>{module.description||"Sem descrição."}</p>{!module.is_ready&&!module.technical_ready&&<p>Implantação técnica não confirmada. O catálogo não torna uma função inexistente operacional.</p>}{module.protected&&<p>O caminho administrativo de recuperação deve permanecer ativo.</p>}</article>{!readOnly&&<><button disabled={!editable||!!moduleValidation({id:module.id,is_ready:hints.desiredActive??!module.is_ready},snapshot!)} onClick={()=>startModule(module)}>{(hints.desiredActive??!module.is_ready)?"Revisar disponibilização":"Revisar indisponibilização"}</button>{moduleValidation({id:module.id,is_ready:hints.desiredActive??!module.is_ready},snapshot!)&&<p>{moduleValidation({id:module.id,is_ready:hints.desiredActive??!module.is_ready},snapshot!)}</p>}</>}<button onClick={backToList} disabled={busy}>Consultar outro módulo</button></>}
   {step==="name"&&ud&&<><label>Nome da unidade<input value={ud.name} maxLength={160} disabled={!editable} onChange={e=>updateUnit({name:e.target.value})}/></label><button disabled={!editable} onClick={()=>nextUnit("code")}>Continuar</button></>}
   {step==="code"&&ud&&<><label>Código oficial da unidade<input value={ud.code} maxLength={40} disabled={!editable} onChange={e=>updateUnit({code:e.target.value})}/></label><button disabled={!editable} onClick={()=>nextUnit("type")}>Continuar</button><button onClick={()=>setStep("name")}>Voltar ao nome</button></>}
   {step==="type"&&ud&&<><label>Tipo de unidade<select aria-label="Tipo de unidade" value={ud.unit_type} onChange={e=>updateUnit({unit_type:e.target.value as UnitKind})} disabled={!editable}>{UNIT_TYPES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button disabled={!editable} onClick={()=>nextUnit("parent")}>Continuar</button><button onClick={()=>setStep("code")}>Voltar ao código</button></>}
   {step==="parent"&&ud&&snapshot&&<><label>Unidade superior<select aria-label="Unidade superior" value={ud.parent_id||""} disabled={!editable} onChange={e=>updateUnit({parent_id:e.target.value||null})}><option value="">Sem unidade superior</option>{snapshot.units.filter(x=>!descendants(snapshot.units,ud.id).has(x.id)&&(x.is_active||x.id===ud.parent_id)).map(x=><option value={x.id} key={x.id}>{x.name} · {x.code}</option>)}</select></label><button disabled={!editable} onClick={()=>nextUnit("description")}>Continuar</button><button onClick={()=>setStep("type")}>Voltar ao tipo</button></>}
   {step==="description"&&ud&&<><label>Descrição (opcional)<textarea maxLength={500} value={ud.description||""} onChange={e=>updateUnit({description:e.target.value})} disabled={!editable}/></label><button disabled={!editable} onClick={()=>nextUnit("active")}>Continuar</button><button onClick={()=>setStep("parent")}>Voltar à hierarquia</button></>}
   {step==="active"&&ud&&<><label>Situação<select aria-label="Situação" value={ud.is_active?"active":"inactive"} onChange={e=>updateUnit({is_active:e.target.value==="active"})} disabled={!editable}><option value="active">Ativa</option><option value="inactive">Inativa</option></select></label>{unit&&<p>{unit.assignment_count} vínculo(s) vigente(s) ou programado(s). Alterações na estrutura não concedem novos acessos.</p>}<button disabled={!editable} onClick={()=>nextUnit("reason")}>Continuar</button><button onClick={()=>setStep("description")}>Voltar à descrição</button></>}
   {step==="reason"&&draft&&<><label>Motivo da alteração<textarea value={reason} maxLength={400} onChange={e=>{setReason(e.target.value);setReview(null);}} disabled={!editable}/></label><button disabled={!editable||reason.trim().length<3} onClick={()=>void reviewDraft()}>Revisar alteração</button><button disabled={busy} onClick={()=>{setReview(null);setStep(ud?"name":"detail")}}>Corrigir dados</button></>}
   {step==="review"&&draft&&review&&<><p>Nenhuma mudança foi gravada. Revise o antes e o depois.</p>
    {ud&&<article><p><b>Antes:</b> {unit?unit.name+" · "+(unit.is_active?"Ativa":"Inativa")+" · "+unitLabel(unit.parent_id):"Unidade ainda não existe."}</p><p><b>Depois:</b> {ud.name} ({ud.code}) · {unitTypeLabel(ud.unit_type)} · {ud.is_active?"Ativa":"Inativa"} · {unitLabel(ud.parent_id)}</p><p>{unit?.effective_count||0} acesso(s) efetivo(s), {unit?.assignment_count||0} vínculo(s) ativo(s) ou programado(s), {unit?.team_count||0} equipe(s). Nenhuma atribuição será criada.</p></article>}
    {md&&module&&<article><strong>{module.label}</strong><p>Antes: {module.is_ready?"Disponível":"Indisponível"}. Depois: {md.is_ready?"Disponível":"Indisponível"}.</p><p>{module.assignment_count} vínculo(s) ativo(s) ou programado(s), {module.effective_count} acesso(s) efetivo(s) antes da alteração.</p><p>{md.is_ready?"Os vínculos ainda vigentes poderão voltar a ter acesso se todas as regras continuarem válidas.":"Os acessos serão recalculados pelo servidor. As permissões e o histórico serão preservados."}</p></article>}
    <p>Motivo: {reason}</p><button disabled={!editable} onClick={()=>void confirm()}>Confirmar alteração</button><button disabled={busy} onClick={()=>{setReview(null);setStep("reason")}}>Corrigir revisão</button></>}
   {step==="result"&&<>{resultUnit&&<article><strong>{resultUnit.name}</strong><p>{resultUnit.is_active?"Ativa":"Inativa"} · {resultUnit.effective_count} acesso(s) efetivo(s).</p></article>}{resultModule&&<article><strong>{resultModule.label}</strong><p>{resultModule.is_ready?"Disponível":"Indisponível"} · {resultModule.effective_count} acesso(s) efetivo(s).</p></article>}
     {uncertain?<button disabled={busy||!online} onClick={()=>void reconcile()}>Consultar situação antes de repetir</button>:<button onClick={backToList} disabled={busy}>Nova consulta</button>}<button disabled={busy||uncertain} onClick={()=>onClose(true)}>Concluir</button></>}
  </div><aside className="mia-gov-summary"><details open><summary>Resumo da atividade</summary><dl>
   <dt>Operação</dt><dd>{readOnly?"Consulta":mode==="organization"?"Estrutura":"Disponibilidade"}</dd>
   {summaryUnit&&<><dt>Unidade</dt><dd>{summaryUnit.name||"A definir"}</dd><dt>Hierarquia</dt><dd>{unitLabel(summaryUnit.parent_id)}</dd><dt>Situação</dt><dd>{summaryUnit.is_active?"Ativa":"Inativa"}</dd></>}
   {summaryModule&&<><dt>Módulo</dt><dd>{summaryModule.label}</dd><dt>Situação</dt><dd>{(md?.is_ready??summaryModule.is_ready)?"Disponível":"Indisponível"}</dd></>}
   <dt>Motivo</dt><dd>{reason||"A definir"}</dd><dt>Estado</dt><dd>{completed?"Confirmado":uncertain?"Conferência pendente":"Sem alteração confirmada"}</dd>
  </dl></details></aside></div>
 </section>;
}
