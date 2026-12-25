import {AcsAccessDiagnosis} from "./AcsAccessDiagnosis";
import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/lib/supabase";

type CatalogEntry={id:string;label:string;description:string;surface:"JORNADA"|"RETAGUARDA"|"LEGADO";group:string|null;active:boolean};
type Assignment={id:string;user_id:number;name:string;email:string;unit:string;role:string;pending_first_access:boolean;task_ids:string[]};
type Scope={module_id:string;module_ready?:boolean;catalog:CatalogEntry[];assignments:Assignment[]};
const labels={JORNADA:"Jornadas guiadas",RETAGUARDA:"Retaguarda",LEGADO:"Tarefas existentes"};
export function ScopedTaskGrantPanel({moduleId="census",onSaved}:{moduleId?:string;onSaved?:()=>void|Promise<void>}){
 const [data,setData]=useState<Scope|null>(null);
 const [id,setId]=useState("");
 const [selected,setSelected]=useState<string[]>([]);
 const [justification,setJustification]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [confirm,setConfirm]=useState(false);
 const [revision,setRevision]=useState(0);
 const target=data?.assignments.find(a=>a.id===id);
 const catalog=data?.catalog??[];
 const validIds=useMemo(()=>new Set(catalog.filter(t=>t.active).map(t=>t.id)),[data]);
 const original=target?.task_ids??[];
 const moduleReady=data?.module_ready!==false;
 const added=selected.filter(t=>!original.includes(t));
 const removed=original.filter(t=>!selected.includes(t));
 async function load(){
  setLoading(true);setError("");
  try{
   const result=await supabase.rpc("municipal_governance_scoped_task_context",{p_module_id:moduleId});
   if(result.error||!result.data||!Array.isArray(result.data.assignments)||!Array.isArray(result.data.catalog))throw new Error();
   const next=result.data as Scope;setData(next);setRevision(v=>v+1);
   const assignment=next.assignments.find(a=>a.id===id)||next.assignments[0];
   setId(assignment?.id??"");setSelected(assignment?.task_ids??[]);
  }catch{setData(null);setId("");setSelected([]);setError("Não foi possível carregar as atribuições. Verifique se você possui acesso de gestão a este módulo e ao município.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[moduleId]);
 function choose(next:string){setId(next);setSelected(data?.assignments.find(a=>a.id===next)?.task_ids??[]);setJustification("");setNotice("");setError("");}
 async function save(){
  if(!target||!justification.trim()||selected.some(x=>!original.includes(x)&&(!validIds.has(x)||!moduleReady)))return;
  setSaving(true);setError("");setConfirm(false);
  try{
   const result=await supabase.rpc("municipal_governance_save_scoped_tasks",{p_assignment_id:id,p_module_id:moduleId,p_task_ids:selected,p_justification:justification});
   if(result.error)throw new Error();
   setNotice("Concessões salvas. O acesso efetivo será calculado no servidor.");setJustification("");
   await load();await onSaved?.();
  }catch{setError("O servidor não confirmou a concessão. Atualize a lista e confira o escopo antes de repetir.");}
  finally{setSaving(false);}
 }
 return <section className="governance-workflow governance-scoped-grants" aria-label="Concessões de jornadas e retaguarda">
  <header className="governance-workflow-header"><div><span className="governance-panel-kicker">Permissões por tarefa</span><h3>Jornadas e retaguarda do ACS</h3><p>Escolha uma atribuição existente. O servidor limita a concessão ao mesmo módulo, município e secretaria autorizados.</p></div>
  <button className="governance-secondary" type="button" disabled={loading||saving} onClick={()=>void load()}>{loading?"Carregando…":"Atualizar atribuições"}</button></header>
  {error&&<div role="alert" className="governance-feedback governance-feedback--error">{error}</div>}{notice&&<div role="status" className="governance-feedback governance-feedback--success">{notice}</div>}
  {!loading&&data&&data.assignments.length===0&&<p className="governance-workflow-empty">Nenhum profissional com o módulo liberado nesta secretaria. Peça ao administrador a atribuição inicial.</p>}
  {target&&<>{!moduleReady&&<div role="status" className="governance-feedback governance-feedback--warning">Este módulo está indisponível. Você pode manter ou revogar permissões já concedidas, mas não conceder novas até sua reativação.</div>}<label className="governance-workflow-field">Profissional e atribuição<select value={id} disabled={loading||saving} onChange={e=>choose(e.target.value)}>{data?.assignments.map(a=><option key={a.id} value={a.id}>{a.name} · {a.role} · {a.unit}</option>)}</select></label>
  {moduleId==="census"&&<AcsAccessDiagnosis key={target.id} assignmentId={target.id} revision={revision}/>}
  {target.pending_first_access&&<p className="governance-feedback governance-feedback--warning">Aguardando primeiro acesso. As tarefas ainda não estarão disponíveis ao usuário.</p>}
  {(["JORNADA","RETAGUARDA","LEGADO"] as const).map(surface=>{
   const entries=catalog.filter(t=>t.surface===surface);return entries.length>0&&<fieldset className="governance-workflow-fieldset" key={surface}><legend>{labels[surface]}</legend><div className="governance-workflow-check-grid">{entries.map(t=><label key={t.id} className="governance-workflow-check"><input type="checkbox" checked={selected.includes(t.id)} disabled={(!selected.includes(t.id)&&(!t.active||(!moduleReady&&!original.includes(t.id))))||loading||saving} onChange={e=>setSelected(current=>e.target.checked?[...current,t.id]:current.filter(x=>x!==t.id))}/><span><strong>{t.label}{!t.active?" (indisponível)":""}</strong><small>{t.description}</small></span></label>)}</div></fieldset>;
  })}
  <label className="governance-workflow-field">Justificativa<textarea value={justification} onChange={e=>setJustification(e.target.value)} maxLength={400} disabled={saving}/></label>
  <button type="button" className="governance-primary" disabled={loading||saving||justification.trim().length<3||(!added.length&&!removed.length)} onClick={()=>setConfirm(true)}>Revisar concessões</button>
  </>}
  {confirm&&<div role="alertdialog" aria-modal="true" aria-label="Confirmar concessões" className="governance-dialog-backdrop"><section className="governance-impact-dialog">
   <h3>Confirmar tarefas de {target?.name}</h3>
   <p>Conceder: {added.map(x=>catalog.find(t=>t.id===x)?.label??x).join(", ")||"nenhuma"}</p>
   <p>Revogar: {removed.map(x=>catalog.find(t=>t.id===x)?.label??x).join(", ")||"nenhuma"}</p>
   <div className="governance-workflow-actions"><button className="governance-secondary" type="button" onClick={()=>setConfirm(false)}>Cancelar</button><button className="governance-primary" type="button" onClick={()=>void save()}>Confirmar concessões</button></div>
  </section></div>}
 </section>;
}
