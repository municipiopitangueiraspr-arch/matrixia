import type {DB} from "./service.ts";
import {canManageHealth,HEALTH} from "./health-foundation.ts";
import {normalizedDocument,RELATIONS,HOUSEHOLD_OPTIONS,stableJson,validCivilDate} from "./registry-rules.ts";
type Input=Record<string,unknown>;
type Args={q:DB;id:string;op:string;b:Input;ctx:{state:string;admin:boolean;functional_ready?:boolean};audit:(q:DB,id:string,op:string,data:Input)=>Promise<void>;PublicError:new(s:string)=>Error};
const writes=new Set(["registry_person_create","registry_person_edit","registry_identifier_change","registry_household_create","registry_household_edit","registry_family_create","registry_family_move","registry_member_add","registry_member_transfer","registry_member_remove","registry_responsible_change","registry_professional_register","registry_professional_account","registry_posting_create","registry_posting_close"]);
export const REGISTRY_OPS=new Set([...writes,"registry_context","registry_person_search","registry_person_detail","registry_territory_search","registry_household_search","registry_household_detail","registry_family_search","registry_family_detail","registry_professional_detail","registry_account_search","registry_receipt","registry_close_intent"]);
const uid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const sha=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const mask=(s:string)=>"••••"+s.slice(-4);
const active="valid_until is null";
export async function healthRegistry({q,id,op,b,ctx,audit,PublicError}:Args){
 function must(x:unknown,m="Operação indisponível neste contexto."):asserts x{if(!x)throw new PublicError(m)}
 must(await canManageHealth(q,id,ctx),"Somente o administrador geral ou o secretário de Saúde autorizado pode administrar este cadastro.");
 const one=async(s:string,a:unknown[]=[])=> (await q(s,a))[0],write=writes.has(op)||op==="registry_close_intent";
 must(await one("select 1 from pu_entry.map_state where singleton for share"),"Base territorial indisponível.");
 must(await one("select 1 from public.municipal_secretariats where code=$1 and active for "+(write?"update":"share"),[HEALTH]),"A Secretaria de Saúde está indisponível.");
 const installation=await one("select municipality_name,ibge_code,state_code,(now() at time zone civil_timezone)::date::text today from public.municipal_installation limit 1");
 must(installation?.today,"Confira a configuração municipal.");
 const today=installation.today as string;
 function need(v:unknown,n=120){must(typeof v==="string"&&v.trim().length>=2&&v.trim().length<=n&&!/[\u0000-\u001f]/.test(v),"Informe os campos obrigatórios.");return v.trim()}
 function opt(v:unknown,n=120){if(v==null||v==="")return null;must(typeof v==="string"&&v.trim().length<=n&&!/[\u0000-\u001f]/.test(v),"Confira os dados informados.");return v.trim()||null}
 function digit(v:unknown,n:number,m:string){if(v==null||v==="")return null;const s=opt(v,40)!.replace(/[ .-]/g,"");must(new RegExp("^[0-9]{"+n+"}$").test(s),m);return s}
 function doc(k:"CPF"|"CNS",v:unknown){try{return normalizedDocument(k,v)}catch(e){throw new PublicError((e as Error).message)}}
 function choice(v:unknown,values:readonly string[],nullable=true){if(nullable&&(v==null||v===""))return null;must(typeof v==="string"&&values.includes(v),"Selecione uma opção válida.");return v}
 function reason(){must(b.confirmed===true,"Confirme a alteração.");return need(b.reason,240)}
 function rev(value:unknown,current:unknown){must(typeof value==="string"&&value===String(current),"O cadastro mudou. Atualize e confira antes de salvar.")}
 function pattern(v:unknown,min=3){const s=need(v,120);must(s.length>=min,"Digite pelo menos "+min+" caracteres.");return "%"+s.replace(/[\\%_]/g,"\\$&")+"%"}
 async function person(v:unknown){must(uid(v),"Selecione um cidadão.");const r=await one("select id,full_name,revision::text,birth_date::text from public.person_master where id=$1",[v]);must(r,"Cadastro não encontrado.");return r}
 async function family(v:unknown,open=true){must(uid(v),"Selecione uma família.");const r=await one("select id,display_name,closed_at from public.families where id=$1",[v]);must(r&&(!open||!r.closed_at),"Família indisponível.");return r}
 async function household(v:unknown){must(uid(v),"Selecione um domicílio.");const row=await one("select id,building_id,lot_id,unit_reference,revision::text from public.territory_households where id=$1",[v]);must(row,"Domicílio não encontrado.");return row}
 async function professional(v:unknown){const p=await person(v);must(await one("select 1 from public.health_professionals where person_id=$1",[p.id]),"Selecione um profissional cadastrado.");return p}
 async function map(){const r=await one(`select s.current_id,
 exists(select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id where l.version_id=s.current_id and l.label='Lotes_Urbanos' and v.sec=$1) lot_shared,
 exists(select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id where l.version_id=s.current_id and l.label='Edificacoes' and v.sec=$1) building_shared from pu_entry.map_state s where singleton for share`,[HEALTH]);return r}
 async function territory(){const m=await map();must(m?.current_id&&(ctx.admin||(m.lot_shared&&m.building_shared)),"Publique e compartilhe as camadas de lotes e edificações com a Saúde.");return m.current_id}
 async function currentHouse(v:unknown){const h=await household(v);const mv=await territory();must(h.lot_id&&await one(`select 1 from public.territory_lot_sources l join public.territory_building_sources s on s.map_version_id=l.map_version_id
 where l.lot_id=$1 and s.building_id=$2 and l.map_version_id=$3`,[h.lot_id,h.building_id,mv]),"Este domicílio precisa de conferência no mapa atual.");return h}
 async function healthUnit(v:unknown){must(uid(v),"Selecione a unidade.");const r=await one(`select u.id,u.display_name from public.health_units h join public.municipal_service_units u on u.id=h.unit_id
 where u.id=$1 and u.secretariat_code=$2 and u.active and (u.department_code is null or exists(select 1 from public.municipal_departments d where d.secretariat_code=u.secretariat_code and d.code=u.department_code and d.active))`,[v,HEALTH]);must(r,"Unidade da Saúde indisponível.");return r}
 async function account(v:unknown){must(uid(v),"Selecione uma conta.");const r=await one(`select a.subject,a.name,a.login from pu_entry.account a where a.subject=$1 and a.active and a.pending_reset is null
 and exists(select 1 from pu_entry.account_origin o join pu_entry.placement op on op.id=o.placement_id and op.subject=o.subject
 join pu_entry.placement_history oh on oh.id=op.id and oh.subject=o.subject and oh.closed_at is null
 join public.municipal_secretariats os on os.code=op.sec and os.active
 where o.subject=a.subject and o.valid_until is null and (op.unit_id is null or exists(select 1 from public.municipal_service_units ou join public.municipal_departments od on od.secretariat_code=ou.secretariat_code and od.code=ou.department_code where ou.id=op.unit_id and ou.secretariat_code=op.sec and ou.active and od.active)))
 and exists(select 1 from pu_entry.placement p join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject and h.closed_at is null
 where p.subject=a.subject and p.sec=$2 and p.role in ('servidor','operacional','secretario') and (p.unit_id is null or exists(select 1 from public.municipal_service_units u join public.municipal_departments d on d.secretariat_code=u.secretariat_code and d.code=u.department_code where u.id=p.unit_id and u.secretariat_code=p.sec and u.active and d.active)))`,[v,HEALTH]);must(r,"Conta sem vínculo institucional vigente na Saúde.");return r}
 async function personFields(){
  const birth=opt(b.birth_date,10);must(!birth||validCivilDate(birth,today),"Data de nascimento inválida.");
  const phone=opt(b.phone,40),email=opt(b.email,120);must(!phone||/^[+0-9 ()-]{7,40}$/.test(phone),"Telefone inválido.");must(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"E-mail inválido.");
  return [need(b.full_name,160),opt(b.preferred_name,160),birth,opt(b.mother_name,160),opt(b.father_name,160),choice(b.sex_code,["F","M","I"]),choice(b.race_code,["BRANCA","PRETA","PARDA","AMARELA","INDIGENA","NAO_INFORMADO"]),opt(b.nationality,100),opt(b.birth_municipality,120),phone,email];
 }
 function householdFields(){
  const noNumber=b.no_number===true?true:b.no_number===false?false:null;
  const number=opt(b.address_number,60);must(!(noNumber===true&&number),"Escolha número ou sem número, não ambos.");
  const count=b.declared_residents==null||b.declared_residents===""?null:Number(b.declared_residents);must(count===null||Number.isInteger(count)&&count>=0&&count<=500,"Quantidade de moradores inválida.");
  return [opt(b.address_line,200),number,noNumber,opt(b.address_complement,120),opt(b.neighborhood,120),digit(b.postal_code,8,"CEP deve ter 8 dígitos."),opt(b.reference_point,160),...Object.entries(HOUSEHOLD_OPTIONS).map(([k,opts])=>choice(b[k],opts)),count];
 }
 async function currentMembership(personId:string){return one("select id,family_id,relationship_code from public.family_memberships where person_id=$1 and valid_until is null",[personId])}
 async function familyMembers(familyId:string){return q("select id,person_id,relationship_code from public.family_memberships where family_id=$1 and valid_until is null order by id",[familyId])}
 async function insertMember(f:string,p:string,relation:string){return one("insert into public.family_memberships(family_id,person_id,relationship_code,valid_from) values($1,$2,$3,now()) returning id",[f,p,relation])}
 async function closeMember(m:string,why:string){await q("update public.family_memberships set valid_until=now(),close_reason=$2 where id=$1 and valid_until is null",[m,why])}
 async function closeResidence(f:string,why:string){await q("update public.family_residences set valid_until=now(),close_reason=$2 where family_id=$1 and valid_until is null",[f,why])}
 async function prepareLeave(m:any,why:string){
  if(m.relationship_code==="RESPONSIBLE"){const ms=await familyMembers(m.family_id);must(ms.length===1,"A família de origem possui outros integrantes. Defina o novo responsável antes de transferir ou retirar esta pessoa.");await closeResidence(m.family_id,why);await q("update public.families set closed_at=now(),close_reason=$2 where id=$1",[m.family_id,why]);}
  await closeMember(m.id,why);
 }
 const personsSummary=`p.id,p.full_name,p.preferred_name,p.birth_date::text,p.identity_state,p.revision::text,
 (select coalesce(jsonb_agg(jsonb_build_object('kind',d.kind,'masked','••••'||right(d.normalized_value,4)) order by d.kind),'[]'::jsonb) from public.person_identifiers d where d.person_id=p.id) documents`;
 if(op==="registry_receipt"){must(uid(b.intent),"Solicitação inválida.");return await one("select operation,result from pu_entry.registry_receipts where actor=$1 and intent=$2",[id,b.intent])??null}
 if(op==="registry_close_intent"){
  must(uid(b.intent)&&typeof b.operation==="string"&&writes.has(b.operation)&&b.confirmed===true,"Confirme o encerramento da tentativa.");
  const existing=await one("select operation,result from pu_entry.registry_receipts where actor=$1 and intent=$2",[id,b.intent]);
  if(existing){must(existing.operation===b.operation,"A tentativa pertence a outra operação.");return existing;}
  const result={closed:true};await q("insert into pu_entry.registry_receipts(actor,intent,operation,request_digest,result) values($1,$2,$3,'closed',$4::text::jsonb)",[id,b.intent,b.operation,JSON.stringify(result)]);
  await audit(q,id,"health.registry_intent_closed",{intent:b.intent,operation:b.operation});return {operation:b.operation,result};
 }
 if(op==="registry_context"){
  const m=await map();
  const units=await q(`select u.id,u.display_name,h.cnes_code from public.health_units h join public.municipal_service_units u on u.id=h.unit_id where u.secretariat_code=$1 and u.active and (u.department_code is null or exists(select 1 from public.municipal_departments d where d.secretariat_code=u.secretariat_code and d.code=u.department_code and d.active)) order by u.display_name`,[HEALTH]);
  const ids=JSON.stringify(units.map(x=>x.id));
  const teams=await q("select id,unit_id,display_name,ine_code from public.health_teams where unit_id in(select jsonb_array_elements_text($1::text::jsonb)::uuid) order by display_name",[ids]);
  const areas=await q("select m.id,m.display_name,l.team_id,l.unit_id from public.territory_microareas m join public.health_team_microareas l on l.microarea_id=m.id and l.valid_until is null where l.unit_id in(select jsonb_array_elements_text($1::text::jsonb)::uuid) order by m.display_name",[ids]);
  return {municipality:installation.municipality_name,state:installation.state_code,map_version:m?.current_id??null,territory_ready:!!m?.current_id&&(ctx.admin||m.lot_shared&&m.building_shared),units,teams,microareas:areas};
 }
 if(op==="registry_person_search"){
  if(b.kind==="CPF"||b.kind==="CNS"){
   const v=doc(b.kind,b.query);must(v,"Informe um documento.");
   return q(`select ${personsSummary} from public.person_master p join public.person_identifiers i on i.person_id=p.id where i.kind=$1 and i.normalized_value=$2`,[b.kind,v]);
  }
  return q(`select ${personsSummary} from public.person_master p where p.full_name ilike $1 or p.preferred_name ilike $1 order by p.full_name,p.id limit 25`,[pattern(b.query)]);
 }
 if(op==="registry_person_detail"){
  const p=await person(b.person);
  const row=await one(`select ${personsSummary},p.mother_name,p.father_name,p.sex_code,p.race_code,p.nationality,p.birth_municipality,p.phone,p.email
   from public.person_master p where p.id=$1`,[p.id]);
  const m=await one("select m.id,m.family_id,m.relationship_code,f.display_name from public.family_memberships m join public.families f on f.id=m.family_id where m.person_id=$1 and m.valid_until is null",[p.id]);
  return {...row,membership:m??null,professional:!!await one("select 1 from public.health_professionals where person_id=$1",[p.id])};
 }
 if(op==="registry_territory_search"){
  const mv=await territory(),term=opt(b.query,80);must(term,"Informe o número do elemento ou registro.");must(b.kind==="lot"||b.kind==="building","Selecione a camada.");
  const numeric=/^(?:elemento\s*)?\d+$/i.test(term);const ref=numeric?(b.kind==="lot"?"Lotes_Urbanos:":"Edificacoes:")+(Number(term.replace(/\D/g,""))-1):null;
  return b.kind==="lot"?q(`select l.id,l.registry_code,s.source_reference,c.use_kind from public.territory_lots l join public.territory_lot_sources s on s.lot_id=l.id and s.map_version_id=$1 left join public.territory_lot_classifications c on c.lot_id=l.id and c.valid_until is null where ($2::text is not null and s.source_reference=$2) or ($2::text is null and l.registry_code ilike $3) order by s.source_reference limit 30`,[mv,ref,numeric?"":pattern(term)]):q(`select x.id,x.registry_code,s.source_reference from public.territory_buildings x join public.territory_building_sources s on s.building_id=x.id and s.map_version_id=$1 where ($2::text is not null and s.source_reference=$2) or ($2::text is null and x.registry_code ilike $3) order by s.source_reference limit 30`,[mv,ref,numeric?"":pattern(term)]);
 }
 if(op==="registry_household_search")return q(`select h.id,h.unit_reference,h.address_line,h.address_number,h.neighborhood,h.address_complement,h.no_number,h.lot_id from public.territory_households h
 where h.unit_reference ilike $1 or h.address_line ilike $1 or h.neighborhood ilike $1 order by h.address_line nulls last,h.unit_reference,h.id limit 25`,[pattern(b.query,2)]);
 if(op==="registry_household_detail"){const h=await household(b.household);const row=await one("select *,revision::text from public.territory_households where id=$1",[h.id]);const fs=await q("select f.id,f.display_name from public.family_residences r join public.families f on f.id=r.family_id where r.household_id=$1 and r.valid_until is null order by f.display_name,f.id",[h.id]);return {...row,families:fs}}
 if(op==="registry_family_search")return q(`select distinct f.id,f.display_name,f.closed_at,p.full_name responsible from public.families f
 left join public.family_memberships m on m.family_id=f.id and m.valid_until is null and m.relationship_code='RESPONSIBLE' left join public.person_master p on p.id=m.person_id
 where f.display_name ilike $1 or p.full_name ilike $1 order by f.display_name,f.id limit 25`,[pattern(b.query)]);
 if(op==="registry_family_detail"){const f=await family(b.family,false);const members=await q(`select m.id,m.person_id,m.relationship_code,p.full_name,p.birth_date::text from public.family_memberships m join public.person_master p on p.id=m.person_id where m.family_id=$1 and m.valid_until is null order by (m.relationship_code='RESPONSIBLE') desc,p.full_name`,[f.id]);
  const residence=await one(`select r.id,r.household_id,h.unit_reference,h.address_line,h.address_number,h.neighborhood from public.family_residences r join public.territory_households h on h.id=r.household_id where r.family_id=$1 and r.valid_until is null`,[f.id]);
  const history=await q(`select m.id,p.full_name,m.relationship_code,m.valid_from,m.valid_until,m.close_reason from public.family_memberships m join public.person_master p on p.id=m.person_id where m.family_id=$1 and m.valid_until is not null order by m.valid_until desc limit 100`,[f.id]);
  const residences=await q(`select r.id,h.unit_reference,h.address_line,h.address_number,h.neighborhood,r.valid_from,r.valid_until,r.close_reason from public.family_residences r join public.territory_households h on h.id=r.household_id where r.family_id=$1 and r.valid_until is not null order by r.valid_until desc limit 100`,[f.id]);return {...f,members,residence:residence??null,history,residences};
 }
 if(op==="registry_account_search"){const candidates=await q(`select a.subject from pu_entry.account a join pu_entry.placement p on p.subject=a.subject and p.sec=$2 where a.active and (a.name ilike $1 or a.login ilike $1) order by a.name limit 25`,[pattern(b.query),HEALTH]);const rows=[];for(const c of candidates){try{rows.push(await account(c.subject))}catch(e){if(!(e instanceof PublicError))throw e}}return rows;}
 if(op==="registry_professional_detail"){const p=await professional(b.person);const a=await one(`select l.id,l.subject,a.name,a.login from pu_entry.health_professional_accounts l join pu_entry.account a on a.subject=l.subject where l.person_id=$1 and l.valid_until is null`,[p.id]);const posts=await q(`select p.id,p.unit_id,p.team_id,p.microarea_id,p.cbo_code,p.hours_week,p.valid_from,p.valid_until,p.end_reason,u.display_name unit_name,t.display_name team_name,m.display_name microarea_name from public.health_professional_postings p join public.municipal_service_units u on u.id=p.unit_id left join public.health_teams t on t.id=p.team_id left join public.territory_microareas m on m.id=p.microarea_id where p.professional_id=$1 order by p.valid_from desc`,[p.id]);return {...p,account:a??null,postings:posts}}
 must(write&&uid(b.intent),"Solicitação sem identificação. Atualize e tente novamente.");
 const digest=await sha(stableJson(b));
 const prior=await one("select operation,request_digest,result from pu_entry.registry_receipts where actor=$1 and intent=$2",[id,b.intent]);if(prior){must(prior.operation===op&&prior.request_digest===digest,"Solicitação já utilizada com conteúdo diferente.");return {...prior.result,replayed:true}}
 async function done(result:Input,meta:Input={}){
   await audit(q,id,"health."+op,{...meta,intent:b.intent});
   await q("insert into pu_entry.registry_receipts(actor,intent,operation,request_digest,result) values($1,$2,$3,$4,$5::text::jsonb)",[id,b.intent,op,digest,JSON.stringify(result)]);
   return result;
 }
 if(op==="registry_person_create"){
  const f=await personFields(),cpf=doc("CPF",b.cpf),cns=doc("CNS",b.cns);
  const docs=[{kind:"CPF",value:cpf},{kind:"CNS",value:cns}].filter(x=>x.value);
  for(const d of docs){must(!await one("select 1 from public.person_identifiers where kind=$1 and normalized_value=$2",[d.kind,d.value]),"Documento já vinculado. Consulte o cadastro existente antes de continuar.");must(!await one("select 1 from pu_entry.person_identifier_history where kind=$1 and normalized_value=$2",[d.kind,d.value]),"Documento em histórico de revisão. Não será vinculado automaticamente.");}
  if(!docs.length)must(b.confirmed_no_document===true,"Confirme que o cidadão não apresentou CPF nem CNS.");
  const similar=await one("select 1 from public.person_master where lower(btrim(full_name))=lower($1) and birth_date is not distinct from $2::date",[f[0],f[2]]);
  if(similar){must(b.confirmed_distinct===true&&typeof b.distinct_reason==="string"&&b.distinct_reason.trim().length>=3,"Há cadastro com nome e nascimento iguais. Pesquise e confira antes de confirmar outra identidade.");}
  const p=await one("insert into public.person_master(full_name,preferred_name,birth_date,mother_name,father_name,sex_code,race_code,nationality,birth_municipality,phone,email,identity_state) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id",[...f,docs.length?"documented":"pending"]);
  for(const d of docs)await q("insert into public.person_identifiers(person_id,kind,normalized_value) values($1,$2,$3)",[p.id,d.kind,d.value]);
  return done({ok:true,id:p.id},{person:p.id,documented:docs.length>0,distinct_review:!!similar});
 }
 if(op==="registry_person_edit"){
  const p=await person(b.person);rev(b.revision,p.revision);const f=await personFields();const why=reason();
  await q("update public.person_master set full_name=$2,preferred_name=$3,birth_date=$4,mother_name=$5,father_name=$6,sex_code=$7,race_code=$8,nationality=$9,birth_municipality=$10,phone=$11,email=$12,revision=revision+1 where id=$1",[p.id,...f]);
  return done({ok:true,id:p.id},{person:p.id,reason:why});
 }
 if(op==="registry_identifier_change"){
  const p=await person(b.person);rev(b.revision,p.revision);must(b.kind==="CPF"||b.kind==="CNS","Tipo de documento inválido.");const newDoc=doc(b.kind,b.value);must(newDoc,"Informe o documento.");
  const why=reason(),old=await one("select normalized_value from public.person_identifiers where person_id=$1 and kind=$2",[p.id,b.kind]);
  must(!await one("select 1 from public.person_identifiers where kind=$1 and normalized_value=$2 and person_id<>$3",[b.kind,newDoc,p.id]),"Documento já vinculado a outro cadastro. Identidade precisa ser revisada.");
  must(!await one("select 1 from pu_entry.person_identifier_history where kind=$1 and normalized_value=$2 and person_id<>$3",[b.kind,newDoc,p.id]),"Documento possui histórico de outro cadastro. Encaminhe a revisão.");
  if(old?.normalized_value!==newDoc){if(old){await q("insert into pu_entry.person_identifier_history(person_id,kind,normalized_value,changed_by,reason) values($1,$2,$3,$4,$5)",[p.id,b.kind,old.normalized_value,id,why]);await q("update public.person_identifiers set normalized_value=$3 where person_id=$1 and kind=$2",[p.id,b.kind,newDoc]);}else await q("insert into public.person_identifiers(person_id,kind,normalized_value) values($1,$2,$3)",[p.id,b.kind,newDoc]);
   await q("update public.person_master set identity_state='documented',revision=revision+1 where id=$1",[p.id]);}
  return done({ok:true,id:p.id},{person:p.id,kind:b.kind,previous:old?mask(old.normalized_value):null,current:mask(newDoc),reason:why});
 }
 const householdColumns="address_line,address_number,no_number,address_complement,neighborhood,postal_code,reference_point,property_type,occupancy_status,construction_material,water_supply,water_treatment,sewage_disposal,toilet_available,electricity_access,garbage_disposal,declared_residents";
 if(op==="registry_household_create"){
  const mv=await territory();must(b.map_version===mv&&uid(b.lot)&&uid(b.building)&&b.confirmed===true,"Confira os elementos e a versão do mapa.");
  must(await one("select 1 from public.territory_lot_sources where lot_id=$1 and map_version_id=$2",[b.lot,mv])&&await one("select 1 from public.territory_building_sources where building_id=$1 and map_version_id=$2",[b.building,mv]),"Selecione lote e edificação ativos no mapa publicado.");
  const usage=choice(b.usage,["residential","mixed"],false);
  const cls=await one("select id,use_kind from public.territory_lot_classifications where lot_id=$1 and valid_until is null",[b.lot]);
  must(!cls||["residential","mixed","unclassified"].includes(cls.use_kind),"Este lote foi classificado como não residencial. Revise a classificação antes de cadastrar moradia.");
  if(cls&&cls.use_kind!=="unclassified")must(cls.use_kind===usage,"Confira a classificação residencial existente.");
  const ref=opt(b.unit_reference,100),hv=householdFields();must(ref,"Informe a identificação do domicílio.");
  must(!await one("select 1 from public.territory_households where building_id=$1 and lower(btrim(unit_reference))=lower($2)",[b.building,ref]),"Já existe um domicílio com essa identificação nesta edificação.");
  if(!cls||cls.use_kind==="unclassified"){if(cls)await q("update public.territory_lot_classifications set valid_until=now() where id=$1",[cls.id]);await q("insert into public.territory_lot_classifications(lot_id,use_kind,valid_from) values($1,$2,now())",[b.lot,usage]);}
  await q("insert into public.territory_building_lots(building_id,lot_id) values($1,$2) on conflict do nothing",[b.building,b.lot]);
  const params=[b.building,b.lot,ref,...hv],p=await one("insert into public.territory_households(building_id,lot_id,unit_reference,"+householdColumns+") values("+params.map((_,i)=>"$"+(i+1)).join(",")+") returning id",params);
  return done({ok:true,id:p.id},{household:p.id,lot:b.lot,building:b.building,version:mv,usage});
 }
 if(op==="registry_household_edit"){
  const h=await household(b.household);rev(b.revision,h.revision);const why=reason(),hv=householdFields();
  const declared=hv.at(-1);if(declared!==null){const n=await one(`select count(distinct m.person_id)::int n from public.family_residences r join public.family_memberships m on m.family_id=r.family_id and m.valid_until is null where r.household_id=$1 and r.valid_until is null`,[h.id]);must(Number(declared)>=n.n,"Quantidade informada é menor que o número de moradores vinculados.");}
  await q("update public.territory_households set "+householdColumns.split(",").map((k,i)=>k+"=$"+(i+2)).join(",")+",revision=revision+1 where id=$1",[h.id,...hv]);
  return done({ok:true,id:h.id},{household:h.id,reason:why});
 }
 if(op==="registry_family_create"){
  const p=await person(b.responsible);must(!await currentMembership(p.id),"Esta pessoa já está vinculada a uma família. Use o cadastro existente.");
  const h=b.household?await currentHouse(b.household):null;
  const f=await one("insert into public.families(display_name) values($1) returning id",[opt(b.display_name,120)??"Família de "+p.full_name.split(" ")[0]]);
  await insertMember(f.id,p.id,"RESPONSIBLE");if(h)await q("insert into public.family_residences(family_id,household_id,valid_from) values($1,$2,now())",[f.id,h.id]);
  return done({ok:true,id:f.id},{family:f.id,responsible:p.id,household:h?.id??null});
 }
 if(op==="registry_family_move"){
  const f=await family(b.family),why=reason(),old=await one("select id,household_id from public.family_residences where family_id=$1 and valid_until is null",[f.id]);
  must((old?.id??null)===(b.expected_residence??null),"A residência foi alterada. Atualize a consulta.");
  must(b.household===null||uid(b.household),"Selecione um domicílio ou confirme a ausência de residência.");const h=b.household?await currentHouse(b.household):null;
  if((old?.household_id??null)!==(h?.id??null)){await closeResidence(f.id,why);if(h)await q("insert into public.family_residences(family_id,household_id,valid_from) values($1,$2,now())",[f.id,h.id]);}
  return done({ok:true,id:f.id},{family:f.id,previous_household:old?.household_id??null,household:h?.id??null,reason:why});
 }
 if(op==="registry_member_add"||op==="registry_member_transfer"||op==="registry_member_remove"){
  const p=await person(b.person),m=await currentMembership(p.id);
  if(op==="registry_member_add"){must(!m,"Esta pessoa já pertence a uma família. Use transferência explícita.");const dest=await family(b.family),rel=choice(b.relationship,RELATIONS.filter(x=>x!=="RESPONSIBLE"),false);await insertMember(dest.id,p.id,rel!);return done({ok:true,id:dest.id},{family:dest.id,person:p.id,relationship:rel});}
  must(m&&b.expected_membership===m.id,"O vínculo familiar mudou. Atualize e confira.");const why=reason();
  if(op==="registry_member_remove"){await prepareLeave(m,why);return done({ok:true,id:m.family_id},{family:m.family_id,person:p.id,reason:why});}
  const dest=await family(b.family),rel=choice(b.relationship,RELATIONS.filter(x=>x!=="RESPONSIBLE"),false);must(dest.id!==m.family_id,"Selecione uma família diferente.");
  await prepareLeave(m,why);await insertMember(dest.id,p.id,rel!);return done({ok:true,id:dest.id},{previous_family:m.family_id,family:dest.id,person:p.id,reason:why});
 }
 if(op==="registry_responsible_change"){
  const f=await family(b.family),why=reason(),ms=await familyMembers(f.id);must(uid(b.new_responsible)&&ms.some(x=>x.person_id===b.new_responsible),"Escolha integrante da família.");
  must(Array.isArray(b.relations)&&b.relations.length===ms.length,"Revise o parentesco de todos os integrantes.");
  const indexed=new Map((b.relations as any[]).map(x=>[x.membership,x.relationship]));
  must(indexed.size===ms.length&&ms.every(x=>indexed.has(x.id)),"Os vínculos mudaram. Confira todos os integrantes.");
  for(const m of ms)must(choice(indexed.get(m.id),RELATIONS,false)===(m.person_id===b.new_responsible?"RESPONSIBLE":indexed.get(m.id))&&(m.person_id===b.new_responsible||indexed.get(m.id)!=="RESPONSIBLE"),"Defina somente um responsável.");
  for(const m of ms)await closeMember(m.id,why);for(const m of ms)await insertMember(f.id,m.person_id,indexed.get(m.id));
  return done({ok:true,id:f.id},{family:f.id,new_responsible:b.new_responsible,reason:why});
 }
 if(op==="registry_professional_register"){
  const p=await person(b.person);must(b.confirmed===true,"Confirme que a pessoa é um profissional da Saúde.");
  await q("insert into public.health_professionals(person_id) values($1) on conflict do nothing",[p.id]);return done({ok:true,id:p.id},{professional:p.id});
 }
 if(op==="registry_professional_account"){
  const p=await professional(b.person),why=reason(),old=await one("select id,subject from pu_entry.health_professional_accounts where person_id=$1 and valid_until is null",[p.id]);must((old?.id??null)===(b.expected_link??null),"O vínculo da conta mudou. Atualize a consulta.");
  must(b.subject===null||uid(b.subject),"Selecione uma conta ou confirme a retirada do vínculo.");const a=b.subject?await account(b.subject):null;must(!a||!await one("select 1 from pu_entry.health_professional_accounts where subject=$1 and person_id<>$2 and valid_until is null",[a.subject,p.id]),"Conta já associada a outro profissional.");
  if((old?.subject??null)!==(a?.subject??null)){if(old)await q("update pu_entry.health_professional_accounts set valid_until=now(),closed_by=$2,close_reason=$3 where id=$1",[old.id,id,why]);if(a)await q("insert into pu_entry.health_professional_accounts(person_id,subject,created_by) values($1,$2,$3)",[p.id,a.subject,id]);}
  return done({ok:true,id:p.id},{professional:p.id,subject:a?.subject??null,previous_subject:old?.subject??null,reason:why});
 }
 if(op==="registry_posting_create"){
  const p=await professional(b.person),u=await healthUnit(b.unit),cbo=digit(b.cbo,6,"CBO deve conter seis dígitos.");must(cbo&&b.confirmed===true,"Confirme a lotação e o CBO informado.");
  const t=b.team??null,a=b.microarea??null;must(!t||uid(t),"Equipe inválida.");must(!a||uid(a),"Microárea inválida.");
  if(t)must(await one("select 1 from public.health_teams where id=$1 and unit_id=$2",[t,u.id]),"Equipe não pertence à unidade.");
  if(a)must(t&&await one("select 1 from public.health_team_microareas where microarea_id=$1 and team_id=$2 and unit_id=$3 and valid_until is null",[a,t,u.id]),"Microárea não pertence à equipe e à unidade vigentes.");
  if(cbo==="515105")must(t&&a,"O ACS deve ter equipe e microárea definidas.");
  const hours=b.hours_week==null||b.hours_week===""?null:Number(b.hours_week);must(hours===null||Number.isFinite(hours)&&hours>0&&hours<=168,"Carga horária semanal inválida.");
  // Current posting only in S02; future periods are not silently inferred.
  const dup=await one(`select 1 from public.health_professional_postings where professional_id=$1 and (valid_until is null or valid_until>now())
    and (unit_id=$2 and team_id is not distinct from $3::uuid and microarea_id is not distinct from $4::uuid and cbo_code=$5 or $5='515105' and cbo_code='515105') limit 1`,[p.id,u.id,t,a,cbo]);
  must(!dup,"Já existe lotação vigente ou futura incompatível. Confira os vínculos do profissional.");
  const row=await one("insert into public.health_professional_postings(professional_id,unit_id,team_id,microarea_id,cbo_code,hours_week,valid_from) values($1,$2,$3,$4,$5,$6,now()) returning id",[p.id,u.id,t,a,cbo,hours]);return done({ok:true,id:row.id},{professional:p.id,posting:row.id,unit:u.id,team:t,microarea:a,cbo});
 }
 if(op==="registry_posting_close"){
  const p=await professional(b.person),why=reason();must(uid(b.posting),"Selecione uma lotação.");
  const row=await one("select id from public.health_professional_postings where id=$1 and professional_id=$2 and valid_from<now() and (valid_until is null or valid_until>now()) for update",[b.posting,p.id]);must(row,"Esta lotação não está vigente ou precisa de revisão.");
  await q("update public.health_professional_postings set valid_until=now(),end_reason=$2 where id=$1",[row.id,why]);return done({ok:true,id:row.id},{professional:p.id,posting:row.id,reason:why});
 }
 throw new PublicError("Operação desconhecida.");
}
