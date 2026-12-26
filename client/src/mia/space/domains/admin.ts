import {supabase} from "@/lib/supabase";
import type {MiaCapabilityInput,MiaDestination,MiaDestinationKind,MiaIntent} from "../contracts";
export const ADMIN_CAPABILITIES={
 governance:"mia.admin.governance",
 territory:"mia.admin.territory",
 health:"mia.admin.health-structure",
 clinical:"mia.admin.health-clinical",
 healthGrants:"mia.admin.health-grants",
 delegatedGrants:"mia.admin.delegated-grants",
 legacy:"mia.legacy",
} as const;
type Obj=Record<string,unknown>;
type AdminKind=Extract<MiaDestinationKind,"governance"|"territory"|"health-territory">;
const obj=(x:unknown):Obj|null=>x&&typeof x==="object"&&!Array.isArray(x)?x as Obj:null;
const one=(x:unknown)=>Array.isArray(x)&&x.length===1?x[0]:x;
function verifiedContext(input:MiaCapabilityInput):Obj|null{
 if(input.online!==true||!input.userId)return null;
 const c=obj(one(input.context)),user=obj(c?.user);
 if(!c||c.status!=="ready"||!user||user.auth_user_id!==input.userId||user.first_access_pending!==false||
    !Array.isArray(c.assignments)||!c.assignments.length||!Array.isArray(c.module_ids)||
    c.assignments.some(a=>!obj(a)||!Array.isArray(obj(a)?.module_ids)))return null;
 return c;
}
async function probe(name:string,args:Obj|undefined,validate:(data:unknown)=>boolean):Promise<boolean>{
 try{const {data,error}=await supabase.rpc(name,args);return !error&&validate(data);}catch{return false;}
}
async function adminProof(c:Obj,uid:string):Promise<boolean>{
 if(c.is_administrator!==true||!await probe("municipal_governance_is_admin",undefined,x=>x===true))return false;
 // v2 list is filtered by the authenticated administrator's municipality.
 // Request only the caller's own UUID, not a municipal directory or other PII.
 try{const {data,error}=await supabase.rpc("municipal_governance_list_users_v2").select("uuid").eq("uuid",uid).limit(1);
  return !error&&Array.isArray(data)&&data.length===1&&obj(data[0])?.uuid===uid;
 }catch{return false;}
}
async function territoryProof():Promise<boolean>{
 if(!await probe("municipal_lot_registry_can_manage",undefined,x=>x===true))return false;
 // Existing scoped PostGIS read entry verifies active municipal context.
 return probe("territorio_admin_consultar",{p_tipo:"RESUMO",p_filtros:{}},x=>{const r=obj(x);return !!r&&Array.isArray(r.importacoes)&&Array.isArray(r.versoes);});
}
async function healthStructureProof():Promise<boolean>{
 if(!await probe("municipal_health_territory_can_manage",undefined,x=>x===true))return false;
 if(!await probe("health_current_municipality_id",undefined,x=>typeof x==="string"&&x.length>0))return false;
 return probe("health_acs_admin_lots",{p_offset:0,p_limit:1,p_area:null,p_search:null},x=>{const r=obj(x);return !!r&&Array.isArray(r.items)&&r.items.length<=1&&typeof r.total==="number"&&Number.isInteger(r.total)&&r.total>=0;});
}
function scopedHealthGrantContext(c:Obj,administrator:boolean):boolean{
 if(!(c.module_ids as unknown[]).includes("census"))return false;
 return administrator||(c.assignments as unknown[]).some(item=>{const a=obj(item);return a?.role_id==="UNIT_MANAGER"&&a.org_unit_id==="ssvs"&&Array.isArray(a.module_ids)&&a.module_ids.includes("census");});
}
async function resolveAdminCapabilities(input:MiaCapabilityInput,only?:AdminKind):Promise<string[]>{
 const c=verifiedContext(input);if(!c)return [];
 try{
  const {data,error}=await supabase.auth.getUser();if(error||data.user?.id!==input.userId)return [];
  const [admin,territory,health]=await Promise.all([
    !only||only==="governance"||only==="health-territory"?adminProof(c,input.userId):false,
    !only||only==="territory"?territoryProof():false,
    !only||only==="health-territory"?healthStructureProof():false,
  ]);
  const out:string[]=[];
  if(admin&&(!only||only==="governance"))out.push(ADMIN_CAPABILITIES.governance,ADMIN_CAPABILITIES.legacy);
  // New generic delegation capability is based on the server's exact
  // same-assignment unit-manager proof, independent of Health access.
  // It does not confer municipal administration/retaguarda or list people.
  if(!admin&&(!only||only==="governance")&&(c.assignments as unknown[]).some(item=>{
   const a=obj(item);return a?.role_id==="UNIT_MANAGER"&&Array.isArray(a.module_ids)&&a.module_ids.length>0;
  })&&await probe("municipal_governance_mia_delegable_modules",undefined,x=>Array.isArray(x)&&x.length>0&&x.length<500&&x.every(row=>{
   const m=obj(row);return typeof m?.id==="string"&&typeof m.label==="string"&&typeof m.is_ready==="boolean";
  })))out.push(ADMIN_CAPABILITIES.delegatedGrants);
  if(territory)out.push(ADMIN_CAPABILITIES.territory);
  if(health){
   out.push(ADMIN_CAPABILITIES.health);
   // Health grants need the explicit same-assignment module context; never
   // preload named invite requests or the scoped assignment directory on MIA.
   if(scopedHealthGrantContext(c,admin))out.push(ADMIN_CAPABILITIES.healthGrants);
   if(await probe("health_governance_can_manage_clinical",undefined,x=>x===true))out.push(ADMIN_CAPABILITIES.clinical);
  }
  return out;
 }catch{return [];}
}
export function loadAdminCapabilities(input:MiaCapabilityInput):Promise<string[]>{return resolveAdminCapabilities(input);}
const nav=(id:string,label:string,description:string,kind:AdminKind,screen:string,cap:string,keywords:string[],synonyms:string[],examples:string[],journey?:string,sensitive:MiaIntent["sensitivity"]="ordinary"):MiaIntent=>({
 id,label,description,domain:kind==="governance"?"Governança":kind==="territory"?"Território compartilhado":"Saúde",
 module:kind==="governance"?"Governança":kind==="territory"?"Território compartilhado":"Gestão territorial da Saúde",
 journey,keywords,synonyms,examples,requiredCapabilities:[cap],
 context:[kind==="governance"?"administração municipal autorizada":kind==="territory"?"gestão cartográfica municipal autorizada":"contexto municipal de Saúde e atribuição de gestão"],
 destination:{kind,screen,...(journey?{journey}: {})},availability:"administrative",offline:false,
 confirmation:"navigation",sensitivity:sensitive,version:1,
});
const g=(id:string,label:string,description:string,screen:string,keywords:string[],synonyms:string[],examples:string[],journey?:string,sensitive:MiaIntent["sensitivity"]="restricted")=>nav("gov."+id,label,description,"governance",screen,ADMIN_CAPABILITIES.governance,keywords,synonyms,examples,journey,sensitive);
const t=(id:string,label:string,description:string,screen:string,keywords:string[],synonyms:string[],examples:string[])=>nav("territory."+id,label,description,"territory",screen,ADMIN_CAPABILITIES.territory,keywords,synonyms,examples);
const h=(id:string,label:string,description:string,screen:string,keywords:string[],synonyms:string[],examples:string[],cap:string=ADMIN_CAPABILITIES.health,sensitivity:MiaIntent["sensitivity"]="ordinary")=>nav("health.admin."+id,label,description,"health-territory",screen,cap,keywords,synonyms,examples,undefined,sensitivity);
export const adminIntents:readonly MiaIntent[]=[
 g("open","Abrir a Governança","Mesa administrativa de usuários, acessos e retaguarda.","mesa",["governança","administração de acessos"],["gestão de acessos","mesa de governança"],["Quero abrir a Governança"],undefined,"ordinary"),
 g("invite","Convidar ou criar usuário","Iniciar a jornada de convite ou credencial provisória; nada será enviado sem confirmação.","mesa",["convidar","criar usuário","senha provisória"],["novo usuário","convidar servidor","cadastrar conta"],["Convidar novo usuário","Criar usuário com senha provisória","Quero cadastrar um usuário"],"invite-user"),
 g("review-invites","Revisar solicitações de acesso","Analisar convites e solicitações pendentes.","mesa",["solicitações de acesso","convites pendentes"],["revisar convites","aprovar convite"],["Revisar os convites pendentes"],"review-invites"),
 g("credentials","Recuperar cadastro ou reemitir credenciais","Abrir a fila protegida de cadastramento pendente e reemissão de senha provisória.","convites",["recuperar cadastro","reemitir credencial"],["reemitir senha provisória","recuperar convite"],["Recuperar cadastro pendente"]),
 g("users","Consultar usuários","Abrir o diretório municipal de usuários.","usuarios",["usuários","diretório de usuários"],["listar servidores cadastrados","consultar contas"],["Consultar usuários da prefeitura"]),
 g("review-access","Revisar acessos inconsistentes","Diagnosticar usuários sem acesso efetivo ou atribuição válida.","mesa",["acessos inconsistentes","usuário sem acesso"],["corrigir acesso","diagnosticar acesso"],["Revisar usuários sem acesso"],"review-access"),
 g("assign","Conceder ou alterar acesso","Conduzir a atribuição de papel, lotação, módulos, tarefas e vigência.","mesa",["atribuição","conceder acesso"],["alterar perfil","atribuir módulos","revogar módulo"],["Atribuir um módulo a um servidor","Preciso liberar uma permissão"],"manage-assignment"),
 g("state","Ativar ou desativar usuário","Revisar e confirmar mudança de estado de conta.","mesa",["desativar usuário","reativar usuário"],["inativar conta","ativar servidor"],["Desativar um usuário"],"manage-user-state"),
 nav("gov.delegate","Distribuir jornadas do meu módulo","Revisar jornadas de profissionais no escopo que o servidor autorizou.","governance","delegated",ADMIN_CAPABILITIES.delegatedGrants,["delegar jornadas","permissões por jornada"],["concessões do meu módulo","distribuir tarefas"],["Distribuir jornadas na minha secretaria"],"delegate-tasks","restricted"),
 g("tasks","Gerenciar permissões por jornada","Abrir a retaguarda de grants e catálogo vigente de tarefas.","tarefas",["permissões por jornada","tarefas de usuário"],["conceder jornada","revogar jornada","permissões individuais"],["Gerenciar permissões por jornada"]),
 g("scopes","Revisar áreas de atuação","Consultar e revisar somente os escopos do vínculo escolhido.","atribuicoes",["escopos","áreas de atuação"],["revisar escopo","alterar áreas"],["Consultar os escopos de uma atribuição"]),
 g("transfer","Transferir vínculo de servidor","Revisar a origem e o destino antes de transferir uma atribuição; preserva outros vínculos.","atribuicoes",["transferir vínculo","transferir servidor"],["mudar lotação de secretaria","transferência de lotação"],["Transferir um servidor para outra secretaria"]),
 g("directory","Consultar quem tem acesso","Consultar acessos efetivos por módulo ou unidade, sem alteração.","acessos",["quem tem acesso","acessos por módulo"],["diretório de acessos","listar pessoas com acesso"],["Quem tem acesso à Saúde?"]),
 g("weekly-audit","Consultar minhas alterações nesta semana","Consultar os eventos administrativos do próprio ator no período local.","auditoria",["minhas alterações","auditoria semanal"],["o que alterei","histórico desta semana"],["O que alterei esta semana?"]),
 g("effective","Consultar acessos efetivos","Abrir a jornada que confere os acessos de um usuário.","mesa",["acesso efetivo","ver permissões"],["o que o usuário pode acessar","consultar autorização"],["Consultar acessos efetivos"],"consult-effective-access"),
 g("units","Gerenciar secretarias e unidades","Abrir estrutura organizacional com as regras administrativas vigentes.","unidades",["secretarias","lotação","estrutura organizacional"],["criar secretaria","editar departamento","unidade administrativa"],["Gerenciar secretarias e departamentos"],undefined,"ordinary"),
 g("modules","Configurar módulos","Revisar situação, nome e disponibilidade dos módulos existentes; não instala módulos novos.","modulos",["catálogo de módulos","configurar módulo"],["disponibilidade de módulo","gerenciar módulos"],["Configurar a disponibilidade dos módulos"],undefined,"ordinary"),
 g("notices","Gerenciar informativos internos","Abrir cadastro e gestão de avisos internos.","informativos",["informativos","avisos internos"],["publicar informativo","aviso para servidores"],["Criar informativo interno"],undefined,"ordinary"),
 g("audit","Consultar auditoria da Governança","Investigar alterações administrativas registradas.","auditoria",["auditoria governança","histórico de acesso"],["histórico de permissões","auditoria de usuários"],["Consultar auditoria de permissões"]),
 t("map","Consultar mapa territorial compartilhado","Abrir mapa municipal e lotes da base territorial existente.","map",["mapa municipal","território compartilhado"],["mapa da cidade","consultar lotes municipais"],["Consultar o mapa territorial da cidade","Quero ver o mapa da cidade"]),
 t("imports","Consultar importações e versões cartográficas","Abrir histórico de importações legadas e versões; preservar o mapa anterior.","imports",["importações cartográficas","versões de mapas"],["histórico de importações","mapas importados"],["Consultar versões cartográficas"]),
 t("review","Revisar pendências cartográficas","Abrir inconsistências registradas para conferência.","pending",["pendências cartográficas","conflitos de lote"],["revisar cartografia","lotes pendentes"],["Revisar pendências da cartografia"]),
 t("postgis","Administrar cartografia PostGIS","Abrir importação/revisão de DXF, identidades, versões e referências auxiliares; sem publicar automaticamente.","postgis-review",["DXF","PostGIS","cartografia municipal"],["importar DXF","publicar mapa","revisar referências viárias"],["Importar o DXF municipal","Administrar a cartografia PostGIS"]),
 h("open","Abrir gestão territorial da Saúde","Abrir a mesa operacional da gestão territorial.","work",["gestão territorial saúde","mesa territorial"],["retaguarda território saúde"],["Abrir retaguarda territorial da Saúde"]),
 h("units","Gerenciar unidades de Saúde","Abrir cadastro de estabelecimentos e unidades de Saúde.","units",["unidades de saúde","estabelecimentos"],["cadastrar UBS","configurar unidade de saúde"],["Cadastrar uma UBS"]),
 h("teams","Gerenciar equipes de Saúde","Abrir equipes e seus vínculos com unidades.","teams",["equipes de saúde","lotar equipe"],["cadastrar equipe de saúde","gerenciar ESF"],["Gerenciar equipes de Saúde"]),
 h("professionals","Gerenciar profissionais de Saúde","Abrir cadastro e vínculos dos profissionais autorizados.","professionals",["profissionais de saúde","cadastro profissional"],["cadastrar profissional da UBS","gerenciar profissionais"],["Cadastrar um profissional de Saúde"],ADMIN_CAPABILITIES.health,"restricted"),
 h("areas","Gerenciar microáreas","Abrir criação e revisão das microáreas e suas equipes.","areas",["microáreas","delimitar microárea"],["criar microárea","editar microárea","gerenciar microáreas"],["Criar uma microárea","Quero cadastrar uma microárea"]),
 h("acs-links","Vincular ACS e lotes às microáreas","Abrir a retaguarda de lotação ACS e vínculos territoriais canônicos.","acs-links",["lotação ACS","vincular lotes","vínculo territorial"],["atribuir microárea ao ACS","vincular agente de saúde","delimitar lotes da microárea"],["Vincular ACS à microárea"],ADMIN_CAPABILITIES.health,"restricted"),
 h("grants","Gerenciar jornadas do ACS","Abrir concessões de tarefas e pedidos de conta no escopo gerencial da Saúde.","grants",["permissões ACS","jornadas do ACS"],["conceder tarefa ao ACS","solicitar conta do ACS"],["Gerenciar jornadas do ACS"],ADMIN_CAPABILITIES.healthGrants,"restricted"),
 h("catalogs","Gerenciar serviços e regras da Saúde","Abrir catálogos de serviços e regras de busca ativa liberadas ao gestor clínico.","catalogs",["catálogo de serviços saúde","regras de busca ativa"],["configurar serviço saúde","configurar busca ativa"],["Cadastrar um serviço da Saúde"],ADMIN_CAPABILITIES.clinical,"restricted"),
 h("reports","Consultar relatórios gerenciais da Saúde","Abrir relatórios autorizados, sem acessar informações de outro município.","reports",["relatórios gerenciais saúde","cobertura de saúde"],["relatórios da microárea","relatório gestão ACS"],["Consultar relatórios gerenciais da Saúde"],ADMIN_CAPABILITIES.clinical,"restricted"),
 h("audit","Consultar histórico territorial da Saúde","Abrir histórico de microáreas; a parte clínica continua condicionada ao gestor clínico.","audit",["auditoria territorial saúde","histórico de microáreas"],["auditar microárea","histórico território saúde"],["Consultar histórico de microáreas"],ADMIN_CAPABILITIES.health,"restricted"),
];
/** Direct entry guard for navigation props. Never writes or executes a journey. */
export async function verifyAdminDestination(userId:string,destination:MiaDestination):Promise<boolean>{
 if(!["governance","territory","health-territory"].includes(destination.kind)||!destination.screen)return false;
 // This destination exists only for the guided journey. Never pass it to
 // the ordinary Governance retaguarda even with delegated capability.
 if(destination.kind==="governance"&&destination.screen==="delegated")return false;
 const item=adminIntents.find(i=>i.destination.kind===destination.kind&&i.destination.screen===destination.screen&&i.destination.journey===destination.journey);
 if(!item||!navigator.onLine)return false;
 try{
  const result=await supabase.rpc("municipal_governance_get_my_context");
  if(result.error)return false;
  const caps=await resolveAdminCapabilities({context:result.data,userId,online:true},destination.kind as AdminKind);
  return item.requiredCapabilities.every(cap=>caps.includes(cap));
 }catch{return false;}
}
