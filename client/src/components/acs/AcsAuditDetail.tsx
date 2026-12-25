import {useEffect,useState} from "react";
import {auditDetail,type AuditDetail,type AuditItem} from "@/lib/acsReports";
const labels:Record<string,string>={version:"Versão do registro",revision:"Revisão",status:"Situação",active:"Ativo",registration_status:"Situação cadastral",situacao_cadastral:"Situação cadastral",kind:"Tipo",operation:"Operação",declared_residents:"Moradores declarados",declared_members:"Integrantes declarados",declared_units:"Unidades declaradas",members_count:"Quantidade de integrantes",quantity:"Quantidade",etapa1:"Etapa de domicílio e famílias",etapa2:"Etapa das pessoas",mode:"Modalidade",outcome:"Resultado",local_status:"Situação local",scope:"Escopo",header_review:"Revisão do cabeçalho"};
const states:Record<string,string>={ONLINE:"Direta (online)",FILA_OFFLINE:"Fila offline",SISTEMA:"Sistema",ABERTA:"Aberta",ABERTO:"Aberto",PENDENTE:"Pendente",REALIZADA:"Realizada",ENCERRADA:"Encerrada",ENCERRADO:"Encerrado",EFETIVADO:"Efetivado",REJEITADO:"Rejeitado",RESOLVIDA:"Resolvida",RECEBIDA:"Recebida",DEVOLVIDA:"Devolvida",ENVIADA:"Enviada",CANCELADA:"Cancelada",CUMPRIDA:"Cumprida",APLICADA:"Aplicada"};
const display=(x:unknown):string=>typeof x==="boolean"?(x?"Sim":"Não"):typeof x==="number"?x.toLocaleString("pt-BR"):typeof x==="string"?(states[x]??x.replaceAll("_"," ").toLocaleLowerCase("pt-BR")):"Não registrado";
export function AcsAuditDetail({event,onClose}:{event:AuditItem;onClose:()=>void}){
 const [data,setData]=useState<AuditDetail|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let alive=true;setBusy(true);setError("");setData(null);auditDetail(event).then(x=>{if(alive)setData(x)}).catch(()=>{if(alive)setError("Não foi possível consultar os detalhes autorizados deste registro.")}).finally(()=>{if(alive)setBusy(false)});return()=>{alive=false}},[event.id,event.entity_id,event.entity_type,event.action,refresh]);
 return <section className="acs-journey-card" aria-label="Detalhes protegidos da alteração"><h3>Detalhes da alteração</h3><button type="button" onClick={onClose}>Fechar detalhes</button>
 {busy&&<p role="status">Consultando metadados autorizados...</p>}{error&&<><p role="alert">{error}</p><button onClick={()=>setRefresh(x=>x+1)}>Tentar novamente</button></>}
 {data&&<><p>Origem: {data.origin?states[data.origin]??"Não registrada":"Não registrada"}{data.synchronized_at?" · Confirmação do servidor: "+new Date(data.synchronized_at).toLocaleString("pt-BR"):""}</p>
 {data.changed_keys.length?<div style={{overflowX:"auto"}}><table><thead><tr><th>Informação alterada</th><th>Antes</th><th>Depois</th></tr></thead><tbody>{data.changed_keys.filter(k=>Object.hasOwn(labels,k)).map(k=><tr key={k}><th scope="row">{labels[k]}</th><td>{display(data.before[k])}</td><td>{display(data.after[k])}</td></tr>)}</tbody></table></div>:<p>Não há alteração comparável nos metadados não sensíveis registrados para este evento.</p>}
 {data.protected_content&&<p>Este registro contém informações protegidas ou conteúdo não exibido. Documentos, nomes, respostas pessoais e prontuários não são apresentados aqui.</p>}
 </>}
 </section>;
}
