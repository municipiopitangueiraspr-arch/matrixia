import {supabase} from "@/lib/supabase";
import {acsGovernanceCatalog,type AcsGovernanceTaskId} from "@/lib/acsGovernanceCatalog";
import type {MiaCapabilityInput,MiaIntent,MiaDestination} from "../contracts";
const known=new Set<string>(acsGovernanceCatalog.map(x=>x.id));
export async function loadAcsCapabilities(input:MiaCapabilityInput):Promise<string[]>{
 if(!input.online||!input.userId)return [];
 // Skip field-only RPCs for accounts without an active ACS assignment.
 // This filter never grants access. The server still validates tasks and territory.
 const context=input.context as {assignments?:{role_id?:string}[];acs?:{active?:boolean}}|null;
 if(!Array.isArray(context?.assignments)||!context.assignments.some(a=>a?.role_id==="ACS"))return [];
 if(context.acs===null||context.acs?.active===false)return [];
 try{
 const {data:user,error:authError}=await supabase.auth.getUser();if(authError||user.user?.id!==input.userId)return [];
 const tasks=await supabase.rpc("municipal_governance_acs_effective_tasks");
 if(tasks.error||!Array.isArray(tasks.data)||!tasks.data.length)return [];
 const ctx=await supabase.rpc("health_acs_field_context");
 const c=Array.isArray(ctx.data)?ctx.data[0]:ctx.data;
 if(ctx.error||tasks.error||!c?.assignment_id||!c?.microarea_id||!c?.municipality_id||!c?.municipio_id||!Array.isArray(tasks.data))return [];
 const effective=[...new Set(tasks.data.filter((t:unknown):t is string=>typeof t==="string"&&known.has(t)))];
 return effective.length?[...effective,"acs.offline.prepare"]:[];
 }catch{return []}
}
const make=(id:string,cap:AcsGovernanceTaskId|string,destination:MiaDestination,label:string,examples:string[],keywords:string[],synonyms:string[],address=false):MiaIntent=>{
 const item=acsGovernanceCatalog.find(t=>t.id===cap);
 return {id,label,description:item?.description??"Abrir preparação de campo no ACS, sem registrar nenhuma atividade.",domain:"Saúde",module:"ACS",journey:destination.journey,keywords,synonyms,examples,requiredCapabilities:[cap],context:["lotação ACS e microárea autorizadas"],parameters:address?["logradouro","numero"]:undefined,destination,availability:"operational",offline:false,confirmation:"navigation",sensitivity:item?.operation==="read"&&cap==="acs.territorio.consultar"?"ordinary":"restricted",version:1};
};
const j=(id:AcsGovernanceTaskId,label:string,examples:string[],keywords:string[],synonyms:string[],address=false)=>make(id,id,{kind:"acs",journey:id},label,examples,keywords,synonyms,address);
const s=(id:string,cap:AcsGovernanceTaskId,screen:string,label:string,examples:string[],keywords:string[],synonyms:string[],address=false)=>make(id,cap,{kind:"acs",screen},label,examples,keywords,synonyms,address);
export const acsIntents:readonly MiaIntent[]=[
 j("acs.territorio.reconhecer","Reconhecer minha microárea",["Quero conhecer meu território","Reconhecer minha microárea"],["reconhecimento","microárea","ACS"],["reconhecer território","reconhecer lotes"],true),
 s("acs.territorio.consultar","acs.territorio.consultar","territory","Consultar minha microárea",["Ver o mapa da minha microárea"],["mapa microárea","mapa ACS"],["consultar minha área"],true),
 j("acs.cadastro.domicilio","Cadastrar domicílio",["Cadastrar uma casa","Cadastrar domicílio na rua das Palmeiras, número 125"],["cadastro domiciliar","cadastrar domicílio"],["cadastrar casa","nova moradia"],true),
 j("acs.cadastro.atualizar_domicilio","Atualizar domicílio",["Quero atualizar o domicílio"],["atualizar domicílio"],["corrigir casa","atualizar moradia"],true),
 j("acs.cadastro.familia_pessoa","Cadastrar ou atualizar família e pessoas",["Preciso cadastrar uma família","Quero atualizar um morador"],["cadastro familiar","cadastro individual","cadastrar família","cadastrar pessoa"],["atualizar morador","incluir morador","atualizar família"],true),
 j("acs.cadastro.movimentar","Registrar movimentação familiar",["Uma família mudou de endereço","Registrar saída de morador"],["movimentação familiar","transferência de morador"],["mudança de endereço","entrada de morador"],true),
 j("acs.cadastro.obito","Comunicar óbito",["Preciso comunicar um óbito"],["óbito","comunicar óbito"],["comunicar falecimento"],true),
 s("acs.cadastro.consultar.domicilios","acs.cadastro.consultar","households","Consultar domicílios",["Quero consultar domicílios"],["consultar domicílios"],["listar casas"]),
 s("acs.cadastro.consultar.familias","acs.cadastro.consultar","families","Consultar famílias",["Quero consultar famílias"],["consultar famílias"],["listar famílias"]),
 s("acs.cadastro.consultar.pessoas","acs.cadastro.consultar","people","Consultar pessoas",["Quero consultar pessoas da minha microárea"],["consultar pessoas","consultar moradores"],["listar moradores"]),
 j("acs.visita.agendar","Agendar visita",["Quero marcar uma visita"],["agendar visita"],["programar visita","marcar visita"]),
 j("acs.visita.registrar","Registrar visita ou contato",["Quero iniciar uma visita","Registrar visita domiciliar"],["registrar visita","visita domiciliar"],["iniciar visita","registrar contato"]),
 j("acs.visita.reprogramar","Reagendar ou cancelar visita",["Preciso reagendar uma visita"],["reagendar visita","cancelar visita"],["reprogramar retorno"]),
 s("acs.visita.corrigir","acs.visita.corrigir","visits","Corrigir registro de contato",["Quero corrigir uma visita registrada"],["corrigir visita"],["corrigir contato"]),
 s("acs.visita.consultar","acs.visita.consultar","missions","Consultar agenda",["Quero ver minha agenda de visitas"],["agenda de visitas"],["consultar retornos"]),
 j("acs.acompanhamento.registrar","Registrar acompanhamento",["Quero registrar um acompanhamento"],["registrar acompanhamento"],["registrar barreira de acesso"]),
 s("acs.acompanhamento.consultar","acs.acompanhamento.consultar","followups","Consultar acompanhamentos",["Quero ver meus acompanhamentos"],["consultar acompanhamentos"],["pendências de acompanhamento"]),
 j("acs.busca.registrar","Executar próxima busca ativa",["Quero fazer uma busca ativa"],["busca ativa","próxima busca"],["executar busca"]),
 s("acs.busca.consultar","acs.busca.consultar","search","Consultar buscas ativas",["Consultar minhas buscas ativas"],["consultar buscas"],["missões de busca ativa"]),
 j("acs.demanda.criar","Solicitar serviço de Saúde",["Preciso solicitar atendimento para uma pessoa"],["solicitar serviço de saúde"],["abrir demanda saúde"]),
 s("acs.demanda.consultar","acs.demanda.consultar","referrals","Minhas solicitações de Saúde",["Quero ver minhas solicitações"],["minhas solicitações","consultar demandas saúde"],["acompanhar pedidos de saúde"]),
 s("acs.relatorio.consultar","acs.relatorio.consultar","reports","Consultar relatórios ACS",["Quero consultar relatórios do ACS"],["relatórios ACS"],["indicadores ACS"]),
 s("acs.relatorio.exportar","acs.relatorio.exportar","reports","Preparar exportação de relatório ACS",["Quero exportar relatório do ACS"],["exportar relatório ACS"],["imprimir relatório ACS"]),
 j("acs.esus.complementar","Completar preparação local e-SUS",["Completar dados do e-SUS"],["complementar e-SUS"],["preparar dados e-SUS"]),
 make("acs.offline.prepare","acs.offline.prepare",{kind:"acs",screen:"sync"},"Preparar trabalho de campo offline",["Preparar trabalho offline do ACS"],["ACS offline","preparar offline"],["sincronização ACS"]),
];

export function resolveAcsMiaRoute(destination:MiaDestination|undefined,tasks:readonly string[],intentId?:string){
 if(!destination||destination.kind!=="acs"||!!destination.journey===!!destination.screen)return null;
 const capabilities=new Set(tasks.filter(t=>known.has(t)));
 if(capabilities.size)capabilities.add("acs.offline.prepare");
 const intent=acsIntents.find(t=>(!intentId||t.id===intentId)&&t.destination.screen===destination.screen&&t.destination.journey===destination.journey&&t.requiredCapabilities.every(c=>capabilities.has(c)));
 return intent?.destination??null;
}
export function acsAddressSearch(parameters:import("../contracts").MiaParameters|undefined){
 return [parameters?.logradouro,parameters?.numero].filter((x):x is string=>typeof x==="string").map(x=>x.trim().replace(/[\x00-\x1f\x7f]/g,"")).filter(Boolean).join(" ").slice(0,100);
}
