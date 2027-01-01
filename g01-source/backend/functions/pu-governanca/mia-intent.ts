// The model only selects presentation. It receives no credentials, IDs or records
// and cannot name an operation, provide SQL, change access or execute a mutation.
export type MiaIntent={kind:"overview"|"select"|"clarify"|"unsupported";roles:string[]};
export type InferMia=(question:string,roles:string[])=>Promise<MiaIntent>;
export function validateMiaIntent(raw:unknown,roles:string[]):MiaIntent{
 if(!raw||typeof raw!=="object")throw Error("Interpretação indisponível");
 const v=raw as Partial<MiaIntent>;
 if(!["overview","select","clarify","unsupported"].includes(String(v.kind))||!Array.isArray(v.roles)||v.roles.length>roles.length||!v.roles.every(r=>typeof r==="string"&&roles.includes(r)))throw Error("Interpretação indisponível");
 if(v.kind==="select"&&!v.roles.length)throw Error("Interpretação indisponível");
 return {kind:v.kind!,roles:[...new Set(v.roles)]};
}
const roleNames:Record<string,string>={governance:"governança, contas, usuários, estrutura municipal",acs:"retornos e visitas ACS",acs_care:"busca ativa e acompanhamentos ACS",ace:"endemias e coletas ACE",reception:"recepção, solicitações e chegadas",triage:"triagem",consultation:"consultas médicas",nursing:"enfermagem",vaccination:"vacinação",dental:"saúde bucal",psychology:"psicologia",physiotherapy:"fisioterapia",nutrition:"nutrição",pharmacy_manage:"estoque de medicamentos",pharmacy_dispense:"farmácia, dispensação e receitas pendentes",exam_collection:"coleta de exames",exam_result:"resultados de exames",regulation_review:"avaliação da regulação",regulation_ops:"agendamentos da regulação",transport_manage:"organização das viagens e transporte",transport_driver:"minhas viagens de transporte",epi_investigate:"investigação epidemiológica",sanitary_inspect:"vigilância sanitária"};
export function buildMiaModelRequest(question:string,roles:string[]){
  const allowed=[...new Set(roles)];
  const schema={type:"object",properties:{kind:{type:"string",enum:["overview","select","clarify","unsupported"]},roles:{type:"array",items:{type:"string",enum:allowed.length?allowed:["none"]}}},required:["kind","roles"],additionalProperties:false};
  const system="Você é MIA, assistente de trabalho municipal. Classifique o pedido em português brasileiro. overview: resumo geral do trabalho. select: consultar resumo de um dos papéis disponíveis. clarify: não ficou claro. unsupported: solicitações de dados individuais, detalhes, períodos históricos, alteração ou ação ainda não oferecida pelo contrato. Para overview/clarify/unsupported, roles deve ser vazio. Use somente roles disponíveis. Nunca execute ações ou afirme fatos. Papéis disponíveis (identificador: significado): "+allowed.map(r=>r+": "+(roleNames[r]??r)).join("; ")+". Se a pergunta mencionar uma área específica, use select e escolha os papéis correspondentes; overview apenas para pergunta geral.";
  return {model:"qwen3.5:4b",messages:[{role:"system",content:system},{role:"user",content:question}],temperature:0,max_tokens:128,chat_template_kwargs:{enable_thinking:false},response_format:{type:"json_schema",json_schema:{name:"mia_intent",strict:true,schema}}};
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
