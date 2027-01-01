import type {DB} from "./service.ts";
export type DueCounts={overdue:number;today:number;future:number};
// Only internal, already scope-filtered queries are supplied by ACS/ACE.
// Return aggregation rather than individual lot/household/person or cycle rows.
export async function dueCounts(q:DB,sql:string,args:unknown[],today:string):Promise<DueCounts>{
 const date="$"+(args.length+1)+"::date";
 const [row]=await q(`select count(distinct id) filter(where due::date<${date})::int overdue,
  count(distinct id) filter(where due::date=${date})::int today,
  count(distinct id) filter(where due::date>${date})::int future
  from (${sql}) agenda`,[...args,today]);
 return {overdue:row.overdue,today:row.today,future:row.future};
}
