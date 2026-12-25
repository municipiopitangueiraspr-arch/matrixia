import {useState} from "react";
import {inspectOfflineReview,confirmOfflineReview,type ReviewPlan} from "@/lib/acsOfflineReview";
import {updateOfflineVault,offlineOutstanding,type OfflineData,type OfflineOperation} from "@/lib/acsSecureOffline";
const taskLabels:Record<string,string>={"acs.visita.agendar":"Agendar visita","acs.visita.registrar":"Registrar visita","acs.acompanhamento.registrar":"Acompanhamento","acs.busca.registrar":"Busca ativa","acs.demanda.criar":"Solicitar atendimento","acs.cadastro.domicilio":"Cadastrar domicílio","acs.cadastro.atualizar_domicilio":"Atualizar domicílio","acs.cadastro.familia_pessoa":"Cadastrar família ou pessoa","acs.cadastro.movimentar":"Relatar mudança","acs.cadastro.obito":"Relatar óbito","acs.visita.reprogramar":"Reprogramar visita","acs.territorio.reconhecer":"Reconhecimento territorial","acs.esus.complementar":"Complemento cadastral local"};
const states:Record<string,string>={pending:"Guardado neste dispositivo; aguardando servidor",applied:"Confirmado pelo servidor",conflict:"Conflito — precisa de revisão",rejected:"Servidor rejeitou — precisa de revisão",blocked:"Autorização bloqueada"};
const stepLabels:Record<string,string>={health_acs_start_draft:"Iniciar entrevista",health_acs_offline_start_update:"Iniciar atualização",health_acs_offline_open_family:"Iniciar entrevista familiar",health_acs_answer_draft:"Registrar resposta",health_acs_offline_commit_household:"Confirmar entrevista de domicílio",health_acs_offline_commit_family_person:"Confirmar entrevista familiar",health_acs_change_task:"Alterar agenda",health_acs_search_attempt:"Registrar tentativa de busca"};
function name(o:OfflineOperation){return stepLabels[o.rpc.name]??taskLabels[o.task]??"Atividade de campo"}
function target(o:OfflineOperation,data:OfflineData){
 const a=o.rpc.args;const ids=[a.p_subject,a.p_person,a.p_household,a.p_family,a.p_lot].filter(x=>typeof x==="string");
 const subject=data.subjects.find(s=>ids.includes(s.id));if(subject)return subject.label;
 return data.localEntities?.find(e=>e.commit===o.id||o.dependsOn.includes(e.commit))?.label;
}
const detailKeys:Record<string,string>={p_reason:"Motivo",p_note:"Observação",p_notes:"Anotações",p_report:"Relato",p_date:"Data",p_action:"Providência",p_outcome:"Resultado",p_key:"Pergunta registrada",p_answer:"Resposta",p_use:"Uso observado",p_discrepancy:"Diferença encontrada",p_return_date:"Data de retorno"};
function detailValue(key:string,value:unknown,o:OfflineOperation,data:OfflineData){
 if(key==="p_key"){
 const q=(data.catalogs.questions as {key:string;prompt:string}[]|undefined)?.find(q=>q.key===value);return q?.prompt??"Pergunta da entrevista";
 }
 if(key==="p_answer"&&["cpf","cns"].includes(String(o.rpc.args.p_key)))return "Documento protegido";
 if(typeof value==="string"||typeof value==="number")return String(value).replaceAll("_"," ");
 return "";
}
export function AcsOfflineQueueReview({userId,data,online,syncing,redacted=false}:{userId:string;data:OfflineData;online:boolean;syncing:boolean;redacted?:boolean}){
 const [plan,setPlan]=useState<ReviewPlan|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setMessage("");try{await fn()}catch(e){setMessage(e instanceof Error?e.message:"Não foi possível conferir.")}finally{setBusy(false)}};
 return <section aria-label="Fila de atividades"><h3>Fila de atividades ({data.operations.filter(o=>offlineOutstanding(o,data.operations)).length} pendentes ou em revisão)</h3>
 {syncing&&<p role="status">Sincronizando atividades… Mantenha o dispositivo conectado.</p>}
 {message&&<p role="status">{message}</p>}
 {!data.operations.length?<p>Nenhuma operação local.</p>:<ul>{data.operations.map(o=>{
 const authorized=!redacted&&!o.quarantined&&data.lease.tasks.includes(o.task)&&(!o.rpc.args.p_map||o.rpc.args.p_map===data.lease.context.map_version_id);
 const needsReview=!redacted&&["conflict","rejected"].includes(o.status)&&data.lease.tasks.includes(o.task)&&!o.supersededBy;
 const replacement=o.supersededBy?data.operations.find(x=>x.id===o.supersededBy):undefined;
 return <li key={o.id}><strong>{taskLabels[o.task]??"Atividade de campo"}</strong> · {new Date(o.createdAt).toLocaleString("pt-BR")}<p>{states[o.status]}{o.reason?": "+o.reason:""}</p>{o.syncedAt&&<p>Confirmação do servidor: {new Date(o.syncedAt).toLocaleString("pt-BR")}</p>}
 {o.supersededBy&&<p>Uma nova revisão foi aberta; atividade anterior preservada.{replacement?" Nova situação: "+states[replacement.status]:""}</p>}
 <details><summary>{needsReview?"Revisar esta atividade":"Ver detalhes da atividade"}</summary><p>{name(o)}{authorized&&target(o,data)?" · "+target(o,data):""}</p>
 {authorized?<dl>{Object.entries(detailKeys).filter(([k])=>o.rpc.args[k]!==undefined&&o.rpc.args[k]!==null).map(([k,l])=><div key={k}><dt>{l}</dt><dd>{detailValue(k,o.rpc.args[k],o,data)}</dd></div>)}</dl>:<p>Dados protegidos porque a autorização ou mapa não está mais disponível. Procure a gestão para revisão sem revelar destino ou conteúdo.</p>}
 {o.dependsOn.length>0&&<><h4>Atividades anteriores necessárias</h4><ul>{o.dependsOn.map(id=>{const prev=data.operations.find(x=>x.id===id);return <li key={id}>{prev?name(prev)+": "+states[prev.status]:"Atividade indisponível"}</li>})}</ul></>}
 {needsReview&&<><p>Confira a versão atual antes de decidir. A atividade anterior não será alterada ou enviada novamente automaticamente.</p><button disabled={busy} onClick={()=>void run(async()=>{await updateOfflineVault(userId,v=>{const p=v.operations.find(x=>x.id===o.id);if(p)p.reviewedAt=Date.now()});setPlan(null);setMessage("Pendência mantida para revisão.")})}>Manter para revisão</button>
 <button disabled={busy||syncing||!online} onClick={()=>void run(async()=>setPlan(await inspectOfflineReview(userId,o.id)))}>Consultar versão atual</button>
 {!redacted&&plan?.operationId===o.id&&<section aria-label="Comparação da atividade"><h4>{plan.title}</h4><p><strong>Registro local:</strong> {plan.before}</p><p><strong>Registro atual do servidor:</strong> {plan.current}</p><p>{(plan.draft||plan.esusDraft)?"Responda uma nova entrevista com os dados atuais. As respostas anteriores são apenas referência.":"Confirme somente se a providência continua necessária. Será criada uma nova operação com nova identificação e versão atual."}</p><button disabled={busy||syncing||!online} onClick={()=>void run(async()=>{await confirmOfflineReview(userId,plan);setPlan(null);setMessage("Nova revisão guardada. O histórico anterior permanece intacto.")})}>{(plan.draft||plan.esusDraft)?"Abrir nova entrevista":"Confirmar nova operação"}</button><button disabled={busy} onClick={()=>setPlan(null)}>Cancelar revisão</button></section>}
 </>}
 {o.reviewedAt&&<p>Revisão iniciada neste dispositivo.</p>}
 </details></li>
 })}</ul>}</section>
}
