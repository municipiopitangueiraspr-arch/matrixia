import type {DB} from "./service.ts";
type Input=Record<string,unknown>;
export type QueuePage={page:number;page_size:number;total:number;shown:number;pages:number};
const normalize=(s:string)=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
export function pageInput(b:Input,must:(v:unknown,m?:string)=>void,defaultSize=200){
 const page=b.page??1,size=b.page_size??defaultSize,query=b.query??"";
 must(typeof page==="number"&&Number.isInteger(page)&&page>=1&&page<=100000,"Confira a página solicitada.");
 must(typeof size==="number"&&Number.isInteger(size)&&size>=1&&size<=250,"Confira a quantidade por página.");
 must(typeof query==="string"&&query.length<=120&&!/[\u0000-\u001f]/.test(query),"Confira o texto da busca.");
 return {page:Number(page),page_size:Number(size),query:normalize(String(query))};
}
/** SQL expressions and ordering are constants defined at the call site, never client text.
 * base must already contain the full authorization predicate. Filtering/count/page share it. */
export async function queuePage(q:DB,base:string,args:unknown[],b:Input,must:(v:unknown,m?:string)=>void,
  options:{fields:string[];order:string;where?:string;defaultSize?:number}){
 const p=pageInput(b,must,options.defaultSize),i=args.length+1;
 const text=options.fields.length? `translate(lower(concat_ws(' ',${options.fields.join(",")})), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`:"''";
 const filtered=`select * from (${base}) v where ${options.where??"true"} and ($${i}::text='' or position($${i}::text in ${text})>0)`;
 // A single statement produces the page and the exact count from the same visible snapshot.
 // Always order explicitly, including a stable final identifier, before applying offset.
 const result=(await q(`with visible as materialized (${filtered}), total_rows as (select count(*)::int total from visible),
 bounds as (select total,least($${i+2}::int,greatest(1,ceil(total::numeric/$${i+1}::int)::int)) page from total_rows),
 page_rows as (select * from visible order by ${options.order} limit $${i+1}::int offset (select (page-1)*$${i+1}::int from bounds))
 select total,page,coalesce((select jsonb_agg(to_jsonb(page_rows) order by ${options.order}) from page_rows),'[]'::jsonb) rows from bounds`,
  [...args,p.query,p.page_size,p.page]))[0];
 const total=Number(result.total),rows=result.rows as any[];
 const meta:QueuePage={page:Number(result.page),page_size:p.page_size,total,shown:rows.length,pages:Math.max(1,Math.ceil(total/p.page_size))};
 return {rows,meta};
}
