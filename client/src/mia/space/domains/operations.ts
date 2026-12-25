import {supabase} from "@/lib/supabase";
import type {MiaIntent,MiaDestination,MiaCapabilityInput,MiaParameterKey} from "../contracts";

function intent(id:string,label:string,description:string,domain:string,module:string,keywords:string[],synonyms:string[],examples:string[],requiredCapabilities:string[],destination:MiaDestination,parameters?:MiaParameterKey[],sensitivity:MiaIntent["sensitivity"]="ordinary"):MiaIntent{
 return {id,label,description,domain,module,keywords,synonyms,examples,requiredCapabilities,destination,parameters,availability:"operational",offline:false,confirmation:"navigation",sensitivity,version:1};
}
const procurement=(screen:string):MiaDestination=>({kind:"procurement",screen});
const library=(screen:string):MiaDestination=>({kind:"library",screen});
export const operationsIntents:readonly MiaIntent[]=[
 intent("compras.mesa","Abrir mesa de compras","Encontrar atividades e jornadas de compras, sem criar um pedido automaticamente.","Compras","compras",["compras","licitação"],["mesa de compras","solicitar compra","abrir pedido","novo pedido"],["quero fazer um pedido de compra","abrir compras"],["ops.compras.mesa"],procurement("balcao")),
 intent("compras.atas","Consultar atas de registro de preços","Pesquisar atas, fornecedores, vigência e itens registrados.","Compras","compras",["ata","atas"],["registro de preços","consultar ata","ata de fornecedor"],["Preciso consultar uma ata","consultar atas","ver ata do fornecedor Papelaria Silva"],["ops.compras.atas"],procurement("consulta"),["fornecedor"]),
 intent("compras.saldos","Consultar saldo das atas","Conferir execução, saldo e reservas mediante os registros da central de compras.","Compras","compras",["saldo","saldos"],["saldo de ata","saldo disponível","consumo de ata"],["consultar saldo de uma ata"],["ops.compras.saldos"],procurement("saldos")),
 intent("compras.pedidos","Consultar pedidos","Localizar pedidos existentes pelo número ou fornecedor e consultar seu andamento.","Compras","compras",["pedido","pedidos"],["acompanhar pedido","consultar pedido","consultar pedidos","localizar pedido","conferir pedido"],["consultar pedido 123","acompanhar pedido do fornecedor Silva","Quero consultar os pedidos da Papelaria Central","Quero conferir um pedido"],["ops.compras.pedidos"],procurement("pedidos"),["pedido","fornecedor"]),
 intent("compras.solicitacoes","Minhas solicitações de compras","Ver solicitações da central, rascunhos e devoluções para ajuste.","Compras","compras",["solicitação","solicitações"],["solicitações de compras","pedido devolvido","rascunhos de compras"],["ver minhas solicitações de compras"],["ops.compras.pedidos"],procurement("solicitacoes"),["pedido","fornecedor"]),
 intent("compras.pendencias","Consultar pendências de compras","Abrir a área de pendências e ocorrências dos processos de compras.","Compras","compras",["pendências de compras","ocorrências de compras"],["problemas em pedidos","regularizar pedido"],["ver pendências de compras"],["ops.compras.pendencias"],procurement("pendencias")),
 intent("compras.relatorios","Consultar relatórios de compras","Abrir os relatórios operacionais de compras e atas existentes.","Compras","compras",["relatório de compras","indicadores de compras"],["relatório de atas","produção de compras"],["abrir relatórios de compras"],["ops.compras.mesa"],procurement("relatorios")),
 intent("recebimento.mesa","Receber ou localizar entrega","Abrir a mesa do almoxarifado; o usuário localiza e confirma a conferência no módulo.","Recebimentos","compras",["recebimento","entrega","almoxarifado"],["registrar recebimento","receber mercadoria","conferir pedido","conferir recebimento pedido","conferir recebimento do pedido","entrega do fornecedor"],["receber pedido 123","conferir entrega do fornecedor Silva","Chegou uma mercadoria","Quero conferir o recebimento do pedido 154","Quero conferir um pedido"],["ops.recebimentos"],{kind:"receiving",screen:"mesa"},["pedido","fornecedor"]),
 intent("biblioteca.mesa","Atender na biblioteca","Abrir o balcão de atendimento, com operações autorizadas de circulação.","Biblioteca","biblioteca",["biblioteca","atendimento biblioteca"],["balcão biblioteca","emprestar livro","renovar empréstimo","reservar livro"],["emprestar um livro","atender leitor"],["ops.biblioteca"],library("balcao"),undefined,"restricted"),
 intent("biblioteca.acervo","Consultar acervo da biblioteca","Pesquisar livros e obras do catálogo, dentro do módulo existente.","Biblioteca","biblioteca",["livro","acervo"],["consultar livro","catálogo de livros","livros da biblioteca"],["procurar livro no acervo"],["ops.biblioteca"],library("livros")),
 intent("biblioteca.leitores","Consultar cadastro de leitores","Localizar leitores exclusivamente no balcão autorizado.","Biblioteca","biblioteca",["leitor","leitores"],["cadastro de leitor","consultar leitor"],["pesquisar leitor da biblioteca"],["ops.biblioteca"],library("leitores"),undefined,"restricted"),
 intent("biblioteca.emprestimos","Consultar empréstimos de livros","Ver os registros de circulação e seus estados no módulo autorizado.","Biblioteca","biblioteca",["empréstimo","empréstimos"],["consultar empréstimos","livros emprestados"],["ver empréstimos em atraso"],["ops.biblioteca"],library("emprestimos"),undefined,"restricted"),
 intent("biblioteca.devolucoes","Registrar devolução de livro","Abrir a área de devoluções; selecionar e confirmar a operação no módulo.","Biblioteca","biblioteca",["devolução","devoluções"],["devolver livro","receber livro emprestado"],["registrar devolução de um livro"],["ops.biblioteca"],library("devolucoes"),undefined,"restricted"),
 intent("biblioteca.reservas","Consultar reservas de livros","Abrir as reservas existentes e suas situações.","Biblioteca","biblioteca",["reserva de livro","reservas"],["livros reservados","consultar reservas biblioteca"],["ver reservas da biblioteca"],["ops.biblioteca"],library("reservas"),undefined,"restricted"),
 intent("biblioteca.inventario","Conferir inventário da biblioteca","Abrir a tela operacional de inventário do acervo.","Biblioteca","biblioteca",["inventário de livros","inventário biblioteca"],["conferir acervo","inventariar livros"],["conferir inventário da biblioteca"],["ops.biblioteca"],library("inventario")),
 intent("biblioteca.relatorios","Consultar relatórios da biblioteca","Abrir circulação e indicadores do acervo.","Biblioteca","biblioteca",["relatórios biblioteca","indicadores biblioteca"],["relatório empréstimos","relatório de circulação"],["ver relatório de empréstimos da biblioteca"],["ops.biblioteca"],library("relatorios"),undefined,"restricted"),
 intent("saude.obrigacoes","Consultar obrigações da Saúde","Abrir catálogo, competências e evidências de obrigações institucionais.","Saúde","saude-obrigacoes",["obrigações saúde","prazos saúde"],["competências saúde","obrigações ministeriais saúde"],["acompanhar obrigações da secretaria de saúde"],["ops.saude.obrigacoes"],{kind:"health-obligations"},undefined,"restricted"),
 intent("saude.questionarios","Consultar questionários da Saúde","Abrir o editor e os registros de questionários existentes, conforme acesso.","Saúde","saude-questionarios",["questionários saúde","formulários saúde"],["questionário de saúde","formulários da saúde"],["abrir questionários da saúde"],["ops.saude.questionarios"],{kind:"health-questionnaires"},undefined,"restricted"),
 intent("saude.demandas.recebidas","Consultar demandas recebidas pela Saúde","Abrir a caixa do setor ou triagem administrativa expressamente autorizada.","Saúde","health-demands",["demandas saúde","solicitações recebidas saúde"],["caixa de entrada saúde","triagem administrativa saúde"],["abrir demandas recebidas pelo meu setor de saúde"],["ops.saude.demandas"],{kind:"health",screen:"demandas"},undefined,"restricted"),
];
type Obj=Record<string,unknown>;
const obj=(x:unknown):Obj|null=>x!==null&&typeof x==="object"&&!Array.isArray(x)?x as Obj:null;
function verifiedContext(input:MiaCapabilityInput):Obj|null{
 const c=obj(Array.isArray(input.context)&&input.context.length===1?input.context[0]:input.context);
 if(!input.online||!c||c.status!=="ready"||obj(c.user)?.auth_user_id!==input.userId||!Array.isArray(c.assignments)||!Array.isArray(c.module_ids))return null;
 if(c.assignments.some(a=>!obj(a)||!Array.isArray(obj(a)?.module_ids)))return null;
 return c;
}
function moduleAllowed(c:Obj,id:string){
 return (c.module_ids as unknown[]).includes(id)&&(c.is_administrator===true||(c.assignments as unknown[]).some(a=>(obj(a)?.module_ids as unknown[])?.includes(id)));
}
const page=(data:unknown)=>{const x=obj(data);return !!x&&Array.isArray(x.rows)&&typeof x.total==="number"&&Number.isFinite(x.total)&&x.total>=0};
const ownContext=(data:unknown,c:Obj,flag:"pode_acessar"|"pode_gerir"="pode_acessar")=>{const x=obj(Array.isArray(data)&&data.length===1?data[0]:null);return !!x&&x[flag]===true&&typeof x.municipio_id==="string"&&x.usuario_id===obj(c.user)?.id};
async function probe(name:string,args:Obj,validate:(data:unknown)=>boolean):Promise<boolean>{
 try{const {data,error}=await supabase.rpc(name,args);return !error&&validate(data);}catch{return false}
}
const scaleArgs=(resource:string)=>({p_recurso:resource,p_page:1,p_page_size:1,p_busca:null,p_estado:null,p_only_open:false,p_fornecedor_id:null,p_only_late:false,p_only_balance_insufficient:false});
export async function loadOperationsCapabilities(input:MiaCapabilityInput):Promise<string[]>{
 const c=verifiedContext(input);if(!c)return[];
 const checks:Array<Promise<string|null>>=[];
 const add=(id:string,check:Promise<boolean>)=>checks.push(check.then(ok=>ok?id:null).catch(()=>null));
 if(moduleAllowed(c,"compras")){
  add("ops.compras.mesa",probe("compras_mesa_resumo",{},x=>typeof obj(x)?.drafts==="number"));
  add("ops.compras.atas",probe("compras_onda3_pagina",scaleArgs("atas"),page));
  add("ops.compras.saldos",probe("compras_onda3_pagina",scaleArgs("itens"),page));
  add("ops.compras.pedidos",probe("compras_onda3_pagina",scaleArgs("pedidos"),page));
  add("ops.compras.pendencias",probe("compras_onda3_pagina",scaleArgs("ocorrencias"),page));
  add("ops.recebimentos",probe("compras_recebimento_fila_pagina",{p_page:1,p_page_size:1,p_busca:null,p_filtro:"TODOS"},page));
 }
 if(moduleAllowed(c,"biblioteca"))add("ops.biblioteca",probe("bib_pode_acessar",{},x=>x===true));
 // These existing Health modules expose their own authoritative context
 // rather than a municipal_modules key. Never infer from a generic card.
 add("ops.saude.obrigacoes",probe("saude_obrigacoes_contexto",{},x=>ownContext(x,c,"pode_gerir")));
 add("ops.saude.questionarios",probe("saude_questionarios_contexto",{},x=>ownContext(x,c)));
 if(moduleAllowed(c,"census")||moduleAllowed(c,"medical-visits"))add("ops.saude.demandas",probe("health_demand_inbox_allowed",{},x=>x===true));
 return (await Promise.all(checks)).filter((x):x is string=>x!==null);
}
