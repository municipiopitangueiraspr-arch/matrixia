import type {DB} from "./service.ts";
export const HEALTH="saude_vigilancia_sanitaria";
type Context={state:string;admin:boolean;functional_ready?:boolean};
type Input=Record<string,unknown>;
type Args={q:DB;id:string;op:string;b:Input;ctx:Context;audit:(q:DB,id:string,op:string,data:Input)=>Promise<void>;PublicError:new(s:string)=>Error};
export const HEALTH_FOUNDATION_OPS=new Set(["health_setup","health_foundation","health_unit_configure","health_team_create","health_team_edit","health_room_create","health_room_edit","health_microarea_create","health_microarea_team"]);
const uid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
export async function canManageHealth(q:DB,id:string,ctx:Context){
 if(ctx.state!=="ready")return false;
 if(ctx.admin)return true;
 if(!ctx.functional_ready)return false;
 // Only an active whole-secretariat appointment with a current verified functional origin.
 return !!(await q(`select 1 from pu_entry.placement p
 join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject and h.closed_at is null
 join public.municipal_secretariats s on s.code=p.sec and s.active
 where p.subject=$1 and p.sec=$2 and p.role='secretario' and p.unit_id is null
 and exists(select 1 from pu_entry.account_origin o join pu_entry.placement origin on origin.id=o.placement_id and origin.subject=o.subject
 join public.municipal_secretariats os on os.code=origin.sec and os.active
 join pu_entry.placement_history oh on oh.id=origin.id and oh.subject=o.subject and oh.closed_at is null
 where o.subject=p.subject and o.valid_until is null and (origin.unit_id is null or exists(
 select 1 from public.municipal_service_units ou join public.municipal_departments od on od.secretariat_code=ou.secretariat_code and od.code=ou.department_code
 where ou.id=origin.unit_id and ou.secretariat_code=origin.sec and ou.active and od.active))) limit 1`,[id,HEALTH]))[0];
}
export async function healthFoundation({q,id,op,b,ctx,audit,PublicError}:Args){
 function must(x:unknown,message="Operação indisponível para este contexto."):asserts x{if(!x)throw new PublicError(message);}
 must(await canManageHealth(q,id,ctx),"Somente o administrador geral ou o secretário de Saúde pode organizar esta estrutura.");
 const one=async(s:string,a:unknown[]=[])=> (await q(s,a))[0];
 const read=op==="health_foundation"||op==="health_setup";
 // Match M02/S02 lock order: map state before institutional row when both are used.
 if(op==="health_microarea_create")must(await one("select 1 from pu_entry.map_state where singleton for update"),"Base territorial indisponível.");
 // Serialize the setup's changes on the institutional record (no role or grant mutation).
 must(await one("select 1 from public.municipal_secretariats where code=$1 and active for "+(read?"share":"update"),[HEALTH]),"A Secretaria de Saúde está indisponível.");
 function name(v:unknown,max=120){must(typeof v==="string"&&v.trim().length>=2&&v.trim().length<=max,"Informe um nome válido.");return v.trim();}
 function code(v:unknown,n:number,label:string){if(v===null||v==="")return null;must(typeof v==="string"&&new RegExp("^[0-9]{"+n+"}$").test(v),label+" deve conter "+n+" dígitos.");return v;}
 function expectedCode(v:unknown,n:number,label:string){return code(v,n,label);}
 async function unit(v:unknown,configured=true){must(uid(v),"Selecione uma unidade.");const u=await one(`select u.id,u.display_name,h.unit_id configured,h.cnes_code
 from public.municipal_service_units u left join public.health_units h on h.unit_id=u.id
 where u.id=$1 and u.secretariat_code=$2 and u.active and (u.department_code is null or exists(select 1 from public.municipal_departments d where d.secretariat_code=u.secretariat_code and d.code=u.department_code and d.active))`,[v,HEALTH]);must(u&&(!configured||u.configured),"Selecione uma unidade ativa da Saúde, já configurada.");return u;}
 async function team(v:unknown){must(uid(v),"Selecione uma equipe.");const t=await one("select id,unit_id,display_name,ine_code from public.health_teams where id=$1",[v]);must(t,"Equipe não encontrada.");await unit(t.unit_id);return t;}
 const activePosting="p.valid_from<=now() and (p.valid_until is null or p.valid_until>now())";
 if(op==="health_setup"){
  // Read-only installation status: factual counts, never account/person identifiers.
  must(await canManageHealth(q,id,ctx));
  const [r]=await q(`with active_units as (
    select u.id from public.municipal_service_units u join public.municipal_departments d
      on d.secretariat_code=u.secretariat_code and d.code=u.department_code and d.active
    where u.secretariat_code=$1 and u.active
  ), configured as (
    select h.unit_id,h.cnes_code from public.health_units h join active_units u on u.id=h.unit_id
  ), map as (
    select current_id from pu_entry.map_state where singleton
  ), shared as (
    select l.label from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id
    join map m on m.current_id=l.version_id where v.sec=$1
  ), current_offers as (
    select o.id from pu_journey_candidate.offers o
    join pu_journey_candidate.catalog c on c.code=o.code
    join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version
    where o.destination=$1 and o.code like 'saude.%' and o.withdrawn_at is null
      and o.starts_at<=now() and o.ends_at>now() and c.state in ('published','updating')
      and not c.blocked and not v.blocked and o.review_generation=c.review_generation
      and exists(select 1 from pu_journey_candidate.offer_resources z join active_units u on u.id=z.resource_id where z.offer_id=o.id)
  )
  select
    (select count(*)::int from public.municipal_departments where secretariat_code=$1 and active) departments,
    (select count(*)::int from active_units) units,
    (select count(*)::int from configured) configured_units,
    (select count(*)::int from configured where cnes_code is not null) units_with_cnes,
    (select count(*)::int from public.health_teams t join configured u on u.unit_id=t.unit_id) teams,
    (select count(*)::int from public.health_teams t join configured u on u.unit_id=t.unit_id where t.ine_code is not null) teams_with_ine,
    (select count(*)::int from public.health_rooms r join configured u on u.unit_id=r.unit_id) rooms,
    (select count(*)::int from public.health_rooms r join configured u on u.unit_id=r.unit_id where r.kind='triage') triage_rooms,
    (select count(*)::int from public.health_rooms r join configured u on u.unit_id=r.unit_id where r.kind='consultation') consultation_rooms,
    (select count(*)::int from public.health_rooms r join configured u on u.unit_id=r.unit_id where r.kind='vaccination') vaccination_rooms,
    exists(select 1 from map where current_id is not null) map_published,
    exists(select 1 from shared where label='Lotes_Urbanos') lots_shared,
    exists(select 1 from shared where label='Edificacoes') buildings_shared,
    case when $2::boolean or exists(select 1 from shared where label='Lotes_Urbanos') then (select count(distinct s.lot_id)::int from public.territory_lot_sources s join map m on s.map_version_id=m.current_id) else null end lots,
    case when $2::boolean or exists(select 1 from shared where label='Edificacoes') then (select count(distinct s.building_id)::int from public.territory_building_sources s join map m on s.map_version_id=m.current_id) else null end buildings,
    (select count(distinct x.microarea_id)::int from public.health_team_microareas x join configured u on u.unit_id=x.unit_id where x.valid_from<=now() and (x.valid_until is null or x.valid_until>now())) microareas,
    case when exists(select 1 from shared where label='Lotes_Urbanos') then (select count(distinct s.lot_id)::int from public.territory_lot_microareas s join public.territory_lot_sources ls on ls.lot_id=s.lot_id join map m on m.current_id=ls.map_version_id join public.health_team_microareas l on l.microarea_id=s.microarea_id and l.valid_until is null where s.valid_until is null) else null end assigned_lots,
    (select count(*)::int from public.health_services s where s.active and s.secretariat_code=$1) services,
    (select count(*)::int from public.health_services s where s.active and s.secretariat_code=$1 and s.care_flow='consultation') consultation_services,
    (select count(*)::int from public.health_services s where s.active and s.secretariat_code=$1 and s.care_flow='vaccination') vaccination_services,
    (select count(*)::int from public.health_procedure_catalog) procedures,
    (select count(*)::int from public.health_exam_catalog) exams,
    (select count(*)::int from public.health_immunobiologicals) immunobiologicals,
    (select count(*)::int from public.health_epi_catalog where active) conditions,
    (select count(*)::int from public.pharmacy_products) pharmacy_products,
    (select count(*)::int from public.pharmacy_locations l join configured u on u.unit_id=l.unit_id) pharmacies,
    (select count(distinct p.professional_id)::int from public.health_professional_postings p join configured u on u.unit_id=p.unit_id where p.valid_from<=now() and (p.valid_until is null or p.valid_until>now())) professionals,
    (select count(*)::int from current_offers) journey_offers,
    (select count(*)::int from pu_journey_candidate.assignments a join current_offers o on o.id=a.offer_id join active_units u on u.id=a.resource_id where a.revoked_at is null and a.starts_at<=now() and a.ends_at>now()) assignment_records
  `,[HEALTH,ctx.admin]);
  return {admin:ctx.admin,counts:r,scope:"institutional_setup",notice:"Contagens de configuração não confirmam habilitação clínica nem substituem homologação."};
 }

 if(read){
  const units=await q(`select u.id,u.display_name,u.acronym,u.department_code,d.display_name department,
     h.unit_id is not null configured,h.cnes_code
   from public.municipal_service_units u left join public.municipal_departments d on d.secretariat_code=u.secretariat_code and d.code=u.department_code
   left join public.health_units h on h.unit_id=u.id
   where u.secretariat_code=$1 and u.active and (u.department_code is null or d.active) order by u.display_name,u.id`,[HEALTH]);
  const ids=units.filter(u=>u.configured).map(u=>u.id);
  const teams=await q(`select t.id,t.unit_id,t.display_name,t.ine_code,
   (select count(*)::int from public.health_professional_postings p where p.team_id=t.id and ${activePosting}) professional_count
   from public.health_teams t where t.unit_id in(select jsonb_array_elements_text($1::text::jsonb)::uuid) order by t.display_name,t.id`,[JSON.stringify(ids)]);
  const rooms=await q(`select id,unit_id,display_name,kind from public.health_rooms where unit_id in(select jsonb_array_elements_text($1::text::jsonb)::uuid) order by display_name,id`,[JSON.stringify(ids)]);
  const map=await one(`select s.current_id,exists(select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id
    where l.version_id=s.current_id and l.label='Lotes_Urbanos' and v.sec=$1) shared from pu_entry.map_state s where singleton`,[HEALTH]);
  const mapVisible=!!map?.current_id&&(ctx.admin||map.shared);
  const microareas=await q(`select m.id,m.display_name,l.id link_id,l.team_id,l.unit_id,t.display_name team_name,u.display_name unit_name,
   case when $1::boolean then (select count(distinct lm.lot_id)::int from public.territory_lot_microareas lm join public.territory_lot_sources s on s.lot_id=lm.lot_id and s.map_version_id=$2 where lm.microarea_id=m.id and lm.valid_until is null) else null end lot_count
   from public.territory_microareas m
   left join public.health_team_microareas l on l.microarea_id=m.id and l.valid_until is null
   left join public.health_teams t on t.id=l.team_id left join public.municipal_service_units u on u.id=l.unit_id
   order by m.display_name,m.id`,[mapVisible,map?.current_id??null]);
  const history=await q(`select l.id,m.display_name microarea,t.display_name team,u.display_name unit,l.valid_from,l.valid_until,l.close_reason
   from public.health_team_microareas l join public.territory_microareas m on m.id=l.microarea_id join public.health_teams t on t.id=l.team_id
   join public.municipal_service_units u on u.id=l.unit_id where u.secretariat_code=$1 and l.valid_until is not null
   order by l.valid_until desc limit 100`,[HEALTH]);
  return {units,teams,rooms,microareas,map_visible:mapVisible,territory_history:history,admin:ctx.admin};
 }
 if(op==="health_unit_configure"){
  const u=await unit(b.unit,false),cnes=code(b.cnes,7,"CNES");
  must(typeof b.expected_configured==="boolean","Atualize a consulta da unidade.");
  if(u.configured&&u.cnes_code===cnes)return {ok:true,existing:true};
  must(Boolean(u.configured)===b.expected_configured&&u.cnes_code===expectedCode(b.expected_cnes,7,"CNES anterior"),"A unidade foi alterada. Atualize e confira.");
  if(cnes)must(!await one("select 1 from public.health_units where cnes_code=$1 and unit_id<>$2",[cnes,u.id]),"Este CNES já está vinculado a outra unidade.");
  if(u.configured)await q("update public.health_units set cnes_code=$2 where unit_id=$1",[u.id,cnes]);
  else await q("insert into public.health_units(unit_id,secretariat_code,cnes_code) values($1,$2,$3)",[u.id,HEALTH,cnes]);
  await audit(q,id,"health.foundation.unit",{unit:u.id,previous_cnes:u.cnes_code,cnes});return {ok:true};
 }
 if(op==="health_team_create"||op==="health_team_edit"){
  const display=name(b.name),ine=code(b.ine,10,"INE");
  const t=op==="health_team_edit"?await team(b.team):null;
  const u=await unit(t?t.unit_id:b.unit);
  const duplicate=await one("select id,ine_code,display_name from public.health_teams where unit_id=$1 and lower(btrim(display_name))=lower($2)",[u.id,display]);
  if(!t&&duplicate){must(duplicate.ine_code===ine,"Já existe uma equipe com esse nome na unidade.");return {ok:true,existing:true,id:duplicate.id};}
  must(!duplicate||duplicate.id===t?.id,"Já existe uma equipe com esse nome na unidade.");
  if(ine)must(!await one("select 1 from public.health_teams where ine_code=$1 and ($2::uuid is null or id<>$2)",[ine,t?.id??null]),"Este INE já pertence a outra equipe.");
  if(t){
   if(t.display_name===display&&t.ine_code===ine)return {ok:true,existing:true,id:t.id};
   must(b.expected_name===t.display_name&&expectedCode(b.expected_ine,10,"INE anterior")===t.ine_code,"A equipe foi alterada. Atualize e confira.");
   await q("update public.health_teams set display_name=$2,ine_code=$3 where id=$1",[t.id,display,ine]);
   await audit(q,id,"health.foundation.team_edit",{team:t.id,before_name:t.display_name,before_ine:t.ine_code,name:display,ine});return {ok:true,id:t.id};
  }
  const row=await one("insert into public.health_teams(unit_id,display_name,ine_code) values($1,$2,$3) returning id",[u.id,display,ine]);
  await audit(q,id,"health.foundation.team_create",{unit:u.id,team:row.id,name:display,ine});return {ok:true,id:row.id};
 }
 if(op==="health_room_create"||op==="health_room_edit"){
  const display=name(b.name);
  let r=null;if(op==="health_room_edit"){must(uid(b.room),"Selecione a sala.");r=await one("select id,unit_id,display_name,kind from public.health_rooms where id=$1",[b.room]);must(r,"Sala não encontrada.");}
  const u=await unit(r?r.unit_id:b.unit);
  const dupe=await one("select id,kind from public.health_rooms where unit_id=$1 and lower(btrim(display_name))=lower($2)",[u.id,display]);
  if(!r&&dupe){must(dupe.kind===b.kind,"Já existe uma sala com esse nome.");return {ok:true,existing:true,id:dupe.id};}
  must(!dupe||dupe.id===r?.id,"Já existe uma sala com esse nome.");
  if(r){if(r.display_name===display)return {ok:true,existing:true,id:r.id};must(r.display_name===b.expected_name,"A sala foi alterada. Atualize e confira.");await q("update public.health_rooms set display_name=$2 where id=$1",[r.id,display]);await audit(q,id,"health.foundation.room_edit",{room:r.id,before_name:r.display_name,name:display});return {ok:true,id:r.id};}
  must(["triage","consultation","vaccination","procedure","other","dental","psychology","physiotherapy","nutrition","nursing"].includes(String(b.kind)),"Selecione a finalidade da sala.");
  const row=await one("insert into public.health_rooms(unit_id,code,display_name,kind) values($1,'SALA-'||gen_random_uuid()::text,$2,$3) returning id",[u.id,display,b.kind]);
  await audit(q,id,"health.foundation.room_create",{unit:u.id,room:row.id,name:display,kind:b.kind});return {ok:true,id:row.id};
 }
 if(op==="health_microarea_create"){
  const display=name(b.name,100);
  // Same map singleton as M02: no competing creation path or duplicate names.
  must(await one("select 1 from pu_entry.map_state where singleton for update"),"Base territorial indisponível.");
  const old=await one("select id from public.territory_microareas where lower(btrim(display_name))=lower($1)",[display]);
  if(old)return {ok:true,id:old.id,existing:true};
  const row=await one("insert into public.territory_microareas(code,display_name) values('MA-'||gen_random_uuid()::text,$1) returning id",[display]);
  await audit(q,id,"health.foundation.microarea_create",{microarea:row.id,name:display});return {ok:true,id:row.id};
 }
 if(op==="health_microarea_team"){
  must(uid(b.microarea),"Selecione uma microárea.");
  must(await one("select 1 from public.territory_microareas where id=$1",[b.microarea]),"Microárea não encontrada.");
  must(b.team===null||uid(b.team),"Selecione uma equipe válida.");
  const t=b.team===null?null:await team(b.team);
  const old=await one("select id,team_id,unit_id from public.health_team_microareas where microarea_id=$1 and valid_until is null for update",[b.microarea]);
  if((old?.team_id??null)===(t?.id??null))return {ok:true,existing:true};
  must((b.expected_link??null)===(old?.id??null),"A atribuição foi alterada. Atualize e confira.");
  must(b.confirmed===true,"Confirme a organização da microárea.");
  const reason=old?name(b.reason,240):null;
  // A team change cannot silently move the working territory of an active professional.
  const postings=await one(`select 1 from public.health_professional_postings p
    where p.microarea_id=$1 and (p.valid_until is null or p.valid_until>now())
    and ($2::uuid is null or p.team_id is distinct from $2::uuid or p.unit_id<>$3::uuid) limit 1`,[b.microarea,t?.id??null,t?.unit_id??null]);
  must(!postings,"Há profissionais com vínculo vigente ou futuro nesta microárea. Revise os vínculos antes de alterar a equipe.");
  if(old)await q("update public.health_team_microareas set valid_until=now(),closed_by=$2,close_reason=$3 where id=$1",[old.id,id,reason]);
  if(t)await q("insert into public.health_team_microareas(microarea_id,team_id,unit_id,created_by) values($1,$2,$3,$4)",[b.microarea,t.id,t.unit_id,id]);
  await audit(q,id,"health.foundation.territory",{microarea:b.microarea,previous_team:old?.team_id??null,team:t?.id??null,reason});return {ok:true};
 }
 throw new PublicError("Operação desconhecida.");
}
