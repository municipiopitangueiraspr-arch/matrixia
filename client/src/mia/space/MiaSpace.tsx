import {useCallback,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode,type FormEvent,type KeyboardEvent} from "react";
import type {User} from "@supabase/supabase-js";
import {ArrowUp,ArrowUpRight,Bell,BookOpen,Check,ChevronDown,ChevronRight,Clock3,ClipboardList,ListChecks,LogOut,Search,Settings2,Sparkles,WifiOff,X} from "lucide-react";
import {MiaAvatar,MiaLogo} from "../Mia";
import {NoticeReady} from "../LoginTransition";
import {availableIntents,isIntentAvailable} from "./catalogue";
import {interpretIntent,normalizeIntentText,extractIntentParameters} from "./resolver";
import type {MiaAccess,MiaIntent,MiaParameters,MiaInterpretation} from "./contracts";
import {useMiaContextualData} from "./useMiaContextualData";
import {MiaCommunication} from "./MiaCommunication";
import "./space.css";

export interface MiaSpaceProps {
 user:User;
 access:MiaAccess;
 municipalityKey:string|null;
 /** Returns false or rejects if routing was not accepted. No municipal mutation is performed here. */
 onOpen:(intent:MiaIntent,parameters:MiaParameters)=>boolean|void|Promise<boolean|void>;
 onLogout:()=>void|Promise<void>;
 onHome?:()=>void;
 onLegacyHall?:()=>void;
 canOpenLegacy:boolean;
 parkedActivity?:{label:string;intentId:string};
 onResume?:()=>boolean|void|Promise<boolean|void>;
 accessRefreshing?:boolean;
 accessIncomplete?:boolean;
 onRefreshAccess?:()=>void;
}
type Panel="activities"|"pending"|"history";
type Drawer="communications"|"administration"|"account";
type InteractionState="reception"|"idle"|"typing"|"interpreting"|"options"|"executing"|"concluded"|"attention"|"error";
type Preferences={reducedMotion:boolean;largeText:boolean};
const defaults:Preferences={reducedMotion:false,largeText:false};
export function miaGreeting(user:User,now=new Date()){
 const hour=Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hourCycle:"h23",timeZone:"America/Sao_Paulo"}).format(now));
 const whole=user.user_metadata?.full_name||user.user_metadata?.name||"";
 const name=typeof whole==="string"?whole.trim().split(/\s+/)[0]:"";
 return (hour<12?"Bom dia":hour<18?"Boa tarde":"Boa noite")+(name?", "+name+"!":"!");
}
function displayName(user:User){const n=user.user_metadata?.full_name||user.user_metadata?.name;return typeof n==="string"&&n.trim()?n.trim():"Minha conta"}
function initials(user:User){const n=user.user_metadata?.full_name||user.user_metadata?.name||user.email||"U";return String(n).split(/[\s@._-]+/).filter(Boolean).slice(0,2).map(x=>x[0]?.toUpperCase()).join("")||"U"}
function preferenceKey(userId:string,municipalityKey:string|null){return "matrixia:mia:preferencias:v1:"+encodeURIComponent(userId)+":"+encodeURIComponent(municipalityKey??"sem-contexto")}
function readPreferences(key:string):Preferences{
 try{const stored=JSON.parse(localStorage.getItem(key)||"null");return {reducedMotion:stored?.reducedMotion===true,largeText:stored?.largeText===true}}catch{return defaults}
}
function dateLabel(value:number){if(!Number.isFinite(value))return "Atividade recente";return new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}).format(new Date(value))}
function choiceIntents(result:MiaInterpretation):readonly MiaIntent[]{return result.kind==="direct"?[result.intent]:result.intents??[]}
function boundedParams(intent:MiaIntent,parameters:MiaParameters):MiaParameters{return Object.fromEntries(Object.entries(parameters).filter(([key])=>intent.parameters?.includes(key as keyof MiaParameters))) as MiaParameters}
// Native dialog provides focus containment, inert background and Escape.
function ContextDrawer({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const closer=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{
  const prior=document.activeElement as HTMLElement|null;
  const el=dialog.current;
  if(el&&!el.open)el.showModal();
  closer.current?.focus();
  return()=>{if(el?.open)el.close();if(prior?.isConnected)prior.focus({preventScroll:true})};
 },[]);
 return <dialog ref={dialog} className="mia-drawer" aria-label={title} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===dialog.current)onClose()}}>
  <div className="mia-drawer-inner"><header className="mia-drawer-head"><span>{title}</span><button ref={closer} type="button" className="mia-icon-button" aria-label="Fechar painel" onClick={onClose}><X size={20}/></button></header>{children}</div>
 </dialog>
}
function ActivityButton({intent,onClick,description=true}:{intent:MiaIntent;onClick:()=>void;description?:boolean}){
 return <button type="button" className="mia-activity-item" onClick={onClick}><span><strong>{intent.label}</strong>{description&&<small>{intent.description}</small>}<em>{intent.module}</em></span><ArrowUpRight size={18} aria-hidden="true"/></button>
}
export function MiaCompact({onHome,busy=false}:{onHome:()=>void;busy?:boolean}){
 return <button type="button" className="mia-compact" data-state="active" disabled={busy} onClick={onHome} aria-label="Voltar ao Espaço MIA"><MiaAvatar caption={false} inline/><span>Espaço MIA</span></button>
}

/** The scope key also resets all non-persistent input when the account changes. */
export function MiaSpace(props:MiaSpaceProps){
 return <MiaSpaceSession key={props.user.id+":"+props.municipalityKey} {...props}/>
}
function MiaSpaceSession({user,access,municipalityKey,onOpen,onLogout,onLegacyHall,canOpenLegacy,onHome,parkedActivity,onResume,accessRefreshing=false,accessIncomplete=false,onRefreshAccess}:MiaSpaceProps){
 const intents=useMemo(()=>availableIntents(access),[access]);
 const byId=useMemo(()=>new Map(intents.map(i=>[i.id,i])),[intents]);
 const {notices,pending,history,recordActivity,refresh}=useMiaContextualData({userId:user.id,municipalityKey,access,intents});
 const ready=useContext(NoticeReady);
 useLayoutEffect(()=>{if(ready&&notices.status!=="loading")ready()},[ready,notices.status]);
 const prefKey=preferenceKey(user.id,municipalityKey);
 const [prefs,setPrefs]=useState(()=>readPreferences(prefKey));
 useEffect(()=>{try{localStorage.setItem(prefKey,JSON.stringify(prefs))}catch{/* preferences are optional */}},[prefs,prefKey]);
 const [query,setQuery]=useState("");
 const [panel,setPanel]=useState<Panel|null>(null),[drawer,setDrawer]=useState<Drawer|null>(null);
 const [activityFilter,setActivityFilter]=useState("");
 const [interaction,setInteraction]=useState<InteractionState>("reception");
 const [result,setResult]=useState<MiaInterpretation|null>(null);
 const [message,setMessage]=useState("");
 const [suggestionOpen,setSuggestionOpen]=useState(false);
 const [loggingOut,setLoggingOut]=useState(false);
 const input=useRef<HTMLTextAreaElement>(null),live=useRef(true),busy=useRef(false),suggestionRefs=useRef<Array<HTMLButtonElement|null>>([]);
 const [greeting,setGreeting]=useState(()=>miaGreeting(user));
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[]);
 useEffect(()=>{const update=()=>setGreeting(miaGreeting(user));const timer=window.setInterval(update,60000);return()=>window.clearInterval(timer)},[user]);
 const permittedHistory=useMemo(()=>history.filter(h=>byId.has(h.intentId)),[history,byId]);
 const recentIntentId=permittedHistory[0]?.intentId;
 const suggestions=useMemo(()=>query.trim().length>=2?choiceIntents(interpretIntent(query,access,recentIntentId)).filter(i=>byId.has(i.id)).slice(0,3):[],[query,access,recentIntentId,byId]);
 const featured=useMemo(()=>{
  const preferred=["acs.visita.registrar","acs.visita.agendar","acs.busca.registrar","acs.cadastro.familia_pessoa","acs.visita.consultar"];
  const ordered=[...(recentIntentId&&byId.has(recentIntentId)?[byId.get(recentIntentId)!]:[]),...preferred.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]),...intents];
  return [...new Map(ordered.map(i=>[i.id,i])).values()].slice(0,3);
 },[intents,byId,recentIntentId]);
 const adminIntents=intents.filter(i=>["governance","territory","health-territory"].includes(i.destination.kind));
 const canManage=adminIntents.length>0||(canOpenLegacy&&Boolean(onLegacyHall));
 const filteredActivities=intents.filter(i=>!activityFilter.trim()||normalizeIntentText(i.label+" "+i.description+" "+i.module).includes(normalizeIntentText(activityFilter)));
 const groups=[...new Set(filteredActivities.map(i=>i.domain))];
 const actualState=!access.online&&interaction!=="executing"&&interaction!=="error"?"offline":interaction;
 useLayoutEffect(()=>{const node=input.current;if(node){node.style.height="auto";node.style.height=Math.max(64,Math.min(160,node.scrollHeight))+"px"}},[query]);
 useEffect(()=>{if(!access.online){setResult(null);setSuggestionOpen(false)}},[access.online]);
 const open=useCallback(async(intent:MiaIntent,parameters:MiaParameters={})=>{
  if(busy.current||!isIntentAvailable(intent,access)){if(!busy.current){setInteraction("attention");setMessage("Essa atividade não está disponível agora. Escolha outra atividade liberada.")}return}
  busy.current=true;setInteraction("executing");setMessage("Abrindo "+intent.label.toLocaleLowerCase("pt-BR")+"…");setSuggestionOpen(false);setResult(null);
  try{
   const accepted=await onOpen(intent,boundedParams(intent,parameters));
   if(accepted===false)throw Error("not accepted");
   // The navigation callback has accepted the real destination. History is
   // activity references only, never query/parameters or a claim of completion.
   recordActivity(intent.id);
   if(live.current){setInteraction("concluded");setMessage("Área aberta. Você pode voltar aqui quando precisar.");setQuery("");setDrawer(null);setPanel(null)}
  }catch{if(live.current){setInteraction("error");setMessage("Não consegui abrir essa atividade. Confira sua conexão ou tente novamente.")}}
  finally{busy.current=false}
 },[access,onOpen,recordActivity]);
 const resume=async()=>{
  const parked=parkedActivity&&byId.get(parkedActivity.intentId);
  if(!onResume||!parked||busy.current||!isIntentAvailable(parked,access))return;
  busy.current=true;setInteraction("executing");setMessage("Retomando sua atividade…");setSuggestionOpen(false);setResult(null);
  try{const accepted=await onResume();if(accepted===false)throw Error("not accepted");recordActivity(parked.id);if(live.current){setInteraction("concluded");setMessage("Área retomada.");setPanel(null);setDrawer(null);setQuery("")}}
  catch{if(live.current){setInteraction("error");setMessage("Não consegui retomar a atividade. Confira seu acesso e tente novamente.")}}
  finally{busy.current=false}
 };
 const submit=(event?:FormEvent)=>{
  event?.preventDefault();
  if(busy.current||!query.trim())return;
  setInteraction("interpreting");setSuggestionOpen(false);
  const interpreted=interpretIntent(query,access,recentIntentId);
  if(interpreted.kind==="direct"){void open(interpreted.intent,interpreted.parameters);return}
  setResult(interpreted);
  if(interpreted.kind==="options"){setInteraction("options");setMessage("Encontrei estas possibilidades. Qual delas você quer?")}
  else{setInteraction("attention");setMessage(interpreted.message)}
 };
 const keydown=(e:KeyboardEvent<HTMLTextAreaElement>)=>{
  if(e.nativeEvent.isComposing)return;
  if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();submit();return}
  if(e.key==="ArrowDown"&&suggestionOpen&&suggestions.length){e.preventDefault();suggestionRefs.current[0]?.focus()}
  if(e.key==="Escape"){setSuggestionOpen(false);setResult(null)}
 };
 function changeQuery(value:string){setQuery(value.slice(0,500));setResult(null);setMessage("");setInteraction(value.trim()?"typing":"idle");setSuggestionOpen(Boolean(value.trim()))}
 function reset(){if(busy.current)return;changeQuery("");setPanel(null);setDrawer(null);onHome?.();input.current?.focus()}
 function togglePanel(next:Panel){setDrawer(null);setPanel(current=>current===next?null:next);setActivityFilter("");setSuggestionOpen(false)}
 async function logout(){if(loggingOut)return;setLoggingOut(true);try{await onLogout()}catch{if(live.current){setLoggingOut(false);setMessage("Não foi possível sair da conta. Tente novamente.");setInteraction("error");setDrawer(null)}}}
 const chooseResult=(intent:MiaIntent)=>void open(intent,extractIntentParameters(query));
 const suggestedParameters=()=>extractIntentParameters(query);
 return <div className="mia-space" data-mia-state={actualState} data-reduce-motion={prefs.reducedMotion} data-large-text={prefs.largeText}>
  <header className="mia-space-header">
   <button type="button" className="mia-brand-button" onClick={reset} aria-label="Voltar ao Espaço MIA"><MiaLogo inline/></button>
   <div className="mia-space-tools">
    {!access.online&&<span className="mia-connectivity" title="Sem conexão"><WifiOff size={17}/><span>Sem conexão</span></span>}
    <button type="button" className="mia-icon-button mia-communication-trigger" title={notices.status==="ready"&&notices.rows.length?"Há comunicados vigentes":"Comunicados institucionais"} aria-label="Comunicados institucionais" aria-describedby={notices.status==="ready"&&notices.rows.length?"mia-notice-available":undefined} aria-haspopup="dialog" onClick={()=>setDrawer("communications")}><Bell size={21}/>{notices.status==="ready"&&notices.rows.length>0&&<span className="mia-notice-dot" aria-hidden="true"/>}</button>{notices.status==="ready"&&notices.rows.length>0&&<span id="mia-notice-available" className="mia-sr-only">Há comunicados vigentes para consultar.</span>}
    {canManage&&<button type="button" className="mia-icon-button" title="Administração" aria-label="Administração" aria-haspopup="dialog" onClick={()=>setDrawer("administration")}><Settings2 size={21}/></button>}
    <button type="button" className="mia-account-button" aria-label="Minha conta e preferências" aria-haspopup="dialog" onClick={()=>setDrawer("account")}><span>{initials(user)}</span><ChevronDown size={15} aria-hidden="true"/></button>
   </div>
  </header>
  <main className="mia-space-main" tabIndex={-1}>
   <section className="mia-welcome" aria-labelledby="mia-main-question">
    <div className="mia-portrait"><MiaAvatar caption={false}/></div>
    <p className="mia-greeting">{greeting}</p>
    <h1 id="mia-main-question">O que vamos fazer hoje?</h1>
    {!access.online&&<p className="mia-context-note">Sem conexão. Você só pode abrir atividades preparadas e liberadas para uso offline.</p>}
    {accessRefreshing?<p role="status" className="mia-context-note">Atualizando suas atividades disponíveis…</p>:accessIncomplete&&access.online?<p role="status" className="mia-context-note">Não consegui confirmar todas as suas atividades. As opções exibidas são as que foram confirmadas. {onRefreshAccess&&<button className="mia-text-action" onClick={onRefreshAccess}>Tentar novamente</button>}</p>:access.online&&!intents.length&&<p className="mia-context-note">Ainda não há atividades liberadas para você. {onRefreshAccess?<button className="mia-text-action" onClick={onRefreshAccess}>Tentar novamente</button>:"Procure o responsável pelo seu acesso."}</p>}
   </section>
   <div className="mia-interaction">
    <form className="mia-composer" onSubmit={submit}>
     <label className="mia-sr-only" htmlFor="mia-query">Diga o que você precisa fazer</label>
     <div className="mia-composer-body">
      <textarea ref={input} id="mia-query" rows={2} value={query} maxLength={500} placeholder="Diga o que você precisa fazer…" disabled={interaction==="executing"} onChange={e=>changeQuery(e.target.value)} onFocus={()=>{if(query.trim())setSuggestionOpen(true)}} onKeyDown={keydown} aria-describedby="mia-input-hint" aria-controls={suggestionOpen&&suggestions.length?"mia-typing-suggestions":undefined}/>
      <button className="mia-send" type="submit" aria-label="Encontrar atividade" disabled={!query.trim()||interaction==="executing"}><ArrowUp size={23} strokeWidth={2.5}/></button>
     </div>
     <div className="mia-composer-footer"><span id="mia-input-hint">Escreva como você fala.</span><span className="mia-key-tip">Enter para enviar</span></div>
    </form>
    {suggestionOpen&&!result&&suggestions.length>0&&<div className="mia-suggestion-box" id="mia-typing-suggestions" aria-label="Sugestões de atividades"><div className="mia-suggestion-heading"><span>Sugestões de atividades</span><button type="button" className="mia-icon-button" aria-label="Ocultar sugestões" onClick={()=>{setSuggestionOpen(false);input.current?.focus()}}><X size={16}/></button></div><div>
     {suggestions.map((intent,index)=><button ref={node=>{suggestionRefs.current[index]=node}} key={intent.id} type="button" className="mia-suggest-item" onClick={()=>void open(intent,suggestedParameters())} onKeyDown={e=>{
       if(e.key==="ArrowDown"){e.preventDefault();suggestionRefs.current[(index+1)%suggestions.length]?.focus()}
       if(e.key==="ArrowUp"){e.preventDefault();index===0?input.current?.focus():suggestionRefs.current[index-1]?.focus()}
       if(e.key==="Escape"){e.preventDefault();setSuggestionOpen(false);input.current?.focus()}
      }}><Search size={15}/><span>{intent.label}</span><ChevronRight size={18}/></button>)}
    </div></div>}
    {message&&<section className="mia-response" data-response-state={interaction} aria-label="Resposta da MIA"><p role={interaction==="error"?"alert":"status"} aria-live="polite"><span className="mia-response-mark">{interaction==="concluded"?<Check size={17}/>:<Sparkles size={17}/>}</span>{message}</p>{result&&choiceIntents(result).filter(i=>byId.has(i.id)).length>0&&<div className="mia-response-options">{choiceIntents(result).filter(i=>byId.has(i.id)).map(intent=><ActivityButton key={intent.id} intent={intent} onClick={()=>chooseResult(intent)}/>)}</div>}{result?.kind==="clarify"&&choiceIntents(result).length===0&&intents.length>0&&<button type="button" className="mia-text-action" onClick={()=>togglePanel("activities")}>Ver minhas atividades <ArrowUpRight size={15}/></button>}</section>}
    {!query&&!result&&!message&&featured.length>0&&<div className="mia-examples" aria-label="Sugestões para começar">{featured.map(intent=><button key={intent.id} type="button" onClick={()=>void open(intent)}><span>{intent.label}</span><ArrowUpRight size={14}/></button>)}</div>}
   </div>
   {parkedActivity&&onResume&&byId.has(parkedActivity.intentId)&&<button type="button" className="mia-resume" onClick={()=>void resume()} disabled={interaction==="executing"}><span><small>Continuar atividade</small><strong>{byId.get(parkedActivity.intentId)?.label??parkedActivity.label}</strong></span><ChevronRight size={18}/></button>}
   <nav className="mia-quick" aria-label="Acessos rápidos">
    <button type="button" onClick={()=>togglePanel("activities")} aria-expanded={panel==="activities"} aria-controls="mia-context-panel"><ListChecks size={19}/> <span>Minhas atividades</span></button>
    <button type="button" onClick={()=>togglePanel("pending")} aria-expanded={panel==="pending"} aria-controls="mia-context-panel"><ClipboardList size={19}/> <span>Minhas pendências</span></button>
    <button type="button" onClick={()=>togglePanel("history")} aria-expanded={panel==="history"} aria-controls="mia-context-panel"><Clock3 size={19}/> <span>Histórico</span></button>
   </nav>
   {panel&&<section id="mia-context-panel" className="mia-context-panel" aria-label={panel==="activities"?"Minhas atividades":panel==="pending"?"Minhas pendências":"Histórico"}>
    <header><div><h2>{panel==="activities"?"Minhas atividades":panel==="pending"?"Minhas pendências":"Histórico"}</h2><p>{panel==="activities"?"Escolha uma atividade liberada para você.":panel==="pending"?"Acompanhe o que precisa de atenção.":"Áreas que você abriu neste contexto."}</p></div><button type="button" className="mia-icon-button" aria-label="Fechar painel de atividades" onClick={()=>setPanel(null)}><X size={20}/></button></header>
    {panel==="activities"&&<>{intents.length>0?<><label className="mia-panel-search"><Search size={17}/><span className="mia-sr-only">Filtrar atividades</span><input value={activityFilter} onChange={e=>setActivityFilter(e.target.value)} placeholder="Encontrar uma atividade"/></label>{groups.map(group=><div className="mia-activity-group" key={group}><h3>{group}</h3>{filteredActivities.filter(i=>i.domain===group).map(intent=><ActivityButton key={intent.id} intent={intent} onClick={()=>void open(intent)}/>)}</div>)}{!filteredActivities.length&&<p className="mia-empty">Nenhuma atividade corresponde à pesquisa.</p>}</>:<p className="mia-empty">Nenhuma atividade disponível neste contexto.</p>}</>}
    {panel==="pending"&&<>{pending.status==="loading"?<p role="status" className="mia-empty">Consultando suas pendências…</p>:pending.status==="ready"?pending.rows.length?<ul className="mia-reference-list">{pending.rows.map(item=>{const intent=item.intentId?byId.get(item.intentId):undefined;return <li key={item.id}><div><strong>{item.label}</strong>{item.detail&&<small>{item.detail}</small>}</div>{intent&&<button type="button" onClick={()=>void open(intent)} className="mia-text-action">Abrir <ArrowUpRight size={15}/></button>}</li>})}</ul>:<p className="mia-empty"><Check size={19}/> Nenhuma pendência retornada nas consultas disponíveis.</p>:<p role={pending.status==="unavailable"?"alert":"status"} className="mia-empty">{pending.status==="offline"?"Sem conexão para consultar as pendências atuais.":pending.status==="unsupported"?"Não há uma lista de pendências integrada às suas atividades neste perfil.":"Não foi possível consultar suas pendências."}</p>}{pending.incomplete&&<p role="status" className="mia-empty">Algumas fontes não responderam; estes são apenas os resultados confirmados.</p>}{pending.status!=="unsupported"&&pending.status!=="offline"&&<button type="button" className="mia-text-action" onClick={refresh}>Atualizar pendências</button>}</>}
    {panel==="history"&&<>{permittedHistory.length?<ul className="mia-reference-list">{permittedHistory.map(item=><li key={item.intentId+":"+item.visitedAt}><div><strong>{byId.get(item.intentId)?.label}</strong><small>{dateLabel(item.visitedAt)} · Área acessada</small></div><button type="button" className="mia-text-action" onClick={()=>void open(byId.get(item.intentId)!)}>Abrir <ArrowUpRight size={15}/></button></li>)}</ul>:<p className="mia-empty">Nenhuma atividade recente neste contexto.</p>}<p className="mia-history-hint">O histórico leva à área de trabalho; rascunhos existentes continuam no módulo responsável.</p></>}
   </section>}
  </main>
  {drawer==="communications"&&<ContextDrawer title="Central de comunicação" onClose={()=>setDrawer(null)}><MiaCommunication notices={notices} onRefresh={refresh}/></ContextDrawer>}
  {drawer==="administration"&&canManage&&<ContextDrawer title="Administração" onClose={()=>setDrawer(null)}><h2>Áreas administrativas</h2><p>Abra as áreas que seu perfil autoriza.</p><div className="mia-activity-group">{adminIntents.map(intent=><ActivityButton key={intent.id} intent={intent} onClick={()=>void open(intent)}/>)}</div>{canOpenLegacy&&onLegacyHall&&<button className="mia-legacy-link" type="button" onClick={()=>{setDrawer(null);onLegacyHall()}}><BookOpen size={18}/> Navegação por secretarias <ArrowUpRight size={16}/></button>}</ContextDrawer>}
  {drawer==="account"&&<ContextDrawer title="Minha conta" onClose={()=>setDrawer(null)}><div className="mia-account-profile"><div className="mia-profile-avatar">{initials(user)}</div><div><h2>{displayName(user)}</h2><p>{user.email}</p></div></div><h3>Minhas preferências neste dispositivo</h3><label className="mia-preference"><span><strong>Reduzir movimentos</strong><small>Mantenha a MIA sem animações.</small></span><input type="checkbox" checked={prefs.reducedMotion} onChange={e=>setPrefs(p=>({...p,reducedMotion:e.target.checked}))}/></label><label className="mia-preference"><span><strong>Texto ampliado</strong><small>Maior tamanho de leitura no Espaço MIA.</small></span><input type="checkbox" checked={prefs.largeText} onChange={e=>setPrefs(p=>({...p,largeText:e.target.checked}))}/></label><button type="button" className="mia-logout" disabled={loggingOut} onClick={()=>void logout()}><LogOut size={18}/>{loggingOut?"Saindo…":"Sair da conta"}</button></ContextDrawer>}
 </div>
}
