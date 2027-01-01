type Count = {kind?: string; examined?: string|number; findings?: string|number};
/** UI guidance only. The server independently validates and authorizes each record. */
export function aceObservationFeedback(outcome:string,focus:string,rows:readonly Count[]):string {
 if(outcome!=="inspected"||focus==="not_assessed")return "";
 if(!rows.length)return "Adicione pelo menos uma categoria de recipiente examinado. Se não houve avaliação, selecione Não avaliado.";
 if(rows.some(r=>!r.kind))return "Escolha o tipo de cada recipiente examinado.";
 if(new Set(rows.map(r=>r.kind)).size!==rows.length)return "Há uma categoria repetida. Reúna as quantidades na mesma categoria.";
 if(rows.some(r=>String(r.examined??"").trim()===""||String(r.findings??"").trim()===""||!Number.isInteger(Number(r.examined))||Number(r.examined)<1||Number(r.examined)>10000||!Number.isInteger(Number(r.findings))||Number(r.findings)<0||Number(r.findings)>Number(r.examined)))return "Confira a quantidade examinada e a quantidade com achados; os achados não podem superar o total.";
 const positive=rows.reduce((sum,r)=>sum+Number(r.findings),0);
 if(focus==="no_finding"&&positive!==0)return "Para Sem achado observado, informe zero achados em todas as categorias.";
 if((focus==="observed"||focus==="suspected")&&positive===0)return "Para um achado observado ou suspeito, informe ao menos um recipiente com achado.";
 return "";
}
