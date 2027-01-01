// edge/pu-jornadas-lookup/deploy.ts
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

// src/unit-registry.mjs
var unitCode = "governanca.unidade";
var acsCode = "saude.acs.territorio_visitas";
var acsRegistryCode = "saude.acs.cadastros";
var acsCareCode = "saude.acs.acompanhamentos";
var ubsCodes = ["saude.ubs.recepcao","saude.ubs.triagem","saude.ubs.consultorio","saude.ubs.painel","saude.farmacia.gestao","saude.farmacia.dispensacao","saude.vacinacao.registro","saude.vacinacao.gestao","saude.bucal.atendimento","saude.regulacao.avaliacao","saude.regulacao.agenda","saude.exames.coleta","saude.exames.resultado","saude.transporte.gestao","saude.transporte.motorista","saude.psicologia.atendimento","saude.fisioterapia.atendimento","saude.nutricao.atendimento","saude.ace.territorio_vigilancia","saude.vigilancia.entomologia","saude.vigilancia.notificacao","saude.vigilancia.investigacao","saude.vigilancia.sanitaria.cadastro","saude.vigilancia.sanitaria.inspecao","saude.ubs.enfermagem"];
var has = (code, v) => [unitCode,acsCode,acsRegistryCode,acsCareCode,...ubsCodes].includes(code) && v === 1;
var unitRegistry = Object.freeze({
  list: () => [
    { code: unitCode, version: 1, label: "Consultar minha unidade de atua\xE7\xE3o" },
    { code: acsCode, version: 1, label: "ACS: meu território e visitas" },
    { code: acsRegistryCode, version: 1, label: "ACS: cadastros da microárea" },
    { code: acsCareCode, version: 1, label: "ACS: acompanhamentos e busca ativa" },
    { code: ubsCodes[0], version: 1, label: "UBS: recepção e agenda" },
    { code: ubsCodes[1], version: 1, label: "UBS: triagem de enfermagem" },
    { code: ubsCodes[2], version: 1, label: "UBS: chamadas e consultas" },
    { code: ubsCodes[3], version: 1, label: "UBS: painel de chamadas" },
    { code: ubsCodes[4], version: 1, label: "Farmácia: gestão de medicamentos e estoque" },
    { code: ubsCodes[5], version: 1, label: "Farmácia: dispensação" },
    { code: ubsCodes[6], version: 1, label: "Sala de vacinação: aplicação e acompanhamento" },
    { code: ubsCodes[7], version: 1, label: "Vacinação: catálogo e estoque" },
    { code: ubsCodes[8], version: 1, label: "Saúde Bucal: atendimento odontológico" },
    { code: ubsCodes[9], version: 1, label: "Regulação: avaliação profissional" },
    { code: ubsCodes[10], version: 1, label: "Regulação: agenda e acompanhamento" },
    { code: ubsCodes[11], version: 1, label: "Exames: coleta" },
    { code: ubsCodes[12], version: 1, label: "Exames: resultados" },
    { code: ubsCodes[13], version: 1, label: "Transporte Sanitário: organização de viagens" },
    { code: ubsCodes[14], version: 1, label: "Transporte Sanitário: motorista" },
    { code: ubsCodes[15], version: 1, label: "Psicologia: atendimentos" },
    { code: ubsCodes[16], version: 1, label: "Fisioterapia: atendimentos" },
    { code: ubsCodes[17], version: 1, label: "Nutrição: atendimentos" },
    { code: ubsCodes[18], version: 1, label: "ACE: território e vigilância de endemias" },
    { code: ubsCodes[19], version: 1, label: "Vigilância: análise entomológica" },
    { code: ubsCodes[20], version: 1, label: "Vigilância: notificação de agravo" },
    { code: ubsCodes[21], version: 1, label: "Vigilância: investigação epidemiológica" },
    { code: ubsCodes[22], version: 1, label: "Vigilância Sanitária: cadastro de estabelecimentos" },
    { code: ubsCodes[23], version: 1, label: "Vigilância Sanitária: inspeções e retornos" },
    { code: ubsCodes[24], version: 1, label: "UBS: atendimento de enfermagem" }
  ],
  has,
  contract: (code, v) => has(code, v) ? code + ".v1" : null,
  authorize: ({ code, version, resource, destination }) => has(code, version) && typeof resource === "string" && !!destination && (code === unitCode || destination === "saude_vigilancia_sanitaria")
});

// edge/pu-jornadas-lookup/deploy.ts
var origin = "https://municipiopitangueiraspr-arch.github.io";
var project = "https://brxwdbksdcqadogjlzsj.supabase.co";
var anon = Deno.env.get("PU_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
function connect() {
  const dsn = new URL(Deno.env.get("G03_LOOKUP_DSN") ?? "");
  if (!anon || Deno.env.get("SUPABASE_URL") !== project || dsn.hostname !== "db.brxwdbksdcqadogjlzsj.supabase.co" || dsn.username !== "g03_edge_lookup" || dsn.protocol !== "postgresql:" || dsn.pathname !== "/postgres" || dsn.search || dsn.hash || dsn.port && dsn.port !== "5432")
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
try {
 const db = pool ??= connect();
 const [check] = await db.unsafe("select current_user as identity, pu_journey_candidate.pu_ready() as ready");
 console.info("G03_SELFTEST_lookup:"+(check.identity==="g03_edge_lookup" && check.ready===false?"OK":"CONFIG"));
} catch(e){console.error("G03_SELFTEST_lookup:"+String(e.code||e.name).replace(/[^a-zA-Z_0-9]/g,"").slice(0,45))}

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
    return reply(405, { error: "Consulta indispon\xEDvel" });
  if (req.headers.get("origin") !== origin)
    return reply(403, { error: "Consulta indispon\xEDvel" });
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
    if (raw.length > 2048) return reply(413, { error: "Consulta extensa" });
    const b = JSON.parse(raw);
    if (!b || Object.getPrototypeOf(b) !== Object.prototype || !(Object.keys(b).length === 3 && b.purpose === void 0 || Object.keys(b).length === 4 && b.purpose === "history") || typeof b.offer_id !== "string" || !uid.test(b.offer_id) || typeof b.resource_id !== "string" || !uid.test(b.resource_id) || typeof b.login !== "string" || !/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(b.login))
      return reply(400, { error: "Informe o login completo e a unidade." });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const historical = b.purpose === "history";
    const registry = unitRegistry;
    const found = await sql.begin(
      "isolation level read committed read only",
      async (tx) => {
        await tx`select set_config('pu.writer_actor',${u.id},true),set_config('pu.lookup_login','',true),set_config('pu.lookup_target','',true),set_config('pu.lookup_offer','',true),set_config('pu.lookup_resource','',true)`;
        await tx`select pg_advisory_xact_lock(673012347)`;
        const q = async (s, a = []) => Array.from(await tx.unsafe(s, a));
        const me = await actorRead(q, u.id);
        if (me.state !== "ready" || !me.functional_ready) return null;
        const [offer] = await tx`select o.code,o.version,o.destination,v.contract_key,(o.withdrawn_at is null and o.starts_at<=${now}::timestamptz and ${now}::timestamptz<o.ends_at and o.review_generation=c.review_generation and not c.blocked and not v.blocked and c.state in('published','updating')) as available
      from pu_journey_candidate.offers o join pu_journey_candidate.catalog c on c.code=o.code join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version
      join pu_journey_candidate.offer_resources r on r.offer_id=o.id join public.municipal_service_units un on un.id=r.resource_id and un.secretariat_code=o.destination and un.department_code=r.department_code
      join public.municipal_departments d on d.code=un.department_code and d.secretariat_code=un.secretariat_code join public.municipal_secretariats s on s.code=o.destination
      where o.id=${b.offer_id} and r.resource_id=${b.resource_id} and un.active and d.active and s.active
      and exists(select 1 from pu_entry.placement p left join public.municipal_service_units a on a.id=p.unit_id left join public.municipal_departments z on z.code=a.department_code and z.secretariat_code=a.secretariat_code where p.subject=${u.id} and p.role='secretario' and p.sec=o.destination and (p.unit_id is null or(a.active and a.secretariat_code=p.sec and z.active)))`;
        if (!offer || !historical && !offer.available || !registry.has(offer.code, offer.version) || registry.contract?.(offer.code, offer.version) !== offer.contract_key)
          return null;
        await tx`select set_config('pu.lookup_login',${b.login},true)`;
        const [target] = await tx`select subject,name,login from pu_entry.account where login=${b.login} and active and not provisional and pending_reset is null and subject<>${u.id} limit 1`;
        if (!target) return { recipient: null };
        await tx`select set_config('pu.lookup_target',${target.subject},true)`;
        const ctx = await actorRead(q, target.subject);
        if (ctx.state !== "ready" || !ctx.functional_ready || !ctx.origin?.id || !historical && !await registry.authorize({
          subject: target.subject,
          code: offer.code,
          version: offer.version,
          destination: offer.destination,
          resource: b.resource_id
        }))
          return { recipient: null };
        const [sec] = await tx`select display_name from public.municipal_secretariats where code=${ctx.origin.sec} and active`;
        if (!sec) return { recipient: null };
        await tx`select set_config('pu.lookup_offer',${b.offer_id},true),set_config('pu.lookup_resource',${b.resource_id},true)`;
        if (historical) {
          const records = await tx`select id,starts_at,ends_at,revoked_at from pu_journey_candidate.assignments where offer_id=${b.offer_id} and resource_id=${b.resource_id} and recipient=${target.subject} order by starts_at desc,id desc limit 26`;
          if (!records.length) return { recipient: null };
          const page = records.slice(0, 25);
          const events = await tx`select happened_at,action,result from pu_journey_candidate.audit_events where assignment_id=any(${page.map((x) => x.id)}::uuid[]) order by id desc limit 26`;
          return {
            recipient: {
              subject: target.subject,
              name: target.name,
              login: target.login,
              origin_id: ctx.origin.id,
              activation_revision: ctx.activation_revision,
              origin_label: sec.display_name
            },
            assignments: page.filter((x) => !x.revoked_at).map(({ revoked_at, ...x }) => x),
            history: events.slice(0, 25),
            history_more: records.length > 25 || events.length > 25,
            available: false
          };
        }
        const assignments = await tx`select id,starts_at,ends_at from pu_journey_candidate.assignments where offer_id=${b.offer_id} and resource_id=${b.resource_id} and recipient=${target.subject} and revoked_at is null order by starts_at,id`;
        return {
          recipient: {
            subject: target.subject,
            name: target.name,
            login: target.login,
            origin_id: ctx.origin.id,
            activation_revision: ctx.activation_revision,
            origin_label: sec.display_name
          },
          assignments
        };
      }
    );
    return found === null ? reply(403, { error: "Oferta ou compet\xEAncia indispon\xEDvel" }) : reply(200, found);
  } catch (e) {
    console.error(
      "Lookup failure",
      e instanceof Error ? e.name : "unknown",
      e?.code || "no-code"
    );
    return reply(503, { error: "Consulta n\xE3o confirmada" });
  }
});
