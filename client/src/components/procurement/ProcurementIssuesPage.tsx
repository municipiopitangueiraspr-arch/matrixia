import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AtasWorkspaceData, Pedido, PedidoOcorrencia } from "@/lib/atas";
import { formatDate, formatNumber } from "@/lib/atas";
import { getPageMetadata, getPageRange, type PageResult } from "@/lib/pagination";
import { supabase } from "@/lib/supabase";
import { loadScalePage } from "@/lib/procurementScale";
import { pedidoEstado, pedidoEstadoLabel } from "@/lib/procurementStates";
import type { StartJourney } from "./workspaces/types";

type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
  onStartJourney?: StartJourney;
};

type OrderContext = Pick<
  Pedido,
  "id" | "numero_pedido" | "status" | "status_aprovacao" | "estado_fluxo"
>;

type IssueCounts = {
  open: number | null;
  critical: number | null;
  receivingOrders: number | null;
};

const PAGE_SIZE = 25;
const ISSUE_COLUMNS =
  "id,municipio_id,pedido_id,entrega_id,tipo,severidade,descricao,resolvida,status,responsavel_id,prazo,bloqueante,instrucao,resolucao,registrada_por,resolvida_por,resolvida_em,created_at,updated_at";
const RECEIVING_STATES = [
  "APROVADO",
  "EM_RECEBIMENTO",
  "PARCIALMENTE_RECEBIDO",
];

function safeSearchTerm(value: string) {
  return value
    .trim()
    .replace(/[,%_()\\"]/g, " ")
    .replace(/\s+/g, " ");
}

async function legacyIssuePage(page: number, search: string, severity: string, onlyOpen: boolean): Promise<PageResult<PedidoOcorrencia>> {
  let query = supabase.from("pedidos_ocorrencias").select(ISSUE_COLUMNS, { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (onlyOpen) query = query.eq("resolvida", false);
  if (severity !== "TODAS") query = query.eq("severidade", severity);
  if (search) query = query.or(`tipo.ilike.%${search}%,descricao.ilike.%${search}%`);
  const result = await query;
  if (result.error) throw result.error;
  const metadata = getPageMetadata(page, PAGE_SIZE, result.count || 0);
  return { ...metadata, rows: (result.data || []) as PedidoOcorrencia[] };
}

async function legacyReceivingPage(page: number): Promise<PageResult<Pedido>> {
  const result = await supabase.from("pedidos").select("id,numero_pedido,status,status_aprovacao,estado_fluxo", { count: "exact" }).in("estado_fluxo", RECEIVING_STATES).order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (result.error) throw result.error;
  const metadata = getPageMetadata(page, PAGE_SIZE, result.count || 0);
  return { ...metadata, rows: (result.data || []) as Pedido[] };
}

export function ProcurementIssuesPage({
  data,
  busy,
  onRefresh,
  onStartJourney,
}: Props) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [severity, setSeverity] = useState("TODAS");
  const [page, setPage] = useState(1);
  const [refreshToken, setRefreshToken] = useState(0);
  const [rows, setRows] = useState<PedidoOcorrencia[]>([]);
  const [receivingOrders, setReceivingOrders] = useState<Pedido[]>([]);
  const [receivingPage, setReceivingPage] = useState(1);
  const [receivingTotal, setReceivingTotal] = useState(0);
  const [ordersById, setOrdersById] = useState<Record<number, OrderContext>>(
    {}
  );
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<IssueCounts>({
    open: null,
    critical: null,
    receivingOrders: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestSequence = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(safeSearchTerm(search));
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    let active = true;
    setLoading(true);
    setError("");

    const load = async () => {
      try {
        const hasScaleRpc = typeof (supabase as unknown as { rpc?: unknown }).rpc === "function";
        const [pageResult, openResult, criticalResult, receivingResult] =
          await Promise.all([
            hasScaleRpc ? loadScalePage({ resource: "ocorrencias", page, pageSize: PAGE_SIZE, search: debouncedSearch, states: severity === "TODAS" ? undefined : [severity], onlyOpen }) : legacyIssuePage(page, debouncedSearch, severity, onlyOpen),
            supabase
              .from("pedidos_ocorrencias")
              .select("id", { count: "exact", head: true })
              .eq("resolvida", false),
            supabase
              .from("pedidos_ocorrencias")
              .select("id", { count: "exact", head: true })
              .eq("resolvida", false)
              .eq("severidade", "CRITICA"),
            hasScaleRpc ? loadScalePage({ resource: "pedidos", page: receivingPage, pageSize: PAGE_SIZE, states: RECEIVING_STATES }) : legacyReceivingPage(receivingPage),
          ]);

        for (const result of [openResult, criticalResult]) {
          if (result.error) throw result.error;
        }

        const issues = pageResult.rows as PedidoOcorrencia[];
        const metadata = getPageMetadata(
          page,
          PAGE_SIZE,
          pageResult.total
        );
        if (metadata.page !== page) {
          if (active) setPage(metadata.page);
          return;
        }

        const orderIds = [...new Set(issues.map(issue => issue.pedido_id))];
        let orders: OrderContext[] = [];
        if (orderIds.length) {
          const orderResult = await supabase
            .from("pedidos")
            .select("id,numero_pedido,status,status_aprovacao,estado_fluxo")
            .in("id", orderIds);
          if (orderResult.error) throw orderResult.error;
          orders = (orderResult.data || []) as OrderContext[];
        }
        if (!active || requestId !== requestSequence.current) return;

        setRows(issues);
        setOrdersById(
          Object.fromEntries(orders.map(order => [order.id, order]))
        );
        setTotal(pageResult.total);
        setReceivingOrders(receivingResult.rows);
        setReceivingTotal(receivingResult.total);
        setCounts({
          open: openResult.count || 0,
          critical: criticalResult.count || 0,
          receivingOrders: receivingResult.total,
        });
      } catch (reason) {
        if (!active || requestId !== requestSequence.current) return;
        setRows([]);
        setOrdersById({});
        setTotal(0);
        setCounts({ open: null, critical: null, receivingOrders: null });
        setError(
          reason instanceof Error
            ? reason.message
            : "Não foi possível carregar as pendências do servidor."
        );
      } finally {
        if (active && requestId === requestSequence.current) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [debouncedSearch, onlyOpen, page, receivingPage, refreshToken, severity]);

  const pageMetadata = getPageMetadata(page, PAGE_SIZE, total);
  const pageRange = getPageRange(pageMetadata);
  const receivingMetadata = getPageMetadata(receivingPage, PAGE_SIZE, receivingTotal);
  const receivingRange = getPageRange(receivingMetadata);

  const refresh = () => {
    onRefresh();
    setRefreshToken(value => value + 1);
  };

  return (
    <div className="proc-page">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Fila de exceções</span>
          <h1>Pendências e divergências</h1>
          <p>
            Trate recebimentos divergentes com responsável, evidência, estado e
            resolução auditável.
          </p>
        </div>
        <button
          className="proc-button"
          onClick={refresh}
          disabled={busy || loading}
        >
          <RefreshCw size={15} /> Atualizar
        </button>
      </div>
      <section className="proc-kpi-grid">
        <article className="proc-kpi-card proc-kpi-card--warning">
          <span>
            <TriangleAlert size={16} /> Pendências abertas
          </span>
          <strong>{counts.open ?? (loading ? "…" : "—")}</strong>
          <small>contagem completa no servidor</small>
        </article>
        <article className="proc-kpi-card">
          <span>
            <ClipboardCheck size={16} /> Pedidos em recebimento
          </span>
          <strong>{counts.receivingOrders ?? (loading ? "…" : "—")}</strong>
          <small>contagem completa no servidor</small>
        </article>
        <article className="proc-kpi-card proc-kpi-card--warning">
          <span>
            <AlertTriangle size={16} /> Críticas abertas
          </span>
          <strong>{counts.critical ?? (loading ? "…" : "—")}</strong>
          <small>prioridade máxima</small>
        </article>
      </section>
      <div className="proc-toolbar">
        <label className="proc-search">
          <Search size={16} />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Buscar tipo, descrição ou número do pedido"
            aria-label="Buscar tipo ou descrição da pendência"
          />
        </label>
        <select
          value={severity}
          onChange={event => {
            setSeverity(event.target.value);
            setPage(1);
          }}
          aria-label="Filtrar severidade"
        >
          <option value="TODAS">Todas as severidades</option>
          <option value="NORMAL">Normal</option>
          <option value="ALTA">Alta</option>
          <option value="CRITICA">Crítica</option>
        </select>
        <label className="proc-check-filter">
          <input
            type="checkbox"
            checked={onlyOpen}
            onChange={event => {
              setOnlyOpen(event.target.checked);
              setPage(1);
            }}
          />{" "}
          Somente abertas
        </label>
      </div>
      {error && (
        <div className="proc-empty" role="alert">
          Não foi possível carregar a fila de pendências: {error}
        </div>
      )}
      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Recebimentos que podem gerar exceção</span>
            <strong>Abra uma pendência no contexto do pedido</strong>
          </div>
        </div>
        <div className="proc-orders-list">
          {receivingOrders.map(pedido => (
            <article className="proc-order-card" key={pedido.id}>
              <header>
                <div>
                  <span className="section-kicker">
                    {pedido.numero_pedido || `Pedido #${pedido.id}`}
                  </span>
                  <h3>{pedidoEstadoLabel(pedidoEstado(pedido))}</h3>
                  <p>
                    {
                      data.entregas.filter(row => row.pedido_id === pedido.id)
                        .length
                    }{" "}
                    entrega(s) ·{" "}
                    {formatNumber(
                      data.itensPedidos.filter(
                        row => row.pedido_id === pedido.id
                      ).length
                    )}{" "}
                    item(ns)
                  </p>
                </div>
                <button
                  className="proc-button proc-button--small proc-button--danger"
                  onClick={() =>
                    onStartJourney?.(
                      "pendencia",
                      { pedidoId: pedido.id },
                      { pendenciaModo: "abrir" }
                    )
                  }
                  disabled={busy || !onStartJourney}
                >
                  <TriangleAlert size={14} /> Abrir pendência
                </button>
              </header>
            </article>
          ))}
        </div>
        <div className="proc-pagination" aria-label="Paginação dos pedidos em recebimento">
          <span>{receivingRange.start}–{receivingRange.end} de {receivingMetadata.total}</span>
          <button type="button" className="proc-button proc-button--small" disabled={!receivingMetadata.hasPrevious || loading} onClick={() => setReceivingPage(value => Math.max(1, value - 1))}>Anterior</button>
          <button type="button" className="proc-button proc-button--small" disabled={!receivingMetadata.hasNext || loading} onClick={() => setReceivingPage(value => value + 1)}>Próxima</button>
        </div>
      </section>
      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Fila de trabalho</span>
            <strong>{total} ocorrência(s) no recorte filtrado</strong>
          </div>
        </div>
        <div className="proc-orders-list" aria-busy={loading}>
          {rows.map(issue => {
            const pedido = ordersById[issue.pedido_id];
            const state = pedido ? pedidoEstado(pedido) : "ESTADO_DESCONHECIDO";
            return (
              <article className="proc-order-card" key={issue.id}>
                <header>
                  <div>
                    <span className="section-kicker">
                      {issue.tipo} ·{" "}
                      {pedido?.numero_pedido || `Pedido #${issue.pedido_id}`}
                    </span>
                    <h3>{issue.descricao}</h3>
                    <p>
                      {formatDate(issue.created_at)} ·{" "}
                      {issue.bloqueante ? "Bloqueante" : "Não bloqueante"} ·
                      pedido: {pedidoEstadoLabel(state)}
                    </p>
                  </div>
                  <span
                    className={`proc-tag ${issue.resolvida ? "proc-tag--ok" : issue.severidade === "CRITICA" ? "proc-tag--danger" : "proc-tag--warning"}`}
                  >
                    {issue.resolvida ? "Resolvida" : issue.severidade}
                  </span>
                </header>
                <div className="proc-order-body">
                  <div>
                    <strong>Instrução operacional</strong>
                    <p>
                      {issue.instrucao ||
                        "Registrar evidência e executar a correção autorizada."}
                    </p>
                  </div>
                  <div>
                    <strong>Resultado</strong>
                    <p>{issue.resolucao || "Aguardando responsável."}</p>
                  </div>
                </div>
                <footer className="proc-order-actions">
                  {!issue.resolvida && (
                    <button
                      className="proc-button proc-button--small proc-button--success"
                      onClick={() =>
                        onStartJourney?.(
                          "pendencia",
                          { pedidoId: issue.pedido_id, ocorrenciaId: issue.id },
                          { pendenciaModo: "resolver" }
                        )
                      }
                      disabled={busy || !onStartJourney}
                    >
                      <CheckCircle2 size={14} /> Resolver pendência
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
          {!loading && !error && !rows.length && (
            <div className="proc-empty">
              Nenhuma pendência corresponde aos filtros.
            </div>
          )}
          {loading && <div className="proc-empty">Carregando pendências…</div>}
        </div>
        {total > PAGE_SIZE && (
          <nav
            className="proc-pagination"
            aria-label="Paginação das pendências"
          >
            <span>
              Mostrando {pageRange.start}–{pageRange.end} de {total} ocorrências
            </span>
            <div className="proc-pagination-controls">
              <button
                type="button"
                className="proc-button proc-button--small"
                onClick={() => setPage(pageMetadata.page - 1)}
                disabled={loading || !pageMetadata.hasPrevious}
                aria-label="Página anterior"
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <strong>
                Página {pageMetadata.page} de {pageMetadata.pageCount}
              </strong>
              <button
                type="button"
                className="proc-button proc-button--small"
                onClick={() => setPage(pageMetadata.page + 1)}
                disabled={loading || !pageMetadata.hasNext}
                aria-label="Próxima página"
              >
                Próxima <ChevronRight size={14} />
              </button>
            </div>
          </nav>
        )}
      </section>
    </div>
  );
}
