import {useEffect,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {MiaAvatar} from "../Mia";
import type {GovIntent} from "./intent";
import * as service from "./service";
import * as transfer from "./g03TransferService";
import type {Snapshot,GovUser,Effective,Named} from "./service";
import type {AccessRecord,AuditRecord,Page,TransferAssignment,TransferDraft,TransferScopeOption,TransferState} from "./g03TransferService";
import "./governance.css";

type Props={user:User;intent:GovIntent;online:boolean;onClose:(completed?:boolean)=>void};
type Step="identity"|"source"|"destination"|"role"|"modules"|"tasks"|"scopes"|"validity"|"review"|"result";
const norm=(x:string)=>x.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
const formatDate=(x:string|null)=>x?x.split("-").reverse().join("/"):"Sem fim definido";
const label=(x:string,items:Named[])=>transfer.byId(x,items);
const labels=(xs:string[],items:Named[])=>xs.length?xs.map(x=>label(x,items)).join(", "):"Nenhum";
const actionLabels:Record<string,string>={
 ASSIGNMENT_TRANSFER:"Transferência de vínculo",ASSIGNMENT_SAVE:"Atribuição de acesso registrada",ASSIGNMENT_END:"Atribuição encerrada",
 SCOPE_SAVE:"Área de atuação acrescentada",SCOPE_DELETE:"Área de atuação retirada",
 SCOPED_TASK_GRANTS:"Jornadas revisadas",USER_PROVISIONED:"Conta criada",USER_DEACTIVATE:"Conta suspensa",USER_REACTIVATE:"Conta reativada",
 INVITED_ASSIGNMENT_CREATE:"Atribuição inicial",INVITE_REQUEST_APPROVAL_STARTED:"Análise iniciada",
 INVITE_REQUEST_REJECTED:"Solicitação recusada",INVITE_REQUEST_APPROVED:"Solicitação aprovada",ORG_UNIT_SAVE:"Unidade revisada",
 MODULE_SAVE:"Módulo revisado",TEMPORARY_CREDENTIAL_REISSUED:"Credencial provisória reemitida",
};
const userTime=(x:string)=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(x));
function safeReason(x:string|null){return typeof x==="string"?x.replace(/\b(?:senha|token|password)\s*[:=]\s*\S+/gi,"[credencial omitida]").slice(0,400):"";}
function Frame({children,summary,heading,onClose,busy,done,action}:{children:React.ReactNode;summary?:React.ReactNode;heading:string;onClose:Props["onClose"];busy:boolean;done?:boolean;action:string}){
 const title=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{title.current?.focus();},[heading]);
 return <section className="mia-gov" aria-label="Jornada guiada da Governança" data-gov-action={action}>
  <header className="mia-gov-header"><MiaAvatar inline caption={false}/><div><strong>Governança com MIA</strong><small>Atividade guiada · revisão antes de alterar</small></div><button disabled={busy} onClick={()=>onClose(done)}>Voltar ao hall</button></header>
  <div className="mia-gov-grid"><div className="mia-gov-main" role="region" aria-label="Etapa da atividade"><h2 ref={title} tabIndex={-1}>{heading}</h2>{children}</div><aside className="mia-gov-summary" aria-label="Resumo da atividade">{summary||<p>Esta atividade somente consulta informações autorizadas.</p>}</aside></div>
 </section>;
}
export function G03TransferJourney(p:Props){
 if(p.intent.action==="directoryAccess"||p.intent.action==="weeklyAudit")return <ReadJourney key={p.user.id+":"+p.intent.action} {...p}/>;
 return <TransferJourney key={p.user.id} {...p}/>;
}
function TransferJourney({user,intent,online,onClose}:Props){
 const [step,setStep]=useState<Step>("identity"),[cat,setCat]=useState<Snapshot|null>(null),[target,setTarget]=useState<TransferState|null>(null);
 const [query,setQuery]=useState(intent.email||intent.name),[found,setFound]=useState<GovUser[]>([]),[searched,setSearched]=useState(false);
 const [draft,setDraft]=useState<TransferDraft>(()=>transfer.blankTransfer()),[opts,setOpts]=useState<TransferScopeOption[]>([]);
 const [review,setReview]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
 const [result,setResult]=useState<TransferState|null>(null),[effective,setEffective]=useState<Effective[]|null>(null),[resultId,setResultId]=useState(""),[uncertain,setUncertain]=useState(false);
 const mounted=useRef(true),serial=useRef(0),pending=useRef(false),searchInitial=useRef(false);
 const enabled=online&&!busy&&!pending.current;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;serial.current++}},[]);
 useEffect(()=>{if(!online){serial.current++;setBusy(false);setReview("");if(pending.current){setStep("result");setUncertain(true);setStatus("A conexão foi interrompida depois do envio. Confira o estado antes de tentar outra vez.");}else{if(step==="review")setStep("validity");setStatus("Atividade interrompida. Será necessário conferir os dados antes de confirmar.");}}},[online]);
 useEffect(()=>{if(online&&!searchInitial.current){searchInitial.current=true;if(query.trim())void search();}},[online]);
 const change=(p:Partial<TransferDraft>)=>{setDraft(x=>({...x,...p}));setReview("");setError("");setStatus("");setUncertain(false);};
 const goto=(s:Step)=>{setStep(s);setReview("");setError("");setStatus("");};
 const take=()=>{const n=++serial.current;setBusy(true);setError("");setStatus("");return n;};
 const okay=(n:number)=>mounted.current&&n===serial.current;
 const fail=(e:unknown,n:number)=>{if(okay(n))setError(service.govError(e).message)};
 const finish=(n:number)=>{if(okay(n))setBusy(false)};
 async function search(){
  if(!enabled||!query.trim())return;const n=take();setTarget(null);setFound([]);setSearched(false);setReview("");
  try{const s=await service.loadSnapshot(user.id);if(!okay(n))return;const f=service.findIdentity(s,query.trim());setCat(s);setFound(f.candidates);setSearched(true);
   if(f.kind==="incomplete"||!s.complete)setError("Consulta incompleta. Atualize antes de transferir.");else if(f.pending.length&&!f.candidates.length)setStatus("Há cadastro pendente. Conclua a entrada antes de transferir.");
  }catch(e){fail(e,n)}finally{finish(n)}
 }
 async function pick(person:GovUser){
  if(!enabled||!cat?.complete)return;const n=take();setReview("");setTarget(null);
  try{const data=await transfer.loadTransferState(user.id,person.user_id);if(!okay(n))return;
   if(service.normalizedEmail(person.email)!==service.normalizedEmail(data.email)||!data.active||data.first_access_pending)throw new service.GovError("invalid","A conta mudou, está suspensa ou ainda não concluiu o primeiro acesso.");
   setTarget(data);setDraft(transfer.blankTransfer(data.today));setStep("source");
  }catch(e){fail(e,n)}finally{finish(n)}
 }
 const source=target?.assignments.find(a=>a.id===draft.sourceId);
 const units=cat?.units||[],mods=cat?.modules||[],roles=cat?.roles||[],tasks=cat?.tasks||[];
 const srcHint=(intent as GovIntent&{sourceHint?:string}).sourceHint||"";
 const dstHint=(intent as GovIntent&{destinationHint?:string}).destinationHint||"";
 const sortedUnits=units.filter(u=>u.is_active&&u.id!==source?.org_unit_id).sort((a,b)=>Number(norm(b.name||b.label||"").includes(norm(dstHint))) - Number(norm(a.name||a.label||"").includes(norm(dstHint))));
 const names=(items:string[],kind:"module"|"task")=>items.length?items.map(id=>kind==="module"?label(id,mods):tasks.find(t=>t.id===id)?.label||"Jornada não disponível").join(", "):"Nenhuma";
 const scopeName=(s:{scope_type:string;scope_key:string})=>s.scope_type==="MODULE"?label(s.scope_key,mods):["ORG_UNIT","SECRETARIAT"].includes(s.scope_type)?label(s.scope_key,units):"Área histórica (não copiada)";
 const displayAssignment=(a:TransferAssignment)=><><b>{label(a.org_unit_id,units)} · {label(a.role_id,roles)}</b><small>{names(a.module_ids,"module")} · {names(a.task_ids,"task")}</small><small>De {formatDate(a.valid_from)} até {formatDate(a.valid_until)} · Áreas: {a.scopes.length?a.scopes.map(scopeName).join(", "):"Sem restrição adicional registrada"}</small></>;
 async function nextScopes(){
  if(!enabled||!draft.unit||!draft.modules.length)return;const n=take();
  try{const x=await transfer.loadDestinationOptions(user.id,draft.unit,draft.modules);
   if(okay(n)){setOpts(x);change({scopes:[],scopeReviewed:false});setStep("scopes");}
  }catch(e){fail(e,n)}finally{finish(n)}
 }
 async function prepare(){
  if(!enabled||intent.readOnly||!target||!cat)return;setReview("");const n=take();
  try{const token=await transfer.prepareTransfer(user.id,target,draft);
   if(okay(n)){setReview(token);setStep("review");}
  }catch(e){fail(e,n)}finally{finish(n)}
 }
 async function showEffective(id:number,n:number){
  try{const x=await service.loadEffective(user.id,id);if(okay(n))setEffective(x)}
  catch{if(okay(n)){setEffective(null);setError("Não consegui confirmar o acesso efetivo. Consulte novamente antes de usar.");}}
 }
 async function confirm(){
  if(!enabled||intent.readOnly||pending.current||!target||!review||review!==transfer.transferReviewKey(target,draft))return;
  pending.current=true;const key=review;setReview("");const n=take();
  try{const r=await transfer.commitTransfer(user.id,target,draft,key);if(!okay(n))return;
   setResult(r.state);setResultId(r.destinationId);setStep("result");setUncertain(false);setStatus("Transferência registrada. Conferindo o acesso efetivo sem gravar outra alteração.");
   await showEffective(target.user_id,n);
   if(okay(n))setStatus(draft.from>target.today?"Vigência futura registrada. O novo vínculo não concede acesso antes da data escolhida.":"Transferência registrada pelo servidor.");
  }catch(e){if(okay(n)){setStep("result");setUncertain(true);setError(service.govError(e).message);setStatus("Ainda não tenho a confirmação da transferência. Verifique o estado antes de repetir; não farei outra tentativa automaticamente.");}}
  finally{pending.current=false;if(mounted.current)setBusy(false);finish(n)}
 }
 async function reconcile(){
  if(!enabled||!target)return;const n=take();
  try{const x=await transfer.loadTransferState(user.id,target.user_id);if(!okay(n))return;
   const matches=transfer.reconcileTransfer(target,draft,x);
   setResult(x);setResultId(matches||"");setUncertain(!matches);
   setStatus(matches?"O estado consultado corresponde à transferência revisada. Consulte a auditoria para conferir o autor; não repetirei a gravação.":"Não encontrei a transferência completa no estado consultado. Revise os vínculos e a auditoria antes de iniciar outra alteração.");
   await showEffective(target.user_id,n);
  }catch(e){fail(e,n)}finally{finish(n)}
 }
 const validReview=!!review&&!!target&&review===transfer.transferReviewKey(target,draft);
 const headings:Record<Step,string>={identity:"Quem vai mudar de unidade?",source:"Qual vínculo deve ser encerrado?",destination:"Para onde a pessoa vai?",role:"Qual será o papel no destino?",modules:"Quais módulos serão liberados?",tasks:"Quais jornadas a pessoa poderá executar?",scopes:"Quais áreas de atuação serão registradas?",validity:"Quando começa a transferência?",review:"Confira o que vai mudar",result:"Resultado da transferência"};
 const summary=<><h3>Resumo editável</h3><dl><dt>Pessoa</dt><dd>{target?.name||target?.email||"A confirmar"}</dd><dt>Origem</dt><dd>{source?label(source.org_unit_id,units):"A escolher"}</dd><dt>Destino</dt><dd>{draft.unit?label(draft.unit,units):"A escolher"}</dd><dt>Papel</dt><dd>{draft.role?label(draft.role,roles):"A escolher"}</dd><dt>Módulos e jornadas</dt><dd>{names(draft.modules,"module")} · {names(draft.tasks,"task")}</dd><dt>Áreas</dt><dd>{draft.scopeReviewed?draft.scopes.length?draft.scopes.map(scopeName).join(", "):"Sem restrição adicional revisada":"A revisar"}</dd><dt>Vigência</dt><dd>{formatDate(draft.from||null)} – {formatDate(draft.until||null)}</dd></dl></>;
 const back:Partial<Record<Step,Step>>={source:"identity",destination:"source",role:"destination",modules:"role",tasks:"modules",scopes:"tasks",validity:"scopes",review:"validity"};
 return <Frame action="transfer" heading={intent.readOnly&&step==="source"?"Vínculos da pessoa":headings[step]} busy={busy||pending.current} done={step==="result"&&!uncertain&&!!resultId} onClose={onClose} summary={summary}>
  {busy&&<p role="status">Consultando o servidor…</p>}{error&&<p role="alert" className="mia-gov-error">{error}</p>}{status&&<p role="status">{status}</p>}
  {step==="identity"&&<><label>Nome ou e-mail institucional<input value={query} onChange={e=>{setQuery(e.target.value);setFound([]);setSearched(false);setReview("")}} disabled={!enabled}/></label><button disabled={!enabled||!query.trim()} onClick={()=>void search()}>Consultar</button>{searched&&found.length===0&&<p>Nenhuma conta disponível com essa identificação.</p>}
   {found.length>1&&<p>Encontrei mais de uma pessoa. Escolha pelo e-mail correto.</p>}
   {found.map(p=><button className="mia-gov-person" key={p.user_id} disabled={!enabled||!cat?.complete} onClick={()=>void pick(p)}><b>{p.name||p.email}</b><small>{p.email} · {p.ativo?p.primeiro_acesso?"Primeiro acesso pendente":"Ativa":"Suspensa"}</small></button>)}</>}
  {step==="source"&&target&&<><p>{target.name} · {target.email}. Nenhum outro vínculo será encerrado.</p>{srcHint&&<p>Pista da solicitação: {srcHint}. Confirme a atribuição correta.</p>}
   {intent.readOnly?<>{target.assignments.map(a=><article key={a.id}>{displayAssignment(a)}<p>{a.active?"Ativo (sujeito à vigência)":"Encerrado"}</p></article>)}<p>Você pediu apenas uma consulta. Não vou preparar nenhuma transferência.</p><button onClick={()=>onClose(true)}>Encerrar consulta</button></>:target.assignments.filter(a=>transfer.sourceEligible(a,target.today)).map(a=><button className="mia-gov-person" key={a.id} disabled={!enabled} onClick={()=>{change({...transfer.blankTransfer(target.today),sourceId:a.id});setStep("destination")}}>{displayAssignment(a)}</button>)}
   {!intent.readOnly&&!target.assignments.some(a=>transfer.sourceEligible(a,target.today))&&<p>Não há vínculo vigente transferível. Papéis de administração exigem revisão específica.</p>}</>}
  {step==="destination"&&<>{dstHint&&<p>Pista da solicitação: {dstHint}. Confirme o destino.</p>}<label>Unidade de destino<select disabled={!enabled} value={draft.unit} onChange={e=>change({unit:e.target.value,role:"",modules:[],tasks:[],scopes:[],scopeReviewed:false})}><option value="">Escolha a unidade</option>{sortedUnits.map(u=><option key={u.id} value={u.id}>{u.name||u.label}</option>)}</select></label><button disabled={!enabled||!draft.unit} onClick={()=>goto("role")}>Escolher papel</button></>}
  {step==="role"&&<><label>Papel no destino<select value={draft.role} disabled={!enabled} onChange={e=>change({role:e.target.value,modules:[],tasks:[],scopes:[],scopeReviewed:false})}><option value="">Escolha o papel</option>{roles.filter(r=>r.is_active&&!["SYSTEM_ADMIN","GOVERNANCE_ADMIN"].includes(r.id)).map(r=><option key={r.id} value={r.id}>{r.label||r.name}</option>)}</select></label><button disabled={!enabled||!draft.role} onClick={()=>goto("modules")}>Escolher módulos</button></>}
  {step==="modules"&&<><p>Nada da origem será copiado automaticamente. A compatibilidade do papel será conferida pelo servidor.</p><fieldset><legend>Módulos disponíveis</legend>{mods.filter(m=>m.is_ready).map(m=><label key={m.id} className="mia-gov-check"><input type="checkbox" checked={draft.modules.includes(m.id)} disabled={!enabled} onChange={e=>{const newModules=e.target.checked?[...draft.modules,m.id]:draft.modules.filter(x=>x!==m.id);change({modules:newModules,tasks:draft.tasks.filter(t=>tasks.some(a=>a.id===t&&newModules.includes(a.module_id))),scopes:[],scopeReviewed:false})}}/>{m.label||m.name}</label>)}</fieldset><button disabled={!enabled||!draft.modules.length} onClick={()=>goto("tasks")}>Escolher jornadas</button></>}
  {step==="tasks"&&<><p>Marque somente as jornadas autorizadas para a nova unidade.</p><fieldset><legend>Jornadas</legend>{tasks.filter(t=>t.status==="ATIVA"&&draft.modules.includes(t.module_id)).map(t=><label className="mia-gov-check" key={t.id}><input type="checkbox" checked={draft.tasks.includes(t.id)} disabled={!enabled} onChange={e=>change({tasks:e.target.checked?[...draft.tasks,t.id]:draft.tasks.filter(x=>x!==t.id)})}/>{t.label}</label>)}{!tasks.some(t=>t.status==="ATIVA"&&draft.modules.includes(t.module_id))&&<p>O catálogo não oferece jornadas para os módulos escolhidos.</p>}</fieldset><button disabled={!enabled} onClick={()=>void nextScopes()}>Revisar áreas de atuação</button></>}
  {step==="scopes"&&<><p>As áreas da origem não serão copiadas. Registre apenas as necessárias. Sem uma restrição adicional registrada, ainda valem as regras de papel, módulo, unidade e território.</p>{draft.role==="ACS"&&<p>Área, equipe e microárea operacional de ACS dependem da lotação de Saúde. Esta transferência não cria lotação.</p>}
   <fieldset><legend>Áreas disponíveis no destino</legend>{opts.map(o=>{const checked=draft.scopes.some(s=>s.scope_type===o.scope_type&&s.scope_key===o.scope_key);return <label className="mia-gov-check" key={o.scope_type+o.scope_key}><input type="checkbox" checked={checked} disabled={!enabled} onChange={e=>change({scopeReviewed:false,scopes:e.target.checked?[...draft.scopes,{scope_type:o.scope_type,scope_key:o.scope_key}]:draft.scopes.filter(s=>s.scope_type!==o.scope_type||s.scope_key!==o.scope_key)})}/>{o.label}</label>})}{!opts.length&&<p>Nenhuma área adicional está disponível.</p>}</fieldset>
   <label className="mia-gov-check"><input type="checkbox" disabled={!enabled} checked={draft.scopeReviewed} onChange={e=>change({scopeReviewed:e.target.checked})}/>Revisei as áreas do destino, inclusive se não marquei nenhuma.</label><button disabled={!enabled||!draft.scopeReviewed} onClick={()=>goto("validity")}>Definir vigência</button></>}
  {step==="validity"&&target&&<><label>Começa em<input type="date" min={target.today} value={draft.from} disabled={!enabled} onChange={e=>change({from:e.target.value})}/></label><label>Termina em (opcional)<input type="date" min={draft.from} value={draft.until} disabled={!enabled} onChange={e=>change({until:e.target.value})}/></label><label>Motivo da transferência<textarea maxLength={400} value={draft.reason} disabled={!enabled} onChange={e=>change({reason:e.target.value})}/></label><button disabled={!enabled||!draft.from||draft.from<target.today||!!draft.until&&draft.until<draft.from||draft.reason.trim().length<3} onClick={()=>void prepare()}>Revisar transferência</button></>}
  {step==="review"&&target&&source&&<><article><h3>Antes</h3>{displayAssignment(source)}<p>{target.assignments.filter(a=>a.id!==source.id).length} outro(s) vínculo(s) preservado(s).</p></article>
   <article><h3>Depois</h3><p>{draft.from===target.today?"A origem será encerrada hoje.":`A origem continuará conforme a vigência atual, no máximo até ${formatDate(transfer.sourceEnd(draft,target))}.`}</p><p>{label(draft.unit,units)} · {label(draft.role,roles)} · {names(draft.modules,"module")}</p><p>{names(draft.tasks,"task")}</p><p>Áreas: {draft.scopes.length?draft.scopes.map(scopeName).join(", "):"Sem restrição adicional escolhida"}</p><p>De {formatDate(draft.from)} até {formatDate(draft.until||null)}</p><p>Motivo: {draft.reason}</p>{draft.role==="ACS"&&<p>Jornadas de ACS ainda dependem de lotação válida e escopo de Saúde.</p>}</article>
   <p>O cadastro da pessoa permanece. O encerramento da origem e a criação do destino acontecem juntos, ou nenhum é registrado.</p>
   <button disabled={!enabled||!validReview||pending.current} onClick={()=>void confirm()}>Confirmar transferência</button></>}
  {step==="result"&&target&&<>{result&&<article><h3>Vínculos consultados</h3>{result.assignments.map(a=><div key={a.id}>{displayAssignment(a)}<small>{a.active?"Ativo (sujeito à vigência)":"Encerrado"}</small></div>)}</article>}{effective&&<article><h3>Acesso efetivo retornado</h3>{effective.map(a=><p key={a.assignment_id+":"+a.module_id}>{a.org_unit_name} · {a.module_label}: {names(a.task_ids,"task")}</p>)}{!effective.length&&<p>Nenhum acesso efetivo retornado.</p>}{resultId&&draft.role==="ACS"&&!effective.some(a=>a.assignment_id===resultId&&a.task_ids.some(x=>x.startsWith("acs.")))&&<p>O vínculo não retornou jornadas operacionais de ACS. Verifique lotação, equipe e microárea na Saúde.</p>}</article>}
   <button disabled={!enabled||pending.current} onClick={()=>void reconcile()}>Conferir estado sem repetir</button><button disabled={!enabled} onClick={()=>onClose(!!resultId&&!uncertain)}>Encerrar atividade</button></>}
  {step!=="result"&&<div className="mia-gov-actions">{back[step]&&<button disabled={!enabled} onClick={()=>goto(back[step]!)}>Voltar e corrigir</button>}<button disabled={busy||pending.current} onClick={()=>{setReview("");setTarget(null);setFound([]);setQuery("");setDraft(transfer.blankTransfer());setResult(null);setEffective(null);onClose(true)}}>Cancelar atividade</button></div>}
 </Frame>;
}
function ReadJourney({user,intent,online,onClose}:Props){
 const audit=intent.action==="weeklyAudit";
 const [cat,setCat]=useState<{units:Named[];modules:Named[]}|null>(null),[unit,setUnit]=useState(""),[module,setModule]=useState("");
 const [filters,setFilters]=useState(()=>({...transfer.localWeek(),onlyMine:true,search:""}));
 const [rows,setRows]=useState<Page<AccessRecord|AuditRecord>|null>(null),[page,setPage]=useState(0),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const live=useRef(true),seq=useRef(0),started=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;seq.current++}},[]);
 useEffect(()=>{if(!online){seq.current++;setBusy(false);setRows(null);setError("Sem conexão. A consulta precisa ser atualizada.")}},[online]);
 const good=(n:number)=>live.current&&seq.current===n;
 const clear=()=>{seq.current++;setRows(null);setPage(0);setError("");setBusy(false)};
 async function catalog(){
  if(!online)return;const n=++seq.current;setBusy(true);setError("");
  try{const c=await transfer.loadAccessCatalog(user.id);if(!good(n))return;setCat(c);
   const hint=(intent as GovIntent&{moduleHint?:string;unitHint?:string}).moduleHint||intent.unitHint||"";
   if(hint){const m=c.modules.filter(x=>(norm(x.label||x.name||"")===norm(hint)||norm(x.id)===norm(hint))),u=c.units.filter(x=>norm(x.name||x.label||"")===norm(hint));if(m.length===1&&u.length===0)setModule(m[0].id);else if(u.length===1&&m.length===0)setUnit(u[0].id);}
  }catch(e){if(good(n))setError(service.govError(e).message)}finally{if(good(n))setBusy(false)}
 }
 async function load(p=0){
  if(!online||busy||!audit&&!module&&!unit)return;const n=++seq.current;setBusy(true);setError("");setRows(null);
  try{const r=audit?await transfer.loadAuditPage(user.id,filters,p):await transfer.loadAccessPage(user.id,module,unit,p);
   if(good(n)){setRows(r);setPage(p);}
  }catch(e){if(good(n))setError(service.govError(e).message)}finally{if(good(n))setBusy(false)}
 }
 useEffect(()=>{if(online&&!started.current){started.current=true;if(audit)void load();else void catalog();}},[online]);
 const disabled=!online||busy;
 return <Frame action={intent.action} heading={audit?"O que foi alterado?":"Quem tem acesso?"} busy={busy} onClose={onClose} done={!!rows}>
  {busy&&<p role="status">Consultando dados autorizados…</p>}{error&&<p role="alert" className="mia-gov-error">{error}</p>}
  {audit?<><p>Período local de Pitangueiras. O histórico é filtrado antes da paginação.</p><label>De<input type="date" value={filters.from} disabled={disabled} onChange={e=>{clear();setFilters(x=>({...x,from:e.target.value}))}}/></label><label>Até<input type="date" value={filters.until} disabled={disabled} onChange={e=>{clear();setFilters(x=>({...x,until:e.target.value}))}}/></label><label className="mia-gov-check"><input type="checkbox" checked={filters.onlyMine} disabled={disabled} onChange={e=>{clear();setFilters(x=>({...x,onlyMine:e.target.checked}))}}/>Somente minhas alterações</label><label>Filtrar por pessoa ou atividade<input maxLength={100} value={filters.search} disabled={disabled} onChange={e=>{clear();setFilters(x=>({...x,search:e.target.value}))}}/></label></>:<>{!cat&&<button disabled={disabled} onClick={()=>void catalog()}>Carregar catálogo</button>}{cat&&<><label>Secretaria ou unidade (inclui subordinadas)<select aria-label="Secretaria ou unidade (inclui subordinadas)" disabled={disabled} value={unit} onChange={e=>{clear();setUnit(e.target.value)}}><option value="">Todas as unidades</option>{cat.units.map(u=><option key={u.id} value={u.id}>{u.name||u.label}</option>)}</select></label><label>Módulo<select aria-label="Módulo" disabled={disabled} value={module} onChange={e=>{clear();setModule(e.target.value)}}><option value="">Todos os módulos da unidade</option>{cat.modules.map(m=><option key={m.id} value={m.id}>{m.label||m.name}</option>)}</select></label></>}<p>Consulta acessos efetivos por vínculos. Administradores globais possuem acesso administrativo aos módulos disponíveis, mesmo sem vínculo explícito nesta unidade; a lista não representa autorização clínica.</p></>}
  <button disabled={disabled||!audit&&!module&&!unit} onClick={()=>void load(0)}>Consultar</button>
  {rows&&<><p role="status">{rows.rows.length} resultado(s) nesta página.</p>{rows.rows.map(row=>audit?(()=>{const a=row as AuditRecord;return <article key={a.source+":"+a.id}><h3>{actionLabels[a.action]||"Alteração registrada"}</h3><p>{userTime(a.created_at)} · {a.actor_name||a.actor_email||"Autor não identificado"}{(a.target_name||a.target_email)&&` · Pessoa: ${a.target_name||a.target_email}`}</p>{safeReason(a.justification)&&<p>Motivo: {safeReason(a.justification)}</p>}</article>})():(()=>{const a=row as AccessRecord;return <article key={a.assignment_id+":"+a.module_id}><h3>{a.user_name||a.user_email}</h3><p>{a.user_email} · {a.role_label} · {a.org_unit_name}</p><p>{a.module_label} · {a.task_ids.length} jornada(s) efetiva(s)</p><p>Vigência: {formatDate(a.valid_from)} – {formatDate(a.valid_until)}</p></article>})())}
   {!rows.rows.length&&<p>Nenhum registro foi retornado para estes filtros.</p>}
   <div className="mia-gov-actions"><button disabled={disabled||page===0} onClick={()=>void load(page-1)}>Página anterior</button><span>Página {page+1}</span><button disabled={disabled||!rows.has_more} onClick={()=>void load(page+1)}>Próxima página</button></div></>}
  <button disabled={busy} onClick={()=>onClose(!!rows)}>Encerrar consulta</button>
 </Frame>;
}
