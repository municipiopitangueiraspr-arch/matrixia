import type { JourneyId } from "./AdminJourneys";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Building2, ChevronDown, ChevronRight, FolderTree, Hospital, MoreHorizontal, Plus, Search, X } from "lucide-react";
import { roleNames } from "./Profile";

export type Org={name:string;code:string;id:string;sec:string;dept:string;acronym?:string|null;active?:boolean};
export type StructureDirectory={sections:Org[];departments:Org[];units:Org[]};
export type Kind="section"|"department"|"unit";
type Detail={members:{name:string;login?:string;role:string;active:boolean}[];history:{happened:string;action:string;actor:string;name?:string;acronym?:string;active?:boolean;before?:{name?:string;acronym?:string;active?:boolean}}[]};
type Run=(op:string,body:Record<string,string>)=>Promise<boolean>;
type Request={mode:"create"|"edit"|"details"|"members"|"history"|"status";kind:Kind;target?:Org;sec?:Org;dept?:Org};
const names={section:"secretaria",department:"departamento",unit:"unidade"};
const icon={section:Building2,department:FolderTree,unit:Hospital};
export const orgLabel=(o:Org)=>o.acronym?`${o.acronym} · ${o.name}`:o.name;
export const orgActive=(o:Org)=>o.active!==false;
const keyOf=(kind:Kind,o:Org)=>kind+":"+(kind==="section"?o.code:kind==="department"?o.sec+":"+o.code:o.id);
const normalize=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const targetData=(kind:Kind,o:Org)=>({kind,code:o.code,sec:kind==="section"?"":o.sec,id:kind==="unit"?o.id:""});
const eventNames:Record<string,string>={section:"Secretaria cadastrada",department:"Departamento cadastrado",unit:"Unidade cadastrada","org.edit":"Dados alterados","org.status":"Estado alterado"};
function civilDate(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"Data não disponível":new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(date)}

function Drawer({request,run,detail,close,saved,preview}:{request:Request;run:Run;detail?:(body:Record<string,string>)=>Promise<Detail>;close:()=>void;saved:(r:Request,acronym:string)=>void;preview:boolean}){
 const {mode,kind,target,sec,dept}=request;
 const [busy,setBusy]=useState(false),[detailData,setDetail]=useState<Detail>(),[error,setError]=useState("");
 const dialog=useRef<HTMLElement>(null),first=useRef<HTMLInputElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const last=document.activeElement as HTMLElement|null;(first.current||closeButton.current)?.focus();return()=>{if(last?.isConnected)last.focus()}},[]);
 useEffect(()=>{
   if(!target||!["details","members","history"].includes(mode))return;
   if(preview){setDetail({members:[],history:[]});return}
   let valid=true;
   if(!detail){setError("Consulta indisponível.");return}
   setBusy(true);detail(targetData(kind,target)).then(data=>{if(valid)setDetail(data)}).catch(e=>{if(valid)setError(e instanceof Error?e.message:"Não foi possível consultar.")}).finally(()=>{if(valid)setBusy(false)});
   return()=>{valid=false};
 },[target,kind,mode,detail,preview]);
 const title=mode==="create"?"Novo cadastro de "+names[kind]:mode==="edit"?"Editar "+names[kind]:mode==="members"?"Servidores vinculados":mode==="history"?"Histórico de alterações":mode==="status"?(target&&orgActive(target)?"Desativar ":"Reativar ")+names[kind]:"Detalhes "+(kind==="department"?"do ":"da ")+names[kind];
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(preview||busy)return;
  let values=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
  setBusy(true);setError("");
  try {
   const op=mode==="create"?kind:mode==="edit"?"structure_edit":"structure_status";
   const body=mode==="create"?{...values,...(sec?{sec:sec.code}:{}),...(dept?{dept:dept.code}:{} )}:mode==="edit"?{...targetData(kind,target!),...values}:{...targetData(kind,target!),active:orgActive(target!)?"no":"yes"};
   if(await run(op,body)){saved(request,values.acronym||target?.acronym||"");close()}else setError("A operação não foi confirmada. Confira o aviso e os dados antes de repetir.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.")}
  finally{setBusy(false)}
 }
 return <div className="org-drawer-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)close()}}>
  <section ref={dialog} className="org-drawer" role="dialog" aria-modal="true" aria-labelledby="org-drawer-title" onKeyDown={e=>{
    if(e.key==="Escape"&&!busy){e.preventDefault();close()}
    if(e.key==="Tab"){const items=[...(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex='0']")??[])];if(items.length&&e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus()}else if(items.length&&!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus()}}
  }}>
   <header><div><span className="org-overline">Estrutura municipal</span><h2 id="org-drawer-title">{title}</h2></div><button ref={closeButton} className="org-icon-button" aria-label="Fechar painel" disabled={busy} onClick={close}><X/></button></header>
   <div className="org-drawer-content">
    {target&&<div className="org-context-card"><strong>{target.name}</strong><span>{target.acronym||"Sigla ainda não informada"} · {orgActive(target)?"Ativa":"Inativa"}</span></div>}
    {mode==="create"&&sec&&<div className="org-context-card"><strong>Vinculado a {sec.name}</strong>{dept&&<span>{dept.name}</span>}</div>}
    {(mode==="create"||mode==="edit")&&<form onSubmit={submit}>
      <label>Qual é o nome {kind==="section"?"da secretaria":kind==="department"?"do departamento":"da unidade"}?<input ref={first} name="name" required minLength={2} maxLength={120} defaultValue={target?.name||""} placeholder={kind==="department"?"Tecnologia da Informação":kind==="unit"?"Unidade Básica de Saúde":"Secretaria de Saúde"} disabled={busy||preview}/></label>
      <label>Qual é a sigla?<input name="acronym" required minLength={2} maxLength={16} pattern="[A-Za-z][A-Za-z0-9\-]{1,15}" autoCapitalize="characters" defaultValue={target?.acronym||""} placeholder={kind==="department"?"TI":"SMS"} onInput={e=>{e.currentTarget.value=e.currentTarget.value.toUpperCase()}} disabled={busy||preview}/></label>
      
      {error&&<p role="alert">{error}</p>}
      {preview?<p>Prévia sem gravação. Entre na sua conta para administrar a estrutura.</p>:<div className="org-drawer-footer"><button type="button" disabled={busy} onClick={close}>Cancelar</button><button className="primary" disabled={busy}>{busy?"Aguarde…":mode==="edit"?"Salvar alterações":"Cadastrar "+names[kind]}</button></div>}
    </form>}
    {mode==="status"&&<form onSubmit={submit}>
      <p>{target&&orgActive(target)?"A estrutura permanecerá no histórico, mas não estará disponível para novos vínculos. A desativação só é permitida quando não há dependências que possam ser afetadas.":"A estrutura voltará a estar disponível para novos vínculos, desde que os níveis superiores estejam ativos."}</p>
      {error&&<p role="alert">{error}</p>}
      {!preview&&<div className="org-drawer-footer"><button type="button" disabled={busy} onClick={close}>Cancelar</button><button className="primary" disabled={busy}>{busy?"Aguarde…":target&&orgActive(target)?"Confirmar desativação":"Confirmar reativação"}</button></div>}
    </form>}
    {["details","members","history"].includes(mode)&&<>
      {busy&&<p role="status">Consultando no servidor…</p>}
      {error&&<p role="alert">{error}</p>}
      {mode==="details"&&<dl className="org-detail-grid"><dt>Tipo</dt><dd>{names[kind]}</dd><dt>Nome</dt><dd>{target?.name}</dd><dt>Sigla</dt><dd>{target?.acronym||"Não cadastrada"}</dd><dt>Situação</dt><dd>{target&&orgActive(target)?"Ativa":"Inativa"}</dd>{sec&&<><dt>Secretaria</dt><dd>{sec.name}</dd></>}{dept&&<><dt>Departamento</dt><dd>{dept.name}</dd></>}</dl>}
      {detailData&&mode==="members"&&<>{detailData.members.length?detailData.members.map((m,i)=><div className="org-detail-row" key={m.login?m.login+":"+m.role:i}><strong>{m.name}</strong>{m.login&&<span>Login: {m.login}</span>}<span>{roleNames[m.role]||m.role} · {m.active?"Ativo":"Inativo"}</span></div>):<p>Nenhum servidor vinculado.</p>}</>}
      {detailData&&mode==="history"&&<>{detailData.history.length?detailData.history.map((h,i)=><div className="org-detail-row" key={i}><strong>{eventNames[h.action]||"Alteração registrada"}</strong><span>{civilDate(h.happened)} · {h.actor}</span>{h.before?.name&&<span>Nome anterior: {h.before.name}</span>}{h.name&&<span>Nome: {h.name}</span>}{h.acronym&&<span>Sigla: {h.acronym}</span>}{typeof h.active==="boolean"&&<span>{h.active?"Ativada":"Desativada"}</span>}</div>):<p>Nenhum histórico registrado para esse cadastro.</p>}</>}
      {detailData&&mode==="details"&&<p>{detailData.members.every(m=>m.login)?new Set(detailData.members.map(m=>m.login)).size:detailData.members.length} servidor(es) vinculado(s) · {detailData.history.length} registro(s) recentes no histórico.</p>}
    </>}
   </div>
  </section>
 </div>
}

export function Structure({dir,run,detail,preview=false,journey}:{dir:StructureDirectory;run:Run;detail?:(body:Record<string,string>)=>Promise<Detail>;preview?:boolean;journey?:JourneyId}){
 const [query,search]=useState(""),[collapsed,setCollapsed]=useState<Set<string>>(()=>new Set(dir.sections.map(s=>keyOf("section",s)))),[menu,setMenu]=useState(""),[drawer,setDrawer]=useState<Request|undefined>(journey==="create-section"&&!preview?{mode:"create",kind:"section"}:undefined),[highlight,setHighlight]=useState("");
 useEffect(()=>{if(!highlight)return;const t=window.setTimeout(()=>setHighlight(""),3600);return()=>window.clearTimeout(t)},[highlight]);
 const q=normalize(query.trim()),match=(o:Org)=>!q||normalize(orgLabel(o)).includes(q);
 const open=(r:Request)=>{setMenu("");setDrawer(r)};
 const toggle=(k:string)=>setCollapsed(prev=>{const n=new Set(prev);n.has(k)?n.delete(k):n.add(k);return n});
 const allExpanded=dir.sections.every(s=>!collapsed.has(keyOf("section",s)))&&dir.departments.every(d=>!collapsed.has(keyOf("department",d)));
 const toggleAll=()=>setCollapsed(allExpanded?new Set(dir.sections.map(s=>keyOf("section",s))):new Set());
 const hilite=(kind:Kind,o:Org)=>keyOf(kind,o)===highlight||highlight===`new:${kind}:${kind==="section"?"":o.sec}:${kind==="unit"?o.dept||"":""}:${o.acronym||""}`;
 const row=(kind:Kind,o:Org,sec?:Org,dept?:Org,children?:ReactNode)=>{
  const k=keyOf(kind,o),Icon=icon[kind],active=orgActive(o),expanded=!!q||!collapsed.has(k);
  const departments=kind==="section"?dir.departments.filter(d=>d.sec===o.code).length:0;
  const units=kind==="section"?dir.units.filter(u=>u.sec===o.code).length:kind==="department"?dir.units.filter(u=>u.sec===o.sec&&u.dept===o.code).length:0;
  const childLabel=kind==="section"?`${departments} ${departments===1?"departamento":"departamentos"} · ${units} ${units===1?"unidade":"unidades"}`:kind==="department"?`${units} ${units===1?"unidade":"unidades"}`:"";
  const req=(mode:Request["mode"])=>open({mode,kind,target:o,sec,dept});
  const selectJourney=()=>{
   if(journey==="create-department"){if(kind==="section"&&active)open({mode:"create",kind:"department",sec:o});return}
   if(journey==="create-unit"){if(kind==="section"&&active)open({mode:"create",kind:"unit",sec:o});else if(kind==="department"&&active)open({mode:"create",kind:"unit",sec,dept:o});return}
   req(journey==="edit-structure"?"edit":journey==="structure-status"?"status":journey==="structure-history"?"history":journey==="structure-members"?"members":"details");
  };
  const selectable=journey==="create-department"?kind==="section"&&active:journey==="create-unit"?kind!=="unit"&&active:true;
  return <div key={k} className={`org-branch org-${kind}`}>
   <div className={`org-row ${active?"":"is-inactive"} ${hilite(kind,o)?"org-highlight":""}`}>
    {kind!=="unit"?<button className="org-fold" type="button" aria-label={(expanded?"Recolher ":"Expandir ")+o.name} aria-expanded={expanded} onClick={()=>toggle(k)}>{expanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}</button>:<span className="org-fold-spacer"/>}
    <span className={"org-node-icon "+kind}><Icon size={21}/></span>
    <button className="org-row-name" type="button" disabled={!selectable} onClick={selectJourney}><strong>{o.name}</strong>{o.acronym&&<span className="org-acronym">{o.acronym}</span>}{!active&&<span className="org-inactive">Inativa</span>}{!expanded&&childLabel&&<small className="org-child-count">{childLabel}</small>}</button>
    {kind!=="unit"&&active&&<button type="button" className="org-icon-button" aria-label={kind==="section"?"Adicionar departamento em "+o.name:"Adicionar unidade em "+o.name} title={kind==="section"?"Adicionar departamento":"Adicionar unidade"} onClick={()=>open(kind==="section"?{mode:"create",kind:"department",sec:o}:{mode:"create",kind:"unit",sec,dept:o})}><Plus size={21}/></button>}
    <div className="org-more-wrap" onKeyDown={e=>{if(e.key==="Escape")setMenu("")}}>
     <button className="org-icon-button" type="button" aria-label={"Opções de "+o.name} title="Mais opções" aria-expanded={menu===k} onClick={()=>setMenu(menu===k?"":k)}><MoreHorizontal size={22}/></button>
     {menu===k&&<div className="org-more-menu">
      <button onClick={()=>req("details")}>Visualizar detalhes</button>
      <button onClick={()=>req("edit")}>Editar</button>
      {active&&kind==="section"&&<><button onClick={()=>open({mode:"create",kind:"department",sec:o})}>Adicionar departamento</button><button onClick={()=>open({mode:"create",kind:"unit",sec:o})}>Adicionar unidade</button></>}
      {active&&kind==="department"&&<button onClick={()=>open({mode:"create",kind:"unit",sec,dept:o})}>Adicionar unidade</button>}
      <button onClick={()=>req("members")}>Servidores vinculados</button>
      <button onClick={()=>req("history")}>Histórico de alterações</button>
      <button className={active?"org-status-action":""} onClick={()=>req("status")}>{active?"Desativar":"Reativar"}</button>
     </div>}
    </div>
   </div>
   {expanded&&children&&<div className="org-children">{children}</div>}
  </div>
 };
 const sections=dir.sections.filter(s=>match(s)||dir.departments.some(d=>d.sec===s.code&&match(d))||dir.units.some(u=>u.sec===s.code&&match(u)));
 return <section className="org-surface structure-surface">
  {journey==="create-department"?<p>Selecione a secretaria ativa em que o departamento será criado.</p>:journey==="create-unit"?<p>Selecione a secretaria ou departamento ativo que receberá a unidade.</p>:journey&&journey!=="create-section"?<p>Selecione a estrutura que deseja consultar ou alterar.</p>:null}
  <div className="org-toolbar"><div className="org-search"><Search size={20}/><input aria-label="Pesquisar secretaria, departamento ou unidade" placeholder="Pesquisar secretaria, departamento ou unidade" value={query} onChange={e=>{search(e.target.value);setMenu("")}}/></div>
   {dir.sections.length>0&&<button type="button" className="org-expand-all" disabled={!!q} onClick={toggleAll}>{allExpanded?"Recolher todas":"Expandir todas"}</button>}
   <button className="org-new" onClick={()=>open({mode:"create",kind:"section"})}><Plus size={20}/>Nova secretaria</button>
  </div>
  <div className="org-tree" aria-label="Estrutura municipal">
   {sections.length===0&&<div className="org-empty"><FolderTree size={30}/><p>{q?"Nenhuma estrutura encontrada.":"Ainda não há secretarias cadastradas."}</p></div>}
   {sections.map(s=>{
     const showAll=match(s);
     const deps=dir.departments.filter(d=>d.sec===s.code&&(showAll||match(d)||dir.units.some(u=>u.sec===s.code&&u.dept===d.code&&match(u))));
     const direct=dir.units.filter(u=>u.sec===s.code&&!u.dept&&(showAll||match(u)));
     return row("section",s,undefined,undefined,<>{deps.map(d=>row("department",d,s,undefined,<>{dir.units.filter(u=>u.sec===s.code&&u.dept===d.code&&(showAll||match(d)||match(u))).map(u=>row("unit",u,s,d))}</>))}{direct.map(u=>row("unit",u,s))}{!deps.length&&!direct.length&&!q&&<p className="org-muted org-no-child">Nenhum departamento ou unidade.</p>}</>)
   })}
  </div>
  {drawer&&<Drawer key={drawer.mode+"-"+drawer.kind+"-"+(drawer.target?.code||drawer.sec?.code||"")} request={drawer} run={run} detail={detail} preview={preview} close={()=>setDrawer(undefined)} saved={(r,a)=>{
    search("");setCollapsed(old=>{const next=new Set(old);if(r.sec)next.delete(keyOf("section",r.sec));if(r.dept)next.delete(keyOf("department",r.dept));return next});setHighlight(r.target?keyOf(r.kind,r.target):`new:${r.kind}:${r.sec?.code||""}:${r.dept?.code||""}:${a.trim().toUpperCase()}`)
  }}/>}
 </section>
}
