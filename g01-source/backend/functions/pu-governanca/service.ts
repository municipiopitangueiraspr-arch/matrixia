import { parseDxf } from "./dxf.ts";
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
export async function actor(q: DB, subject: string) {
  const [me] = await q(
    "select subject,name,active,provisional from pu_entry.account where subject=$1 for share",
    [subject],
  );
  if (!me || !me.active || me.provisional)
    return {
      state: !me ? "unlinked" : !me.active ? "inactive" : "change",
      admin: false,
      name: "",
      secs: [] as string[],
    };
  const p = await q(
    "select role,sec from pu_entry.placement where subject=$1 for share",
    [subject],
  );
  return {
    name: me.name,
    state: "ready",
    admin: p.some((x) => x.role === "admin"),
    secs: p.map((x) => x.sec).filter(Boolean) as string[],
  };
}
async function audit(q: DB, id: string, action: string, info: Input) {
  await q(
    "insert into pu_entry.event(actor,action,info) values($1,$2,$3::jsonb)",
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
  const members = r.kind==="section" ? await q("select distinct a.name,p.role,a.active from pu_entry.placement p join pu_entry.account a on a.subject=p.subject where p.sec=$1 order by a.name,p.role",[r.code]) :
    r.kind==="department" ? await q(`select distinct a.name,p.role,a.active from pu_entry.placement p join pu_entry.account a on a.subject=p.subject where p.sec=$1 and (exists(select 1 from pu_entry.mia_scope m where m.placement=p.id and m.dept=$2) or exists(select 1 from public.municipal_service_units u where u.id=p.unit_id and u.secretariat_code=$1 and u.department_code=$2)) order by a.name,p.role`,[r.sec,r.code]) :
    await q("select distinct a.name,p.role,a.active from pu_entry.placement p join pu_entry.account a on a.subject=p.subject where p.unit_id=$1 order by a.name,p.role",[r.id]);
  const history=await q(`select e.happened,e.action,coalesce(a.name,'Servidor não identificado') as actor,e.info->>'name' as name,e.info->>'acronym' as acronym,e.info->'active' as active,e.info->'before' as before
   from pu_entry.event e left join pu_entry.account a on a.subject=e.actor
   where e.info->>'code'=$1 and ((e.action=$2) or (e.action in ('org.edit','org.status') and e.info->>'kind'=$2)) and (e.info->>'sec') is not distinct from $3::text
   order by e.happened desc,e.id desc limit 40`,[r.code,r.kind,r.sec]);
  return {members,history};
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
  if (op === "context") return ctx;
  requireValue(ctx.state === "ready");
  if (op === "layers")
    return q(
      `select l.id,l.label,l.total,v.version_label as version,
 array(select sec from pu_entry.visibility x where x.layer_id=l.id and ($1 or x.sec=any(array(select jsonb_array_elements_text($2::jsonb))))) as scopes
 from pu_entry.layer l join public.territory_map_versions v on v.id=l.version_id
 where $1 or exists(select 1 from pu_entry.visibility x where x.layer_id=l.id and x.sec=any(array(select jsonb_array_elements_text($2::jsonb))))
 order by v.registered_at desc,l.label`,
      [ctx.admin, JSON.stringify(ctx.secs)],
    );
  if (op === "geometry") {
    const [r] = await q(
      "select features from pu_entry.layer l where id=$1 and ($2 or exists(select 1 from pu_entry.visibility x where x.layer_id=l.id and x.sec=any(array(select jsonb_array_elements_text($3::jsonb)))))",
      [uuid(b.layer), ctx.admin, JSON.stringify(ctx.secs)],
    );
    requireValue(r);
    return r;
  }
  requireValue(ctx.admin);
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
        "select subject,name,login,provisional,active from pu_entry.account order by name,login",
      ),
      roles: await q(
        "select id,subject,role,sec,unit_id as unit from pu_entry.placement order by role",
      ),
      pending: await q(
        "select login,name from pu_entry.enrollment order by created_at",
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
    await q(
      "insert into pu_entry.placement(subject,role,sec,unit_id) values($1,$2,$3,$4)",
      [target, p.role, p.sec, p.unit],
    );
    await audit(q, id, op, p);
  } else if (op === "remove") {
    const [old] = await q(
      "delete from pu_entry.placement where id=$1 and subject<>$2 returning *",
      [uuid(b.id), id],
    );
    requireValue(old);
    await audit(q, id, op, old);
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
          "insert into pu_entry.layer(version_id,label,features,total) values($1,$2,$3::jsonb,$4)",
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
export async function reserve(q: DB, id: string, b: Input) {
  requireValue((await actor(q, id)).admin);
  const login = string(b.login, 48).toLowerCase(),
    name = string(b.name),
    intent = uuid(b.intent);
  requireValue(
    /^[a-z][a-z0-9_]{2,47}$/.test(login),
    "Use de 3 a 48 letras, números ou sublinhados, começando por letra.",
  );
  password(b.password);
  requireValue(
    !(await q("select 1 from pu_entry.account where login=$1", [login])).length,
    "Esse login já existe.",
  );
  await place(q, id, b);
  await q(
    "insert into pu_entry.enrollment(login,intent,name,actor) values($1,$2,$3,$4)",
    [login, intent, name, id],
  );
  await audit(q, id, "reserve", { intent, login });
  return { login, name, intent };
}
export async function finalize(q: DB, id: string, b: Input, subject: string) {
  requireValue((await actor(q, id)).admin);
  const [r] = await q(
    "delete from pu_entry.enrollment where intent=$1 and actor=$2 returning login,name",
    [uuid(b.intent), id],
  );
  requireValue(r);
  const p = await place(q, uuid(subject), b);
  await q("insert into pu_entry.account(subject,login,name) values($1,$2,$3)", [
    subject,
    r.login,
    r.name,
  ]);
  await q(
    "insert into pu_entry.placement(subject,role,sec,unit_id) values($1,$2,$3,$4)",
    [subject, p.role, p.sec, p.unit],
  );
  await audit(q, id, "create", p);
  return { login: r.login, subject };
}
export async function changed(q: DB, id: string) {
  const [u] = await q(
    "update pu_entry.account set provisional=false where subject=$1 and active and provisional returning subject",
    [id],
  );
  requireValue(u);
  await audit(q, id, "first_password_changed", {});
  return { ok: true };
}
