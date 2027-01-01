import {MiaConversation,type MiaChatRequest,type MiaChatStatus,type MiaSearchEditor} from "./MiaConversation";
import { useId, useMemo, useState, useRef, useEffect } from "react";
import { ArrowRight, Building2, Layers, Search, ShieldCheck, Star, UserRound, Users, Home, MessageCircle, LayoutGrid, ChartNoAxesCombined } from "lucide-react";
import {AttentionCard,StatusVisual,type StatusTone,type DeskAttention} from "./StatusVisual";
import { MiaAvatar } from "./MiaAvatar";
import { rankActions, relatedChatJourneys, suggestedActions, groupJourneys, pinnable, preferencesFor, rememberAction, normalize } from "./desk-discovery";

export type Destination = "health:setup"|"report:health"| "profile"|"gov"|"users"|"org"|"map"|"shared-map"|`health:${"units"|"teams"|"rooms"|"territory"}`|`ubs:${"reception"|"triage"|"consultation"|"nursing"|"panel"|"pharmacy_manage"|"pharmacy_dispense"|"vaccination"|"vaccination_manage"|"dental"|"regulation_review"|"regulation_ops"|"exam_collection"|"exam_result"|"transport_manage"|"transport_driver"|"psychology"|"physiotherapy"|"nutrition"}`|`visa:${"management"|"sanitary_registry"|"sanitary_inspect"}`|`epi:${"catalog"|"indicators"|"epi_notify"|"epi_investigate"}`|`ace:${"field"|"agenda"|"entomology"}`|`acs:${"territory"|"agenda"|"registry"|"reviews"|"care"|"search"|"demands"|"catalog"}`|`registry:${"people"|"households"|"families"|"professionals"}`|`g03:${string}`|`admin:${string}`;
type Icon = "profile"|"gov"|"users"|"org"|"map";
export type DeskAction = {id:Destination;label:string;description:string;keywords:string;icon:Icon;journey?:boolean};
const icons={profile:UserRound,gov:ShieldCheck,users:Users,org:Building2,map:Layers};
export const healthFoundationActions:DeskAction[]=[
 {id:"health:units",label:"Configurar unidades de saúde",description:"Vincular CNES às unidades da estrutura municipal",keywords:"saude unidade ubs estabelecimento cnes configurar cadastrar",icon:"org",journey:true},
 {id:"health:teams",label:"Organizar equipes de saúde",description:"Cadastrar equipes e informar o INE",keywords:"saude equipe ine cadastrar organizar esf eap",icon:"users",journey:true},
 {id:"health:rooms",label:"Cadastrar salas de atendimento",description:"Organizar triagem, consultórios e vacinação",keywords:"saude sala consultorio cadastro triagem vacina painel",icon:"org",journey:true},
 {id:"health:territory",label:"Organizar microáreas da Saúde",description:"Definir equipes responsáveis e consultar territórios",keywords:"saude microarea territorio equipe acs mapa atribuir cadastrar",icon:"map",journey:true},
];
export const healthRegistryActions:DeskAction[]=[
 {id:"registry:people",label:"Cadastrar cidadãos",description:"Consultar ou atualizar o cadastro único de pessoa",keywords:"saude cadastro cidadao pessoa cpf cns documento identidade",icon:"profile",journey:true},
 {id:"registry:households",label:"Cadastrar domicílios",description:"Vincular moradia ao lote e à edificação do mapa",keywords:"saude domicilio casa residencia endereco imovel lote cadastro",icon:"org",journey:true},
 {id:"registry:families",label:"Organizar famílias",description:"Cadastrar família, integrantes, responsável e mudança de residência",keywords:"saude familia membro pessoa parentesco responsavel cadastrar transferir",icon:"users",journey:true},
 {id:"registry:professionals",label:"Cadastrar profissionais de saúde",description:"Associar a pessoa e a conta institucional à lotação profissional",keywords:"profissional saude equipe cbo cns conta lotacao acs cadastrar",icon:"users",journey:true},
];
export const acsFieldActions:DeskAction[]=[
 {id:"acs:territory",label:"Meu território e visitas",description:"Consultar sua microárea e registrar visitas",keywords:"acs mapa territorio lote visita domiciliar cadastro reconhecimento",icon:"map",journey:true},
 {id:"acs:agenda",label:"Meus retornos do ACS",description:"Acompanhar, reprogramar e realizar retornos",keywords:"acs agenda retorno reprogramar visita pendencia",icon:"users",journey:true},
];
export const acsRegistryAction:DeskAction={id:"acs:registry",label:"Cadastros da minha microárea",description:"Classificar lotes e cadastrar domicílios, famílias e moradores",keywords:"acs cadastro cadastrar domicilio familia cidadao morador atualizar territorio",icon:"users",journey:true};
export const acsReviewAction:DeskAction={id:"acs:reviews",label:"Revisões cadastrais do ACS",description:"Conferir identidades e vínculos encaminhados pelos agentes",keywords:"saude revisao cadastro identidade duplicidade transferencia acs",icon:"users",journey:true};
export const acsCareActions:DeskAction[]=[
 {id:"acs:care",label:"Acompanhar pessoas",description:"Registrar relatos, barreiras e organizar retornos da microárea",keywords:"acs acompanhamento gestante crianca idoso hipertensao diabetes barreira retorno",icon:"users",journey:true},
 {id:"acs:search",label:"Busca ativa do ACS",description:"Registrar tentativas, reprogramar e concluir atividades",keywords:"acs busca ativa ausente recusa faltas agenda",icon:"profile",journey:true},
 {id:"acs:demands",label:"Minhas solicitações de Saúde",description:"Acompanhar os pedidos encaminhados ao setor responsável",keywords:"acs demanda solicitacao servico consulta exame encaminhar",icon:"org",journey:true}
];
export const healthCatalogAction:DeskAction={id:"acs:catalog",label:"Catálogo de serviços da Saúde",description:"Organizar serviços e departamento de recepção de referência",keywords:"saude catalogo servico recepcao demanda secretaria configurar",icon:"org",journey:true};
export const healthSetupAction:DeskAction={id:"health:setup",label:"Preparar a Secretaria de Saúde",description:"Conferir e organizar a estrutura, mapa, equipes, serviços e atribuições",keywords:"saude configuração preparar implantação configurar unidade mapa equipes serviços",icon:"gov",journey:true};
export const healthReportAction:DeskAction={id:"report:health",label:"Relatórios e indicadores da Saúde",description:"Consultar produção, pendências e estrutura de toda a rede",keywords:"saude relatorio indicadores produtividade estatistica gestão produção pendencias saúde relatório",icon:"gov",journey:true};
export const visaActions:DeskAction[]=[
 {id:"visa:management",label:"Gestão da Vigilância Sanitária",description:"Designações de autoridades e indicadores",keywords:"vigilancia sanitaria autoridade designação indicadores gestão",icon:"gov",journey:true},
 {id:"visa:sanitary_registry",label:"Cadastro de estabelecimentos sanitários",description:"Atividade, CNPJ, localização e risco documentado",keywords:"vigilancia sanitaria estabelecimento cadastro comércio cnpj cnae",icon:"org",journey:true},
 {id:"visa:sanitary_inspect",label:"Inspeções e retornos sanitários",description:"Registrar fiscalização, irregularidades e correções",keywords:"vigilancia sanitaria inspeção fiscalização irregularidade retorno",icon:"map",journey:true}
];
export const epiActions:DeskAction[]=[
 {id:"epi:catalog",label:"Vigilância: catálogo de agravos",description:"Referências documentais, periodicidade e unidade responsável",keywords:"vigilancia epidemiologia agravo cadastro catalogo notificação",icon:"org",journey:true},
 {id:"epi:indicators",label:"Indicadores epidemiológicos",description:"Acompanhar notificações, classificação e pendências do município",keywords:"vigilancia epidemiologia indicadores casos notificações relatorio",icon:"gov",journey:true},
 {id:"epi:epi_notify",label:"Notificar agravo à Vigilância",description:"Vincular cidadão, atendimento e informação inicial",keywords:"vigilancia epidemiologia notificar agravo suspeita sinan",icon:"profile",journey:true},
 {id:"epi:epi_investigate",label:"Investigação epidemiológica",description:"Receber, investigar, revisar e acompanhar casos",keywords:"vigilancia epidemiologia investigação casos classificação retorno encerramento",icon:"users",journey:true}
];
export const aceActions:DeskAction[]=[
 {id:"ace:field",label:"ACE: meu território de endemias",description:"Mapa, inspeções, retornos e monitoramento por ovitrampas",keywords:"ace endemias vigilancia dengue lote mapa inspeção ovitrampa",icon:"map",journey:true},
 {id:"ace:entomology",label:"Vigilância: análise entomológica",description:"Conferir amostras recebidas, contagens e retificações",keywords:"vigilancia entomologia laboratorio amostra ovitrampa ovos",icon:"profile",journey:true}
];
export const ubsActions:DeskAction[]=[
 {id:"ubs:reception",label:"Recepção e agenda da UBS",description:"Receber solicitações, agendar e registrar chegadas",keywords:"ubs recepcao demanda agenda agendar consulta entrada paciente",icon:"users",journey:true},
 {id:"ubs:triage",label:"Triagem de enfermagem",description:"Chamar pacientes e registrar a avaliação da triagem",keywords:"ubs triagem enfermagem chamar sintomas sinais vitais",icon:"profile",journey:true},
 {id:"ubs:nursing",label:"Atendimento de enfermagem",description:"Fila própria e registro do Processo de Enfermagem",keywords:"enfermagem enfermeiro enfermeira consulta cuidado evolução",icon:"profile",journey:true},
 {id:"ubs:consultation",label:"Chamadas e consultas",description:"Conduzir a fila do consultório e registrar o início e fim do atendimento",keywords:"ubs medico consulta consultorio chamar atendimento",icon:"users",journey:true},
 {id:"ubs:panel",label:"Painel de chamadas da UBS",description:"Exibir nomes e destinos na televisão da sala de espera",keywords:"ubs painel tv chamada nome sala espera televisao",icon:"map",journey:true},
 {id:"ubs:pharmacy_manage",label:"Medicamentos e estoque",description:"Cadastrar farmácia, catálogo e receber lotes de compras existentes",keywords:"farmacia medicamentos estoque lote validade recebimento",icon:"org",journey:true},
 {id:"ubs:pharmacy_dispense",label:"Dispensação na farmácia",description:"Conferir prescrições e registrar entregas por lote",keywords:"farmacia dispensacao receita medicamento entregar",icon:"users",journey:true},
 {id:"ubs:vaccination",label:"Sala de vacinação",description:"Chamar, registrar doses, transcrever caderneta e acompanhar retornos",keywords:"vacinacao vacina imunizacao caderneta dose aplicar retorno",icon:"users",journey:true},
 {id:"ubs:vaccination_manage",label:"Imunobiológicos e estoque",description:"Conferir catálogo e lotes de vacinação da unidade",keywords:"vacina catalogo imunobiologico lote validade estoque",icon:"org",journey:true},
 {id:"ubs:dental",label:"Saúde Bucal",description:"Conduzir atendimento odontológico, ficha, odontograma e retornos",keywords:"odontologia dentista dentes saude bucal odontograma consulta",icon:"profile",journey:true},
 {id:"ubs:regulation_review",label:"Avaliação da regulação",description:"Revisar solicitações e registrar decisões do regulador",keywords:"regulacao autorizar avaliar prioridade encaminhamento",icon:"profile",journey:true},
 {id:"ubs:regulation_ops",label:"Agenda e acompanhamento da regulação",description:"Registrar agendamentos, faltas e execução confirmada",keywords:"regulacao agenda consulta especialista exame encaminhamento",icon:"users",journey:true},
 {id:"ubs:exam_collection",label:"Coleta de exames",description:"Registrar amostras dos exames agendados",keywords:"exame coleta amostra laboratorio",icon:"org",journey:true},
 {id:"ubs:exam_result",label:"Resultados de exames",description:"Registrar e retificar resultados documentados",keywords:"exame resultado laudo laboratorio",icon:"profile",journey:true},
 {id:"ubs:transport_manage",label:"Organização de viagens",description:"Solicitações, veículos, motoristas e reservas de transporte sanitário",keywords:"transporte sanitario viagem veiculo motorista agendar paciente retorno",icon:"org",journey:true},
 {id:"ubs:psychology",label:"Psicologia",description:"Escuta, evolução, plano de cuidado e retornos",keywords:"psicologia psicologo saude mental atendimento",icon:"profile",journey:true},
 {id:"ubs:physiotherapy",label:"Fisioterapia",description:"Atendimento, avaliação funcional, evolução e retornos",keywords:"fisioterapia reabilitacao fisioterapeuta sessao",icon:"profile",journey:true},
 {id:"ubs:nutrition",label:"Nutrição",description:"Avaliação nutricional, medidas, plano e acompanhamento",keywords:"nutricao nutricionista alimentacao atendimento",icon:"profile",journey:true},
 {id:"ubs:transport_driver",label:"Minhas viagens",description:"Manifesto, embarques, saídas, chegadas e desembarques",keywords:"motorista transporte viagem embarque retorno passageiro",icon:"users",journey:true}
];
export function deskActions(admin:boolean,sharedMap:boolean):DeskAction[]{
 const own:DeskAction={id:"profile",label:"Meu Perfil",description:"Consultar ou atualizar sua identidade digital",keywords:"nome foto telefone cargo lotacao dados pessoais",icon:"profile"};
 const actions:DeskAction[]=[own];
 if(admin)actions.push(
 {id:"gov",label:"Governança",description:"Administrar a estrutura e os acessos",keywords:"administracao permissoes perfis papéis",icon:"gov"},
 {id:"users",label:"Gerenciar usuários",description:"Cadastrar contas, atribuir papéis e lotações",keywords:"criar cadastrar cadastro usuario usuarios servidor conta senha provisoria cargo departamento",icon:"users"},
 {id:"org",label:"Estrutura municipal",description:"Cadastrar secretarias, departamentos e unidades",keywords:"criar cadastrar cadastro secretaria secretarias departamento unidade estrutura municipal",icon:"org"},
 {id:"map",label:"Mapa compartilhado",description:"Importar e compartilhar camadas do mapa",keywords:"mapa dxf lote cartografia importar compartilhar",icon:"map"});
 else if(sharedMap)actions.push({id:"shared-map",label:"Mapa compartilhado",description:"Consultar as camadas liberadas à sua conta",keywords:"mapa territorio cartografia lotes",icon:"map"});
 return actions;
}
export function greetingAt(now=new Date()):string{
 const hour=Number(new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",hourCycle:"h23"}).format(now));
 return hour>=5&&hour<12?"Bom dia":hour>=12&&hour<18?"Boa tarde":"Boa noite";
}
export function searchActions(actions:DeskAction[],query:string):DeskAction[]{return rankActions(actions,query);}
export function Desk({name,actions,open,warning,emptyMessage,actor,attention,chat,chatStatus,searchEditor,warningTone="attention"}:{chat?:MiaChatRequest;chatStatus?:MiaChatStatus;searchEditor?:MiaSearchEditor;warningTone?:StatusTone;attention?:DeskAttention[];actor?:string;emptyMessage?:string;name:string;actions:DeskAction[];open:(id:Destination)=>void;warning?:string}){
 const [query,set]=useState(""),[index,highlight]=useState(0),[show,visible]=useState(false),[explicit,setExplicit]=useState<Destination|null>(null);
 const [surface,setSurface]=useState<"home"|"mia"|"journeys">("home");
 const pendingSearchFocus=useRef(false);
 const listId=useId(),searchId=useId();
 const journeyInput=useRef<HTMLInputElement|null>(null);
 const [,refreshPreferences]=useState(0);
 useEffect(()=>{if(surface!=="mia"&&pendingSearchFocus.current){pendingSearchFocus.current=false;journeyInput.current?.focus();}},[surface]);
 const items=useMemo(()=>searchActions(actions,query),[actions,query]);
 const active=items.length?Math.min(index,items.length-1):0;
 const exact=items.filter(a=>normalize(a.label)===normalize(query));
 const chosen=explicit!==null?items.find(a=>a.id===explicit):items.length===1?items[0]:exact.length===1?exact[0]:undefined;
 const expanded=show&&query.trim().length>0;
 const preferences=preferencesFor(actor,actions);
 const openEffective=(id:Destination)=>{if(!actions.some(a=>a.id===id))return;rememberAction(actor,actions,id,"recent");refreshPreferences(n=>n+1);open(id)};
 const select=(action:DeskAction)=>{visible(false);set("");highlight(0);setExplicit(null);openEffective(action.id)};
 const suggestions=useMemo(()=>items.length?[]:suggestedActions(actions,query),[actions,query,items.length]);
 const first=name.trim().split(/\s+/)[0]||"servidor";
 const groups=groupJourneys(actions);
 // Presentation order only: preserve every authorized action and its factual status.
 const attentionOrder=(item:DeskAttention)=>item.tone==="error"?0:(!item.tone||item.tone==="attention")?1:item.tone==="info"?2:3;
 const orderedAttention=[...(attention??[])].sort((a,b)=>attentionOrder(a)-attentionOrder(b));
 const shortcuts=(ids:Destination[])=>ids.map(id=>actions.find(a=>a.id===id)).filter((a):a is DeskAction=>!!a);
 const favoriteCards=shortcuts(preferences.favorites),recentCards=shortcuts(preferences.recent.filter(id=>!preferences.favorites.includes(id)));
 const canChat=!!(actor&&chat&&chatStatus);
 const goSearch=()=>{pendingSearchFocus.current=true;setSurface("home");set("");highlight(0);setExplicit(null);visible(true);};
 const navigation=<nav className="desk-work-nav" aria-label="Espaço de trabalho">
  <button type="button" aria-current={surface==="home"?"page":undefined} onClick={()=>setSurface("home")}><Home size={18}/> Início</button>
  {canChat&&<button type="button" aria-current={surface==="mia"?"page":undefined} onClick={()=>setSurface("mia")}><MessageCircle size={18}/> MIA</button>}
  <button type="button" aria-current={surface==="journeys"?"page":undefined} onClick={()=>setSurface("journeys")}><LayoutGrid size={18}/> Jornadas</button>
  {actions.some(a=>a.id==="report:health")&&<button type="button" onClick={()=>openEffective("report:health")}><ChartNoAxesCombined size={18}/> Indicadores</button>}
 </nav>;
 const card=(a:DeskAction)=>{const Icon=icons[a.icon];const favorite=preferences.favorites.includes(a.id);return <article key={a.id} className="desk-journey-card"><button type="button" className="desk-journey" onClick={()=>openEffective(a.id)}><span className={"desk-action-icon tone-"+a.icon}><Icon size={22}/></span><strong>{a.label}</strong><small>{a.description}</small></button>{actor&&pinnable(a.id)&&<button type="button" className="desk-favorite-toggle" aria-pressed={favorite} aria-label={(favorite?"Remover dos favoritos: ":"Favoritar: ")+a.label} title={favorite?"Remover dos favoritos":"Favoritar"} onClick={()=>{rememberAction(actor,actions,a.id,"favorite");refreshPreferences(n=>n+1)}}><Star size={18} fill={favorite?"currentColor":"none"}/></button>}</article>};
 if(surface==="mia"&&actor&&chat&&chatStatus)return <section className="desk intelligent-desk matrix-workspace matrix-mia-workspace">{navigation}<div className="mia-dedicated-heading"><MiaAvatar caption={false}/><div><h1>Conversar com a MIA</h1><p>Seu assistente de trabalho, conforme as atividades disponíveis para você.</p></div></div><MiaConversation key={actor} dedicated actor={actor} request={chat} status={chatStatus} searchEditor={searchEditor} relatedJourneys={question=>relatedChatJourneys(actions,question)} findJourney={goSearch} onBack={()=>setSurface("home")} journeys={actions} openJourney={id=>{const j=actions.find(a=>a.id===id);if(j)openEffective(j.id)}} openSearch={actions.some(a=>a.id==="acs:search")?()=>openEffective("acs:search"):undefined}/></section>;
 return <section className="desk intelligent-desk matrix-workspace">
  {navigation}
  <div className="desk-hero">
   {surface==="home"&&<div className="desk-mascot"><MiaAvatar caption={false}/></div>}
   <div className="desk-hero-copy"><h1>{surface==="home"?`${greetingAt()}, ${first}!`:"Minhas jornadas"}</h1>
   <p className="desk-question">{surface==="home"?"O que você precisa fazer hoje?":"Encontre a atividade que deseja realizar."}</p>
  <div className="desk-search-area">
   <form className="desk-search" role="search" onSubmit={e=>{e.preventDefault();if(chosen)select(chosen);else {setExplicit(null);highlight(0);visible(true)}}}>
    <Search aria-hidden="true" size={24}/>
    <input ref={journeyInput} id={searchId} aria-label="Qual atividade você deseja realizar?" role="combobox" autoComplete="off" placeholder="Buscar uma atividade" value={query} onFocus={()=>visible(true)} onChange={e=>{set(e.target.value);highlight(0);setExplicit(null);visible(true)}} aria-expanded={expanded} aria-controls={expanded&&items.length?listId:undefined} aria-activedescendant={expanded&&items.length?listId+"-"+active:undefined} onKeyDown={e=>{
      if(e.key==="Escape"){
        setExplicit(null);
        highlight(0);
        visible(false);
        return;
      }
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();visible(true);if(items.length){const next=explicit===null?(e.key==="ArrowDown"?0:items.length-1):(active+(e.key==="ArrowDown"?1:items.length-1))%items.length;setExplicit(items[next].id);highlight(next)} }
    }}/>
    <button type="submit" aria-label={chosen?"Abrir atividade selecionada":"Ver opções de atividade"} title={chosen?"Abrir atividade selecionada":"Ver opções de atividade"} disabled={!items.length}><ArrowRight size={20}/></button>
   </form>
   {expanded&&<div className="desk-results" id={listId} role={items.length?"listbox":undefined} aria-label="Atividades disponíveis">
    {items.length?items.map((a,i)=>{const Icon=icons[a.icon];return <button key={a.id} id={listId+"-"+i} role="option" aria-selected={i===active} className="desk-result" type="button" tabIndex={-1} onMouseEnter={()=>{highlight(i);setExplicit(a.id)}} onClick={()=>select(a)}><span className={"desk-action-icon tone-"+a.icon}><Icon size={20}/></span><span><strong>{a.label}</strong><small>{a.description}</small></span><ArrowRight size={16}/></button>}):<><p role="status">Nenhuma atividade disponível para essa pesquisa. Tente outro termo.</p>{suggestions.length>0&&<div className="desk-suggestions" aria-label="Talvez você queira"><p>Talvez você queira:</p>{suggestions.map(a=><button key={a.id} type="button" onClick={()=>select(a)}>{a.label}<ArrowRight size={16}/></button>)}</div>}</>}
   </div>}
   <p className="desk-search-help">Encontre uma atividade disponível para você. Ex.: {actions.some(a=>a.id==="users")?"Gerenciar usuários":groups[0]?.actions[0]?.label??"Meu Perfil"}.</p>
  </div>
  </div></div>
  {warning&&<p className="desk-warning" role="status"><StatusVisual tone={warningTone}>{warningTone==="error"?"Impedimento":"Atenção"}</StatusVisual><span>{warning}</span></p>}
  {surface==="home"&&<div className="desk-home-columns"><section className="desk-work-attention" aria-labelledby="desk-work-title">
   <h2 id="desk-work-title">Trabalho do dia</h2>
   {orderedAttention.length?orderedAttention.map(item=><AttentionCard key={item.title} attention={item}/>):<p className="desk-empty-work">Nenhuma pendência foi apresentada nesta mesa. Consulte suas jornadas para continuar.</p>}
  </section>{canChat&&<aside className="desk-mia-shortcut"><h2><MessageCircle size={21}/> MIA</h2><p>Converse com sua assistente sobre as atividades e informações disponíveis.</p><button type="button" className="mia-chat-open" onClick={()=>setSurface("mia")}>Conversar com a MIA <ArrowRight size={17}/></button><small>As jornadas continuam disponíveis mesmo quando o motor está offline.</small></aside>}</div>}
  <section className="desk-journeys" aria-labelledby="journeys-title">
   <h2 id="journeys-title">Minhas jornadas</h2>
   {groups.length?<>{actor&&(favoriteCards.length>0||recentCards.length>0)&&<section className="desk-shortcuts" aria-label="Acessos rápidos">{favoriteCards.length>0&&<div><h3>Favoritos</h3><div className="desk-quick-list">{favoriteCards.map(a=><button key={a.id} onClick={()=>openEffective(a.id)}><Star size={16} fill="currentColor"/>{a.label}</button>)}</div></div>}{recentCards.length>0&&<div><h3>Recentes</h3><div className="desk-quick-list">{recentCards.map(a=><button key={a.id} onClick={()=>openEffective(a.id)}>{a.label}</button>)}</div></div>}<small>Acessos rápidos desta sessão, conforme suas atividades disponíveis.</small></section>}{groups.map((group,index)=><details className="desk-journey-group" key={group.label} open={groups.length<=3||index===0}><summary><span>{group.label}</span><small>{group.actions.length} {group.actions.length===1?"atividade":"atividades"}</small></summary><div className="desk-journey-grid">{group.actions.map(card)}</div></details>)}</>:<p>{emptyMessage??"Suas jornadas aparecerão aqui assim que forem disponibilizadas."}</p>}
  </section>
 </section>
}
