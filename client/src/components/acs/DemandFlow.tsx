import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { createDemand, services, type Service } from "@/lib/healthDemands";
import { clearDemandDraft, readDemandDraft, saveDemandDraft } from "@/lib/demandDraft";
import { MiaAvatar } from "@/mia/Mia";

/**
 * Jornada guiada de solicitação (Fase 1 — F1.1 a F1.3, T1–T5).
 *
 * Uma única jornada reutilizável, aberta a partir da visita/contato, da
 * família, do acompanhamento e do Espaço MIA. Segue o MIA Flow: progresso
 * discreto, uma decisão por vez no centro e prévia somente leitura com
 * edição direta por item. Nenhuma escolha isolada grava ou encaminha; a
 * gravação ocorre uma única vez, no “Confirmar e encaminhar”, chamando a
 * operação existente `health_acs_create_demand` com operação idempotente.
 */

export type DemandFlowPerson = { id: string; label: string };
export type DemandFlowOrigin = "visita" | "familia" | "acompanhamento" | "espaco-mia" | "manual";

export type DemandFlowProps = {
  userId: string;
  municipalityId: string | null;
  /** Pessoa já conhecida (visita/família/acompanhamento). Ausente → busca autorizada. */
  initialPerson?: DemandFlowPerson | null;
  /** Candidatos quando a família tem várias pessoas e nenhuma foi escolhida. */
  familyCandidates?: readonly DemandFlowPerson[];
  contactId?: string | null;
  followupId?: string | null;
  origin?: DemandFlowOrigin;
  /** Volta ao trabalho em andamento (visita/família) sem descartar a jornada. */
  onClose: () => void;
  /** Abre “Minhas solicitações” já com o retorno verificado. */
  onTrack?: (demandId: string) => void;
  /** Teste/DI: substitui as chamadas reais sem tocar no fluxo. */
  deps?: DemandFlowDeps;
};

export type DemandFlowDeps = {
  listServices: () => Promise<Service[]>;
  create: (op: string, person: string, service: Service, reason: string, contact: string | null, followup: string | null) => Promise<{ id: string; status: string; version: number }>;
  searchPeople: (query: string) => Promise<Array<{ id: string; label: string; context: string | null }>>;
};

const defaultDeps: DemandFlowDeps = {
  listServices: () => services(),
  create: (op, person, service, reason, contact, followup) => createDemand(op, person, service, reason, contact, followup),
  searchPeople: async (query) => {
    const { data, error } = await supabase.rpc("health_acs_journey_subjects", {
      p_task: "acs.demanda.criar",
      p_kind: "PESSOA",
      p_query: query,
    });
    if (error) throw error;
    return Array.isArray(data) ? (data as Array<{ id: string; label: string; context: string | null }>) : [];
  },
};

type StepId = "pessoa" | "servico" | "motivo" | "revisao";
const STEP_LABELS: Record<StepId, string> = {
  pessoa: "Pessoa",
  servico: "Atendimento",
  motivo: "Motivo",
  revisao: "Revisão",
};

const originLabel: Record<DemandFlowOrigin, string> = {
  visita: "Visita registrada",
  familia: "Família",
  acompanhamento: "Acompanhamento",
  "espaco-mia": "Espaço MIA",
  manual: "Busca autorizada",
};

/** Opções pertinentes derivadas da descrição do serviço; a livre é sempre a última. */
export function reasonOptionsFor(service: Service | null): string[] {
  if (!service) return [];
  const text = `${service.label} ${service.description}`.toLocaleLowerCase("pt-BR");
  const options: string[] = [];
  if (/odont|dente|boca/.test(text)) {
    options.push("Dor ou desconforto na boca", "Avaliação odontológica solicitada pela pessoa", "Dificuldade para mastigar ou falar");
  }
  if (/vacina|imuniz/.test(text)) options.push("Atualização do calendário vacinal");
  if (/exame|laborat/.test(text)) options.push("Exame solicitado pela equipe");
  if (/consulta|avalia|clínic|atendiment/.test(text)) options.push("Avaliação solicitada durante a visita", "Pessoa relatou necessidade de atendimento");
  return [...new Set(options)];
}

const FREE_REASON = "__livre__";

function destinationText(service: Service | null): string {
  if (!service) return "Destino ainda não definido";
  return service.has_destination || service.team_id
    ? "Setor responsável definido no catálogo"
    : "Triagem administrativa da Secretaria de Saúde";
}

export function DemandFlow(props: DemandFlowProps) {
  const deps = props.deps ?? defaultDeps;
  const origin = props.origin ?? "manual";
  const [online, setOnline] = useState(() => navigator.onLine);
  const [items, setItems] = useState<Service[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [servicesError, setServicesError] = useState("");
  const [person, setPerson] = useState<DemandFlowPerson | null>(props.initialPerson ?? null);
  const [serviceId, setServiceId] = useState("");
  const [reasonOption, setReasonOption] = useState<string | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [step, setStep] = useState<StepId>(props.initialPerson ? "servico" : "pessoa");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Array<{ id: string; label: string; context: string | null }>>([]);
  const [searched, setSearched] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; status: string } | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const submitting = useRef(false);
  const operationRef = useRef<string | null>(null);
  const searchSeq = useRef(0);
  const hydrated = useRef(false);

  const service = useMemo(() => items.find((s) => s.id === serviceId) ?? null, [items, serviceId]);
  const adjusted = reasonText.trim();
  const reason = adjusted || (reasonOption && reasonOption !== FREE_REASON ? reasonOption : "");
  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= 1000;
  const options = useMemo(() => reasonOptionsFor(service), [service]);

  const steps = useMemo<StepId[]>(() => {
    const list: StepId[] = [];
    if (!props.initialPerson) list.push("pessoa");
    list.push("servico", "motivo", "revisao");
    return list;
  }, [props.initialPerson]);
  const stepIndex = Math.max(0, steps.indexOf(step));

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    if (!online) {
      setLoadingServices(false);
      return;
    }
    setLoadingServices(true);
    deps
      .listServices()
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch((e) => {
        if (alive) setServicesError(e instanceof Error ? e.message : "Serviços indisponíveis.");
      })
      .finally(() => {
        if (alive) setLoadingServices(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // Restaura rascunho protegido uma única vez (usuário+município).
  useEffect(() => {
    hydrated.current = true;
    const draft = readDemandDraft(props.userId, props.municipalityId);
    if (!draft) return;
    if (!operationRef.current) operationRef.current = draft.operationId;
    if (!props.initialPerson && draft.personId) {
      setPerson({ id: draft.personId, label: draft.personLabel ?? "Pessoa" });
      if (draft.step === 0) setStep("pessoa");
    }
    if (draft.serviceId) setServiceId(draft.serviceId);
    if (draft.reasonOption) setReasonOption(draft.reasonOption);
    if (draft.reasonText) setReasonText(draft.reasonText);
    setDraftRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persist = useCallback(
    (patch: Parameters<typeof saveDemandDraft>[2]) => {
      if (!operationRef.current) operationRef.current = crypto.randomUUID();
      void saveDemandDraft(props.userId, props.municipalityId, {
        operationId: operationRef.current,
        personId: person?.id ?? null,
        personLabel: person?.label ?? null,
        serviceId: serviceId || null,
        serviceRevision: service?.revision ?? null,
        reasonOption,
        reasonText,
        contactId: props.contactId ?? null,
        followupId: props.followupId ?? null,
        step: steps.indexOf(step),
        ...patch,
      });
    },
    [props.userId, props.municipalityId, person, serviceId, service, reasonOption, reasonText, props.contactId, props.followupId, steps, step],
  );

  useEffect(() => {
    if (!hydrated.current) return;
    if (result) return;
    persist({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person, serviceId, reasonOption, reasonText, step]);

  function choosePerson(next: DemandFlowPerson) {
    setPerson(next);
    setError("");
    setStep((current) => (current === "pessoa" ? "servico" : current));
    // Trocar a pessoa invalida o destino calculado até revalidar no servidor.
    persist({ personId: next.id, personLabel: next.label });
  }

  function chooseService(nextId: string) {
    setServiceId(nextId);
    setReasonOption(null);
    setReasonText("");
    setError("");
    persist({ serviceId: nextId || null, reasonOption: null, reasonText: "" });
  }

  function edit(stepId: StepId) {
    setStep(stepId);
    setSummaryOpen(false);
  }

  async function search() {
    if (query.trim().length < 3 || !online) return;
    const seq = ++searchSeq.current;
    setSearchBusy(true);
    setSearchError("");
    setSearched(false);
    setResults([]);
    try {
      const found = await deps.searchPeople(query.trim());
      if (seq !== searchSeq.current) return;
      setResults(found);
      setSearched(true);
    } catch {
      if (seq === searchSeq.current) setSearchError("Localização indisponível. Confira sua autorização e conexão.");
    } finally {
      if (seq === searchSeq.current) setSearchBusy(false);
    }
  }

  async function confirm() {
    if (busy || submitting.current || !person || !service || !reasonValid || !online) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    if (!operationRef.current) operationRef.current = crypto.randomUUID();
    try {
      const created = await deps.create(
        operationRef.current,
        person.id,
        service,
        reason.trim(),
        props.contactId ?? null,
        props.followupId ?? null,
      );
      setResult({ id: created.id, status: created.status });
      await clearDemandDraft(props.userId);
    } catch (e) {
      // Timeout/resposta perdida: a mesma operação idempotente é reutilizada;
      // o servidor devolve a solicitação já criada em vez de duplicar.
      setError(e instanceof Error ? e.message : "Não foi possível encaminhar. Tente novamente.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function discard() {
    await clearDemandDraft(props.userId);
    operationRef.current = crypto.randomUUID();
    setPerson(props.initialPerson ?? null);
    setServiceId("");
    setReasonOption(null);
    setReasonText("");
    setStep(props.initialPerson ? "servico" : "pessoa");
    setError("");
  }

  if (!online) {
    return (
      <section className="demand-flow" aria-label="Solicitar atendimento">
        <p role="status">Sem conexão. A solicitação exige conexão; o rascunho protegido continua neste dispositivo.</p>
        <button type="button" onClick={props.onClose}>Voltar ao trabalho em andamento</button>
      </section>
    );
  }

  if (result) {
    return (
      <section className="demand-flow demand-flow-done" aria-label="Solicitação encaminhada">
        <MiaAvatar caption={false} inline />
        <h3>Solicitação encaminhada</h3>
        <p role="status">
          Protocolo {result.id} · {result.status === "ENVIADA" ? "Enviada" : result.status}. O setor responsável já consegue localizar esta mesma solicitação.
        </p>
        <p>Nenhum atendimento está agendado ainda; o setor avalia e devolve a situação nesta solicitação.</p>
        <div className="demand-flow-actions">
          <button type="button" onClick={props.onClose}>Voltar à visita</button>
          {props.onTrack && <button type="button" className="acs-primary" onClick={() => props.onTrack!(result.id)}>Acompanhar solicitação</button>}
        </div>
      </section>
    );
  }

  const summary = (
    <aside className="demand-flow-summary" aria-label="Prévia da solicitação">
      <h4>Prévia</h4>
      {draftRestored && <p role="status">Rascunho retomado neste dispositivo.</p>}
      <dl>
        <div>
          <dt>Pessoa</dt>
          <dd>{person?.label ?? "Ainda não escolhida"}</dd>
          {!props.initialPerson && <button type="button" onClick={() => edit("pessoa")}>Editar pessoa</button>}
        </div>
        <div>
          <dt>Atendimento</dt>
          <dd>{service ? `${service.label} · revisão ${service.revision}` : "Ainda não escolhido"}</dd>
          <button type="button" onClick={() => edit("servico")}>Editar atendimento</button>
        </div>
        <div>
          <dt>Motivo</dt>
          <dd>{reason || "Ainda não informado"}</dd>
          <button type="button" onClick={() => edit("motivo")}>Editar motivo</button>
        </div>
        <div>
          <dt>Origem</dt>
          <dd>{originLabel[origin]}</dd>
        </div>
        <div>
          <dt>Destino</dt>
          <dd>{destinationText(service)}</dd>
        </div>
      </dl>
      <button type="button" onClick={() => void discard()}>Descartar rascunho</button>
    </aside>
  );

  return (
    <section className="demand-flow" aria-label="Solicitar atendimento">
      <header className="demand-flow-head">
        <MiaAvatar caption={false} inline />
        <div>
          <h3>Solicitar atendimento</h3>
          <p>{person ? `Para ${person.label}` : "Vamos solicitar um atendimento de Saúde"}</p>
        </div>
      </header>

      <div className="demand-flow-layout">
        <nav className="demand-flow-progress" aria-label="Etapas da solicitação">
          <ol>
            {steps.map((id, index) => (
              <li key={id} aria-current={id === step ? "step" : undefined} className={index < stepIndex ? "is-done" : id === step ? "is-active" : ""}>
                <span>{STEP_LABELS[id]}</span>
              </li>
            ))}
          </ol>
        </nav>

        <div className="demand-flow-main">
          {servicesError && <p role="alert">Não foi possível carregar os atendimentos. {servicesError}</p>}

          {step === "pessoa" && (
            <div>
              <h4>Para quem vamos solicitar?</h4>
              {props.familyCandidates && props.familyCandidates.length > 0 && (
                <>
                  <p>Esta família tem várias pessoas. Escolha uma:</p>
                  <ul className="demand-flow-options">
                    {props.familyCandidates.map((candidate) => (
                      <li key={candidate.id}>
                        <button type="button" onClick={() => choosePerson(candidate)}>{candidate.label}</button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void search();
                }}
              >
                <label>
                  Buscar pessoa na sua microárea
                  <input
                    value={query}
                    maxLength={100}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setResults([]);
                      setSearched(false);
                      searchSeq.current++;
                    }}
                    placeholder="Digite pelo menos três caracteres do nome"
                  />
                </label>
                <button type="submit" disabled={searchBusy || query.trim().length < 3}>Localizar</button>
              </form>
              {searchBusy && <p role="status">Procurando…</p>}
              {searchError && <p role="alert">{searchError}</p>}
              {searched && !results.length && <p>Nenhum resultado na sua microárea.</p>}
              <ul className="demand-flow-options">
                {results.map((found) => (
                  <li key={found.id}>
                    <button type="button" onClick={() => choosePerson({ id: found.id, label: found.label })}>
                      {found.label}{found.context ? ` · ${found.context}` : ""}
                    </button>
                  </li>
                ))}
              </ul>
              <p>Não pedimos CPF, nome completo ou endereço novamente: usamos o cadastro já conhecido e autorizado.</p>
            </div>
          )}

          {step === "servico" && (
            <div>
              <h4>Que atendimento vamos solicitar?</h4>
              {loadingServices ? (
                <p role="status">Carregando atendimentos…</p>
              ) : !items.length ? (
                <p role="status">
                  Nenhum serviço ativo no catálogo. Um gestor de Saúde precisa publicar os atendimentos
                  (equipe, unidade e função destinatária) antes de solicitar. Nenhuma disponibilidade foi inventada.
                </p>
              ) : (
                <ul className="demand-flow-options">
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={item.id === serviceId}
                        onClick={() => chooseService(item.id)}
                      >
                        <strong>{item.label}</strong>
                        <span>{item.description}</span>
                        <small>{destinationText(item)}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {service && <p role="status">{service.description}</p>}
            </div>
          )}

          {step === "motivo" && (
            <div>
              <h4>Qual é o motivo?</h4>
              <p>Informe só o necessário para o setor avaliar. Sem dados clínicos detalhados.</p>
              {options.length > 0 && (
                <ul className="demand-flow-options">
                  {options.map((option) => (
                    <li key={option}>
                      <button type="button" aria-pressed={reasonOption === option} onClick={() => { setReasonOption(option); setError(""); }}>
                        {option}
                      </button>
                    </li>
                  ))}
                  <li>
                    <button type="button" aria-pressed={reasonOption === FREE_REASON} onClick={() => setReasonOption(FREE_REASON)}>
                      Outro motivo
                    </button>
                  </li>
                </ul>
              )}
              {(!options.length || reasonOption === FREE_REASON) && (
                <label>
                  Motivo (texto curto)
                  <textarea
                    value={reasonText}
                    maxLength={1000}
                    rows={3}
                    onChange={(event) => {
                      setReasonText(event.target.value);
                      if (!options.length) setReasonOption(FREE_REASON);
                    }}
                  />
                </label>
              )}
              {reasonOption && reasonOption !== FREE_REASON && (
                <label>
                  Ajustar o motivo (opcional)
                  <textarea value={reasonText} maxLength={1000} rows={2} onChange={(event) => setReasonText(event.target.value)} placeholder={reasonOption} />
                </label>
              )}
              <p>Destino: {destinationText(service)}</p>
            </div>
          )}

          {step === "revisao" && (
            <div>
              <h4>Confira e confirme</h4>
              <p>O setor vai avaliar a solicitação. Nenhum atendimento está agendado ainda.</p>
              <p role="status">Destino: {destinationText(service)}. Prioridade operacional: {priorityText(service)}.</p>
            </div>
          )}

          {error && <p role="alert">{error}</p>}

          <div className="demand-flow-actions">
            <button type="button" disabled={busy || stepIndex === 0} onClick={() => setStep(steps[Math.max(0, stepIndex - 1)])}>
              Voltar
            </button>
            {step !== "revisao" && (
              <button
                type="button"
                disabled={busy || (step === "pessoa" && !person) || (step === "servico" && !service) || (step === "motivo" && !reasonValid)}
                onClick={() => setStep(steps[Math.min(steps.length - 1, stepIndex + 1)])}
              >
                Continuar
              </button>
            )}
            {step === "revisao" && (
              <button
                type="button"
                className="acs-primary"
                disabled={busy || !person || !service || !reasonValid}
                onClick={() => void confirm()}
              >
                {busy ? "Encaminhando…" : "Confirmar e encaminhar"}
              </button>
            )}
            <button type="button" disabled={busy} onClick={props.onClose}>Sair sem enviar</button>
            <button type="button" className="demand-flow-summary-toggle" aria-expanded={summaryOpen} onClick={() => setSummaryOpen((value) => !value)}>
              {summaryOpen ? "Ocultar prévia" : "Ver prévia"}
            </button>
          </div>
        </div>

        <div className={summaryOpen ? "demand-flow-side is-open" : "demand-flow-side"}>{summary}</div>
      </div>
    </section>
  );
}

function priorityText(service: Service | null): string {
  if (!service) return "Normal";
  return ["Normal", "Preferencial", "Alta", "Prioritária"][service.priority ?? 0] ?? "Normal";
}
