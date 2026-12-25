import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { createDemand, services, type Service } from "@/lib/healthDemands";
import {
  clearDemandDraft,
  draftMatchesContext,
  newDemandOperation,
  readDemandDraft,
  saveDemandDraft,
  type DemandDraft,
} from "@/lib/demandDraft";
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
 *
 * Correções da auditoria independente da Fase 1:
 * - o rascunho só é retomado quando usuário, município, pessoa, visita e
 *   acompanhamento coincidem exatamente com a jornada aberta; rascunho de
 *   outro contexto não é exibido, usado nem sobrescrito silenciosamente;
 * - trocar a pessoa limpa serviço/motivo dependentes e gera nova operação;
 * - o serviço retomado é revalidado (ativo + mesma revisão) ao carregar o
 *   catálogo e novamente antes de confirmar;
 * - serviço e motivo de escolha única avançam na ativação explícita da
 *   opção (clique/toque/Enter/Espaço no botão), nunca por foco ou setas;
 *   texto livre mantém avanço explícito e a confirmação final é obrigatória;
 * - falha de salvamento no cofre vira aviso visível; descarte explícito
 *   impede que gravação atrasada restaure o rascunho;
 * - após falha no envio (possível resposta perdida), as escolhas ficam
 *   travadas para nova tentativa com a mesma operação idempotente.
 * - o contexto municipal é aguardado antes de ler/gravar o rascunho
 *   (auditoria R2): município tardio retoma o rascunho legítimo; troca de
 *   contexto descarta o estado em memória sem sobrescrever o rascunho
 *   anterior; na busca manual, pessoa/serviço/motivo do rascunho só são
 *   exibidos depois que a busca autorizada devolver e o ACS escolher essa
 *   mesma pessoa.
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
  create: (op: string, person: string | null, service: Service, reason: string, contact: string | null, followup: string | null) => Promise<{ id: string; status: string; version: number; awaiting_route?: boolean }>;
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

/** Motivos da jornada (F2.1/F2.4): vêm da regra versionada do catálogo quando
 *  configurados; sem regra, mantêm-se as sugestões históricas derivadas do
 *  serviço (Fase 1). A alternativa livre é sempre a última. */
export function reasonOptionsFor(service: Service | null): string[] {
  if (!service) return [];
  const configured = (service.reasons ?? []).map((r) => r.label.trim()).filter((x) => x.length >= 3);
  if (configured.length) return [...new Set(configured)];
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

/** Destino exibido na jornada (F2.3): nunca confirma entrega sem destino. */
export function destinationText(service: Service | null): string {
  if (!service) return "Destino ainda não definido";
  if (service.has_destination || service.team_id) return "Setor responsável definido no catálogo";
  return service.destination_ready === false
    ? "Configuração pendente: a solicitação será registrada e aguardará destino; nenhum encaminhamento é confirmado agora"
    : "Triagem administrativa da Secretaria de Saúde";
}

const FREE_REASON = "__livre__";

export function DemandFlow(props: DemandFlowProps) {
  const deps = props.deps ?? defaultDeps;
  const origin = props.origin ?? "manual";
  const contactId = props.contactId ?? null;
  const followupId = props.followupId ?? null;
  const [online, setOnline] = useState(() => navigator.onLine);
  const [items, setItems] = useState<Service[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [servicesError, setServicesError] = useState("");
  const [person, setPerson] = useState<DemandFlowPerson | null>(props.initialPerson ?? null);
  const [serviceId, setServiceId] = useState("");
  const [selectedRevision, setSelectedRevision] = useState<number | null>(null);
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
  const [result, setResult] = useState<{ id: string; status: string; awaiting?: boolean } | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");
  const [incompatibleDraft, setIncompatibleDraft] = useState(false);
  const [pendingManualDraft, setPendingManualDraft] = useState<DemandDraft | null>(null);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [saveWarning, setSaveWarning] = useState(false);
  const [payloadLocked, setPayloadLocked] = useState(false);
  const submitting = useRef(false);
  const operationRef = useRef<string | null>(null);
  const searchSeq = useRef(0);
  const hydrated = useRef(false);
  const hydratedFor = useRef<string | null>(null);
  const justHydrated = useRef(false);
  const discardSeq = useRef(0);
  const saveSuppressed = useRef(false);
  const supersededIncompatible = useRef(false);
  const restoredService = useRef<{ id: string; revision: number | null } | null>(null);

  const service = useMemo(() => items.find((s) => s.id === serviceId) ?? null, [items, serviceId]);
  const adjusted = reasonText.trim();
  const reason = adjusted || (reasonOption && reasonOption !== FREE_REASON ? reasonOption : "");
  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= 1000;
  const options = useMemo(() => reasonOptionsFor(service), [service]);
  // F2.4: serviço administrativo dispensa cidadão; campos obrigatórios da
  // regra versionada são exigidos antes de confirmar.
  const isAdministrative = service?.nature === "ADMINISTRATIVA";
  const requiredMissing = (service?.required_fields ?? []).filter((f) =>
    f.field === "reason" ? !reasonValid : f.field === "contact" ? !contactId : !followupId,
  );

  const steps = useMemo<StepId[]>(() => {
    const list: StepId[] = [];
    if (!props.initialPerson && !isAdministrative) list.push("pessoa");
    list.push("servico", "motivo", "revisao");
    return list;
  }, [props.initialPerson, isAdministrative]);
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

  // Restaura o rascunho uma única vez, somente no contexto exato da jornada
  // aberta (usuário, município, pessoa, visita e acompanhamento). Rascunho
  // incompatível não é exibido nem reutilizado: fica preservado e o ACS é
  // avisado, podendo descartá-lo ou começar explicitamente neste contexto.
  const initialPersonId = props.initialPerson?.id ?? null;
  const contextKey = props.municipalityId
    ? `${props.userId}|${props.municipalityId}|${contactId ?? ""}|${followupId ?? ""}|${initialPersonId ?? ""}`
    : null;

  // Hidratação do rascunho (auditoria R2): roda somente com o contexto
  // municipal já resolvido e uma única vez por contexto (usuário, município,
  // pessoa conhecida, visita e acompanhamento). Enquanto o município não
  // chega, nada é lido, gravado ou exibido. Troca de contexto no meio do
  // fluxo descarta o estado em memória do contexto anterior sem sobrescrever
  // o rascunho dele. Na busca manual, o rascunho compatível fica pendente sem
  // exibir conteúdo até a seleção autorizada da mesma pessoa (choosePerson).
  useEffect(() => {
    if (!contextKey || !props.municipalityId) return;
    if (hydratedFor.current === contextKey) return;
    const isContextSwitch = hydratedFor.current !== null;
    hydratedFor.current = contextKey;
    hydrated.current = false;
    if (isContextSwitch) {
      operationRef.current = null;
      restoredService.current = null;
      setPerson(props.initialPerson ?? null);
      setServiceId("");
      setSelectedRevision(null);
      setReasonOption(null);
      setReasonText("");
      setStep(props.initialPerson ? "servico" : "pessoa");
      setDraftRestored(false);
      setDraftNotice("");
      setIncompatibleDraft(false);
      setSaveWarning(false);
      setPendingManualDraft(null);
      setPayloadLocked(false);
      setError("");
    }
    const finish = () => {
      hydrated.current = true;
      justHydrated.current = true;
      setHydratedKey(contextKey);
    };
    const draft = readDemandDraft(props.userId, props.municipalityId);
    if (!draft) {
      finish();
      return;
    }
    const base = {
      userId: props.userId,
      municipalityId: props.municipalityId,
      contactId,
      followupId,
    };
    let compatible = false;
    let manualPending = false;
    if (props.initialPerson) {
      compatible = draftMatchesContext(draft, { ...base, personId: props.initialPerson.id });
    } else if (props.familyCandidates && props.familyCandidates.length > 0) {
      compatible =
        !!draft.personId &&
        props.familyCandidates.some((candidate) => candidate.id === draft.personId) &&
        draft.userId === base.userId &&
        (draft.municipalityId ?? null) === (base.municipalityId ?? null) &&
        (draft.contactId ?? null) === base.contactId &&
        (draft.followupId ?? null) === base.followupId;
    } else if (
      draft.userId === base.userId &&
      (draft.municipalityId ?? null) === (base.municipalityId ?? null) &&
      (draft.contactId ?? null) === base.contactId &&
      (draft.followupId ?? null) === base.followupId
    ) {
      manualPending = true;
    }
    if (manualPending) {
      setPendingManualDraft(draft);
      finish();
      return;
    }
    if (!compatible) {
      setIncompatibleDraft(true);
      finish();
      return;
    }
    operationRef.current = draft.operationId;
    if (!props.initialPerson && draft.personId) {
      setPerson({ id: draft.personId, label: draft.personLabel ?? "Pessoa" });
    }
    if (draft.serviceId) {
      setServiceId(draft.serviceId);
      setSelectedRevision(draft.serviceRevision);
      restoredService.current = { id: draft.serviceId, revision: draft.serviceRevision };
    }
    if (draft.reasonOption) setReasonOption(draft.reasonOption);
    if (draft.reasonText) setReasonText(draft.reasonText);
    const localSteps: StepId[] = props.initialPerson
      ? ["servico", "motivo", "revisao"]
      : ["pessoa", "servico", "motivo", "revisao"];
    const restoredStep = localSteps[draft.step];
    if (restoredStep && (props.initialPerson || draft.personId)) setStep(restoredStep === "pessoa" ? "servico" : restoredStep);
    setDraftRestored(true);
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey]);

  // Revalida o serviço retomado contra o catálogo atual: se saiu do catálogo
  // ou mudou de revisão, serviço e motivo dependentes são invalidados.
  useEffect(() => {
    const restored = restoredService.current;
    if (!restored || !items.length) return;
    restoredService.current = null;
    const found = items.find((candidate) => candidate.id === restored.id);
    if (!found || found.active === false || found.revision !== restored.revision) {
      setServiceId("");
      setSelectedRevision(null);
      setReasonOption(null);
      setReasonText("");
      setDraftRestored(false);
      setStep((current) => (current === "motivo" || current === "revisao" ? "servico" : current));
      setDraftNotice(
        "O atendimento salvo neste dispositivo mudou de versão ou ficou indisponível. Escolha novamente; nenhum motivo anterior foi reaproveitado.",
      );
    }
  }, [items]);

  const persist = useCallback(
    (patch: Parameters<typeof saveDemandDraft>[2]) => {
      if (saveSuppressed.current) return;
      if (!props.municipalityId) return;
      if (incompatibleDraft && !supersededIncompatible.current) return;
      const seq = discardSeq.current;
      if (!operationRef.current) operationRef.current = newDemandOperation();
      void saveDemandDraft(props.userId, props.municipalityId, {
        operationId: operationRef.current,
        userId: props.userId,
        municipalityId: props.municipalityId,
        personId: person?.id ?? null,
        personLabel: person?.label ?? null,
        serviceId: serviceId || null,
        serviceRevision: selectedRevision,
        reasonOption,
        reasonText,
        contactId,
        followupId,
        step: steps.indexOf(step),
        ...patch,
      }).then((saved) => {
        if (seq !== discardSeq.current) return;
        const hasContent = !!serviceId || !!reasonOption || !!reasonText.trim();
        setSaveWarning(!saved && hasContent);
      });
    },
    [props.userId, props.municipalityId, person, serviceId, selectedRevision, reasonOption, reasonText, contactId, followupId, steps, step, incompatibleDraft],
  );

  useEffect(() => {
    if (!hydrated.current) return;
    if (justHydrated.current) {
      justHydrated.current = false;
      return;
    }
    if (result) return;
    persist({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person, serviceId, selectedRevision, reasonOption, reasonText, step, incompatibleDraft]);

  function lockBlocked(): boolean {
    if (!payloadLocked) return false;
    setError(
      "O envio anterior não foi confirmado. Antes de alterar pessoa, atendimento ou motivo, confirme novamente: a mesma operação é reconhecida pelo sistema e não duplica a solicitação.",
    );
    return true;
  }

  function choosePerson(next: DemandFlowPerson) {
    if (lockBlocked()) return;
    saveSuppressed.current = false;
    const pending = pendingManualDraft;
    if (
      pending &&
      draftMatchesContext(pending, {
        userId: props.userId,
        municipalityId: props.municipalityId,
        personId: next.id,
        contactId,
        followupId,
      })
    ) {
      // Seleção atual validada pela busca autorizada/candidatos: somente
      // agora o conteúdo do rascunho pendente é exibido e retomado.
      operationRef.current = pending.operationId;
      setPerson(next);
      setError("");
      setPendingManualDraft(null);
      if (pending.serviceId) {
        setServiceId(pending.serviceId);
        setSelectedRevision(pending.serviceRevision);
        restoredService.current = { id: pending.serviceId, revision: pending.serviceRevision };
      }
      if (pending.reasonOption) setReasonOption(pending.reasonOption);
      if (pending.reasonText) setReasonText(pending.reasonText);
      const localSteps: StepId[] = ["pessoa", "servico", "motivo", "revisao"];
      const restoredStep = localSteps[pending.step];
      setStep(restoredStep && restoredStep !== "pessoa" ? restoredStep : "servico");
      setDraftRestored(true);
      return;
    }
    if (pending) setPendingManualDraft(null);
    const changed = !!person && person.id !== next.id;
    setPerson(next);
    setError("");
    if (changed) {
      // Troca de pessoa invalida tudo que dependia da pessoa anterior e
      // encerra a operação anterior: o próximo envio é uma nova solicitação.
      setServiceId("");
      setSelectedRevision(null);
      setReasonOption(null);
      setReasonText("");
      setDraftRestored(false);
      operationRef.current = newDemandOperation();
      setStep("servico");
    } else {
      setStep((current) => (current === "pessoa" ? "servico" : current));
    }
  }

  function chooseService(nextId: string) {
    if (lockBlocked()) return;
    saveSuppressed.current = false;
    const found = items.find((candidate) => candidate.id === nextId) ?? null;
    setServiceId(nextId);
    setSelectedRevision(found?.revision ?? null);
    setReasonOption(null);
    setReasonText("");
    setError("");
    // T1: opção única avança na ativação explícita (clique/toque/Enter/Espaço
    // do botão). Foco e setas não avançam — nenhum handler de foco/tecla aqui.
    if (nextId) setStep("motivo");
  }

  function chooseReasonOption(option: string) {
    if (lockBlocked()) return;
    saveSuppressed.current = false;
    setReasonOption(option);
    setError("");
    // T1: motivo de escolha única avança na ativação explícita. “Outro
    // motivo” permanece na etapa para o texto livre, com avanço explícito.
    if (option !== FREE_REASON) setStep("revisao");
  }

  function edit(stepId: StepId) {
    if (payloadLocked) {
      lockBlocked();
      return;
    }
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
    const admin = service?.nature === "ADMINISTRATIVA";
    if (busy || submitting.current || (!admin && !person) || !service || !reasonValid || requiredMissing.length || !online) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    if (!operationRef.current) operationRef.current = newDemandOperation();
    try {
      // Revalidação final: o serviço precisa continuar ativo na mesma
      // revisão escolhida. Mudança no meio do caminho interrompe o envio.
      const fresh = await deps.listServices();
      const current = fresh.find((candidate) => candidate.id === service.id);
      if (!current || current.active === false || current.revision !== (selectedRevision ?? service.revision)) {
        setError("O atendimento escolhido mudou ou ficou indisponível. Escolha novamente na etapa de atendimento.");
        setPayloadLocked(false);
        setStep("servico");
        return;
      }
      const created = await deps.create(
        operationRef.current,
        current.nature === "ADMINISTRATIVA" ? null : person?.id ?? null,
        current,
        reason.trim(),
        current.nature === "ADMINISTRATIVA" ? null : contactId,
        current.nature === "ADMINISTRATIVA" ? null : followupId,
      );
      discardSeq.current++;
      setResult({ id: created.id, status: created.status, awaiting: !!created.awaiting_route });
      await clearDemandDraft(props.userId);
    } catch (e) {
      // Timeout/resposta perdida: a mesma operação idempotente é reutilizada
      // na nova tentativa; o servidor devolve a solicitação já criada em vez
      // de duplicar. Até reconciliar, as escolhas ficam travadas.
      setPayloadLocked(true);
      setError(
        `${e instanceof Error ? e.message : "Não foi possível encaminhar. Tente novamente."} Se já tiver sido encaminhada, confirmar novamente reconhece a mesma solicitação, sem duplicar.`,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function discard() {
    if (payloadLocked) {
      lockBlocked();
      return;
    }
    discardSeq.current++;
    saveSuppressed.current = true;
    await clearDemandDraft(props.userId);
    operationRef.current = newDemandOperation();
    supersededIncompatible.current = false;
    setPerson(props.initialPerson ?? null);
    setServiceId("");
    setSelectedRevision(null);
    setReasonOption(null);
    setReasonText("");
    setStep(props.initialPerson ? "servico" : "pessoa");
    setError("");
    setDraftRestored(false);
    setDraftNotice("");
    setIncompatibleDraft(false);
    setPendingManualDraft(null);
    setSaveWarning(false);
  }

  async function discardIncompatibleDraft() {
    discardSeq.current++;
    await clearDemandDraft(props.userId);
    supersededIncompatible.current = true;
    setIncompatibleDraft(false);
    operationRef.current = newDemandOperation();
    setDraftNotice("O rascunho salvo de outro contexto foi descartado. Esta solicitação começa vazia.");
  }

  function supersedeIncompatibleDraft() {
    // Decisão explícita do ACS: o rascunho de outro contexto continua
    // preservado até a próxima gravação consciente deste contexto.
    supersededIncompatible.current = true;
    setIncompatibleDraft(false);
    setDraftNotice("Você escolheu começar uma nova solicitação neste contexto. O rascunho de outro contexto não foi aberto.");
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
          Protocolo {result.id} · {result.status === "ENVIADA" ? "Enviada" : result.status}. {result.awaiting ? "A solicitação foi registrada e aguarda destino na triagem administrativa; nenhum encaminhamento a setor foi confirmado." : "O setor responsável já consegue localizar esta mesma solicitação."}
        </p>
        <p>Nenhum atendimento está agendado ainda; o setor avalia e devolve a situação nesta solicitação.</p>
        <div className="demand-flow-actions">
          <button type="button" onClick={props.onClose}>Voltar à visita</button>
          {props.onTrack && <button type="button" className="acs-primary" onClick={() => props.onTrack!(result.id)}>Acompanhar solicitação</button>}
        </div>
      </section>
    );
  }

  if (!contextKey || hydratedKey !== contextKey) {
    return (
      <section className="demand-flow" aria-label="Solicitar atendimento">
        <p role="status">Confirmando contexto municipal…</p>
        <button type="button" onClick={props.onClose}>Voltar ao trabalho em andamento</button>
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
          <dd>{service?.nature === "ADMINISTRATIVA" ? "Não se aplica (demanda administrativa interna)" : person?.label ?? "Ainda não escolhida"}</dd>
          {!props.initialPerson && <button type="button" disabled={payloadLocked} onClick={() => edit("pessoa")}>Editar pessoa</button>}
        </div>
        <div>
          <dt>Atendimento</dt>
          <dd>{service ? `${service.label} · revisão ${service.revision}` : "Ainda não escolhido"}</dd>
          <button type="button" disabled={payloadLocked} onClick={() => edit("servico")}>Editar atendimento</button>
        </div>
        <div>
          <dt>Motivo</dt>
          <dd>{reason || "Ainda não informado"}</dd>
          <button type="button" disabled={payloadLocked} onClick={() => edit("motivo")}>Editar motivo</button>
        </div>
        <div>
          <dt>Origem</dt>
          <dd>{originLabel[origin]}</dd>
        </div>
        <div>
          <dt>Destino</dt>
          <dd>{destinationText(service)}</dd>
        </div>
        {service?.nature && (
          <div>
            <dt>Natureza</dt>
            <dd>{service.nature === "ADMINISTRATIVA" ? "Administrativa interna" : "Assistencial"}{service.confidential ? " · Sigiloso" : ""}</dd>
          </div>
        )}
        {service?.sla_business_days ? (
          <div>
            <dt>Prazo</dt>
            <dd>{service.sla_business_days} dias úteis (a partir do dia seguinte à criação)</dd>
          </div>
        ) : null}
      </dl>
      <button type="button" disabled={payloadLocked} onClick={() => void discard()}>Descartar rascunho</button>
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
          {draftNotice && <p role="alert">{draftNotice}</p>}
          {saveWarning && (
            <p role="alert">
              O progresso não foi salvo neste dispositivo porque o armazenamento protegido está indisponível. A solicitação continua nesta tela, mas pode ser perdida se fechar antes de enviar.
            </p>
          )}
          {incompatibleDraft && (
            <div role="alert">
              <p>
                Há um rascunho salvo neste dispositivo para outro contexto (outra pessoa, visita ou acompanhamento). Ele não foi aberto, exibido nem usado nesta solicitação, e continua preservado até você decidir.
              </p>
              <div className="demand-flow-actions">
                <button type="button" onClick={() => void discardIncompatibleDraft()}>Descartar o rascunho salvo</button>
                <button type="button" onClick={supersedeIncompatibleDraft}>Começar nova solicitação neste contexto</button>
              </div>
            </div>
          )}
          {payloadLocked && (
            <p role="alert">
              O envio anterior não foi confirmado. As escolhas estão travadas para nova tentativa com a mesma operação; se já tiver sido encaminhada, o sistema reconhece a mesma solicitação, sem duplicar.
            </p>
          )}
          {pendingManualDraft && !person && (
            <p role="status">
              Há um rascunho salvo neste dispositivo. Ele será retomado apenas se você escolher, na busca autorizada, a mesma pessoa.
            </p>
          )}

          {step === "pessoa" && (
            <div>
              <h4>Para quem vamos solicitar?</h4>
              {props.familyCandidates && props.familyCandidates.length > 0 && (
                <>
                  <p>Esta família tem várias pessoas. Escolha uma:</p>
                  <ul className="demand-flow-options">
                    {props.familyCandidates.map((candidate) => (
                      <li key={candidate.id}>
                        <button type="button" disabled={payloadLocked} onClick={() => choosePerson(candidate)}>{candidate.label}</button>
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
                    <button type="button" disabled={payloadLocked} onClick={() => choosePerson({ id: found.id, label: found.label })}>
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
              {items.some((item) => item.nature === "ADMINISTRATIVA") && (
                <p>Serviços administrativos internos não pedem cidadão: escolha um atendimento assistencial para solicitar para uma pessoa, ou um administrativo para demanda interna.</p>
              )}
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
                        disabled={payloadLocked}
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
              {service?.instructions && <p>{service.instructions}</p>}
              {service?.requirements && <p>Requisitos: {service.requirements}</p>}
              {requiredMissing.length > 0 && (
                <p role="status">
                  Faltam campos exigidos por este serviço: {requiredMissing.map((f) => f.label).join("; ")}.
                  {requiredMissing.some((f) => f.field === "contact") ? " Abra a solicitação a partir da visita registrada." : ""}
                  {requiredMissing.some((f) => f.field === "followup") ? " Abra a solicitação a partir do acompanhamento." : ""}
                </p>
              )}
              {options.length > 0 && (
                <ul className="demand-flow-options">
                  {options.map((option) => (
                    <li key={option}>
                      <button type="button" disabled={payloadLocked} aria-pressed={reasonOption === option} onClick={() => chooseReasonOption(option)}>
                        {option}
                      </button>
                    </li>
                  ))}
                  <li>
                    <button type="button" disabled={payloadLocked} aria-pressed={reasonOption === FREE_REASON} onClick={() => chooseReasonOption(FREE_REASON)}>
                      Outro motivo
                    </button>
                  </li>
                </ul>
              )}
              {(!options.length || reasonOption === FREE_REASON) && (
                <label>
                  Motivo (texto curto)
                  <textarea
                    disabled={payloadLocked}
                    value={reasonText}
                    maxLength={1000}
                    rows={3}
                    onChange={(event) => {
                      saveSuppressed.current = false;
                      setReasonText(event.target.value);
                      if (!options.length) setReasonOption(FREE_REASON);
                    }}
                  />
                </label>
              )}
              {reasonOption && reasonOption !== FREE_REASON && (
                <label>
                  Ajustar o motivo (opcional)
                  <textarea
                    disabled={payloadLocked}
                    value={reasonText}
                    maxLength={1000}
                    rows={2}
                    onChange={(event) => {
                      saveSuppressed.current = false;
                      setReasonText(event.target.value);
                    }}
                    placeholder={reasonOption}
                  />
                </label>
              )}
              <p>Destino: {destinationText(service)}</p>
            </div>
          )}

          {step === "revisao" && (
            <div>
              <h4>Confira e confirme</h4>
              <p>O setor vai avaliar a solicitação. Nenhum atendimento está agendado ainda.</p>
              <p role="status">Destino: {destinationText(service)}. Prioridade operacional: {priorityText(service)}{service?.sla_business_days ? `. Prazo: ${service.sla_business_days} dias úteis` : ""}.</p>
              {service?.instructions && <p>{service.instructions}</p>}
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
                disabled={busy || (step === "pessoa" && !person) || (step === "servico" && !service) || (step === "motivo" && (!reasonValid || requiredMissing.length > 0))}
                onClick={() => setStep(steps[Math.min(steps.length - 1, stepIndex + 1)])}
              >
                Continuar
              </button>
            )}
            {step === "revisao" && (
              <button
                type="button"
                className="acs-primary"
                disabled={busy || (!isAdministrative && !person) || !service || !reasonValid || requiredMissing.length > 0}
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
