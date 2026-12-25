import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase";
const reasons:Record<string,string>={
 CONTEXTO_INDEFINIDO:"Atribuição ou município indefinido.",
 PAPEL_NAO_ACS:"Este papel não executa jornadas de campo do ACS.",
 CONTA_SUSPENSA:"Conta suspensa. Nenhuma jornada efetiva.",
 PRIMEIRO_ACESSO:"Aguardando a conclusão do primeiro acesso.",
 MUNICIPIO_INDEFINIDO:"Vínculo municipal não confirmado ou ambíguo.",
 ATRIBUICAO_SEM_VIGENCIA:"A atribuição, o papel ou a lotação não está vigente.",
 MODULO_INDISPONIVEL:"O módulo ACS não está disponível nesta atribuição.",
 MUNICIPIO_SAUDE_INDEFINIDO:"O contexto municipal da Saúde não está definido.",
 PROFISSIONAL_NAO_VINCULADO:"Vincule a conta ao cadastro profissional da Saúde.",
 MICROAREA_NAO_VINCULADA:"Vincule uma microárea ao profissional na gestão territorial.",
 LOTACAO_SEM_VIGENCIA:"Configure uma lotação profissional ACS vigente.",
 LOTACAO_AMBIGUA:"Existe mais de uma lotação ACS vigente. Revise os vínculos.",
 ESTRUTURA_SAUDE_INATIVA:"Equipe, unidade ou microárea inativa ou incompatível.",
 LOTACAO_DIVERGENTE:"A lotação profissional não corresponde à unidade desta atribuição.",
 SEM_JORNADAS:"Lotação válida. Conceda explicitamente as jornadas necessárias.",
 OPERACIONAL:"Lotação válida, com jornadas efetivas."
};
type Diagnosis={reason:string;task_ids:string[];microarea?:string;microarea_code?:string;team?:string;establishment?:string;map_available?:boolean};
export function AcsAccessDiagnosis({assignmentId,revision=0}:{assignmentId:string;revision?:number}){
 const [open,setOpen]=useState(false);
 const [data,setData]=useState<Diagnosis|null>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{
 if(!open)return;
 let valid=true;
 setData(null);setError(false);
 void (async()=>{
  try{
   const result=await supabase.rpc("municipal_governance_acs_diagnose",{p_assignment_id:assignmentId});
   if(result.error||typeof result.data?.reason!=="string"||!Array.isArray(result.data?.task_ids))throw new Error();
   if(valid)setData(result.data as Diagnosis);
  }catch{if(valid)setError(true);}
 })();
 return ()=>{valid=false;};
 },[assignmentId,open,revision]);
 return <div className="governance-access-diagnosis">
  <button type="button" className="governance-link-button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Fechar diagnóstico":"Diagnosticar lotação e jornadas"}</button>
  {open&&<div role="status" aria-live="polite">
   {error?"Não foi possível confirmar o diagnóstico. Verifique seu escopo e atualize a consulta.":!data?"Consultando o servidor…":<>
    <strong>{reasons[data.reason]??"A configuração exige revisão."}</strong>
    {data.establishment&&<p>Estabelecimento: {data.establishment} · Equipe: {data.team} · Microárea: {data.microarea_code} {data.microarea}</p>}
    <p>{data.task_ids.length} jornada(s) ou retaguarda(s) efetiva(s) nesta atribuição.</p>
    {data.map_available===false&&<p>Mapa operacional ainda não publicado. Jornadas que dependem do mapa aguardam essa configuração.</p>}
    {data.reason!=="OPERACIONAL"&&data.reason!=="SEM_JORNADAS"&&<small>Revise o cadastro, as atribuições e a gestão profissional no módulo Saúde.</small>}
   </>}
  </div>}
 </div>;
}
