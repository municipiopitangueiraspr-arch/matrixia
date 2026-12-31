// edge/pu-jornadas-history/deploy.ts
import postgres from "npm:postgres@3.4.7";

// edge/actor-read.mjs
async function actorRead(q, subject) {
  const [a] = await q("select active,provisional,pending_reset,activation_revision::text from pu_entry.account where subject=$1", [subject]);
  const off = (state) => ({ state, admin: false, functional_ready: false });
  if (!a || !a.active || a.provisional || a.pending_reset) return off(!a ? "unlinked" : !a.active ? "inactive" : a.pending_reset ? "reset_pending" : "change");
  const placements = await q("select id,role,sec from pu_entry.placement where subject=$1", [subject]);
  if (!placements.length) return off("unlinked");
  const [o] = await q(`select o.id,o.placement_id,p.sec from pu_entry.account_origin o join pu_entry.placement p on p.id=o.placement_id and p.subject=o.subject join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject join public.municipal_secretariats s on s.code=p.sec left join public.municipal_service_units u on u.id=p.unit_id left join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code where o.subject=$1 and o.valid_until is null and h.closed_at is null and s.active and (p.unit_id is null or (u.active and u.secretariat_code=p.sec and d.active))`, [subject]);
  return { state: "ready", admin: placements.some((p) => p.role === "admin" && p.sec === null), activation_revision: a.activation_revision, functional_ready: !!o, origin: o ? { ...o, status: "verified" } : { status: "unavailable" } };
}

// edge/pu-jornadas-history/deploy.ts
var origin = "https://municipiopitangueiraspr-arch.github.io";
var project = "https://brxwdbksdcqadogjlzsj.supabase.co";
var anon = Deno.env.get("PU_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
function connect() {
  const dsn = new URL(Deno.env.get("G03_HISTORY_DSN") ?? "");
  if (!anon || Deno.env.get("SUPABASE_URL") !== project || dsn.hostname !== "db.brxwdbksdcqadogjlzsj.supabase.co" || dsn.username !== "g03_edge_history" || dsn.protocol !== "postgresql:" || dsn.pathname !== "/postgres" || dsn.search || dsn.hash || dsn.port && dsn.port !== "5432")
    throw Error("Configura\xE7\xE3o institucional inv\xE1lida");
  return postgres(dsn.href, {
    ssl: { rejectUnauthorized: true },
    prepare: false,
    max: 2,
    idle_timeout: 5,
    connect_timeout: 4
  });
}
var pool;
var uid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
Deno.serve(async (req) => {
  if (req.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  if (req.method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization,apikey,content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        Vary: "Origin"
      }
    });
  const reply = (status, data) => Response.json(data, {
    status,
    headers: {
      "cache-control": "no-store",
      "access-control-allow-origin": origin,
      vary: "Origin"
    }
  });
  if (req.method !== "POST")
    return reply(405, { error: "Hist\xF3rico indispon\xEDvel" });
  if (req.headers.get("origin") !== origin)
    return reply(403, { error: "Hist\xF3rico indispon\xEDvel" });
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return reply(401, { error: "Entre novamente" });
  let sql;
  try {
    sql = pool ??= connect();
  } catch {
    return reply(503, { error: "Conex\xE3o institucional indispon\xEDvel" });
  }
  try {
    const auth = await fetch(project + "/auth/v1/user", {
      headers: { authorization: "Bearer " + token, apikey: anon },
      redirect: "error"
    });
    if (!auth.ok) return reply(401, { error: "Sess\xE3o indispon\xEDvel" });
    const u = await auth.json();
    if (typeof u.id !== "string" || !uid.test(u.id) || u.role !== "authenticated" || u.is_anonymous !== false)
      return reply(401, { error: "Sess\xE3o indispon\xEDvel" });
    const raw = await req.text();
    if (raw.length > 1024) return reply(413, { error: "Consulta extensa" });
    const b = JSON.parse(raw);
    if (!b || Object.getPrototypeOf(b) !== Object.prototype || Object.keys(b).length !== 3 || !["admin", "secretary"].includes(b.scope) || !Number.isInteger(b.limit) || b.limit < 1 || b.limit > 25 || !(b.before === null || typeof b.before === "string" && /^[1-9][0-9]{0,18}$/.test(b.before) && BigInt(b.before) <= 9223372036854775807n))
      return reply(400, { error: "Consulta de hist\xF3rico inv\xE1lida" });
    const data = await sql.begin(
      "isolation level read committed read only",
      async (tx) => {
        await tx`select set_config('pu.writer_actor',${u.id},true),set_config('pu.history_scope',${b.scope},true)`;
        await tx`select pg_advisory_xact_lock(673012347)`;
        const q = async (s, a = []) => Array.from(await tx.unsafe(s, a));
        const me = await actorRead(q, u.id);
        if (me.state !== "ready") return null;
        const sections = await tx`select distinct p.sec
    from pu_entry.placement p join public.municipal_secretariats s on s.code=p.sec
    left join public.municipal_service_units a on a.id=p.unit_id left join public.municipal_departments d on d.code=a.department_code and d.secretariat_code=a.secretariat_code
    where p.subject=${u.id} and p.role='secretario' and p.sec is not null and s.active and(p.unit_id is null or(a.active and a.secretariat_code=p.sec and d.active)) order by p.sec`;
        const scope = b.scope === "admin" ? me.admin === true : me.functional_ready && sections.length > 0;
        if (!scope) return null;
        const allowed = sections.map((x) => x.sec);
        const rows = await tx.unsafe(
          `select e.id::text as cursor,e.happened_at,e.action,e.result,s.display_name as destination_label
     from pu_journey_candidate.audit_events e left join public.municipal_secretariats s on s.code=e.destination
     where ($1::bigint is null or e.id<$1::bigint)
     and (($2::text='admin' and e.action in('draft','publish','offer','suspend','resume_review','block','retire','withdraw')) or ($2::text='secretary' and e.destination=any($3::text[]) and e.action in('offer','grant','revoke','withdraw','suggestion_save','suggestion_remove')))
     order by e.id desc limit $4`,
          [b.before, b.scope, allowed, b.limit + 1]
        );
        const page = rows.slice(0, b.limit);
        return {
          events: page.map(({ cursor, ...r }) => r),
          next: rows.length > b.limit ? page.at(-1)?.cursor : null
        };
      }
    );
    return data === null ? reply(403, { error: "Compet\xEAncia indispon\xEDvel" }) : reply(200, data);
  } catch (e) {
    console.error(
      "History failure",
      e instanceof Error ? e.name : "unknown",
      e?.code || "no-code"
    );
    return reply(503, { error: "Hist\xF3rico n\xE3o confirmado" });
  }
});
