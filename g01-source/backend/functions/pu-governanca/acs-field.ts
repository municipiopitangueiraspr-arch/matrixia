import {dueCounts} from "./field-agenda-summary.ts";
import type {DB} from "./service.ts";
import {HEALTH} from "./health-foundation.ts";
import {stableJson,validCivilDate} from "./registry-rules.ts";
type Input=Record<string,unknown>;
export type Context={state:string;admin:boolean;functional_ready?:boolean;origin?:{id:string|null;placement_id:string|null;sec:string|null};activation_revision?:string};
type Args={q:DB;id:string;op:string;b:Input;ctx:Context;audit:(q:DB,id:string,op:string,data:Input)=>Promise<void>;PublicError:new(s:string)=>Error};
const journey="saude.acs.territorio_visitas",contract=journey+".v1";
const uid=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const writes=new Set(["acs_visit","acs_return_reschedule","acs_return_cancel"]);
export const ACS_OPS=new Set(["acs_context","acs_territory","acs_household","acs_agenda","acs_work_summary","acs_receipt","acs_close_intent",...writes]);
export async function acsScopes(q:DB,id:string,ctx:Context,lock=false,kind:"visits"|"registry"|"care"|"ace"="visits"){
 const journeyCode=kind==="registry"?"saude.acs.cadastros":kind==="care"?"saude.acs.acompanhamentos":kind==="ace"?"saude.ace.territorio_vigilancia":journey;
 if(ctx.state!=="ready"||!ctx.functional_ready||ctx.origin?.sec!==HEALTH||!ctx.origin.id||!ctx.origin.placement_id)return [];
 return q(`select a.id assignment,p.id posting,p.unit_id,p.team_id,p.microarea_id,u.display_name unit_name,t.display_name team_name,m.display_name area_name
 from pu_journey_candidate.assignments a join pu_journey_candidate.offers o on o.id=a.offer_id
 join pu_journey_candidate.catalog c on c.code=o.code join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version
 join pu_journey_candidate.offer_resources r on r.offer_id=o.id and r.resource_id=a.resource_id
 join pu_entry.account_origin ao on ao.id=a.origin_id and ao.subject=a.recipient and ao.valid_until is null
 join pu_entry.placement pl on pl.id=ao.placement_id and pl.subject=a.recipient and pl.sec=o.destination and pl.unit_id=a.resource_id and pl.role in ('operacional','servidor')
 join pu_entry.placement_history ph on ph.id=pl.id and ph.subject=pl.subject and ph.closed_at is null
 join public.municipal_service_units u on u.id=a.resource_id and u.secretariat_code=o.destination and u.department_code=r.department_code and u.active
 join public.municipal_departments d on d.secretariat_code=u.secretariat_code and d.code=u.department_code and d.active
 join public.municipal_secretariats s on s.code=o.destination and s.active
 join pu_entry.health_professional_accounts l on l.subject=a.recipient and l.valid_from<=now() and l.valid_until is null
 join public.health_professional_postings p on p.professional_id=l.person_id and p.unit_id=u.id and p.cbo_code=$8 and p.valid_from<=now() and p.valid_until is null
 join public.health_teams t on t.id=p.team_id and t.unit_id=p.unit_id
 join public.health_team_microareas tm on tm.microarea_id=p.microarea_id and tm.team_id=p.team_id and tm.unit_id=p.unit_id and tm.valid_from<=now() and tm.valid_until is null
 join public.territory_microareas m on m.id=p.microarea_id
 where a.recipient=$1 and a.origin_id=$2 and a.employment_id=$3 and a.activation_revision=$4::bigint and a.origin_destination_snapshot=$5 and o.destination=$5
 and o.code=$6 and o.version=1 and v.contract_key=$7 and c.state in ('published','updating') and not c.blocked and not v.blocked and o.review_generation=c.review_generation
 and a.revoked_at is null and o.withdrawn_at is null and a.starts_at<=now() and now()<a.ends_at and o.starts_at<=now() and now()<o.ends_at
 order by a.id,p.id${lock?" for share of a,o,c,v,ao,pl,ph,u,d,s,l,p,tm":""}`,[id,ctx.origin.id,ctx.origin.placement_id,ctx.activation_revision,HEALTH,journeyCode,journeyCode+".v1",kind==="ace"?"515140":"515105"]);
}
export async function acsField({q,id,op,b,ctx,audit,PublicError}:Args){
 function must(x:unknown,m="Atividade indisponível na sua microárea."):asserts x{if(!x)throw new PublicError(m)}
 const one=async(s:string,a:unknown[]=[]) => (await q(s,a))[0];
 const scopes=await acsScopes(q,id,ctx);
 if(op==="acs_context")return {scopes};
 must(uid(b.assignment)&&uid(b.posting));
 const scope=scopes.find(x=>x.assignment===b.assignment&&x.posting===b.posting);must(scope);
 // Preserve the map and professional scope throughout a transaction. No access via role/CBO alone.
 const state=await one("select current_id from pu_entry.map_state where singleton for share");
 must(state?.current_id,"Aguarde a publicação do mapa.");
 must(await one("select 1 from public.municipal_secretariats where code=$1 and active for share",[HEALTH]));
 const current=await acsScopes(q,id,ctx,true);must(current.some(x=>x.assignment===scope.assignment&&x.posting===scope.posting));
 const shared=await q("select l.label from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id where l.version_id=$1 and v.sec=$2 and l.label in ('Lotes_Urbanos','Edificacoes')",[state.current_id,HEALTH]);
 must(shared.some(x=>x.label==="Lotes_Urbanos")&&shared.some(x=>x.label==="Edificacoes"),"A Saúde precisa das camadas de lotes e edificações compartilhadas.");
 const mv=state.current_id,today=(await one("select ((now() at time zone civil_timezone)::date)::text today from public.municipal_installation")).today;
 const base=[mv,scope.microarea_id];
 const lotSql=`select l.id,l.registry_code,s.source_reference,coalesce(k.use_kind,'unclassified') use_kind
 from public.territory_lot_sources s join public.territory_lots l on l.id=s.lot_id
 join public.territory_lot_microareas a on a.lot_id=l.id and a.valid_from<=now() and a.valid_until is null
 left join lateral(select use_kind from public.territory_lot_classifications where lot_id=l.id and valid_from<=now() and valid_until is null order by valid_from desc limit 1) k on true
 where s.map_version_id=$1 and a.microarea_id=$2`;
 async function lot(v:unknown){must(uid(v));const row=await one(lotSql+" and l.id=$3",[...base,v]);must(row);return row}
 async function house(v:unknown,lotId:unknown){must(uid(v));const row=await one(`select h.id,h.unit_reference,h.address_line,h.address_number,h.no_number,h.neighborhood from public.territory_households h join public.territory_building_sources s on s.building_id=h.building_id and s.map_version_id=$2 where h.id=$1 and h.lot_id=$3`,[v,mv,lotId]);must(row);return row}
 const residentSql=`select p.id,p.full_name,p.preferred_name,f.id family_id,f.display_name,m.relationship_code
 from public.family_residences r join public.families f on f.id=r.family_id and f.closed_at is null
 join public.family_memberships m on m.family_id=f.id and m.valid_until is null and m.valid_from<=now() join public.person_master p on p.id=m.person_id
 where r.household_id=$1 and r.valid_until is null and r.valid_from<=now()`;
 if(op==="acs_territory"){
  const lots=await q(lotSql+" order by l.registry_code",base);
  const lotIds=JSON.stringify(lots.map(x=>x.id));const counts=await q(`select h.lot_id,count(distinct h.id)::int households,count(distinct f.id)::int families,count(distinct m.person_id)::int people from public.territory_households h join public.territory_building_sources bs on bs.building_id=h.building_id and bs.map_version_id=$1
  left join public.family_residences r on r.household_id=h.id and r.valid_until is null and r.valid_from<=now() left join public.families f on f.id=r.family_id and f.closed_at is null left join public.family_memberships m on m.family_id=f.id and m.valid_until is null and m.valid_from<=now()
  where h.lot_id in(select jsonb_array_elements_text($2::text::jsonb)::uuid) group by h.lot_id`,[mv,lotIds]);
  const refs=JSON.stringify(lots.map(x=>x.source_reference));const features=await q("select f as feature from pu_entry.layer l cross join lateral jsonb_array_elements(l.features) f where l.version_id=$1 and l.label='Lotes_Urbanos' and f->>'source' in(select jsonb_array_elements_text($2::text::jsonb))",[mv,refs]);
  return {today,map_version:mv,scope,lots:lots.map(x=>({...x,...counts.find(c=>c.lot_id===x.id)})),features:features.map(x=>x.feature)};
 }
 if(op==="acs_household"){const l=await lot(b.lot);const households=await q(`select h.id,h.unit_reference,h.address_line,h.address_number,h.no_number,h.neighborhood from public.territory_households h join public.territory_building_sources s on s.building_id=h.building_id and s.map_version_id=$1 where h.lot_id=$2 order by h.unit_reference`,[mv,l.id]);return {lot:l,households:await Promise.all(households.map(async h=>({...h,people:await q(residentSql+" order by p.full_name",[h.id])}))),visits:await q("select id,visit_date,modality,outcome,purpose from pu_entry.acs_visits where actor=$1 and microarea_id=$2 and lot_id=$3 order by created_at desc limit 25",[id,scope.microarea_id,l.id])}}
 const scopedReturns=`select r.id,r.due_date::text,r.state,r.revision::text,v.lot_id,v.household_id,v.person_id,v.purpose,l.registry_code from pu_entry.acs_returns r join pu_entry.acs_visits v on v.id=r.visit_id join public.territory_lots l on l.id=v.lot_id join public.territory_lot_sources s on s.lot_id=l.id and s.map_version_id=$3 join public.territory_lot_microareas a on a.lot_id=l.id and a.microarea_id=$2 and a.valid_until is null and a.valid_from<=now() where v.actor=$1 and v.microarea_id=$2 and (v.household_id is null or exists(select 1 from public.territory_households h join public.territory_building_sources bs on bs.building_id=h.building_id and bs.map_version_id=$3 where h.id=v.household_id and h.lot_id=v.lot_id and (v.person_id is null or exists(select 1 from public.family_residences fr join public.families f on f.id=fr.family_id and f.closed_at is null join public.family_memberships fm on fm.family_id=f.id and fm.valid_until is null and fm.valid_from<=now() where fr.household_id=h.id and fr.valid_until is null and fr.valid_from<=now() and fm.person_id=v.person_id))))`;
 if(op==="acs_work_summary"){
  if(!await one("select 1 from ("+lotSql+") lots limit 1",base))return {role:"acs",today,state:"not_configured"};
  const returns=await dueCounts(q,"select id,due_date as due from ("+scopedReturns+" and r.state='PENDENTE') scoped",[id,scope.microarea_id,mv],today);
  return {role:"acs",today,state:"ready",returns};
 }
 if(op==="acs_agenda")return {today,returns:await q(scopedReturns+" and r.state='PENDENTE' order by r.due_date,r.id",[id,scope.microarea_id,mv])};
 must(uid(b.intent),"Gravação não identificada.");
 const old=await one("select operation,request_digest,result from pu_entry.registry_receipts where actor=$1 and intent=$2",[id,b.intent]);
 if(op==="acs_receipt")return old&&writes.has(old.operation)?{operation:old.operation,result:old.result}:{pending:true};
 must(writes.has(op)||op==="acs_close_intent");must(b.confirmed===true,"Confirme as informações antes de gravar.");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(stableJson(b)))),x=>x.toString(16).padStart(2,"0")).join("");
 // Serializar intenções do mesmo ator sem alterar os privilégios.
 await q("select pg_advisory_xact_lock(hashtextextended($1,0))",[id]);
 const saved=await one("select operation,request_digest,result from pu_entry.registry_receipts where actor=$1 and intent=$2",[id,b.intent]);
 if(op==="acs_close_intent"){must(typeof b.operation==="string"&&writes.has(b.operation)); if(saved){must(saved.operation===b.operation);return saved.result}const result={closed:true};await q("insert into pu_entry.registry_receipts(actor,intent,operation,request_digest,result) values($1,$2,$3,'closed',$4::text::jsonb)",[id,b.intent,b.operation,JSON.stringify(result)]);await audit(q,id,"acs.intent_closed",{intent:b.intent,operation:b.operation});return result}
 if(saved){must(saved.operation===op&&saved.request_digest===digest,"Esta intenção já foi usada.");return saved.result}
 function future(v:unknown){must(typeof v==="string"&&validCivilDate(v,"9999-12-31")&&v>=today,"Informe uma data de retorno a partir de hoje.");return v}
 async function pending(v:unknown){must(uid(v));const r=await one(scopedReturns+" and r.id=$4 and r.state='PENDENTE' for update of r",[id,scope.microarea_id,mv,v]);must(r&&String(b.revision)===r.revision,"A agenda mudou. Atualize a consulta.");return r}
 let result:Input;
 if(op==="acs_visit"){
  must(b.map_version===mv,"O mapa foi atualizado. Abra novamente o lote.");
  const l=await lot(b.lot);const h=b.household?await house(b.household,l.id):null;
  must(!b.person||h&&uid(b.person)&&await one(residentSql+" and p.id=$2",[h.id,b.person]),"Pessoa não vinculada ao domicílio atual.");
  must(validCivilDate(b.visit_date,today),"Informe a data em que a visita ocorreu.");
  must(["PRESENCIAL","TELEFONE","COMUNICADO"].includes(String(b.modality))&&["REALIZADA","AUSENTE","RECUSA","OUTRO"].includes(String(b.outcome))&&["RECONHECIMENTO","CADASTRO","ACOMPANHAMENTO","BUSCA_ATIVA","ORIENTACAO","OUTRO"].includes(String(b.purpose)),"Confira o tipo, o motivo e o resultado da visita.");
  const due=b.return_date?future(b.return_date):null;
  const r=b.return_id?await pending(b.return_id):null;
  must(!r||(r.lot_id===l.id&&r.household_id===(h?.id??null)&&r.person_id===(b.person??null)&&b.outcome==="REALIZADA"),"O retorno precisa corresponder à visita realizada.");
  const v=await one("insert into pu_entry.acs_visits(actor,posting_id,assignment_id,map_version,microarea_id,lot_id,household_id,person_id,visit_date,modality,outcome,purpose) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id",[id,scope.posting,scope.assignment,mv,scope.microarea_id,l.id,h?.id??null,b.person??null,b.visit_date,b.modality,b.outcome,b.purpose]);
  if(r)await q("update pu_entry.acs_returns set state='CONCLUIDO',closing_visit=$2,revision=revision+1 where id=$1",[r.id,v.id]);
  await q("insert into public.acs_contacts(id,operation_key,posting_id,lot_id,household_id,occurred_at,modality,outcome,occurrence_precision,occurred_on) select $1,$1,$2,$3,$4,$5::date::timestamp at time zone civil_timezone,$6,$7,'date',$5::date from public.municipal_installation",[v.id,scope.posting,h?null:l.id,h?.id??null,b.visit_date,({PRESENCIAL:"in_person",TELEFONE:"phone",COMUNICADO:"notice"} as Record<string,string>)[String(b.modality)],({REALIZADA:"completed",AUSENTE:"absent",RECUSA:"refused",OUTRO:"other"} as Record<string,string>)[String(b.outcome)]]);
  if(b.person)await q("insert into public.acs_contact_people(contact_id,person_id) values($1,$2)",[v.id,b.person]);
  await q("insert into public.acs_contact_reasons(contact_id,reason_kind) values($1,$2)",[v.id,({CADASTRO:"registration",ACOMPANHAMENTO:"followup",BUSCA_ATIVA:"active_search",ORIENTACAO:"orientation"} as Record<string,string>)[String(b.purpose)]??"other"]);
  if(due){const task=await one("insert into pu_entry.acs_returns(visit_id,due_date) values($1,$2) returning id",[v.id,due]);await q("insert into public.acs_return_tasks(id,contact_id) values($1,$2)",[task.id,v.id]);}
  result={ok:true,id:v.id};
 }else{
  const r=await pending(b.return_id);must(typeof b.reason==="string"&&b.reason.trim().length>=3&&b.reason.length<=200,"Informe o motivo.");
  if(op==="acs_return_reschedule")await q("update pu_entry.acs_returns set due_date=$2,revision=revision+1 where id=$1",[r.id,future(b.return_date)]);
  else await q("update pu_entry.acs_returns set state='CANCELADO',revision=revision+1 where id=$1",[r.id]);
  await audit(q,id,op,{return_id:r.id,previous_date:r.due_date,previous_revision:r.revision,reason:b.reason,return_date:b.return_date??null});
  result={ok:true,id:r.id};
 }
 await q("insert into pu_entry.registry_receipts(actor,intent,operation,request_digest,result) values($1,$2,$3,$4,$5::text::jsonb)",[id,b.intent,op,digest,JSON.stringify(result)]);
 await audit(q,id,op+".confirmed",{id:result.id,assignment:scope.assignment,posting:scope.posting});
 return result;
}
