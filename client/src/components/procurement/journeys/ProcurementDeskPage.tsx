import { useEffect, useMemo, useState } from "react";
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
  restorePersistedPurchaseList,
  saveProcurementJourney,
  todayISO,
  type ProcurementJourneyContext,
  type ProcurementJourneyData,
  type ProcurementJourneyIds,
  type ProcurementJourneyType,
} from "@/lib/procurementJourney";
import type { ProcurementService } from "@/lib/procurementService";
import { ProcurementJourneyConsole } from "./ProcurementJourneyConsole";
import "./ProcurementJourney.css";

export type DeskJourneyRequest = {
  type: ProcurementJourneyType;
  ids?: ProcurementJourneyIds;
  data?: ProcurementJourneyData;
} | null;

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
};

function buildCards(data: AtasWorkspaceData): Array<{ group: string; cards: Card[] }> {
  const summary = deskSummary(data);
  const drafts = data.pedidos.filter(pedido => pedidoEstado(pedido) === "RASCUNHO").length;
  const returned = data.pedidos.filter(pedido => pedidoEstado(pedido) === "DEVOLVIDO").length;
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
          title: "Registrar entrega",
          text: "Conferir quantidades pendentes e abrir divergência na mesma operação.",
          icon: <Truck size={17} />,
          count: summary.receipts,
        },
        {
          type: "consumo",
          title: "Conciliar consumo",
          text: "Baixar o que foi efetivamente consumido e liberar a reserva do pedido.",
          icon: <PackageCheck size={17} />,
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
  const summary = useMemo(() => deskSummary(data), [data]);
  const groups = useMemo(() => buildCards(data), [data]);

  useEffect(() => {
    if (!initialRequest) return;
    const context = createProcurementJourney(
      initialRequest.type,
      "mesa-de-trabalho",
      {
        operatorId: null,
        ids: initialRequest.ids ?? {},
        data:
          initialRequest.data ??
          (initialRequest.type === "pendencia"
            ? { pendenciaModo: "resolver" }
            : {}),
      }
    );
    setJourney(context);
    setReadOnlyReceipt(false);
    saveProcurementJourney(context);
    onRequestHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRequest]);

  useEffect(() => {
    if (journey) return;
    const stored = loadProcurementJourney();
    if (stored) setResume(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = (
    type: ProcurementJourneyType,
    ids?: ProcurementJourneyIds,
    data?: ProcurementJourneyData
  ) => {
    const context = createProcurementJourney(type, "mesa-de-trabalho", {
      ids: ids ?? {},
      data:
        data ??
        (type === "pendencia" ? { pendenciaModo: "resolver" } : {}),
    });
    setJourney(context);
    setResume(null);
    setReadOnlyReceipt(false);
    saveProcurementJourney(context);
  };

  const handleChange = (next: ProcurementJourneyContext) => {
    setJourney(next);
    if (["completed", "cancelled"].includes(next.status)) {
      clearProcurementJourney();
    } else {
      saveProcurementJourney(next);
    }
  };

  const close = () => {
    if (!readOnlyReceipt) clearProcurementJourney();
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
        <button className="proc-button" onClick={onRefresh} disabled={busy}>
          <RefreshCw size={15} /> Atualizar situação
        </button>
      </div>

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
                                ? "Registro de entrega"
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
          </div>
          <button
            type="button"
            className="journey-primary"
            onClick={() => {
              setJourney(resume);
              setResume(null);
              setReadOnlyReceipt(false);
            }}
          >
            <PlayCircle size={15} /> Retomar
          </button>
          <button
            type="button"
            className="journey-secondary"
            onClick={() => {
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
        <button type="button" onClick={() => start("aprovacao")}>
          <span>Decisões pendentes</span>
          <strong>{summary.approvals}</strong>
          <small>Pedidos enviados para análise</small>
          <ArrowRight size={15} />
        </button>
        <button type="button" onClick={() => start("entrega")}>
          <span>Entregas atrasadas</span>
          <strong>{summary.lateDeliveries}</strong>
          <small>{summary.receipts} pedidos em recebimento</small>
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
            {group.cards.map(card => (
              <button
                type="button"
                key={`${card.type}-${card.title}`}
                className={`journey-card${card.primary ? " is-primary" : ""}`}
                onClick={() =>
                  start(card.type, card.ids, card.data)
                }
              >
                <span className="journey-card-icon">{card.icon}</span>
                <span className="journey-card-body">
                  <strong>
                    {card.title}
                    {card.count !== undefined && card.count > 0 && (
                      <em>{card.count}</em>
                    )}
                  </strong>
                  <small>{card.text}</small>
                </span>
                <ArrowRight size={15} />
              </button>
            ))}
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
                  onClick={() => start("entrega", { pedidoId: pedido.id })}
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
