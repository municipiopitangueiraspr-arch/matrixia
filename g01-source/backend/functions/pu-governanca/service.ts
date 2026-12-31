import { parseDxf } from "./dxf.ts";
import { ADMIN_JOURNEYS } from "./admin-journeys.ts";
export type DB = (sql: string, args?: unknown[]) => Promise<any[]>;
type Input = Record<string, unknown>;
export class PublicError extends Error {}
function requireValue(
  condition: unknown,
  message = "Operação não permitida.",
): asserts condition {
  if (!condition) throw new PublicError(message);
}
function string(v: unknown, max = 120) {
  requireValue(
    typeof v === "string" &&
      v.trim().length >= 2 &&
      v.length <= max &&
      !/[\u0000-\u001f]/.test(v),
    "Confira os campos obrigatórios.",
  );
  return v.trim();
}
function code(v: unknown) {
  const s = string(v, 60);
  requireValue(
    /^[a-z][a-z0-9_]+$/.test(s),
    "Use código com letras minúsculas, números e sublinhado.",
  );
  return s;
}
function uuid(v: unknown) {
  requireValue(
    typeof v === "string" &&
      /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v),
    "Seleção inválida.",
  );
  return v;
}
export function password(v: unknown) {
  requireValue(
    typeof v === "string" &&
      v.length >= 12 &&
      v.length <= 128 &&
      v.trim().length >= 12,
    "Use de 12 a 128 caracteres.",
  );
  return v;
}
type OriginState={status:"verified"|"pending_review"|"global_only"|"unlinked";id:string|null;placement_id:string|null;sec:string|null;unit:string|null};
async function originState(q:DB,subject:string):Promise<OriginState>{
 const [row]=await q(`select o.id,o.placement_id,p.sec,p.unit_id as unit,
  (s.active is true and (p.unit_id is null or (u.active is true and u.secretariat_code=p.sec))) eligible
 from pu_entry.account_origin o join pu_entry.placement p on p.id=o.placement_id and p.subject=o.subject
 left join public.municipal_secretariats s on s.code=p.sec
 left join public.municipal_service_units u on u.id=p.unit_id
 where o.subject=$1 and o.valid_until is null and p.sec is not null`,[subject]);
 if(row)return {status:row.eligible?"verified":"pending_review",id:row.id,placement_id:row.placement_id,sec:row.sec,unit:row.unit};
 const [p]=await q("select count(*)::int n,count(*) filter(where sec is not null)::int functional from pu_entry.placement where subject=$1",[subject]);
 return {status:p.functional>0?"pending_review":p.n>0?"global_only":"unlinked",id:null,placement_id:null,sec:null,unit:null};
}
async function openOrigin(q:DB,actorId:string,subject:string,placementId:string,reason:string){
 const [p]=await q("select role,sec,unit_id as unit from pu_entry.placement where id=$1 and subject=$2 for update",[placementId,subject]);
 requireValue(p?.sec,"Escolha um vínculo funcional desta conta.");
 await place(q,subject,p);
 requireValue(!(await q("select 1 from pu_entry.account_origin where subject=$1 and valid_until is null",[subject])).length,"Já existe origem definida. Use transferência funcional.");
 const [o]=await q("insert into pu_entry.account_origin(subject,placement_id,created_by,reason) values($1,$2,$3,$4) returning id",[subject,placementId,actorId,reason]);
 requireValue(o?.id);
 await audit(q,actorId,"account.origin_defined",{subject,origin:o.id,placement:placementId,sec:p.sec,unit:p.unit,reason});
 return o.id;
}
async function closePlacement(q:DB,actorId:string,subject:string,placementId:string,reason:string,departments:string[]){
 const origins=await q("update pu_entry.account_origin set valid_until=now(),closed_by=$3,close_reason=$4 where subject=$1 and placement_id=$2 and valid_until is null returning id",[subject,placementId,actorId,reason]);
 if(origins.length)await audit(q,actorId,"account.origin_closed",{subject,origin:origins[0].id,placement:placementId,reason});
 const rows=await q("update pu_entry.placement_history set closed_at=now(),closed_by=$3,close_reason=$4,closed_departments=array(select jsonb_array_elements_text($5::text::jsonb)) where id=$2 and subject=$1 and closed_at is null returning id",[subject,placementId,actorId,reason,JSON.stringify(departments)]);
 requireValue(rows.length===1,"Não foi possível preservar o histórico do vínculo.");
 return origins.length>0;
}
export async function actor(q: DB, subject: string) {
  const [me] = await q(
    "select subject,name,active,provisional,pending_reset,activation_revision::text from pu_entry.account where subject=$1 for share",
    [subject],
  );
  if (!me || !me.active || me.provisional || me.pending_reset)
    return {
      state: !me ? "unlinked" : !me.active ? "inactive" : me.pending_reset ? "reset_pending" : "change",
      admin: false,
      name: "",
      secs: [] as string[],functional_ready:false,
    };
  const p = await q(
    "select role,sec from pu_entry.placement where subject=$1 for share",
    [subject],
  );
  if(!p.length)return {state:"unlinked",admin:false,name:"",secs:[] as string[],origin:{status:"unlinked",id:null,placement_id:null,sec:null,unit:null},functional_ready:false};
  const origin=await originState(q,subject);
  return {
    name: me.name,
    state: "ready",
    origin, functional_ready:origin.status==="verified", activation_revision:me.activation_revision,
    admin: p.some((x) => x.role === "admin"),
    secs: p.map((x) => x.sec).filter(Boolean) as string[],
  };
}
async function audit(q: DB, id: string, action: string, info: Input) {
  await q(
    "insert into pu_entry.event(actor,action,info) values($1,$2,$3::text::jsonb)",
    [id, action, JSON.stringify(info)],
  );
}
async function place(q: DB, subject: string, b: Input) {
  const role = string(b.role);
  requireValue(
    ["admin", "prefeito", "secretario", "operacional", "servidor"].includes(
      role,
    ),
    "Papel inválido.",
  );
  const global = ["admin", "prefeito"].includes(role);
  const sec = global ? null : code(b.sec),
    unit = global || !b.unit ? null : uuid(b.unit);
  if (sec)
    requireValue(
      (
        await q("select 1 from public.municipal_secretariats where code=$1 and active", [
          sec,
        ])
      ).length,
      "Secretaria inexistente.",
    );
  if (unit)
    requireValue(
      (
        await q(
          "select 1 from public.municipal_service_units where id=$1 and secretariat_code=$2 and active",
          [unit, sec],
        )
      ).length,
      "Unidade de outra secretaria.",
    );
  return { subject, role, sec, unit };
}
type OrgKind = "section" | "department" | "unit";
function orgKind(v:unknown):OrgKind {
  requireValue(v==="section"||v==="department"||v==="unit","Escolha uma estrutura válida.");
  return v;
}
function acronymValue(v:unknown) {
  const a=typeof v==="string"?v.trim().toUpperCase():"";
  requireValue(/^[A-Z][A-Z0-9-]{1,15}$/.test(a),"Informe a sigla com 2 a 16 caracteres, começando por uma letra. Ex.: TI.");
  return a;
}
async function readOrg(q:DB,b:Input) {
  const kind=orgKind(b.kind);
  const c=kind==="unit"?null:code(b.code),sec=kind==="section"?null:code(b.sec),id=kind==="unit"?uuid(b.id):null;
  const rows=kind==="section"?await q("select code,null::text sec,null::uuid id,null::text dept,display_name name,acronym,active from public.municipal_secretariats where code=$1 for update",[c]):
    kind==="department"?await q("select code,secretariat_code sec,null::uuid id,null::text dept,display_name name,acronym,active from public.municipal_departments where secretariat_code=$1 and code=$2 for update",[sec,c]):
    await q("select code,secretariat_code sec,id,department_code dept,display_name name,acronym,active from public.municipal_service_units where secretariat_code=$1 and id=$2 for update",[sec,id]);
  const row=rows[0];requireValue(row,"Estrutura não encontrada. Atualize a lista.");
  return {kind,...row};
}
async function structureDetail(q:DB,b:Input) {
  const r=await readOrg(q,b);
  const members = r.kind==="section" ? await q("select distinct a.subject,a.name,a.login,p.role,a.active from pu_entry.placement p join pu_entry.account a on a.subject=p.subject where p.sec=$1 order by a.name,a.login,p.role",[r.code]) :
    r.kind==="department" ? await q(`select distinct a.subject,a.name,a.login,p.role,a.active from pu_entry.placement p join pu_entry.account a on a.subject=p.subject where p.sec=$1 and (exists(select 1 from pu_entry.mia_scope m where m.placement=p.id and m.dept=$2) or exists(select 1 from public.municipal_service_units u where u.id=p.unit_id and u.secretariat_code=$1 and u.department_code=$2)) order by a.name,a.login,p.role`,[r.sec,r.code]) :
    await q("select distinct a.subject,a.name,a.login,p.role,a.active from pu_entry.placement p join pu_entry.account a on a.subject=p.subject where p.unit_id=$1 order by a.name,a.login,p.role",[r.id]);
  const history=await q(`select e.happened,e.action,coalesce(a.name,'Servidor não identificado') as actor,e.info->>'name' as name,e.info->>'acronym' as acronym,e.info->'active' as active,e.info->'before' as before
   from pu_entry.event e left join pu_entry.account a on a.subject=e.actor
   where e.info->>'code'=$1 and ((e.action=$2) or (e.action in ('org.edit','org.status') and e.info->>'kind'=$2)) and (e.info->>'sec') is not distinct from $3::text
   order by e.happened desc,e.id desc limit 40`,[r.code,r.kind,r.sec]);
  return {members:members.map(({name,login,role,active})=>({name,login,role,active})),history};
}
async function changeOrg(q:DB,id:string,op:string,b:Input) {
  const r=await readOrg(q,b);
  const where=r.kind==="section"?[r.code]:r.kind==="department"?[r.sec,r.code]:[r.sec,r.id];
  if(op==="structure_edit") {
    const name=string(b.name),acronym=acronymValue(b.acronym);
    const rows=r.kind==="section"?await q("update public.municipal_secretariats set display_name=$2,acronym=$3 where code=$1 returning code",[...where,name,acronym]):
      r.kind==="department"?await q("update public.municipal_departments set display_name=$3,acronym=$4 where secretariat_code=$1 and code=$2 returning code",[...where,name,acronym]):
      await q("update public.municipal_service_units set display_name=$3,acronym=$4 where secretariat_code=$1 and id=$2 returning code",[...where,name,acronym]);
    requireValue(rows.length,"O cadastro não foi confirmado.");
    await audit(q,id,"org.edit",{kind:r.kind,code:r.code,sec:r.sec,name,acronym,before:{name:r.name,acronym:r.acronym}});
  } else {
    requireValue(b.active==="yes"||b.active==="no","Escolha o novo estado.");
    const active=b.active==="yes";
    if(r.active===active) return {ok:true};
    try {
      const rows=r.kind==="section"?await q("update public.municipal_secretariats set active=$2 where code=$1 returning code",[...where,active]):
        r.kind==="department"?await q("update public.municipal_departments set active=$3 where secretariat_code=$1 and code=$2 returning code",[...where,active]):
        await q("update public.municipal_service_units set active=$3 where secretariat_code=$1 and id=$2 returning code",[...where,active]);
      requireValue(rows.length,"O estado não foi confirmado.");
    } catch(e) {
      if((e as {code?:string}).code==="23514")throw new PublicError(active?"Reative primeiro a estrutura superior.":"Não é possível desativar enquanto houver unidades ativas, vínculos ou registros dependentes. Revise a estrutura antes.");
      throw e;
    }
    await audit(q,id,"org.status",{kind:r.kind,code:r.code,sec:r.sec,name:r.name,acronym:r.acronym,active,before:{active:r.active}});
  }
  return {ok:true};
}
export async function execute(
  q: DB,
  id: string,
  op: string,
  b: Input,
  file?: Uint8Array,
) {
  const ctx = await actor(q, id);
  if (op === "context") return ctx.admin && ctx.state === "ready" ? { ...ctx, admin_journeys: ADMIN_JOURNEYS } : ctx;
  requireValue(ctx.state === "ready");
  if (op === "layers")
    return q(
      `select l.id,l.label,l.total,v.version_label as version,
 array(select sec from pu_entry.visibility x where x.layer_id=l.id and ($1 or x.sec=any(array(select jsonb_array_elements_text($2::text::jsonb))))) as scopes
 from pu_entry.layer l join public.territory_map_versions v on v.id=l.version_id
 where $1 or exists(select 1 from pu_entry.visibility x where x.layer_id=l.id and x.sec=any(array(select jsonb_array_elements_text($2::text::jsonb))))
 order by v.registered_at desc,l.label`,
      [ctx.admin, JSON.stringify(ctx.secs)],
    );
  if (op === "geometry") {
    const [r] = await q(
      "select features from pu_entry.layer l where id=$1 and ($2 or exists(select 1 from pu_entry.visibility x where x.layer_id=l.id and x.sec=any(array(select jsonb_array_elements_text($3::text::jsonb)))))",
      [uuid(b.layer), ctx.admin, JSON.stringify(ctx.secs)],
    );
    requireValue(r);
    return r;
  }
  requireValue(ctx.admin);
  if(op==="account_edit"){
    const target=uuid(b.subject),name=string(b.name),expected=string(b.expected_name);
    const [old]=await q("select name from pu_entry.account where subject=$1 for update",[target]);
    requireValue(old,"Conta não encontrada.");
    requireValue(old.name===expected,"O cadastro mudou. Atualize a ficha antes de alterar.");
    if(old.name===name)return {ok:true};
    const rows=await q("update pu_entry.account set name=$2 where subject=$1 returning subject",[target,name]);
    requireValue(rows.length===1);
    await audit(q,id,"account.edit",{subject:target,before_name:old.name,after_name:name});
    return {ok:true};
  }
  if(op==="claim_pending"){
    const intent=uuid(b.intent),reason=string(b.reason,200);
    requireValue(b.kind==="enrollment"||b.kind==="reset","Escolha a pendência correta.");
    if(b.kind==="enrollment"){
      const [r]=await q("select intent,actor,review_actor,provider_subject,completed_at from pu_entry.enrollment where intent=$1 for update",[intent]);
      requireValue(r?.provider_subject&&!r.completed_at,"Reserva sem comprovação ou já concluída.");
      const owner=r.review_actor||r.actor;
      requireValue(owner!==id,"Esta pendência já é de sua responsabilidade.");
      requireValue(!(await actor(q,owner)).admin,"O responsável ainda possui competência. Preserve a pendência original.");
      const changed=await q("update pu_entry.enrollment set review_actor=$2 where intent=$1 and completed_at is null returning intent",[intent,id]);requireValue(changed.length===1);
      await audit(q,id,"enrollment.reviewer",{intent,previous:owner,original_actor:r.actor,reason});
    }else{
      const [r]=await q("select intent,subject,actor,review_actor,completed_at from pu_entry.password_reset where intent=$1",[intent]);
      requireValue(r&&!r.completed_at&&r.subject!==id,"Redefinição indisponível para revisão.");
      // Same lock order as the reset operation: account first, then pending request.
      const [account]=await q("select pending_reset,provisional from pu_entry.account where subject=$1 for update",[r.subject]);
      const [current]=await q("select intent,subject,actor,review_actor,completed_at from pu_entry.password_reset where intent=$1 for update",[intent]);
      requireValue(current&&!current.completed_at&&account?.pending_reset===intent&&account.provisional,"Redefinição não está em conferência.");
      const owner=current.review_actor||current.actor;
      requireValue(owner!==id,"Esta pendência já é de sua responsabilidade.");
      requireValue(!(await actor(q,owner)).admin,"O responsável ainda possui competência. Preserve a pendência original.");
      const changed=await q("update pu_entry.password_reset set review_actor=$2 where intent=$1 and completed_at is null returning intent",[intent,id]);requireValue(changed.length===1);
      await audit(q,id,"account.reset_reviewer",{subject:current.subject,intent,previous:owner,original_actor:current.actor,reason});
    }
    return {ok:true};
  }
  if(op==="account_origin_set"){
    const target=uuid(b.subject),placementId=uuid(b.placement),reason=string(b.reason,200);
    requireValue(target!==id,"Peça a outro administrador para revisar a sua origem.");
    requireValue((await q("select 1 from pu_entry.account where subject=$1 for update",[target])).length,"Conta não localizada.");
    const origin=await openOrigin(q,id,target,placementId,reason);
    return {ok:true,origin};
  }
  if(op==="account_placement_history"){
    const target=uuid(b.subject);
    requireValue((await q("select 1 from pu_entry.account where subject=$1",[target])).length,"Conta não localizada.");
    const links=await q("select h.id,h.role,h.sec,h.unit_id as unit,h.recorded_at,h.opened_at,h.closed_at,h.close_reason,h.closed_departments,s.display_name as section,u.display_name as unit_name from pu_entry.placement_history h left join public.municipal_secretariats s on s.code=h.sec left join public.municipal_service_units u on u.id=h.unit_id where h.subject=$1 order by h.recorded_at desc,h.id",[target]);
    const origins=await q("select o.id,o.placement_id,o.valid_from,o.valid_until,o.reason,o.close_reason,h.sec,h.unit_id as unit,s.display_name as section from pu_entry.account_origin o join pu_entry.placement_history h on h.id=o.placement_id and h.subject=o.subject left join public.municipal_secretariats s on s.code=h.sec where o.subject=$1 order by o.valid_from desc,o.id",[target]);
    return {links,origins};
  }
  if(op==="account_status"){
    const target=uuid(b.subject);
    requireValue(target!==id,"Peça a outro administrador para revisar o seu próprio acesso.");
    requireValue(b.active==="yes"||b.active==="no","Escolha o novo estado.");
    requireValue(b.expected_active==="yes"||b.expected_active==="no","Confira o estado atual.");
    const reason=string(b.reason,200),active=b.active==="yes";
    const [account]=await q("select active,pending_reset,activation_revision::text from pu_entry.account where subject=$1 for update",[target]);
    requireValue(account&&account.active===(b.expected_active==="yes"),"A situação da conta mudou. Atualize a ficha.");
    requireValue(account.active!==active,"A conta já está nessa situação. Atualize a ficha.");
    requireValue(b.expected_activation_revision===account.activation_revision,"A situação foi revisada anteriormente. Atualize a ficha.");
    const links=await q("select id,role,sec,unit_id as unit from pu_entry.placement where subject=$1 order by id for update",[target]);
    const snapshot=JSON.stringify(links.map(x=>[x.id,x.role,x.sec,x.unit]));
    requireValue(b.expected_links===snapshot,"Os vínculos mudaram. Revise a lista antes de confirmar.");
    const origin=await originState(q,target);
    requireValue(b.expected_origin===(origin.id||""),"A origem mudou. Revise antes de confirmar.");
    if(active){
      requireValue(origin.status!=="pending_review","Revise a origem funcional antes de reativar.");
      requireValue(!account.pending_reset,"Conclua a redefinição pendente antes de reativar.");
      requireValue(!(await q("select 1 from pu_entry.mia_scope m join pu_entry.placement p on p.id=m.placement where p.subject=$1 and cardinality(m.journeys)>0",[target])).length,"Há atribuições anteriores que exigem revisão antes da reativação.");
      for(const p of links)await place(q,target,p);
    }
    const changed=await q("update pu_entry.account set active=$2,activation_revision=activation_revision+1 where subject=$1 returning subject,activation_revision::text",[target,active]);
    requireValue(changed.length===1);
    await audit(q,id,"account.status",{subject:target,before_active:account.active,after_active:active,activation_revision:changed[0].activation_revision,reason});
    return {ok:true};
  }
  if(op==="transfer"){
    const target=uuid(b.subject),source=uuid(b.source),reason=string(b.reason,200);
    requireValue(target!==id,"Peça a outro administrador para revisar o seu perfil.");
    requireValue((await q("select 1 from pu_entry.account where subject=$1 and active for update",[target])).length);
    const [old]=await q("select id,subject,role,sec,unit_id from pu_entry.placement where id=$1 and subject=$2 for update",[source,target]);
    requireValue(old,"Vínculo de origem não encontrado. Atualize a ficha.");
    const p=await place(q,target,b);
    requireValue(old.role!==p.role||old.sec!==p.sec||old.unit_id!==p.unit,"O novo vínculo é igual ao de origem.");
    requireValue(!(await q("select 1 from pu_entry.placement where subject=$1 and sec is not distinct from $2 and id<>$3",[target,p.sec,source])).length,"Já existe vínculo independente no destino. Preserve-o e revise a transferência.");
    const scopes=await q("select dept,journeys from pu_entry.mia_scope where placement=$1 for update",[source]);
    requireValue(scopes.every(x=>Array.isArray(x.journeys)&&x.journeys.length===0),"O vínculo possui atribuições anteriores. Preserve-o até revisão das jornadas.");
    const origin=await originState(q,target);
    const isOrigin=origin.placement_id===source;
    requireValue(!isOrigin||p.sec,"A transferência da origem precisa de um vínculo funcional.");
    const closedOrigin=await closePlacement(q,id,target,source,reason,scopes.map(x=>x.dept));
    const removed=await q("delete from pu_entry.placement where id=$1 and subject=$2 returning id",[source,target]);requireValue(removed.length===1);
    const [next]=await q("insert into pu_entry.placement(subject,role,sec,unit_id) values($1,$2,$3,$4) returning id",[target,p.role,p.sec,p.unit]);
    requireValue(next?.id);
    const nextOrigin=closedOrigin?await openOrigin(q,id,target,next.id,reason):null;
    await audit(q,id,"transfer",{...p,placement:next.id,before_placement:old.id,before_role:old.role,before_sec:old.sec,before_unit:old.unit_id,before_departments:scopes.map(x=>x.dept),reason});
    return {ok:true,placement:next.id,previous:old.id,origin:nextOrigin};
  }
  if(op==="account_history"){
    const target=uuid(b.subject);
    requireValue((await q("select 1 from pu_entry.account where subject=$1",[target])).length,"Conta não encontrada.");
    const before=b.before===undefined||b.before===""?null:b.before;
    requireValue(before===null||typeof before==="string"&&/^[1-9][0-9]{0,18}$/.test(before),"Página inválida.");
    const rows=await q(`select e.id::text as event_id,e.happened,e.action,coalesce(a.name,'Servidor não identificado') actor,a.login actor_login,
       e.info->>'before_name' before_name,e.info->>'after_name' after_name,
       e.info->>'role' role,s.display_name as section,u.display_name as unit,
       e.info->>'before_role' before_role,bs.display_name before_section,bu.display_name before_unit,
       e.info->'before_active' before_active,e.info->'after_active' after_active,e.info->>'reason' reason,
       case when e.action='mia.assignment' and e.info->'fields' ? 'job' then 'Cargo'
            when e.action='mia.assignment' then 'Lotação por departamento' end as field,
       case when e.action='mia.assignment' then e.info->>'removed' end as removed
      from pu_entry.event e
      left join pu_entry.account a on a.subject=e.actor
      left join public.municipal_secretariats s on s.code=e.info->>'sec'
      left join public.municipal_service_units u on u.id::text=coalesce(e.info->>'unit',e.info->>'unit_id')
      left join public.municipal_secretariats bs on bs.code=e.info->>'before_sec'
      left join public.municipal_service_units bu on bu.id::text=e.info->>'before_unit'
      where e.info->>'subject'=$1 and e.action in ('create','place','remove','mia.assignment','account.edit','account.status','transfer','account.password_reset','account.origin_defined','account.origin_closed','account.reset_reviewer')
      and ($2::bigint is null or e.id<$2::bigint)
      order by e.id desc limit 51`,[target,before]);
    const page=rows.slice(0,50);
    return {events:page.map(({event_id,...record})=>record),next:rows.length>50?page.at(-1).event_id:null};
  }
  if(op==="structure_detail")return structureDetail(q,b);
  if(op==="structure_edit"||op==="structure_status")return changeOrg(q,id,op,b);
  if (op === "directory")
    return {
      sections: await q(
        "select code,display_name as name,acronym,active from public.municipal_secretariats order by display_name",
      ),
      departments: await q(
        "select code,display_name as name,acronym,active,secretariat_code as sec from public.municipal_departments order by display_name",
      ),
      units: await q(
        "select id,code,display_name as name,acronym,active,secretariat_code as sec,department_code as dept from public.municipal_service_units order by display_name",
      ),
      users: await q(
        "select a.subject,a.name,a.login,a.provisional,a.active,a.activation_revision::text,(a.pending_reset is not null) reset_pending,case when coalesce(r.review_actor,r.actor)=$1 then r.intent end reset_intent,case when r.intent is not null and a.subject<>$1 and coalesce(r.review_actor,r.actor)<>$1 and not exists(select 1 from pu_entry.account ra join pu_entry.placement rp on rp.subject=ra.subject and rp.role='admin' where ra.subject=coalesce(r.review_actor,r.actor) and ra.active and not ra.provisional and ra.pending_reset is null) then r.intent end reset_claim_intent,o.id origin_id,o.placement_id origin_placement,p.sec origin_sec,case when o.id is not null and p.sec is not null and s.active and (p.unit_id is null or (u.active and u.secretariat_code=p.sec)) then 'verified' when exists(select 1 from pu_entry.placement x where x.subject=a.subject and x.sec is not null) then 'pending_review' when exists(select 1 from pu_entry.placement x where x.subject=a.subject) then 'global_only' else 'unlinked' end origin_status from pu_entry.account a left join pu_entry.password_reset r on r.intent=a.pending_reset left join pu_entry.account_origin o on o.subject=a.subject and o.valid_until is null left join pu_entry.placement p on p.id=o.placement_id and p.subject=a.subject left join public.municipal_secretariats s on s.code=p.sec left join public.municipal_service_units u on u.id=p.unit_id order by a.name,a.login", [id],
      ),
      roles: await q(
        "select id,subject,role,sec,unit_id as unit from pu_entry.placement order by role",
      ),
      pending: await q(
        "select e.login,e.name,case when e.provider_subject is not null and coalesce(e.review_actor,e.actor)=$1 then e.intent end as intent,(e.provider_subject is not null and coalesce(e.review_actor,e.actor)=$1) as recoverable,case when e.provider_subject is not null and coalesce(e.review_actor,e.actor)<>$1 and not exists(select 1 from pu_entry.account ra join pu_entry.placement rp on rp.subject=ra.subject and rp.role='admin' where ra.subject=coalesce(e.review_actor,e.actor) and ra.active and not ra.provisional and ra.pending_reset is null) then e.intent end claim_intent,e.requested_role,e.requested_sec from pu_entry.enrollment e where e.completed_at is null order by e.created_at", [id],
      ),
    };
  if (["section", "department", "unit"].includes(op)) {
    const name = string(b.name),
      acronym = acronymValue(b.acronym),
      s = op === "section" ? null : code(b.sec),
      department = op === "unit" && b.dept ? code(b.dept) : null;
    let result: any[];
    if (op === "section")
      result = await q(
        "insert into public.municipal_secretariats(display_name,acronym) values($1,$2) returning code",
        [name, acronym],
      );
    else if (op === "department")
      result = await q(
        "insert into public.municipal_departments(display_name,acronym,secretariat_code) values($1,$2,$3) returning code",
        [name, acronym, s],
      );
    else
      result = await q(
        "insert into public.municipal_service_units(display_name,acronym,secretariat_code,department_code) values($1,$2,$3,$4) returning code",
        [name, acronym, s, department],
      );
    requireValue(result[0]?.code, "O banco não confirmou o cadastro.");
    await audit(q, id, op, {
      code: result[0].code,
      name,
      acronym,
      sec: s,
      department,
    });
  } else if (op === "place") {
    const target = uuid(b.subject);
    requireValue(
      target !== id,
      "Peça a outro administrador para revisar o seu perfil.",
    );
    requireValue(
      (
        await q(
          "select 1 from pu_entry.account where subject=$1 and active for update",
          [target],
        )
      ).length,
    );
    const p = await place(q, target, b);
    const [old] = await q(
      "select id,role,unit_id from pu_entry.placement where subject=$1 and sec is not distinct from $2",
      [target, p.sec],
    );
    requireValue(!old, "Esse vínculo já existe. Revise-o antes de substituir.");
    const [created]=await q(
      "insert into pu_entry.placement(subject,role,sec,unit_id) values($1,$2,$3,$4) returning id",
      [target, p.role, p.sec, p.unit],
    );
    requireValue(created?.id);
    await audit(q,id,op,{...p,placement:created.id});
    return {ok:true,placement:created.id};
  } else if (op === "remove") {
    const source=uuid(b.id);
    const [candidate]=await q("select subject from pu_entry.placement where id=$1 and subject<>$2",[source,id]);
    requireValue(candidate);
    requireValue((await q("select 1 from pu_entry.account where subject=$1 for update",[candidate.subject])).length);
    const [old]=await q("select * from pu_entry.placement where id=$1 and subject=$2 for update",[source,candidate.subject]);
    requireValue(old);
    const scopes=await q("select dept,journeys from pu_entry.mia_scope where placement=$1 for update",[source]);
    requireValue(scopes.every(x=>Array.isArray(x.journeys)&&x.journeys.length===0),"O vínculo possui atribuições anteriores. Preserve-o até revisão das jornadas.");
    const reason=string(b.reason,200);
    await closePlacement(q,id,old.subject,source,reason,scopes.map(x=>x.dept));
    const removed=await q("delete from pu_entry.placement where id=$1 and subject=$2 returning id",[source,old.subject]);
    requireValue(removed.length===1);
    await audit(q,id,op,{...old,departments:scopes.map(x=>x.dept),reason});
    return {ok:true,placement:source};
  } else if (op === "import") {
    requireValue(file);
    const version = string(b.version),
      name = string(b.filename, 200);
    requireValue(/\.dxf$/i.test(name), "Escolha um arquivo DXF.");
    let map;
    try {
      map = parseDxf(file);
    } catch {
      throw new PublicError(
        "Não foi possível interpretar o DXF. Confira a prévia.",
      );
    }
    const sha = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new Uint8Array(file)),
      ),
    )
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("");
    const [v] = await q(
      "insert into public.territory_map_versions(version_label,source_label,source_sha256) values($1,$2,$3) returning id",
      [version, name, sha],
    );
    await q(
      "insert into pu_entry.drawing(version_id,digest,original) values($1,$2,$3)",
      [v.id, sha, file],
    );
    for (const [label, features] of map.layers)
      if (features.length)
        await q(
          "insert into pu_entry.layer(version_id,label,features,total) values($1,$2,$3::text::jsonb,$4)",
          [v.id, label, JSON.stringify(features), features.length],
        );
    await audit(q, id, op, {
      version,
      sha,
      skipped: map.skipped,
      points: map.points,
    });
    return { version, sha, points: map.points };
  } else if (op === "share" || op === "unshare") {
    const layer = uuid(b.layer),
      sec = code(b.sec);
    const rows = await q(
      op === "share"
        ? "insert into pu_entry.visibility(layer_id,sec) values($1,$2) returning sec"
        : "delete from pu_entry.visibility where layer_id=$1 and sec=$2 returning sec",
      [layer, sec],
    );
    requireValue(rows.length, "A relação foi alterada. Atualize a lista.");
    await audit(q, id, op, { layer, sec });
  } else throw new PublicError("Operação desconhecida.");
  return { ok: true };
}
export type Enrollment={login:string;name:string;intent:string;actor:string;provider_subject:string|null;requested_role:string|null;requested_sec:string|null;requested_unit:string|null;completed_at:string|null};
export type ProviderIdentity={id:string;email?:string;email_confirmed_at?:string;role?:string;is_anonymous?:boolean;app_metadata?:Record<string,unknown>};
async function readEnrollment(q:DB,id:string,intent:string):Promise<Enrollment>{
  const [r]=await q("select login,name,intent,actor,provider_subject,requested_role,requested_sec,requested_unit,completed_at from pu_entry.enrollment where intent=$1 and coalesce(review_actor,actor)=$2 for update",[intent,id]);
  requireValue(r&&r.provider_subject&&r.requested_role,"Cadastro sem comprovação de identidade. Preserve a pendência para revisão.");
  return r;
}
export async function reserve(q: DB, id: string, b: Input) {
  requireValue((await actor(q,id)).admin);
  const login=string(b.login,48).toLowerCase(),name=string(b.name),intent=uuid(b.intent);
  requireValue(/^[a-z][a-z0-9_]{2,47}$/.test(login),"Use de 3 a 48 letras, números ou sublinhados, começando por letra.");
  password(b.password);
  const p=await place(q,id,b);
  // The preallocated identity is generated by the server, never supplied by a client.
  const existing=await q("select intent from pu_entry.enrollment where intent=$1 and coalesce(review_actor,actor)=$2",[intent,id]);
  if(existing.length){
    const r=await readEnrollment(q,id,intent);
    requireValue(r.login===login&&r.name===name&&r.requested_role===p.role&&r.requested_sec===p.sec&&r.requested_unit===p.unit,"O cadastro mudou. Confira a reserva antes de continuar.");
    return r;
  }
  requireValue(!(await q("select 1 from pu_entry.account where login=$1",[login])).length,"Esse login já existe.");
  await q("insert into pu_entry.enrollment(login,intent,name,actor,provider_subject,requested_role,requested_sec,requested_unit) values($1,$2,$3,$4,$5,$6,$7,$8)",[login,intent,name,id,crypto.randomUUID(),p.role,p.sec,p.unit]);
  await audit(q,id,"reserve",{intent,login});
  return readEnrollment(q,id,intent);
}
export async function resume(q:DB,id:string,b:Input){
  requireValue((await actor(q,id)).admin);
  const r=await readEnrollment(q,id,uuid(b.intent));
  if(!r.completed_at)await place(q,id,{role:r.requested_role,sec:r.requested_sec,unit:r.requested_unit});
  return r;
}
export function verifiedEnrollmentIdentity(r:Enrollment,u:ProviderIdentity|undefined|null){
  requireValue(u&&u.id===r.provider_subject&&u.email===r.login+"@usuarios.matrixia.invalid"&&u.email_confirmed_at&&u.role==="authenticated"&&u.is_anonymous===false&&u.app_metadata?.matrixia_enrollment===r.intent,"O provedor não confirmou a identidade desta reserva. Preserve a pendência; não associe pelo login.");
  return u.id;
}
export async function enrollmentReceipt(q:DB,id:string,intent:string){
  requireValue((await actor(q,id)).admin);
  const r=await readEnrollment(q,id,intent);
  if(!r.completed_at)return null;
  const rows=await q("select subject from pu_entry.account where subject=$1 and login=$2",[r.provider_subject,r.login]);
  requireValue(rows.length===1,"A confirmação histórica precisa de revisão.");
  return {login:r.login,subject:r.provider_subject,alreadyConfirmed:true};
}
export async function finalize(q:DB,id:string,intent:string,u:ProviderIdentity) {
  requireValue((await actor(q,id)).admin);
  const r=await readEnrollment(q,id,intent);
  const subject=verifiedEnrollmentIdentity(r,u);
  if(r.completed_at)return enrollmentReceipt(q,id,intent);
  const p=await place(q,subject,{role:r.requested_role,sec:r.requested_sec,unit:r.requested_unit});
  requireValue(!(await q("select 1 from pu_entry.account where subject=$1 or login=$2",[subject,r.login])).length,"Já existe uma identidade municipal. Preserve a pendência para revisão.");
  await q("insert into pu_entry.account(subject,login,name) values($1,$2,$3)",[subject,r.login,r.name]);
  const [link]=await q("insert into pu_entry.placement(subject,role,sec,unit_id) values($1,$2,$3,$4) returning id",[subject,p.role,p.sec,p.unit]);
  requireValue(link?.id);
  if(p.sec)await openOrigin(q,id,subject,link.id,"Lotação funcional inicial informada no cadastro.");
  await q("update pu_entry.enrollment set completed_at=now() where intent=$1 and coalesce(review_actor,actor)=$2",[intent,id]);
  await audit(q,id,"create",{...p,intent});
  return {login:r.login,subject,alreadyConfirmed:false};
}
type ResetRequest={intent:string;subject:string;actor:string;review_actor?:string|null;completed_at:string|null};
export async function beginReset(q:DB,id:string,b:Input):Promise<ResetRequest>{
 requireValue((await actor(q,id)).admin);
 const target=uuid(b.subject),intent=uuid(b.intent);password(b.password);
 requireValue(target!==id,"Peça a outro administrador para redefinir sua senha.");
 const [account]=await q("select active,pending_reset from pu_entry.account where subject=$1 for update",[target]);
 requireValue(account,"Conta não encontrada.");
 const [old]=await q("select intent,subject,actor,review_actor,completed_at from pu_entry.password_reset where intent=$1",[intent]);
 if(old){requireValue(old.subject===target&&(old.review_actor||old.actor)===id,"Intenção de redefinição não corresponde à conta.");requireValue(old.completed_at||account.pending_reset===intent,"Redefinição precisa de revisão.");return old}
 requireValue(account.active,"A conta precisa estar ativa para iniciar uma redefinição.");
 requireValue(!account.pending_reset,"Há uma redefinição em conferência. Retome a operação original.");
 await q("insert into pu_entry.password_reset(intent,subject,actor) values($1,$2,$3)",[intent,target,id]);
 await q("update pu_entry.account set provisional=true,pending_reset=$2 where subject=$1",[target,intent]);
 return {intent,subject:target,actor:id,completed_at:null};
}
export async function lockReset(q:DB,id:string,intent:string,target:string){
 requireValue((await actor(q,id)).admin);
 requireValue(id!==target);
 const [account]=await q("select active,provisional,pending_reset from pu_entry.account where subject=$1 for update",[target]);
 const [r]=await q("select intent,subject,actor,review_actor,completed_at from pu_entry.password_reset where intent=$1 and subject=$2 and coalesce(review_actor,actor)=$3",[intent,target,id]);
 requireValue(account&&r,"Redefinição não disponível.");
 if(r.completed_at)return {alreadyConfirmed:true};
 requireValue(account.provisional&&account.pending_reset===intent,"Redefinição não está em conferência.");
 return {alreadyConfirmed:false};
}
export async function finishReset(q:DB,id:string,intent:string,target:string){
 const state=await lockReset(q,id,intent,target);
 if(state.alreadyConfirmed)return {ok:true,alreadyConfirmed:true};
 await q("update pu_entry.password_reset set completed_at=now() where intent=$1",[intent]);
 const rows=await q("update pu_entry.account set pending_reset=null where subject=$1 and pending_reset=$2 and provisional returning subject",[target,intent]);
 requireValue(rows.length===1);
 await audit(q,id,"account.password_reset",{subject:target,intent});
 return {ok:true,alreadyConfirmed:false};
}
export async function lockFirstChange(q:DB,id:string){
 const [account]=await q("select active,provisional,pending_reset from pu_entry.account where subject=$1 for update",[id]);
 requireValue(account?.active&&account.provisional&&!account.pending_reset,"A troca da senha não está disponível.");
}
export async function changed(q: DB, id: string) {
  const [u] = await q(
    "update pu_entry.account set provisional=false where subject=$1 and active and provisional and pending_reset is null returning subject",[id],
  );
  requireValue(u);
  await audit(q, id, "first_password_changed", {});
  return { ok: true };
}
