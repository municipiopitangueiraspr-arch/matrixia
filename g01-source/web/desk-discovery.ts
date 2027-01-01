/** Local discovery over the already-authorized list; never a permission grant. */
import type { DeskAction, Destination } from "./Desk";

export const normalize = (value:string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const stop = new Set("eu quero preciso gostaria de do da dos das um uma o a os as como onde para por me meu minha pode porfavor favor hoje aqui fazer".split(" "));
// Small, explicit vocabulary. Avoid guessing at arbitrary words or silently widening permission checks.
const equivalences = [
 "cadastro cadastros cadastrar cadastramento cadastra",
 "registro registros registrar registrei",
 "agenda agendas agendar agendamento agendamentos marcar marcacao marcacoes",
 "visita visitas visitar",
 "consulta consultas consultar",
 "retorno retornos retornar",
 "medicamento medicamentos remedio remedios",
 "dispensacao dispensacoes dispensar",
 "entrega entregas entregar",
 "solicitacao solicitacoes solicitar pedido pedidos pedir",
 "paciente pacientes cidadao cidadaos cidada pessoa pessoas",
 "familia familias familiar",
 "domicilio domicilios moradia moradias casa casas",
 "unidade unidades",
 "equipe equipes",
 "sala salas",
 "microarea microareas",
 "relatorio relatorios",
 "indicador indicadores",
 "pendencia pendencias",
 "usuario usuarios",
 "profissional profissionais",
 "servico servicos",
 "exame exames",
 "vacina vacinas vacinacao imunizacao",
 "inspecao inspecoes inspecionar",
 "sanitario sanitaria sanitarios sanitarias",
 "encaminhamento encaminhamentos encaminhar",
 "viagem viagens viajar",
 "amostra amostras",
 "estabelecimento estabelecimentos",
 "situacao situacoes",
 "falta faltas ausencia ausencias",
 "odontologia dentista dentes",
 "corrigir correcao correcoes retificar retificacao",
];
const dictionary = new Map<string,string>();
for(const group of equivalences){
 const [root,...words]=group.split(" ");for(const term of [root,...words])dictionary.set(term,root);
}
const tokens=(value:string,query=false)=>normalize(value).split(/\s+/).filter(t=>t&&(!query||!stop.has(t))).map(t=>dictionary.get(t)??t);
const aliases:Partial<Record<Destination,string[]>>={
 "registry:people":["cadastrar paciente","buscar pessoa","localizar paciente","achar cadastro do cidadão","atualizar cadastro de paciente","consultar cpf","consultar cns"],
 "registry:households":["cadastrar casa","cadastrar endereço","mudar moradia"],
 "registry:families":["cadastrar família","transferir família"],
 "acs:territory":["fazer visita","visitar família","registrar visita domiciliar","conhecer microárea","consultar lotes","visitar paciente"],
 "acs:agenda":["ver retornos pendentes","agenda de visitas","reprogramar retorno"],
 "acs:registry":["cadastrar família na microárea","cadastrar morador","cadastrar domicílio","classificar lote"],
 "acs:care":["acompanhar gestante","acompanhar pessoa","visita de acompanhamento"],
 "acs:search":["busca ativa","localizar faltosos","vacinas atrasadas","consulta perdida","buscar faltosos"],
 "acs:demands":["pedir consulta para paciente","solicitar serviço","acompanhar pedidos de saúde"],
 "ubs:reception":["marcar consulta","agendar consulta","agendar paciente","chegada de paciente","receber paciente","registrar chegada"],
 "ubs:triage":["chamar para triagem","fazer triagem","medir sinais vitais"],
 "ubs:nursing":["consulta de enfermagem","atendimento do enfermeiro","processo de enfermagem"],
 "ubs:consultation":["chamar para consulta","atender paciente","consulta médica"],
 "ubs:panel":["painel tv","chamar pelo nome","televisão da recepção"],
 "ubs:pharmacy_dispense":["entregar remédio","dispensar medicamento","dispensação de medicamentos","entregar receita"],
 "ubs:pharmacy_manage":["receber remédio","receber medicamento","estoque de medicamentos","lotes de farmácia"],
 "ubs:vaccination":["aplicar vacina","registrar dose","caderneta de vacinação"],
 "ubs:vaccination_manage":["estoque de vacina","lote de vacina"],
 "ubs:dental":["atendimento dentista","consulta odontológica"],
 "ubs:regulation_ops":["agendar especialista","agendar exame","marcar especialista"],
 "ubs:exam_collection":["coletar exame","coletar amostra"],
 "ubs:exam_result":["lançar resultado","registrar laudo de exame"],
 "ubs:transport_manage":["marcar transporte","agendar viagem"],
 "ubs:transport_driver":["ver minhas viagens","registrar embarque"],
 "ace:field":["visitar imóvel","inspeção dengue","controle de endemias"],
 "epi:epi_notify":["notificar caso","notificar doença"],
 "epi:epi_investigate":["investigar caso","acompanhar notificação"],
 "visa:sanitary_registry":["cadastrar comércio","cadastrar estabelecimento"],
 "visa:sanitary_inspect":["inspecionar estabelecimento","retorno de fiscalização"],
 "report:health":["relatório saúde","ver indicadores da saúde","produção da saúde","ver pendências da saúde"],
 "users":["criar conta","novo usuário","cadastrar servidor"],
 "org":["cadastrar secretaria","novo departamento","cadastrar unidade"],
 "map":["importar dxf","carregar mapa"],
};
function match(token:string,list:string[]):number{
 if(list.includes(token))return 2;
 // Prefix completion only for longer fragments; not substring matches inside unrelated words.
 return token.length>=3&&list.some(word=>word.startsWith(token))?1:0;
}
function unique<T>(values:T[]):T[]{return [...new Set(values)]}
export function rankActions(actions:DeskAction[],query:string,partial=false):DeskAction[]{
 const terms=unique(tokens(query,true));
 if(!terms.length)return [];
 const normalizedQuery=terms.join(" ");
 return actions.map((action,index)=>{
   const title=tokens(action.label), description=tokens(action.description), keywords=tokens(action.keywords), phrases=(aliases[action.id]??[]).map(x=>tokens(x,true));
   const all=[...title,...description,...keywords,...phrases.flat()];
   const matches=terms.map(t=>match(t,all));
   const coverage=matches.filter(Boolean).length;
   if(partial?!coverage:coverage!==terms.length)return null;
   const exactAlias=phrases.some(phrase=>unique(phrase).join(" ")===normalizedQuery);
   const exactLabel=unique(tokens(action.label,true)).join(" ")===normalizedQuery;
   const strength=matches.reduce((sum,n)=>sum+n,0);
   const rank=(exactAlias?100:0)+(exactLabel?90:0)+terms.reduce((sum,t)=>sum+match(t,title)*6+match(t,keywords)*3+match(t,description)*2,0);
   return {action,index,coverage,strength,rank};
 }).filter((v):v is NonNullable<typeof v>=>v!==null)
   .sort((a,b)=>b.coverage-a.coverage||b.rank-a.rank||b.strength-a.strength||a.index-b.index).map(x=>x.action);
}
/** Explicit navigation only, using full-term coverage of the available journey catalog. */
export function relatedChatJourneys(actions:DeskAction[],question:string):DeskAction[]{
 const query=normalize(question);
 const match=query.match(/^onde (?:eu )?(?:posso |devo |consigo )?(.+)$/);
 if(!match||/\b(?:nao|exceto|sem|nunca)\b/.test(match[1]))return [];
 return rankActions(actions.filter(a=>a.journey),match[1]).slice(0,3);
}
export function suggestedActions(actions:DeskAction[],query:string):DeskAction[]{
 const partial=rankActions(actions,query,true);
 return partial.slice(0,3);
}
const SECTIONS=[
 "Coordenação e relatórios","Cadastro, equipes e território","Atenção no território","Recepção, triagem e consultas","Farmácia e vacinação","Exames, regulação e transporte","Vigilância em Saúde","Gestão municipal","Minhas outras atividades"
];
function section(id:Destination):string{
 if(id==="report:health"||id==="acs:catalog"||id==="acs:reviews"||id==="visa:management"||id==="epi:indicators"||id==="epi:catalog"||(String(id)==="health:setup"||id.startsWith("health:prepar")))return SECTIONS[0];
 if(id.startsWith("health:")||id.startsWith("registry:"))return SECTIONS[1];
 if(id.startsWith("acs:"))return SECTIONS[2];
 if(id.startsWith("ubs:pharmacy")||id.startsWith("ubs:vaccination"))return SECTIONS[4];
 if(id.startsWith("ubs:exam")||id.startsWith("ubs:regulation")||id.startsWith("ubs:transport"))return SECTIONS[5];
 if(id.startsWith("ubs:"))return SECTIONS[3];
 if(id.startsWith("ace:")||id.startsWith("epi:")||id.startsWith("visa:"))return SECTIONS[6];
 if(id.startsWith("admin:")||id==="gov")return SECTIONS[7];
 return SECTIONS[8];
}
export function groupJourneys(actions:DeskAction[]){
 const grouped=new Map<string,DeskAction[]>();
 for(const action of actions.filter(a=>a.journey)){const key=section(action.id);grouped.set(key,[...(grouped.get(key)??[]),action]);}
 return SECTIONS.filter(key=>grouped.has(key)).map(label=>({label,actions:grouped.get(label)!}));
}
type Preferences={favorites:Destination[];recent:Destination[]};
// Session-memory only: no patient, case, name, query or assignment identifiers in browser storage.
// The actor key is supplied by UnitDesk, and only currently effective actions appear.
const preferenceMemo=new Map<string,Preferences>();
const blank=():Preferences=>({favorites:[],recent:[]});
export const pinnable=(id:Destination)=>!id.startsWith("g03:");
export function preferencesFor(actor:string|undefined,actions:DeskAction[]):Preferences{
 if(!actor)return blank();
 const saved=preferenceMemo.get(actor)??blank(),allowed=new Set(actions.filter(a=>a.journey&&pinnable(a.id)).map(a=>a.id));
 return {favorites:saved.favorites.filter(id=>allowed.has(id)),recent:saved.recent.filter(id=>allowed.has(id))};
}
export function rememberAction(actor:string|undefined,actions:DeskAction[],id:Destination,kind:"favorite"|"recent"){
 if(!actor||!actions.some(a=>a.journey&&a.id===id&&pinnable(id)))return;
 const current=preferencesFor(actor,actions);
 if(kind==="favorite")current.favorites=current.favorites.includes(id)?current.favorites.filter(x=>x!==id):[...current.favorites,id];
 else current.recent=[id,...current.recent.filter(x=>x!==id)].slice(0,4);
 preferenceMemo.set(actor,current);
}
