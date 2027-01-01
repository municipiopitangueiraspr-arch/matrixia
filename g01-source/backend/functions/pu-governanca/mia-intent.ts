// The model only selects presentation. It receives no credentials, IDs or records
// and cannot name an operation, provide SQL, change access or execute a mutation.
export type MiaIntent={kind:"overview"|"select"|"clarify"|"unsupported"|"acs_missed"|"acs_search"|"acs_demand_list";roles:string[];time_scope?:"current"|"historical"|"other"};
export type InferMia=(question:string,roles:string[])=>Promise<MiaIntent>;
export function validateMiaIntent(raw:unknown,roles:string[]):MiaIntent{
 if(!raw||typeof raw!=="object")throw Error("Interpretação indisponível");
 const v=raw as Partial<MiaIntent>;
 if(!["overview","select","clarify","unsupported","acs_missed","acs_search","acs_demand_list"].includes(String(v.kind))||!Array.isArray(v.roles)||v.roles.length>Object.keys(roleNames).length||!v.roles.every(r=>typeof r==="string"&&(Object.hasOwn(roleNames,r)||roles.includes(r))))throw Error("Interpretação indisponível");
 if(v.kind==="select"&&!v.roles.length)throw Error("Interpretação indisponível");
 if(v.time_scope!==undefined&&!["current","historical","other"].includes(v.time_scope))throw Error("Interpretação indisponível");
 if(v.roles.some(r=>!roles.includes(r)))return {kind:"unsupported",roles:[],...(v.time_scope?{time_scope:v.time_scope}:{})};
 if(v.time_scope==="historical")return {kind:"unsupported",roles:[],time_scope:"historical"};
 if(["acs_missed","acs_search","acs_demand_list"].includes(v.kind!)&&(!roles.includes("acs_care")||v.roles.length!==1||v.roles[0]!=="acs_care"||v.time_scope!=="current"))return {kind:"unsupported",roles:[],time_scope:v.time_scope};

 const unique=[...new Set(v.roles)];
 // An explicitly selected subset is narrower than a general overview.
 // Never expand a model-selected subset into unrelated authorized sections.
 const kind=v.kind==="overview"&&unique.length>0&&unique.length<new Set(roles).size?"select":v.kind!;
 return {kind,roles:kind==="clarify"||kind==="unsupported"?[]:unique,...(v.time_scope?{time_scope:v.time_scope}:{})};
}
const roleNames:Record<string,string>={governance:"governança, contas, usuários, estrutura municipal",health_management:"gestão municipal da Saúde (secretário ou administrador): indicadores de toda a rede e produção do mês, não solicitações pessoais",acs:"retornos e visitas ACS",acs_care:"busca ativa, acompanhamentos e minhas solicitações encaminhadas pelo ACS",ace:"endemias e coletas ACE",reception:"recepção, solicitações e chegadas",triage:"triagem",consultation:"consultas médicas",nursing:"enfermagem",vaccination:"vacinação",dental:"saúde bucal",psychology:"psicologia",physiotherapy:"fisioterapia",nutrition:"nutrição",pharmacy_manage:"estoque de medicamentos",pharmacy_dispense:"farmácia, dispensação e receitas pendentes",exam_collection:"coleta de exames",exam_result:"resultados de exames",regulation_review:"avaliação da regulação",regulation_ops:"agendamentos da regulação",transport_manage:"organização das viagens e transporte",transport_driver:"minhas viagens de transporte",epi_investigate:"investigação epidemiológica",sanitary_inspect:"vigilância sanitária"};
export function buildMiaModelRequest(question:string,roles:string[],previous?:unknown){
  const allowed=[...new Set(roles)];
  const vocabulary=[...new Set([...Object.keys(roleNames),...allowed])];
  const schema={type:"object",properties:{kind:{type:"string",enum:["overview","select","clarify","unsupported","acs_missed","acs_search","acs_demand_list"]},roles:{type:"array",maxItems:vocabulary.length,items:{type:"string",enum:vocabulary}},time_scope:{type:"string",enum:["current","historical","other"]}},required:["kind","roles","time_scope"],additionalProperties:false};
  const system="Você é MIA, assistente municipal. Interprete a intenção do último pedido em português brasileiro, não responda fatos. Primeiro marque time_scope: current = trabalho atual (pendências, agenda, hoje, o que fazer, o que falta, buscas em aberto, totais de contas e indicadores vigentes); historical = período passado específico (ontem, semana passada, mês passado ou intervalo); other = pergunta sem contexto claro ou ação. Depois kind: overview = resumo geral das próprias pendências atuais, mesmo se a pergunta menciona hoje; select = resumo atual ou contagem agregada de um papel disponível (por exemplo, quantidade de contas existentes, estoque pendente, retornos programados); acs_missed = listar buscas ativas em aberto por falta à consulta (sem período passado) quando acs_care disponível, roles [acs_care]; acs_search = listar buscas ativas atuais ou começar a reprogramação de uma busca, com seleção e confirmação obrigatória na interface, roles [acs_care]; acs_demand_list = listar solicitações atuais ou devolvidas do próprio ACS, roles [acs_care]; clarify = ambiguidade; unsupported = histórico, pedidos de executar sem confirmação, outras ações e informações individuais não oferecidas. Nunca confirme ou grave por interpretação. Pedidos de abrir uma reprogramação para revisão são current, não execução. Se time_scope historical, sempre unsupported. Para overview/clarify/unsupported roles vazio. Reconheça a intenção pelo catálogo de funções, mesmo que o papel não esteja disponível. Se o pedido menciona um papel não autorizado, identifique esse papel com select; o servidor decidirá a autorização. Nunca substitua por outra competência. Nunca invente papel ou execute ações. Catálogo de funções (identificador: significado): "+vocabulary.map(r=>r+": "+(roleNames[r]??r)).join("; ")+". Papéis disponíveis nesta conta: "+(allowed.join(", ")||"nenhum")+". Distinga quem é o dono da atividade: 'minhas', 'que eu encaminhei', 'recebi devolvida' são atividades pessoais, não visão gerencial, mesmo se mencionam Saúde. Se o ACS pergunta pelas próprias solicitações, use acs_demand_list/acs_care, não health_management; por quantidades de suas solicitações, select/acs_care. Use health_management apenas para a rede inteira, números municipais, indicadores ou gestão. Uma pergunta como 'MIA, quais são as minhas pendências de hoje?' é overview/current. 'Quem faltou à consulta na semana passada?' é unsupported/historical; 'quem preciso procurar porque faltou à consulta?', 'quem marcou consulta e não apareceu?' e 'quem faltou à consulta?' sem período explícito são acs_missed/current, roles [acs_care]: buscas ativas em aberto, não histórico de ausências; o servidor verifica competência. Se mencionar área específica de uma consulta de resumo, use select. Contagem de contas existentes é select/governance/current, não dado individual. Visão geral da Secretaria de Saúde, indicadores municipais ou produção no mês atual é select/health_management/current; não confundir com as atividades pessoais do servidor.";

  // Only a previously validated intent, with roles still present, may guide
  // interpretation. No patient names, raw historical prompt, or previous data.
  let continuity="";
  if(previous&&typeof previous==="object"){
   const p=previous as Partial<MiaIntent>;
   if(typeof p.kind==="string"&&["overview","select","acs_missed","acs_search","acs_demand_list"].includes(p.kind)&&Array.isArray(p.roles)&&p.roles.every(r=>typeof r==="string"&&allowed.includes(r)))continuity=" Contexto anterior validado: "+p.kind+"; papéis: "+p.roles.join(", ")+". Use apenas para compreender referências do último pedido. Uma mudança de assunto substitui o contexto. Não assuma confirmação nem execução anterior.";
  }
  return {model:"qwen3.5:4b",messages:[{role:"system",content:system+continuity},{role:"user",content:question}],temperature:0,max_tokens:192,chat_template_kwargs:{enable_thinking:false},response_format:{type:"json_schema",json_schema:{name:"mia_intent",strict:true,schema}}};
}
export function qwenMiaIntent(endpoint:string,key:string,fetcher=fetch):InferMia{
 const url=new URL(endpoint);
 if(url.protocol!=="https:"&&!(url.protocol==="http:"&&url.hostname==="127.0.0.1"))throw Error("Provedor inválido");
 if(url.username||url.password||url.search||url.hash)throw Error("Provedor inválido");
 return async(question,roles)=>{
  const allowed=[...new Set(roles)];
  const result=await fetcher(url,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},body:JSON.stringify(buildMiaModelRequest(question,allowed)),signal:AbortSignal.timeout(20000),redirect:"error",cache:"no-store"});
  if(!result.ok)throw Error("Motor indisponível");
  const body=await result.json();
  if(body?.model!=="qwen3.5:4b"||typeof body?.choices?.[0]?.message?.content!=="string")throw Error("Motor indisponível");
  return validateMiaIntent(JSON.parse(body.choices[0].message.content),allowed);
 };
}
