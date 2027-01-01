// edge/pu-jornadas-private/deploy.ts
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

// pu-candidate/management-core.mjs
var uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
var epoch = /^(0|[1-9][0-9]{0,18})$/;
var text = (s, n) => typeof s === "string" && s === s.trim() && s.length > 0 && s.length <= n;
var id = (x) => typeof x === "string" && uuid.test(x);
var check = (ok, why = "negado") => {
  if (!ok) throw Error(why);
};
var fields = {
  draft: ["intent", "code", "version", "contract_key", "label"],
  publish: ["intent", "code", "version", "confirmed"],
  offer: ["intent", "code", "version", "destination", "resources", "starts_at", "ends_at", "confirmed"],
  grant: ["intent", "offer_id", "resource_id", "recipient", "origin_id", "activation_revision", "starts_at", "ends_at", "reason", "confirmed"],
  revoke: ["intent", "assignment_id", "reason", "confirmed"],
  suspend: ["intent", "code", "version", "reason", "confirmed"],
  resume_review: ["intent", "code", "version", "reason", "confirmed"],
  block: ["intent", "code", "version", "reason", "confirmed"],
  retire: ["intent", "code", "version", "reason", "confirmed"],
  withdraw: ["intent", "offer_id", "reason", "confirmed"],
  suggestion_save: ["intent", "offer_id", "resource_id", "job_label", "confirmed"],
  suggestion_remove: ["intent", "suggestion_id", "reason", "confirmed"],
  suggestion_list: ["destination", "job_label"],
  unit_info: ["assignment_id"],
  desk: [],
  manage_summary: [],
  receipt: ["intent"],
  close_intent: ["intent", "operation", "confirmed"]
};
var refusalReasons = /* @__PURE__ */ new Set(["solicitacao", "conta", "catalogo", "implementacao", "versao", "competencia", "escopo", "origem", "dominio", "prazo", "concessao", "revogacao", "sobreposicao", "intencao", "confirmacao", "conflito"]);
var isPrivateRefusal = (e) => e instanceof Error && refusalReasons.has(e.message);
async function recordPrivateOutcome({ transaction, subject, op, error, clock = () => /* @__PURE__ */ new Date() }) {
  check(id(subject) && Object.hasOwn(fields, op), "solicitacao");
  const outcome = isPrivateRefusal(error) ? "denied" : "unknown";
  const now = clock();
  check(now instanceof Date && Number.isFinite(+now), "relogio");
  await transaction((q) => q("insert into pu_journey_candidate.audit_events(happened_at,actor,action,result) values($1,$2,$3,$4)", [now.toISOString(), subject, "request_" + op, outcome]));
  return outcome;
}
var mutations = /* @__PURE__ */ new Set(["draft", "publish", "offer", "grant", "revoke", "suspend", "resume_review", "block", "retire", "withdraw", "suggestion_save", "suggestion_remove"]);
var canonical = (b) => JSON.stringify(b, (_, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
async function hash(op, b) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical([op, b])));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
}
function period(b) {
  const parse = (s) => {
    check(typeof s === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s.replace("Z", ".000Z"), "prazo");
    return +new Date(s);
  };
  const a = parse(b.starts_at), z = parse(b.ends_at);
  check(a < z, "prazo");
  return [a, z];
}
function result(r, replayed = false) {
  if (!r) return null;
  const base = { intent: r.intent, operation: r.management_action, replayed };
  return r.catalog_code ? { ...base, code: r.catalog_code, version: r.catalog_version } : r.offer_id ? { ...base, id: r.offer_id } : r.suggestion_id ? { ...base, id: r.suggestion_id } : { ...base, id: r.assignment_id };
}
function createPrivateManagement({ transaction, actor, registry, clock = () => /* @__PURE__ */ new Date(), coordination = null }) {
  check(typeof transaction === "function" && typeof actor === "function" && typeof registry?.has === "function" && typeof registry?.authorize === "function", "configuracao");
  const implemented = (c, v, k) => registry.has(c, v) === true && typeof registry.contract === "function" && registry.contract(c, v) === k;
  async function call(subject, op, b = {}) {
    check(id(subject) && Object.hasOwn(fields, op) && b && Object.getPrototypeOf(b) === Object.prototype && Object.keys(b).length === fields[op].length && Object.keys(b).every((k) => fields[op].includes(k)), "solicitacao");
    b = structuredClone(b);
    if (!["unit_info", "desk", "manage_summary", "suggestion_list"].includes(op)) check(id(b.intent), "intencao");
    if (["publish", "offer", "grant", "revoke", "suspend", "resume_review", "block", "retire", "withdraw", "suggestion_save", "suggestion_remove"].includes(op)) check(b.confirmed === true, "confirmacao");
    if (op === "close_intent") check(b.confirmed === true && mutations.has(b.operation), "confirmacao");
    return transaction(async (q) => {
      if (coordination !== null) {
        check(typeof coordination === "function", "configuracao");
        await coordination(q);
      }
      const one = async (s, a2 = []) => (await q(s, a2))[0];
      const now = clock();
      check(now instanceof Date && Number.isFinite(+now), "relogio");
      if (!["unit_info", "desk", "manage_summary", "receipt", "suggestion_list"].includes(op) && coordination === null) {
        const accounts = op === "grant" ? [subject, b.recipient] : [subject];
        check(accounts.every(id), "conta");
        await q("select subject from pu_entry.account where subject=any($1::uuid[]) order by subject for update", [Array.from(new Set(accounts)).sort()]);
      }
      async function verifiedOrigin(who, ctx) {
        if (ctx.state !== "ready" || ctx.functional_ready !== true || ctx.origin?.status !== "verified" || !id(ctx.origin.id) || !id(ctx.origin.placement_id) || !epoch.test(ctx.activation_revision)) return null;
        return await one(`select o.id,o.placement_id,p.sec
      from pu_entry.account_origin o join pu_entry.placement p on p.id=o.placement_id and p.subject=o.subject
      join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject
      join public.municipal_secretariats s on s.code=p.sec
      left join public.municipal_service_units u on u.id=p.unit_id
      left join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code
      where o.subject=$1 and o.id=$2 and o.placement_id=$3 and o.valid_until is null and h.closed_at is null and s.active is true
      and(p.unit_id is null or(u.active is true and u.secretariat_code=p.sec and d.active is true))`, [who, ctx.origin.id, ctx.origin.placement_id]) || null;
      }
      const me = await actor(q, subject), origin2 = await verifiedOrigin(subject, me);
      const admin = me.state === "ready" && me.admin === true;
      async function manages(dest2) {
        return !!origin2 && !!await one(`select 1 from pu_entry.placement p join public.municipal_secretariats s on s.code=p.sec
      left join public.municipal_service_units u on u.id=p.unit_id left join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code
      where p.subject=$1 and p.role='secretario' and p.sec=$2 and s.active is true and(p.unit_id is null or(u.active is true and u.secretariat_code=p.sec and d.active is true))`, [subject, dest2]);
      }
      async function resource(r2, dest2) {
        return await one(`select u.id,u.department_code from public.municipal_service_units u join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code join public.municipal_secretariats s on s.code=u.secretariat_code where u.id=$1 and u.secretariat_code=$2 and u.active and d.active and s.active${coordination === null ? " for share of u,d,s" : ""}`, [r2, dest2]);
      }
      if (op === "desk" || op === "unit_info") {
        const detail = op === "unit_info";
        if (detail) check(id(b.assignment_id) && origin2, "competencia");
        if (!origin2) return { state: me.state, actions: [] };
        const rows = await q(`select u.department_code,u.display_name as unit_name,s.display_name as section_name,a.id,a.resource_id,a.origin_id,a.employment_id,a.activation_revision::text,a.origin_destination_snapshot,o.destination,o.code,o.version,v.contract_key
      from pu_journey_candidate.assignments a join pu_journey_candidate.offers o on o.id=a.offer_id
      join pu_journey_candidate.offer_resources r on r.offer_id=a.offer_id and r.resource_id=a.resource_id
      join public.municipal_service_units u on u.id=r.resource_id and u.secretariat_code=o.destination and u.department_code=r.department_code
      join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code join public.municipal_secretariats s on s.code=o.destination
      join pu_journey_candidate.catalog c on c.code=o.code join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version
      where a.recipient=$1 and ($3::uuid is null or a.id=$3) and a.revoked_at is null and o.withdrawn_at is null and not c.blocked and not v.blocked
      and c.state in ('published','updating') and o.review_generation=c.review_generation and u.active and d.active and s.active and a.starts_at<=$2 and $2<a.ends_at and o.starts_at<=$2 and $2<o.ends_at
      order by o.destination,o.code,a.id`, [subject, now.toISOString(), detail ? b.assignment_id : null]);
        const actions = [];
        for (const r2 of rows) if (r2.origin_id === origin2.id && r2.employment_id === origin2.placement_id && r2.origin_destination_snapshot === origin2.sec && r2.activation_revision === me.activation_revision && implemented(r2.code, r2.version, r2.contract_key) && await registry.authorize({ subject, code: r2.code, version: r2.version, destination: r2.destination, resource: r2.resource_id }) === true) actions.push({ ...r2.code === unitCode ? { unit_name: r2.unit_name, section_name: r2.section_name } : {}, assignment_id: r2.id, destination: r2.destination, resource_id: r2.resource_id, code: r2.code, version: r2.version });
        if (detail) {
          check(actions.length === 1 && actions[0].code === unitCode, "competencia");
          return { ...actions[0], department: rows[0].department_code, as_of: now.toISOString() };
        }
        return { state: me.state, actions };
      }
      check(me.state === "ready", "conta");
      if (op === "manage_summary") {
        const managed = [];
        if (origin2) {
          for (const p of await q("select distinct sec from pu_entry.placement where subject=$1 and role='secretario' and sec is not null order by sec", [subject])) if (await manages(p.sec)) managed.push(p.sec);
        }
        check(admin || managed.length > 0, "competencia");
        const catalog = [];
        if (admin) for (const r2 of await q(`select c.code,c.state,c.current_version,c.blocked,v.version,v.label,v.contract_key,v.blocked as version_blocked
      from pu_journey_candidate.catalog c join pu_journey_candidate.versions v on v.code=c.code order by c.code,v.version`)) {
          if (implemented(r2.code, r2.version, r2.contract_key)) catalog.push({ code: r2.code, state: r2.state, current_version: r2.current_version, version: r2.version, label: r2.label, available: !r2.blocked && !r2.version_blocked });
        }
        const offers = [], secretary_offers = [];
        for (const r2 of await q(`select o.id,o.code,o.version,o.destination,o.starts_at,o.ends_at,o.withdrawn_at,v.label,v.contract_key,c.blocked,v.blocked as version_blocked,c.state,o.review_generation=c.review_generation as current_generation
      from pu_journey_candidate.offers o join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version join pu_journey_candidate.catalog c on c.code=o.code
      where ($1::boolean or o.destination=any($2::text[])) order by o.destination,o.id`, [admin, managed])) {
          if (!implemented(r2.code, r2.version, r2.contract_key)) continue;
          const resources = await q("select resource_id from pu_journey_candidate.offer_resources where offer_id=$1 order by resource_id", [r2.id]);
          let count = 0;
          for (const x of resources) if (await resource(x.resource_id, r2.destination)) count++;
          offers.push({ label: r2.label, version: r2.version, destination: r2.destination, starts_at: r2.starts_at, ends_at: r2.ends_at, active_units: count, available: r2.current_generation && !r2.withdrawn_at && !r2.blocked && !r2.version_blocked && ["published", "updating"].includes(r2.state) && +new Date(r2.starts_at) <= +now && +now < +new Date(r2.ends_at) && count > 0 });
          if (managed.includes(r2.destination)) {
            const units = await q(`select u.id,u.display_name from pu_journey_candidate.offer_resources r join public.municipal_service_units u on u.id=r.resource_id and u.department_code=r.department_code join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code join public.municipal_secretariats s on s.code=u.secretariat_code where r.offer_id=$1 and u.secretariat_code=$2 and u.active and d.active and s.active order by u.display_name,u.id`, [r2.id, r2.destination]);
            const dest2 = await one("select display_name from public.municipal_secretariats where code=$1 and active", [r2.destination]);
            if (dest2?.display_name) secretary_offers.push({ id: r2.id, label: r2.label, version: r2.version, destination: dest2.display_name, destination_code: r2.destination, available: offers.at(-1).available, starts_at: r2.starts_at, ends_at: r2.ends_at, units: units.filter((x) => x.display_name).map((x) => ({ id: x.id, label: x.display_name })) });
          }
        }
        const draft_options = [], destinations = [], lifecycle_options = [], withdraw_options = [], managed_destinations = [];
        for (const code of managed) {
          const row = await one("select display_name from public.municipal_secretariats where code=$1 and active", [code]);
          if (row?.display_name) managed_destinations.push({ code, label: row.display_name });
        }
        if (admin) {
          for (const v2 of catalog) {
            if (v2.version === v2.current_version && !["retired"].includes(v2.state)) {
              const row = { code: v2.code, version: v2.version, label: v2.label, state: v2.state };
              if (v2.available && ["published", "updating"].includes(v2.state)) lifecycle_options.push({ ...row, op: "suspend" });
              if (v2.available && v2.state === "suspended") lifecycle_options.push({ ...row, op: "resume_review" });
              if (["published", "updating", "suspended"].includes(v2.state)) lifecycle_options.push({ ...row, op: "retire" });
            }
            if (v2.version <= (v2.current_version ?? 0) && v2.state !== "retired" && v2.available) lifecycle_options.push({ code: v2.code, version: v2.version, label: v2.label, state: v2.state, op: "block" });
          }
          for (const o2 of await q(`select o.id,o.code,o.version,o.destination,v.label,v.contract_key,s.display_name as destination_label from pu_journey_candidate.offers o join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version join public.municipal_secretariats s on s.code=o.destination where o.withdrawn_at is null order by o.destination,o.id`)) {
            if (implemented(o2.code, o2.version, o2.contract_key)) withdraw_options.push({ id: o2.id, label: o2.label, version: o2.version, destination: o2.destination_label || "Secretaria" });
          }
          for (const x of typeof registry.list === "function" ? registry.list() : []) {
            const k = registry.contract?.(x.code, x.version);
            if (!text(x.code, 100) || !Number.isInteger(x.version) || x.version <= 0 || !text(x.label, 100) || !text(k, 160) || !implemented(x.code, x.version, k)) continue;
            const c2 = await one("select state,current_version,blocked from pu_journey_candidate.catalog where code=$1", [x.code]);
            if (!c2 && x.version === 1 || c2?.state === "published" && !c2.blocked && x.version === c2.current_version + 1) draft_options.push({ code: x.code, version: x.version, label: x.label, contract_key: k });
          }
          for (const s of await q("select code,display_name from public.municipal_secretariats where active order by display_name,code")) {
            const units = await q(`select u.id,u.display_name from public.municipal_service_units u join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code where u.secretariat_code=$1 and u.active and d.active order by u.display_name,u.id`, [s.code]);
            if (units.length && s.display_name) destinations.push({ code: s.code, label: s.display_name, units: units.filter((u) => u.display_name).map((u) => ({ id: u.id, label: u.display_name })) });
          }
        }
        return { admin, managed, catalog, offers, draft_options, destinations, secretary_offers, lifecycle_options, withdraw_options, managed_destinations, as_of: now.toISOString() };
      }
      const jobKey = (label) => {
        check(text(label, 80) && label.length >= 2 && !/[\u0000-\u001f\u007f]/.test(label), "solicitacao");
        const key = label.normalize("NFKC").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
        check(text(key, 80) && key.length >= 2, "solicitacao");
        return key;
      };
      async function suggestionAvailability(offerId, resourceId, destination) {
        const o2 = await one("select * from pu_journey_candidate.offers where id=$1", [offerId]);
        if (!o2 || o2.destination !== destination) return null;
        const c2 = await one("select * from pu_journey_candidate.catalog where code=$1", [o2.code]), v2 = await one("select * from pu_journey_candidate.versions where code=$1 and version=$2", [o2.code, o2.version]);
        if (!c2 || !v2 || !implemented(o2.code, o2.version, v2.contract_key)) return null;
        const r2 = await resource(resourceId, destination), offered = await one("select department_code from pu_journey_candidate.offer_resources where offer_id=$1 and resource_id=$2", [offerId, resourceId]);
        const [label] = await q("select display_name from public.municipal_service_units where id=$1", [resourceId]);
        return { o: o2, v: v2, label: label?.display_name || "Unidade", available: !!(r2 && offered && r2.department_code === offered.department_code && o2.review_generation === c2.review_generation && !o2.withdrawn_at && !c2.blocked && !v2.blocked && ["published", "updating"].includes(c2.state) && +new Date(o2.starts_at) <= +now && +now < +new Date(o2.ends_at)) };
      }
      if (op === "suggestion_list") {
        check(text(b.destination, 80) && await manages(b.destination), "competencia");
        const key = jobKey(b.job_label);
        if (typeof registry.list === "function" && registry.list().length === 0) return { suggestions: [], more: false };
        const raw = await q("select id,job_label,offer_id,resource_id,created_at from pu_journey_candidate.role_suggestions where destination=$1 and job_key=$2 and retired_at is null order by created_at desc,id limit 26", [b.destination, key]);
        const rows = [];
        for (const item of raw.slice(0, 25)) {
          const s = await suggestionAvailability(item.offer_id, item.resource_id, b.destination);
          if (s) rows.push({ id: item.id, job_label: item.job_label, label: s.v.label, version: s.o.version, unit_label: s.label, available: s.available });
        }
        return { suggestions: rows, more: raw.length > 25 };
      }
      const old = await one("select intent,management_action,request_hash,catalog_code,catalog_version,offer_id,assignment_id,suggestion_id from pu_journey_candidate.receipts where actor=$1 and intent=$2", [subject, b.intent]);
      if (op === "receipt" || op === "close_intent") {
        if (old) {
          if (op === "close_intent") check(old.management_action === b.operation, "conflito");
          return { completed: true, operation: old.management_action };
        }
        const closed = await one("select operation from pu_journey_candidate.intent_closures where actor=$1 and intent=$2", [subject, b.intent]);
        if (closed) {
          if (op === "close_intent") check(closed.operation === b.operation, "conflito");
          return { completed: false, closed: true, operation: closed.operation };
        }
        if (op === "receipt") return { completed: false };
        await q("insert into pu_journey_candidate.intent_closures(actor,intent,operation,closed_at) values($1,$2,$3,$4)", [subject, b.intent, b.operation, now.toISOString()]);
        return { completed: false, closed: true, operation: b.operation };
      }
      const request_hash = await hash(op, b);
      if (old) {
        check(old.management_action === op && old.request_hash === request_hash, "conflito");
        return result(old, true);
      }
      check(!await one("select 1 from pu_journey_candidate.intent_closures where actor=$1 and intent=$2", [subject, b.intent]), "conflito");
      let c = null, v = null, o = null, a = null, dest = null, out = {};
      if (op === "draft" || op === "publish" || op === "offer") {
        check(admin && text(b.code, 100) && Number.isInteger(b.version) && b.version > 0, "catalogo");
        c = await one("select * from pu_journey_candidate.catalog where code=$1" + (coordination === null ? " for update" : ""), [b.code]);
        if (op === "draft") {
          check(text(b.label, 100) && text(b.contract_key, 160) && implemented(b.code, b.version, b.contract_key), "implementacao");
          check(!c && b.version === 1 || c?.state === "published" && !c.blocked && b.version === c.current_version + 1, "versao");
          if (!c) await q("insert into pu_journey_candidate.catalog(code,state) values($1,'development')", [b.code]);
          else await q("update pu_journey_candidate.catalog set state='updating' where code=$1", [b.code]);
          await q("insert into pu_journey_candidate.versions(code,version,label,contract_key) values($1,$2,$3,$4)", [b.code, b.version, b.label, b.contract_key]);
          out = { catalog_code: b.code, catalog_version: b.version };
        } else {
          v = await one("select * from pu_journey_candidate.versions where code=$1 and version=$2" + (coordination === null ? " for share" : ""), [b.code, b.version]);
          check(c && v && !c.blocked && !v.blocked && implemented(b.code, b.version, v.contract_key), "implementacao");
          if (op === "publish") {
            check(["development", "updating"].includes(c.state) && b.version === (c.current_version ?? 0) + 1, "versao");
            await q("update pu_journey_candidate.catalog set state='published',current_version=$2 where code=$1", [b.code, b.version]);
            out = { catalog_code: b.code, catalog_version: b.version };
          } else {
            check(["published", "updating"].includes(c.state) && b.version === c.current_version && text(b.destination, 80), "versao");
            check(b.code === unitCode || b.destination === "saude_vigilancia_sanitaria", "escopo");
            const [, end] = period(b);
            check(end > +now, "prazo");
            check(Array.isArray(b.resources) && b.resources.length > 0 && b.resources.length <= 100 && b.resources.every(id) && new Set(b.resources).size === b.resources.length, "escopo");
            const list = [];
            for (const r2 of [...b.resources].sort()) {
              const row = await resource(r2, b.destination);
              check(row, "escopo");
              list.push(row);
            }
            const offer_id = crypto.randomUUID();
            dest = b.destination;
            await q("insert into pu_journey_candidate.offers(id,code,version,destination,starts_at,ends_at,created_by,review_generation) values($1,$2,$3,$4,$5,$6,$7,$8)", [offer_id, b.code, b.version, dest, b.starts_at, b.ends_at, subject, c.review_generation]);
            for (const row of list) await q("insert into pu_journey_candidate.offer_resources values($1,$2,$3)", [offer_id, row.id, row.department_code]);
            out = { offer_id };
          }
        }
      } else if (["suspend", "resume_review", "block", "retire", "withdraw"].includes(op)) {
        check(admin && text(b.reason, 200) && b.reason.length >= 2, "competencia");
        if (op === "withdraw") {
          check(id(b.offer_id), "escopo");
          o = await one("select * from pu_journey_candidate.offers where id=$1" + (coordination === null ? " for update" : ""), [b.offer_id]);
          check(o && !o.withdrawn_at, "escopo");
          v = await one("select * from pu_journey_candidate.versions where code=$1 and version=$2", [o.code, o.version]);
          check(v && implemented(o.code, o.version, v.contract_key), "implementacao");
          await q("update pu_journey_candidate.offers set withdrawn_at=$2 where id=$1", [o.id, now.toISOString()]);
          dest = o.destination;
          out = { offer_id: o.id };
        } else {
          check(text(b.code, 100) && Number.isInteger(b.version) && b.version > 0, "versao");
          c = await one("select * from pu_journey_candidate.catalog where code=$1" + (coordination === null ? " for update" : ""), [b.code]);
          v = await one("select * from pu_journey_candidate.versions where code=$1 and version=$2" + (coordination === null ? " for update" : ""), [b.code, b.version]);
          check(c && v && (op === "retire" || !c.blocked && !v.blocked) && c.state !== "retired" && c.current_version && b.version <= c.current_version && implemented(b.code, b.version, v.contract_key), "implementacao");
          if (op === "resume_review") {
            check(c.state === "suspended" && b.version === c.current_version && c.review_generation > 0, "versao");
            const next = await one("select 1 from pu_journey_candidate.versions where code=$1 and version>$2", [b.code, b.version]);
            await q("update pu_journey_candidate.catalog set state=$2 where code=$1", [b.code, next ? "updating" : "published"]);
          } else if (op === "block") {
            await q("update pu_journey_candidate.versions set blocked=true where code=$1 and version=$2", [b.code, b.version]);
          } else {
            check(b.version === c.current_version && (op === "suspend" ? ["published", "updating"].includes(c.state) : ["published", "updating", "suspended"].includes(c.state)), "versao");
            if (op === "suspend") await q("update pu_journey_candidate.catalog set state='suspended',review_generation=review_generation+1 where code=$1", [b.code]);
            else await q("update pu_journey_candidate.catalog set state='retired' where code=$1", [b.code]);
          }
          out = { catalog_code: b.code, catalog_version: b.version };
        }
      } else if (op === "suggestion_save" || op === "suggestion_remove") {
        if (op === "suggestion_save") {
          check(id(b.offer_id) && id(b.resource_id), "escopo");
          const key = jobKey(b.job_label);
          o = await one("select destination from pu_journey_candidate.offers where id=$1", [b.offer_id]);
          check(o && await manages(o.destination), "competencia");
          dest = o.destination;
          const availability = await suggestionAvailability(b.offer_id, b.resource_id, dest);
          check(availability?.available, "implementacao");
          const existing = await one("select id from pu_journey_candidate.role_suggestions where destination=$1 and job_key=$2 and offer_id=$3 and resource_id=$4 and retired_at is null", [dest, key, b.offer_id, b.resource_id]);
          check(!existing, "conflito");
          const suggestion_id = crypto.randomUUID();
          await q("insert into pu_journey_candidate.role_suggestions(id,destination,job_key,job_label,offer_id,resource_id,created_by,created_at) values($1,$2,$3,$4,$5,$6,$7,$8)", [suggestion_id, dest, key, b.job_label, b.offer_id, b.resource_id, subject, now.toISOString()]);
          out = { suggestion_id };
        } else {
          check(id(b.suggestion_id) && text(b.reason, 200) && b.reason.length >= 2, "solicitacao");
          const s = await one("select * from pu_journey_candidate.role_suggestions where id=$1" + (coordination === null ? " for update" : ""), [b.suggestion_id]);
          check(s && !s.retired_at && await manages(s.destination), "competencia");
          dest = s.destination;
          check(await suggestionAvailability(s.offer_id, s.resource_id, dest), "implementacao");
          await q("update pu_journey_candidate.role_suggestions set retired_at=$2,retired_by=$3,retirement_reason=$4 where id=$1", [s.id, now.toISOString(), subject, b.reason]);
          out = { suggestion_id: s.id };
        }
      } else if (op === "grant") {
        check(id(b.offer_id) && id(b.resource_id) && id(b.recipient) && b.recipient !== subject && id(b.origin_id) && epoch.test(b.activation_revision) && typeof b.activation_revision === "string" && text(b.reason, 200) && b.reason.length >= 2, "concessao");
        o = await one("select * from pu_journey_candidate.offers where id=$1" + (coordination === null ? " for update" : ""), [b.offer_id]);
        check(o && !o.withdrawn_at && await manages(o.destination), "competencia");
        dest = o.destination;
        c = await one("select * from pu_journey_candidate.catalog where code=$1" + (coordination === null ? " for share" : ""), [o.code]);
        v = await one("select * from pu_journey_candidate.versions where code=$1 and version=$2" + (coordination === null ? " for share" : ""), [o.code, o.version]);
        check(c && v && o.review_generation === c.review_generation && !c.blocked && !v.blocked && ["published", "updating"].includes(c.state) && implemented(o.code, o.version, v.contract_key), "implementacao");
        const r2 = await resource(b.resource_id, dest), offered = await one("select department_code from pu_journey_candidate.offer_resources where offer_id=$1 and resource_id=$2", [o.id, b.resource_id]);
        check(r2 && offered && r2.department_code === offered.department_code, "escopo");
        const ctx = await actor(q, b.recipient), target = await verifiedOrigin(b.recipient, ctx);
        check(target && target.id === b.origin_id && ctx.activation_revision === b.activation_revision, "origem");
        check(await registry.authorize({ subject: b.recipient, code: o.code, version: o.version, destination: dest, resource: b.resource_id }) === true, "dominio");
        const [start, end] = period(b);
        check(start >= +new Date(o.starts_at) && end <= +new Date(o.ends_at) && end > +now, "prazo");
        const clash = await one("select id from pu_journey_candidate.assignments where offer_id=$1 and resource_id=$2 and recipient=$3 and origin_id=$4 and activation_revision=$5 and revoked_at is null and starts_at<$6 and ends_at>$7", [o.id, b.resource_id, b.recipient, target.id, b.activation_revision, b.ends_at, b.starts_at]);
        check(!clash, "sobreposicao");
        const assignment_id = crypto.randomUUID();
        await q("insert into pu_journey_candidate.assignments(id,offer_id,resource_id,recipient,origin_id,employment_id,origin_destination_snapshot,activation_revision,issuer,starts_at,ends_at,justification) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", [assignment_id, o.id, b.resource_id, b.recipient, target.id, target.placement_id, target.sec, b.activation_revision, subject, b.starts_at, b.ends_at, b.reason]);
        out = { assignment_id };
      } else {
        check(id(b.assignment_id) && text(b.reason, 200) && b.reason.length >= 2, "revogacao");
        a = await one("select * from pu_journey_candidate.assignments where id=$1" + (coordination === null ? " for update" : ""), [b.assignment_id]);
        check(a && !a.revoked_at, "revogacao");
        o = await one("select destination from pu_journey_candidate.offers where id=$1" + (coordination === null ? " for share" : ""), [a.offer_id]);
        check(o && await manages(o.destination), "competencia");
        dest = o.destination;
        await q("update pu_journey_candidate.assignments set revoked_at=$2,revoked_by=$3,revocation_reason=$4 where id=$1", [a.id, now.toISOString(), subject, b.reason]);
        out = { assignment_id: a.id };
      }
      const r = await one(`insert into pu_journey_candidate.receipts(actor,intent,request_hash,completed_at,management_action,catalog_code,catalog_version,offer_id,assignment_id,suggestion_id)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning intent,management_action,catalog_code,catalog_version,offer_id,assignment_id,suggestion_id`, [subject, b.intent, request_hash, now.toISOString(), op, out.catalog_code ?? null, out.catalog_version ?? null, out.offer_id ?? null, out.assignment_id ?? null, out.suggestion_id ?? null]);
      await q("insert into pu_journey_candidate.audit_events(happened_at,actor,action,destination,assignment_id,result,management_intent,catalog_code,catalog_version,offer_id,management_reason,suggestion_id) values($1,$2,$3,$4,$5,'confirmed',$6,$7,$8,$9,$10,$11)", [now.toISOString(), subject, op, dest, out.assignment_id ?? null, b.intent, out.catalog_code ?? null, out.catalog_version ?? null, out.offer_id ?? null, b.reason ?? null, out.suggestion_id ?? null]);
      return result(r);
    });
  }
  return { call };
}

// edge/pu-jornadas-private/deploy.ts
var origin = "https://municipiopitangueiraspr-arch.github.io";
var project = "https://brxwdbksdcqadogjlzsj.supabase.co";
var anon = Deno.env.get("PU_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
function connect() {
  const dsn = new URL(Deno.env.get("G03_WRITE_DSN") ?? "");
  if (!anon || Deno.env.get("SUPABASE_URL") !== project || dsn.hostname !== "db.brxwdbksdcqadogjlzsj.supabase.co" || dsn.username !== "g03_edge_writer" || dsn.protocol !== "postgresql:" || dsn.pathname !== "/postgres" || dsn.search || dsn.hash || dsn.port && dsn.port !== "5432")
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
 console.info("G03_SELFTEST_private:"+(check.identity==="g03_edge_writer" && check.ready===false?"OK":"CONFIG"));
} catch(e){console.error("G03_SELFTEST_private:"+String(e.code||e.name).replace(/[^a-zA-Z_0-9]/g,"").slice(0,45))}

var uid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
var ops = /* @__PURE__ */ new Set([
  "draft",
  "publish",
  "offer",
  "grant",
  "revoke",
  "unit_info",
  "desk",
  "manage_summary",
  "receipt",
  "suspend",
  "resume_review",
  "block",
  "retire",
  "withdraw",
  "suggestion_save",
  "suggestion_remove",
  "suggestion_list",
  "close_intent"
]);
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
    return reply(405, { error: "Opera\xE7\xE3o indispon\xEDvel" });
  if (req.headers.get("origin") !== origin)
    return reply(403, { error: "Origem indispon\xEDvel" });
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return reply(401, { error: "Entre novamente" });
  let sql;
  try {
    sql = pool ??= connect();
  } catch {
    return reply(503, { error: "Conex\xE3o institucional indispon\xEDvel" });
  }
  try {
    const r = await fetch(project + "/auth/v1/user", {
      headers: { authorization: "Bearer " + token, apikey: anon },
      redirect: "error"
    });
    if (!r.ok) return reply(401, { error: "Sess\xE3o n\xE3o confirmada" });
    const u = await r.json();
    if (typeof u.id !== "string" || !uid.test(u.id) || u.role !== "authenticated" || u.is_anonymous !== false)
      return reply(401, { error: "Sess\xE3o n\xE3o confirmada" });
    const raw = await req.text();
    if (raw.length > 16384) return reply(413, { error: "Solicita\xE7\xE3o extensa" });
    const b = JSON.parse(raw);
    if (!b || Object.keys(b).length !== 2 || !ops.has(b.op) || !b.input || Object.getPrototypeOf(b.input) !== Object.prototype)
      return reply(400, { error: "Solicita\xE7\xE3o inv\xE1lida" });
    const target = b.op === "grant" && typeof b.input.recipient === "string" && uid.test(b.input.recipient) ? b.input.recipient : "";
    const transaction = async (fn) => await sql.begin("isolation level read committed", async (tx) => {
      await tx`select set_config('pu.writer_actor',${u.id},true),set_config('pu.writer_target',${target},true)`;
      return await fn(
        async (s, a = []) => Array.from(await tx.unsafe(s, a))
      );
    });
    const management = createPrivateManagement({
      transaction,
      actor: actorRead,
      registry: unitRegistry,
      clock: () => /* @__PURE__ */ new Date(),
      coordination: async (q) => {
        await q("select pg_advisory_xact_lock(673012347)");
      }
    });
    try {
      return reply(200, await management.call(u.id, b.op, b.input));
    } catch (error) {
      try {
        await recordPrivateOutcome({
          transaction,
          subject: u.id,
          op: b.op,
          error
        });
      } catch {
        console.error("Fixture audit outcome unavailable");
      }
      throw error;
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : "";
    if (reason === "conflito")
      return reply(409, { error: "Inten\xE7\xE3o divergente" });
    if ([
      "solicitacao",
      "conta",
      "catalogo",
      "implementacao",
      "versao",
      "competencia",
      "escopo",
      "origem",
      "dominio",
      "prazo",
      "concessao",
      "revogacao",
      "sobreposicao",
      "intencao",
      "confirmacao"
    ].includes(reason))
      return reply(403, { error: "Opera\xE7\xE3o indispon\xEDvel" });
    console.error(
      "Failure",
      e instanceof Error ? e.name : "unknown",
      e?.code || "no-code"
    );
    return reply(503, { error: "Resultado n\xE3o confirmado" });
  }
});
