import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FileWarning,
  PackageCheck,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Truck,
  WalletCards,
  X,
} from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { formatMoney } from "@/lib/atas";
import { pedidoEstado } from "@/lib/procurementStates";
import {
  ataLabel,
  clearProcurementJourney,
  createProcurementJourney,
  deskSummary,
  formatDateBR,
  itemBalance,
  itemLabel,
  loadProcurementJourney,
  nextStepForOrder,
  orderLabel,
  orderProgress,
  searchAtas,
  searchItems,
  searchOrders,
  restorePersistedPurchaseList,
  saveProcurementJourney,
  todayISO,
  type ProcurementJourneyContext,
  type ProcurementJourneyData,
  type ProcurementJourneyIds,
  type ProcurementJourneyType,
} from "@/lib/procurementJourney";
import type { ProcurementService } from "@/lib/procurementService";
import { loadAllScalePages, loadMesaResumo, loadScalePage, type MesaResumo } from "@/lib/procurementScale";
import {
  cancelProcurementJourneyServer,
  loadProcurementJourneyServer,
  saveProcurementJourneyServer,
} from "@/lib/procurementJourneyServer";
import { ProcurementJourneyConsole } from "./ProcurementJourneyConsole";
import "./ProcurementJourney.css";

export type DeskJourneyRequest = {
  type: ProcurementJourneyType;
  ids?: ProcurementJourneyIds;
  data?: ProcurementJourneyData;
} | null;

const COMPLETED_APPROVALS_STORAGE_KEY = "matrixia:compras:aprovacoes-concluidas";

type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
  operatorName?: string;
  initialRequest?: DeskJourneyRequest;
  onRequestHandled?: () => void;
  onNavigate: (screen: string) => void;
  service?: ProcurementService;
};

type Card = {
  type: ProcurementJourneyType;
  title: string;
  text: string;
  icon: ReactNode;
  count?: number;
  primary?: boolean;
  ids?: ProcurementJourneyIds;
  data?: ProcurementJourneyData;
  screen?: string;
};

type DeskSearchResult = {
  key: string;
  category: string;
  title: string;
  detail: string;
  type: ProcurementJourneyType;
  ids: ProcurementJourneyIds;
  screen?: string;
};

function buildCards(data: AtasWorkspaceData, serverSummary: MesaResumo | null): Array<{ group: string; cards: Card[] }> {
  const fallback = deskSummary(data);
  const summary = serverSummary ? {
    approvals: serverSummary.approvals,
    receipts: serverSummary.receipts,
    readyToClose: serverSummary.ready_to_close,
    blockingIssues: serverSummary.blocking_issues,
    pendingReversals: serverSummary.pending_reversals,
  } : fallback;
  const drafts = serverSummary?.drafts ?? data.pedidos.filter(pedido => pedidoEstado(pedido) === "RASCUNHO").length;
  const returned = serverSummary?.returned ?? data.pedidos.filter(pedido => pedidoEstado(pedido) === "DEVOLVIDO").length;
  return [
    {
      group: "Saldos e execução contratual",
      cards: [
        {
          type: "saldo",
          title: "Consultar saldo",
          text: "Escolha o item e veja contratado, reservado, consumido e o saldo oficial.",
          icon: <WalletCards size={17} />,
          primary: true,
        },
        {
          type: "ajuste_saldo",
          title: "Ajustar saldo",
          text: "Conferir o piso comprometido, justificar e gravar com auditoria.",
          icon: <ShieldCheck size={17} />,
        },
        {
          type: "reconciliacao",
          title: "Reconciliar saldos",
          text: "Recalcular o saldo pela fórmula oficial e listar divergências.",
          icon: <ClipboardCheck size={17} />,
        },
      ],
    },
    {
      group: "Pedidos",
      cards: [
        {
          type: "pedido",
          title: "Abrir pedido",
          text: "Montar o pedido item a item, com saldo conferido e revisão antes de gravar.",
          icon: <ClipboardList size={17} />,
          primary: true,
        },
        {
          type: "enviar_pedido",
          title: "Enviar para aprovação",
          text: "Revisar pedido, itens e valor antes de encaminhar o rascunho.",
          icon: <ClipboardCheck size={17} />,
          count: drafts,
          primary: drafts > 0,
        },
        {
          type: "ajustar_itens",
          title: "Ajustar itens do pedido",
          text: "Comparar quantidades atuais e propostas; justificar ajustes após o rascunho.",
          icon: <PackageCheck size={17} />,
        },
        {
          type: "responder_devolucao",
          title: "Responder devolução",
          text: "Escolher aceitar ou contestar; a contestação exige justificativa registrada.",
          icon: <RotateCcw size={17} />,
          count: returned,
          primary: returned > 0,
        },
        {
          type: "aprovacao",
          title: "Decidir pedido",
          text: "Conferir saldo, reservas e pendências antes de aprovar, devolver ou rejeitar.",
          icon: <ClipboardCheck size={17} />,
          count: summary.approvals,
        },
        {
          type: "cancelamento",
          title: "Cancelar pedido",
          text: "Verificar se o pedido pode ser cancelado e registrar o motivo.",
          icon: <FileWarning size={17} />,
        },
      ],
    },
    {
      group: "Entregas e execução",
      cards: [
        {
          type: "entrega",
          title: "Acompanhar recebimentos",
          text: "Consultar os registros de recebimento feitos pelo módulo responsável pelo almoxarifado.",
          icon: <Truck size={17} />,
          count: summary.receipts,
          screen: "recebimentos",
        },
        {
          type: "previsao_entrega",
          title: "Atualizar previsão de entrega",
          text: "Corrigir a data prevista do pedido com revisão e confirmação antes de gravar.",
          icon: <RefreshCw size={17} />,
        },
        {
          type: "consumo",
          title: "Conciliar consumo",
          text: "Baixar o que foi efetivamente consumido e liberar a reserva do pedido.",
          icon: <PackageCheck size={17} />,
        },
        {
          type: "liberacao_reserva",
          title: "Liberar reserva",
          text: "Selecionar uma reserva ativa, informar o motivo e liberar com auditoria.",
          icon: <ShieldCheck size={17} />,
        },
        {
          type: "encerramento",
          title: "Encerrar pedido",
          text: "Conferir recebimento, consumo e pendências antes do encerramento.",
          icon: <ShieldCheck size={17} />,
          count: summary.readyToClose,
        },
      ],
    },
    {
      group: "Exceções",
      cards: [
        {
          type: "pendencia",
          title: "Resolver pendência",
          text: "Tratar ocorrência bloqueante e devolver o pedido ao fluxo.",
          icon: <AlertTriangle size={17} />,
          count: summary.blockingIssues,
          primary: summary.blockingIssues > 0,
        },
        {
          type: "pendencia",
          title: "Abrir pendência",
          text: "Registrar divergência em um recebimento com descrição e severidade.",
          icon: <FileWarning size={17} />,
          data: { pendenciaModo: "abrir" },
        },
        {
          type: "estorno",
          title: "Tratar estorno",
          text: "Solicitar estorno de saldo reservado ou decidir uma solicitação pendente.",
          icon: <RotateCcw size={17} />,
          count: summary.pendingReversals,
        },
      ],
    },
  ];
}

export function ProcurementDeskPage({
  data,
  busy,
  onRefresh,
  onFeedback,
  operatorName,
  initialRequest,
  onRequestHandled,
  onNavigate,
  service,
}: Props) {
  const [journey, setJourney] = useState<ProcurementJourneyContext | null>(null);
  const [resume, setResume] = useState<ProcurementJourneyContext | null>(null);
  const [readOnlyReceipt, setReadOnlyReceipt] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [approvalAllowedIds, setApprovalAllowedIds] = useState<number[] | null>(null);
  const [serverApprovalIds, setServerApprovalIds] = useState<number[] | null>(null);
  const [approvalPermissionMessage, setApprovalPermissionMessage] = useState("");
  const [completedApprovalOrderIds, setCompletedApprovalOrderIds] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(COMPLETED_APPROVALS_STORAGE_KEY) || "[]");
      return Array.isArray(saved) ? saved.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : [];
    } catch {
      return [];
    }
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [serverSummary, setServerSummary] = useState<MesaResumo | null>(null);
  const summary = useMemo(() => serverSummary ? {
    criticalBalances: serverSummary.critical_balances,
    totalItems: serverSummary.total_items,
    availableUnits: serverSummary.available_units,
    approvals: serverSummary.approvals,
    receipts: serverSummary.receipts,
    lateDeliveries: serverSummary.late_deliveries,
    blockingIssues: serverSummary.blocking_issues,
    readyToClose: serverSummary.ready_to_close,
    pendingReversals: serverSummary.pending_reversals,
  } : deskSummary(data), [data, serverSummary]);
  const groups = useMemo(() => buildCards(data, serverSummary), [data, serverSummary]);
  const pendingApprovalIds = useMemo(
    () => serverApprovalIds ?? data.pedidos
      .filter(pedido => ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(pedidoEstado(pedido)))
      .map(pedido => pedido.id),
    [data.pedidos, serverApprovalIds]
  );

  useEffect(() => {
    let active = true;
    void loadMesaResumo().then(result => {
      if (active) setServerSummary(result);
    }).catch(() => {
      if (active) setServerSummary(null);
    });
    return () => { active = false; };
  }, [data]);

  useEffect(() => {
    let active = true;
    void loadAllScalePages({ resource: "pedidos", states: ["ENVIADO_PARA_ANALISE", "EM_ANALISE"] })
      .then(rows => {
        if (active) setServerApprovalIds(rows.map(row => row.id));
      })
      .catch(() => {
        if (active) setServerApprovalIds(null);
      });
    return () => { active = false; };
  }, [data.pedidos.length]);

  useEffect(() => {
    let active = true;
    setApprovalAllowedIds(null);
    setApprovalPermissionMessage("");
    if (!pendingApprovalIds.length) {
      setApprovalAllowedIds([]);
      return () => { active = false; };
    }
    if (!service) {
      setApprovalAllowedIds([]);
      setApprovalPermissionMessage("Não foi possível consultar a autorização para aprovar. Atualize a mesa ou acione a equipe responsável.");
      return () => { active = false; };
    }
    void service.pedidosAprovaveis(pendingApprovalIds).then(ids => {
      if (active) setApprovalAllowedIds(ids);
    }).catch(() => {
      if (!active) return;
      setApprovalAllowedIds([]);
      setApprovalPermissionMessage("Não foi possível verificar a autorização para decidir pedidos. Nenhuma jornada de aprovação foi liberada.");
    });
    return () => { active = false; };
  }, [service, pendingApprovalIds]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === "Escape" && searchOpen) {
        event.preventDefault();
        setSearchOpen(false);
        window.setTimeout(() => searchTriggerRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const localSearchResults = useMemo<DeskSearchResult[]>(() => {
    const query = searchTerm.trim();
    if (!query) return [];
    const atas = searchAtas(data.atas, query, 5).flatMap(ata => {
      const firstItem = data.itens.find(item => item.ata_id === ata.id);
      return firstItem ? [{
        key: `ata-${ata.id}`,
        category: "Ata",
        title: ata.numero_ata || `Ata #${ata.id}`,
        detail: ata.objeto || "Objeto não informado",
        type: "saldo" as const,
        ids: { ataId: ata.id, itemId: firstItem.id },
      }] : [];
    });
    const items = searchItems(data, query, null, 5).map(item => ({
      key: `item-${item.id}`,
      category: "Item",
      title: item.descricao,
      detail: `Item ${item.item_numero} · ${data.atas.find(ata => ata.id === item.ata_id)?.numero_ata ?? "Ata"}`,
      type: "saldo" as const,
      ids: { ataId: item.ata_id, itemId: item.id },
    }));
    const orders = searchOrders(data, query, null, 8).flatMap(pedido => {
      const state = pedidoEstado(pedido);
      const monitoringState = ["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA", "RECEBIDO"].includes(state);
      const type = state === "RASCUNHO"
        ? "enviar_pedido"
        : state === "DEVOLVIDO"
          ? "responder_devolucao"
          : monitoringState
            ? null
            : nextStepForOrder(pedido, data).journey;
      return type || monitoringState ? [{
        key: `pedido-${pedido.id}`,
        category: "Pedido",
        title: orderLabel(pedido),
        detail: monitoringState ? "Acompanhar recebimento" : nextStepForOrder(pedido, data).label,
        type: type ?? "entrega",
        screen: monitoringState ? "recebimentos" : undefined,
        ids: { pedidoId: pedido.id },
      }] : [];
    });
    return [...orders, ...items, ...atas].slice(0, 10);
  }, [data, searchTerm]);

  const [serverSearchResults, setServerSearchResults] = useState<DeskSearchResult[] | null>(null);
  const [serverSearchLoading, setServerSearchLoading] = useState(false);

  useEffect(() => {
    const query = searchTerm.trim();
    if (query.length < 2) {
      setServerSearchResults(null);
      setServerSearchLoading(false);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setServerSearchLoading(true);
      void Promise.all([
        loadScalePage({ resource: "atas", page: 1, pageSize: 5, search: query }),
        loadScalePage({ resource: "itens", page: 1, pageSize: 5, search: query }),
        loadScalePage({ resource: "pedidos", page: 1, pageSize: 8, search: query }),
      ]).then(([atas, itens, pedidos]) => {
        if (!active) return;
        const results: DeskSearchResult[] = [];
        for (const row of pedidos.rows) {
          const state = pedidoEstado(row);
          const monitoringState = ["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA", "RECEBIDO"].includes(state);
          const type = state === "RASCUNHO" ? "enviar_pedido" : state === "DEVOLVIDO" ? "responder_devolucao" : monitoringState ? null : nextStepForOrder(row, data).journey;
          if (type || monitoringState) results.push({ key: `pedido-${row.id}`, category: "Pedido", title: orderLabel(row), detail: monitoringState ? "Acompanhar recebimento" : nextStepForOrder(row, data).label, type: type ?? "entrega", screen: monitoringState ? "recebimentos" : undefined, ids: { pedidoId: row.id } });
        }
        for (const row of itens.rows) results.push({ key: `item-${row.id}`, category: "Item", title: row.descricao, detail: `Item ${row.item_numero} · ${row.numero_ata ?? "Ata"}`, type: "saldo", ids: { ataId: row.ata_id, itemId: row.id } });
        for (const row of atas.rows) {
          const firstItem = itens.rows.find(item => item.ata_id === row.id) ?? data.itens.find(item => item.ata_id === row.id);
          if (firstItem) results.push({ key: `ata-${row.id}`, category: "Ata", title: row.numero_ata || `Ata #${row.id}`, detail: row.objeto || "Objeto não informado", type: "saldo", ids: { ataId: row.id, itemId: firstItem.id } });
        }
        setServerSearchResults(results.slice(0, 10));
      }).catch(() => {
        if (active) setServerSearchResults(null);
      }).finally(() => {
        if (active) setServerSearchLoading(false);
      });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [data, searchTerm]);

  const searchResults = serverSearchResults ?? localSearchResults;

  useEffect(() => {
    if (!initialRequest) return;
    let active = true;
    const launch = (ids: ProcurementJourneyIds) => {
      const context = createProcurementJourney(initialRequest.type, "mesa-de-trabalho", {
        operatorId: null,
        ids,
        data:
          initialRequest.data ??
          (initialRequest.type === "pendencia"
            ? { pendenciaModo: "resolver" }
            : {}),
      });
      setJourney(context);
      setReadOnlyReceipt(false);
      persistJourney(context);
      onRequestHandled?.();
    };
    if (initialRequest.type === "entrega") {
      onNavigate("recebimentos");
      onRequestHandled?.();
      return () => { active = false; };
    }
    if (initialRequest.type !== "aprovacao") {
      launch(initialRequest.ids ?? {});
      return () => { active = false; };
    }
    if (!initialRequest.ids?.pedidoId) {
      setCompletedApprovalOrderIds([]);
      window.sessionStorage.removeItem(COMPLETED_APPROVALS_STORAGE_KEY);
    }
    const candidates = initialRequest.ids?.pedidoId
      ? [initialRequest.ids.pedidoId]
      : pendingApprovalIds;
    if (!service || !candidates.length) {
      setApprovalPermissionMessage(!candidates.length
        ? "Não há pedidos pendentes de decisão no snapshot carregado."
        : "Não foi possível verificar a autorização para decidir pedidos.");
      onRequestHandled?.();
      return () => { active = false; };
    }
    void service.pedidosAprovaveis(candidates).then(ids => {
      if (!active) return;
      setApprovalAllowedIds(current => Array.from(new Set([...(current ?? []), ...ids])));
      const selectedId = initialRequest.ids?.pedidoId ?? ids[0];
      if (!selectedId || !ids.includes(selectedId)) {
        setApprovalPermissionMessage("A aprovação é restrita à Secretaria responsável pelo departamento do pedido. Este usuário não tem permissão para decidir o registro.");
        onRequestHandled?.();
        return;
      }
      launch({ ...(initialRequest.ids ?? {}), pedidoId: selectedId });
    }).catch(() => {
      if (!active) return;
      setApprovalPermissionMessage("Não foi possível verificar a autorização para decidir pedidos. Nenhuma jornada de aprovação foi aberta.");
      onRequestHandled?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { active = false; };
  }, [initialRequest]);

  useEffect(() => {
    if (journey) return;
    let active = true;
    const stored = loadProcurementJourney();
    if (stored) setResume(stored);
    void loadProcurementJourneyServer().then(remote => {
      if (!active || !remote) return;
      saveProcurementJourney(remote);
      setResume(remote);
    }).catch(() => {
      // O fallback local permanece disponível quando a sessão não está autenticada
      // ou a RPC server-side está temporariamente indisponível.
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistJourney = (context: ProcurementJourneyContext) => {
    saveProcurementJourney(context);
    void saveProcurementJourneyServer(context).catch(() => {
      // Não perder o contexto local por falha transitória de rede ou sessão.
    });
  };

  const start = (
    type: ProcurementJourneyType,
    ids?: ProcurementJourneyIds,
    data?: ProcurementJourneyData
  ) => {
    if (type === "entrega") {
      onNavigate("recebimentos");
      return;
    }
    if (type === "aprovacao") {
      if (!ids?.pedidoId) {
        setCompletedApprovalOrderIds([]);
        window.sessionStorage.removeItem(COMPLETED_APPROVALS_STORAGE_KEY);
      }
      const targetId = ids?.pedidoId ?? approvalAllowedIds?.[0];
      if (approvalAllowedIds === null) {
        setApprovalPermissionMessage("Verificando a autorização para decidir pedidos. Aguarde e tente novamente.");
        return;
      }
      if (!targetId || !approvalAllowedIds.includes(targetId)) {
        setApprovalPermissionMessage("A aprovação é restrita à Secretaria responsável pelo departamento do pedido. Você não tem permissão para decidir este registro.");
        return;
      }
      ids = { ...(ids ?? {}), pedidoId: targetId };
    }
    const context = createProcurementJourney(type, "mesa-de-trabalho", {
      ids: ids ?? {},
      data:
        data ??
        (type === "pendencia" ? { pendenciaModo: "resolver" } : {}),
    });
    setJourney(context);
    setResume(null);
    setReadOnlyReceipt(false);
    setSearchOpen(false);
    setSearchTerm("");
      setApprovalPermissionMessage("");
    persistJourney(context);
  };

  const closeSearch = (restoreFocus = true) => {
    setSearchOpen(false);
    if (restoreFocus) window.setTimeout(() => searchTriggerRef.current?.focus(), 0);
  };

  const handleChange = (next: ProcurementJourneyContext) => {
    setJourney(next);
    if (["completed", "cancelled"].includes(next.status)) {
      void saveProcurementJourneyServer(next).catch(() => {
        // O snapshot local já foi atualizado; a próxima abertura tentará sincronizar.
      });
      clearProcurementJourney();
      if (next.status === "completed" && next.type === "aprovacao" && next.ids.pedidoId) {
        setCompletedApprovalOrderIds(current => {
          const updated = Array.from(new Set([...current, next.ids.pedidoId!]));
          window.sessionStorage.setItem(COMPLETED_APPROVALS_STORAGE_KEY, JSON.stringify(updated));
          return updated;
        });
      }
    } else {
      persistJourney(next);
    }
  };

  const close = () => {
    if (!readOnlyReceipt && journey) {
      void cancelProcurementJourneyServer(journey.journeyId).catch(() => {
        // O descarte local continua sendo permitido mesmo sem conectividade.
      });
      clearProcurementJourney();
    }
    setJourney(null);
    setReadOnlyReceipt(false);
  };

  const restart = () => {
    if (!journey) return;
    start(journey.type);
  };

  if (journey) {
    return (
      <ProcurementJourneyConsole
        data={data}
        journey={journey}
        operatorName={operatorName}
        service={service}
        allowedApprovalOrderIds={approvalAllowedIds ?? []}
        completedApprovalOrderIds={completedApprovalOrderIds}
        onChange={handleChange}
        onClose={close}
        onRestart={restart}
        onRefresh={async () => {
          onRefresh();
        }}
        onStartJourney={start}
        onOpenScreen={onNavigate}
      />
    );
  }

  const criticalItems = data.itens
    .filter(row => Number(row.quantidade_contratada || 0) > 0)
    .map(row => ({ row, balance: itemBalance(row, data) }))
    .filter(entry => entry.balance.critical)
    .sort((a, b) => a.balance.availablePercent - b.balance.availablePercent)
    .slice(0, 4);

  const lateOrders = data.pedidos
    .filter(pedido => {
      if (!pedido.data_prevista_entrega || pedido.data_prevista_entrega >= todayISO())
        return false;
      const state = pedidoEstado(pedido);
      if (
        !["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA"].includes(
          state
        )
      )
        return false;
      return orderProgress(pedido.id, data).some(row => row.pendingDelivery > 0);
    })
    .slice(0, 4);

  return (
    <div className="proc-page journey-desk">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Mesa de trabalho</span>
          <h1>Saldos, pedidos e entregas</h1>
          <p>
            Escolha a tarefa que você quer concluir. O sistema pergunta uma
            informação por vez, confere as regras e só grava depois da sua
            confirmação. As telas de consulta continuam disponíveis como
            retaguarda.
          </p>
        </div>
        <div className="journey-desk-heading-actions">
          <button ref={searchTriggerRef} type="button" className="journey-secondary" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearchOpen(true)}>
            <Search size={15} /> Buscar <kbd>Ctrl K</kbd>
          </button>
          <button className="proc-button" onClick={onRefresh} disabled={busy}>
            <RefreshCw size={15} /> Atualizar situação
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="journey-search-backdrop" onMouseDown={event => {
          if (event.target === event.currentTarget) closeSearch();
        }}>
          <section className="journey-search" role="dialog" aria-modal="true" aria-labelledby="journey-search-title" aria-describedby="journey-search-disclosure" onKeyDown={event => {
            if (event.key !== "Tab") return;
            const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])")];
            const first = focusable[0];
            const last = focusable.at(-1);
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}>
            <header>
              <div>
                <span>Busca operacional</span>
                <h2 id="journey-search-title">Pedido, Ata ou item</h2>
              </div>
              <button type="button" className="journey-icon-button" aria-label="Fechar busca" onClick={() => closeSearch()}>×</button>
            </header>
            <label className="journey-search-field">
              <Search size={17} aria-hidden="true" />
              <input
                ref={searchInputRef}
                autoComplete="off"
                value={searchTerm}
                onChange={event => setSearchTerm(event.target.value)}
                placeholder="Digite número, descrição ou objeto"
                aria-label="Buscar pedido, Ata ou item"
              />
            </label>
            <p id="journey-search-disclosure" className="journey-search-disclosure">
              {serverSearchLoading ? "Consultando registros autorizados no servidor…" : "A busca consulta pedidos, atas e itens no servidor; resultados adicionais podem ser acessados pela retaguarda."}
            </p>
            <div className="journey-search-results" role="list" aria-live="polite">
              {searchResults.map(result => (
                <button
                  type="button"
                  role="listitem"
                  key={result.key}
                  onClick={() => {
                    if (result.screen) {
                      closeSearch(false);
                      onNavigate(result.screen);
                    } else start(result.type, result.ids);
                  }}
                >
                  <span className="journey-search-category">{result.category}</span>
                  <span><strong>{result.title}</strong><small>{result.detail}</small></span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              ))}
              {searchTerm.trim() && searchResults.length === 0 && !serverSearchLoading && (
                <p className="journey-hint">Nenhum resultado acionável encontrado nos registros autorizados.</p>
              )}
              {!searchTerm.trim() && <p className="journey-hint">Digite para localizar e abrir uma jornada com o registro selecionado.</p>}
            </div>
            <div className="journey-search-footer"><span>Use Tab e Shift+Tab para navegar; Enter para abrir</span><kbd>Esc</kbd></div>
          </section>
        </div>
      )}

      {approvalPermissionMessage && (
        <p className="journey-access-note" role="status" aria-live="polite">
          <ShieldCheck size={15} aria-hidden="true" /> {approvalPermissionMessage}
        </p>
      )}

      {resume && (
        <section className="journey-resume" aria-label="Jornada salva">
          <Sparkles size={18} />
          <div>
            <strong>Você tem uma jornada em andamento</strong>
            <span>
              {resume.type === "saldo"
                ? "Consulta de saldo"
                : resume.type === "ajuste_saldo"
                  ? "Ajuste de saldo"
                  : resume.type === "reconciliacao"
                    ? "Reconciliação"
                    : resume.type === "pedido"
                      ? "Abertura de pedido"
                      : resume.type === "enviar_pedido"
                        ? "Envio para aprovação"
                        : resume.type === "ajustar_itens"
                          ? "Ajuste de itens"
                          : resume.type === "responder_devolucao"
                            ? "Resposta à devolução"
                            : resume.type === "aprovacao"
                              ? "Decisão de pedido"
                              : resume.type === "entrega"
                                ? "Jornada antiga de recebimento"
                                : resume.type === "consumo"
                                  ? "Conciliação de consumo"
                                  : resume.type === "encerramento"
                                    ? "Encerramento de pedido"
                                    : resume.type === "estorno"
                                      ? "Estorno"
                                      : resume.type === "cancelamento"
                                        ? "Cancelamento"
                                        : "Pendência"}{" "}
              · etapa {resume.step.replaceAll("_", " ")} · salva em{" "}
              {new Date(resume.events.at(-1)?.at ?? resume.expiresAt).toLocaleString("pt-BR")}
            </span>
            {resume.type === "entrega" && (
              <small role="status">
                A entrada é registrada no módulo do almoxarifado. Esta jornada antiga não pode ser retomada na Central.
              </small>
            )}
          </div>
          <button
            type="button"
            className="journey-primary"
            onClick={() => {
              if (resume.type === "entrega") {
                void cancelProcurementJourneyServer(resume.journeyId).catch(() => {});
                clearProcurementJourney();
                setResume(null);
                return;
              }
              if (resume.type === "aprovacao" && !approvalAllowedIds?.includes(resume.ids.pedidoId ?? -1)) {
                setApprovalPermissionMessage(approvalAllowedIds === null
                  ? "Verificando a autorização para retomar esta decisão. Tente novamente em instantes."
                  : "A aprovação é restrita à Secretaria responsável pelo departamento do pedido. Esta jornada salva não foi retomada.");
                return;
              }
              setJourney(resume);
              setResume(null);
              setReadOnlyReceipt(false);
            }}
            disabled={resume.type === "entrega" || (resume.type === "aprovacao" && approvalAllowedIds === null)}
          >
            <PlayCircle size={15} /> Retomar
          </button>
          <button
            type="button"
            className="journey-secondary"
            onClick={() => {
              void cancelProcurementJourneyServer(resume.journeyId).catch(() => {});
              clearProcurementJourney();
              setResume(null);
            }}
          >
            <X size={15} /> Descartar
          </button>
        </section>
      )}

      <section className="journey-metrics" aria-label="Situação do dia">
        <button type="button" onClick={() => start("saldo")}>
          <span>Saldos críticos</span>
          <strong>{summary.criticalBalances}</strong>
          <small>{summary.totalItems} itens · saldo abaixo de 20%</small>
          <ArrowRight size={15} />
        </button>
        <button type="button" onClick={() => start("aprovacao")} disabled={!approvalAllowedIds?.length}>
          <span>Decisões pendentes</span>
          <strong>{approvalAllowedIds?.length ?? "—"}</strong>
          <small>Pedidos autorizados para sua Secretaria</small>
          <ArrowRight size={15} />
        </button>
        <button type="button" onClick={() => onNavigate("recebimentos")}>
          <span>Recebimentos atrasados</span>
          <strong>{summary.lateDeliveries}</strong>
          <small>Acompanhar registros do almoxarifado</small>
          <ArrowRight size={15} />
        </button>
        <button type="button" onClick={() => start("pendencia")}>
          <span>Pendências bloqueantes</span>
          <strong>{summary.blockingIssues}</strong>
          <small>{summary.pendingReversals} estorno(s) pendente(s)</small>
          <ArrowRight size={15} />
        </button>
      </section>

      {groups.map(group => (
        <section className="journey-card-group" key={group.group}>
          <header>
            <span>{group.group}</span>
          </header>
          <div className="journey-card-grid">
            {group.cards.map(card => {
              const approvalBlocked = card.type === "aprovacao" && !approvalAllowedIds?.length;
              const approvalReason = approvalAllowedIds === null
                ? "Verificando autorização da Secretaria responsável…"
                : pendingApprovalIds.length === 0
                  ? "Não há pedidos aguardando decisão no snapshot carregado."
                  : approvalPermissionMessage || "A decisão é restrita à Secretaria responsável pelo departamento do pedido.";
              const descriptionId = `journey-card-reason-${card.type}-${group.group.replaceAll(" ", "-")}`;
              return (
              <button
                type="button"
                key={`${card.type}-${card.title}`}
                className={`journey-card${card.primary ? " is-primary" : ""}`}
                disabled={Boolean(approvalBlocked)}
                aria-describedby={approvalBlocked ? descriptionId : undefined}
                onClick={() => card.screen ? onNavigate(card.screen) : start(card.type, card.ids, card.data)}
              >
                <span className="journey-card-icon">{card.icon}</span>
                <span className="journey-card-body">
                  <strong>
                    {card.title}
                    {(card.type === "aprovacao" ? approvalAllowedIds?.length : card.count) !== undefined &&
                      (card.type === "aprovacao" ? (approvalAllowedIds?.length ?? 0) : (card.count ?? 0)) > 0 && (
                      <em>{card.type === "aprovacao" ? approvalAllowedIds?.length : card.count}</em>
                    )}
                  </strong>
                  <small>{card.text}</small>
                  {approvalBlocked && <small className="journey-card-reason" id={descriptionId}>{approvalReason}</small>}
                </span>
                <ArrowRight size={15} />
              </button>
              );
            })}
          </div>
        </section>
      ))}

      <section className="journey-desk-panels">
        <article>
          <header>
            <div>
              <span>Prioridade</span>
              <strong>Itens com saldo crítico</strong>
            </div>
            <span className="proc-tag proc-tag--warning">{criticalItems.length}</span>
          </header>
          {criticalItems.length ? (
            <div className="journey-desk-list">
              {criticalItems.map(entry => (
                <button
                  type="button"
                  key={entry.row.id}
                  onClick={() => start("ajuste_saldo", { itemId: entry.row.id, ataId: entry.row.ata_id })}
                >
                  <span>
                    <strong>{itemLabel(entry.row)}</strong>
                    <small>
                      {ataLabel(entry.balance.ata)} · saldo {entry.balance.available} de{" "}
                      {entry.balance.contracted}
                    </small>
                  </span>
                  <em>{Math.round(entry.balance.availablePercent)}%</em>
                </button>
              ))}
            </div>
          ) : (
            <p className="journey-hint">
              Nenhum item com saldo abaixo de 20% no snapshot autorizado.
            </p>
          )}
        </article>
        <article>
          <header>
            <div>
              <span>Monitoramento</span>
              <strong>Entregas atrasadas</strong>
            </div>
            <span className="proc-tag proc-tag--danger">{lateOrders.length}</span>
          </header>
          {lateOrders.length ? (
            <div className="journey-desk-list">
              {lateOrders.map(pedido => (
                <button
                  type="button"
                  key={pedido.id}
                  onClick={() => onNavigate("recebimentos")}
                >
                  <span>
                    <strong>{orderLabel(pedido)}</strong>
                    <small>
                      prazo {formatDateBR(pedido.data_prevista_entrega)} ·{" "}
                      {formatMoney(pedido.valor_total)}
                    </small>
                  </span>
                  <em>Conferir</em>
                </button>
              ))}
            </div>
          ) : (
            <p className="journey-hint">
              Nenhuma entrega atrasada com quantidade pendente.
            </p>
          )}
        </article>
      </section>

      <section className="journey-card-group" aria-label="Listas recentes">
        <header>
          <span>Listas recentes · recibos e PDFs</span>
        </header>
        <div className="journey-card-grid">
          {(data.listasCompra ?? []).filter(list => list.resultado).map(list => {
            const receipt = restorePersistedPurchaseList(list);
            const childCount = receipt?.data.pedidosCriados?.length ?? 0;
            const itemCount = receipt?.data.itensPedidoSnapshot?.length ?? 0;
            return (
              <button
                type="button"
                key={list.id}
                className="journey-card"
                disabled={!receipt}
                onClick={() => {
                  if (!receipt) return;
                  setJourney(receipt);
                  setReadOnlyReceipt(true);
                }}
              >
                <span className="journey-card-icon"><ClipboardList size={17} /></span>
                <span className="journey-card-body">
                  <strong>Lista {list.numero_lista}</strong>
                  <small>{new Date(list.created_at).toLocaleString("pt-BR")} · {childCount} pedido(s)-filho · {itemCount} item(ns)</small>
                </span>
                <ArrowRight size={15} />
              </button>
            );
          })}
          {!(data.listasCompra ?? []).some(list => list.resultado) && (
            <p className="journey-hint">As listas gravadas aparecerão aqui para reabrir recibos e reconstruir PDFs.</p>
          )}
        </div>
      </section>

      <section className="journey-retaguarda" aria-label="Retaguarda administrativa">
        <div>
          <strong>Retaguarda administrativa</strong>
          <span>
            Consultas, cadastros e relatórios continuam disponíveis para
            correções, importações e exceções. As jornadas chamam as mesmas RPCs
            dessas telas.
          </span>
        </div>
        <div className="journey-retaguarda-links">
          <button type="button" onClick={() => onNavigate("consulta")}>
            Consulta de atas <ArrowRight size={14} />
          </button>
          <button type="button" onClick={() => onNavigate("pedidos")}>
            Todos os pedidos <ArrowRight size={14} />
          </button>
          <button type="button" onClick={() => onNavigate("saldos")}>
            Saldos e consumo <ArrowRight size={14} />
          </button>
          <button type="button" onClick={() => onNavigate("pendencias")}>
            Fila de pendências <ArrowRight size={14} />
          </button>
          <button type="button" onClick={() => onNavigate("relatorios")}>
            Relatórios <ArrowRight size={14} />
          </button>
          <button type="button" onClick={() => onNavigate("faq")}>
            FAQ e manual <ArrowRight size={14} />
          </button>
        </div>
        <button
          type="button"
          className="journey-secondary"
          onClick={() => onFeedback("Situação atualizada a partir do snapshot autorizado do Supabase.")}
        >
          <ShieldCheck size={14} /> Fonte única: Supabase
        </button>
      </section>
    </div>
  );
}
