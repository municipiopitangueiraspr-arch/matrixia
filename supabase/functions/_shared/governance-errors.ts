// Keep SQL messages, schema names, identities and secrets out of responses/logs.
// The operation is an internal fixed label, never supplied by the requester.
type Result = {status:number;body:{error:string;code:string}};
export function governanceRpcFailure(operation:string,error:unknown,conflict:string):Result {
 const e=error&&typeof error==="object"?error as {code?:unknown;message?:unknown}:{};
 const code=typeof e.code==="string"&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:"UNKNOWN";
 const message=typeof e.message==="string"?e.message:"";
 if(code==="42501"&&!/permission denied for (?:schema|function|table|relation|sequence)|schema .*not accessible/i.test(message))
  return {status:403,body:{code:"ACESSO_NEGADO",error:"Não foi possível confirmar sua autorização para esta operação. Revise a lotação e as permissões com o administrador."}};
 if(["23505","55P03","40001","P0002"].includes(code))return {status:409,body:{code:"CONFLITO",error:conflict}};
 if(["22023","23514","22P02","23503"].includes(code))return {status:400,body:{code:"DADOS_INVALIDOS",error:"Os dados ou vínculos não são válidos. Atualize a tela e revise as informações antes de repetir."}};
 // A code is sufficient for technical log correlation. SQL text, raw payload,
 // tokens, IDs and contact details belong neither in logs nor in the UI.
 console.warn("[governanca] RPC indisponível",{operation,code});
 return {status:503,body:{code:"SERVICO_INDISPONIVEL",error:"A operação está temporariamente indisponível. Nenhuma nova tentativa deve ser feita antes de atualizar a situação. Se continuar, avise o responsável técnico."}};
}
