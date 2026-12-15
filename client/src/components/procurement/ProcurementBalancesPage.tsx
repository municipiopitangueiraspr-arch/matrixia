import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Filter,
  RefreshCw,
  Search,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AtasWorkspaceData, Consumo } from "@/lib/atas";
import { formatDate, formatMoney, formatNumber } from "@/lib/atas";
import { getPageMetadata, getPageRange } from "@/lib/pagination";
import { callAtaRpc } from "@/lib/atasOperations";
import { supabase } from "@/lib/supabase";
import type { StartJourney } from "./workspaces/types";

type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
  onStartJourney?: StartJourney;
};

type BalanceSnapshotItem = {
  item_ata_id: number;
  ata_id: number;
  numero_ata: string;
  item_numero: string;
  descricao: string;
  unidade_medida: string;
  contratado_qtd: number;
  valor_unitario: number;
  saldo_armazenado_qtd: number;
  saldo_armazenado_valor: number;
  reservado_qtd: number;
  reservado_qtd_consulta: number;
  reservas_ativas: number;
  consumido_qtd: number;
  consumido_qtd_consulta: number;
  consumo_periodo_qtd: number;
  consumo_periodo_valor: number;
  consumos_periodo: number;
  divergencia_qtd: number;
  divergencia_valor: number;
  reconciliacao_status: string;
  formula_aplicada: string;
};

type BalanceSummary = {
  itens_total: number;
  itens_pendentes: number;
  itens_divergentes: number;
  itens_criticos: number;
  contratado_qtd: number;
  saldo_armazenado_qtd: number;
  reservado_qtd: number;
  consumido_qtd: number;
  consumo_periodo_qtd: number;
  consumo_periodo_valor: number;
};

type BalanceSnapshot = {
  status?: string;
  itens?: BalanceSnapshotItem[];
  resumo?: Partial<BalanceSummary>;
  formula?: string;
};

type Execution = {
  consumed: number;
  reserved: number;
  total: number;
  available: number;
  percentage: number;
};

type BalanceRow = {
  item: BalanceSnapshotItem;
  execution: Execution;
  periodConsumed: number;
  periodValue: number;
  canonical: BalanceSnapshotItem;
};

const PAGE_SIZE = 25;

type BalancePageProps = {
  page: number;
  pageSize: number;
  total: number;
  busy: boolean;
  onChange: (page: number) => void;
};

function BalancePagination({
  page,
  pageSize,
  total,
  busy,
  onChange,
}: BalancePageProps) {
  const metadata = getPageMetadata(page, pageSize, total);
  const range = getPageRange(metadata);
  if (total <= pageSize) return null;

  return (
    <nav className="proc-pagination" aria-label="Paginação dos saldos">
      <span>
        Mostrando {range.start}–{range.end} de {metadata.total} itens
      </span>
      <div className="proc-pagination-controls">
        <button
          type="button"
          className="proc-button proc-button--small"
          onClick={() => onChange(metadata.page - 1)}
          disabled={busy || !metadata.hasPrevious}
          aria-label="Página anterior"
        >
          <ChevronLeft size={14} /> Anterior
        </button>
        <strong>
          Página {metadata.page} de {metadata.pageCount}
        </strong>
        <button
          type="button"
          className="proc-button proc-button--small"
          onClick={() => onChange(metadata.page + 1)}
          disabled={busy || !metadata.hasNext}
          aria-label="Próxima página"
        >
          Próxima <ChevronRight size={14} />
        </button>
      </div>
    </nav>
  );
}

function periodBounds(period: string) {
  if (!period) return { start: null, end: null };
  const [year, month] = period.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${period}-01`,
    end: `${period}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function ProcurementBalancesPage({
  data,
  busy,
  onRefresh,
  onStartJourney,
}: Props) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [ataId, setAtaId] = useState("TODAS");
  const [itemId, setItemId] = useState("TODOS");
  const [orgaoId, setOrgaoId] = useState("TODOS");
  const [period, setPeriod] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<BalanceSnapshot | null>(null);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [snapshotError, setSnapshotError] = useState("");
  const [selectedConsumptions, setSelectedConsumptions] = useState<Consumo[]>(
    []
  );
  const [selectedConsumptionsBusy, setSelectedConsumptionsBusy] =
    useState(false);
  const [selectedConsumptionsError, setSelectedConsumptionsError] =
    useState("");
  const [selectedConsumptionsPage, setSelectedConsumptionsPage] = useState(1);
  const [selectedConsumptionsTotal, setSelectedConsumptionsTotal] = useState(0);
  const requestSequence = useRef(0);
  const bounds = useMemo(() => periodBounds(period), [period]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadSnapshot = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setSnapshotBusy(true);
    setSnapshotError("");
    setSnapshot(null);
    try {
      const result = await callAtaRpc<BalanceSnapshot>(
        "gestao_atas_consulta_saldos_paginado",
        {
          p_ata_id: ataId === "TODAS" ? null : Number(ataId),
          p_item_ata_id: itemId === "TODOS" ? null : Number(itemId),
          p_orgao_id: orgaoId === "TODOS" ? null : Number(orgaoId),
          p_periodo_inicio: bounds.start,
          p_periodo_fim: bounds.end,
          p_busca: debouncedQuery || null,
          p_page: page,
          p_page_size: PAGE_SIZE,
        }
      );
      if (requestId === requestSequence.current) setSnapshot(result || {});
    } catch (error) {
      if (requestId === requestSequence.current) {
        setSnapshot(null);
        setSnapshotError(
          error instanceof Error
            ? error.message
            : "A consulta canônica não pôde ser carregada."
        );
      }
    } finally {
      if (requestId === requestSequence.current) setSnapshotBusy(false);
    }
  }, [ataId, bounds.end, bounds.start, debouncedQuery, itemId, orgaoId, page]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const rows = useMemo<BalanceRow[]>(
    () =>
      (snapshot?.itens || []).map(item => {
        const execution: Execution = {
          consumed: Number(
            item.consumido_qtd_consulta ?? item.consumido_qtd ?? 0
          ),
          reserved: Number(
            item.reservado_qtd_consulta ?? item.reservado_qtd ?? 0
          ),
          total: Number(item.contratado_qtd || 0),
          available: Number(item.saldo_armazenado_qtd || 0),
          percentage: Number(item.contratado_qtd)
            ? Math.min(
                100,
                ((Number(item.contratado_qtd) -
                  Number(item.saldo_armazenado_qtd)) /
                  Number(item.contratado_qtd)) *
                  100
              )
            : 0,
        };
        return {
          item,
          execution,
          periodConsumed: Number(item.consumo_periodo_qtd || 0),
          periodValue: Number(item.consumo_periodo_valor || 0),
          canonical: item,
        };
      }),
    [snapshot]
  );

  useEffect(() => {
    if (
      selectedId !== null &&
      !rows.some(row => row.item.item_ata_id === selectedId)
    ) {
      setSelectedId(null);
    }
  }, [rows, selectedId]);

  useEffect(() => {
    let active = true;
    if (selectedId === null) {
      setSelectedConsumptions([]);
      setSelectedConsumptionsPage(1);
      setSelectedConsumptionsTotal(0);
      setSelectedConsumptionsError("");
      setSelectedConsumptionsBusy(false);
      return () => {
        active = false;
      };
    }

    const loadSelectedConsumptions = async () => {
      setSelectedConsumptionsBusy(true);
      setSelectedConsumptionsError("");
      let request = supabase
        .from("consumos")
        .select(
          "id,ata_id,item_ata_id,orgao_solicitante_id,quantidade,valor_total,data_consumo,observacao,pedido_id,entrega_id,item_pedido_id,entrega_item_id",
          { count: "exact" }
        )
        .eq("item_ata_id", selectedId)
        .order("data_consumo", { ascending: false })
        .range((selectedConsumptionsPage - 1) * 10, selectedConsumptionsPage * 10 - 1);
      if (bounds.start) request = request.gte("data_consumo", bounds.start);
      if (bounds.end) request = request.lte("data_consumo", bounds.end);
      if (orgaoId !== "TODOS") {
        request = request.eq("orgao_solicitante_id", Number(orgaoId));
      }
      const result = await request;
      if (!active) return;
      if (result.error) {
        setSelectedConsumptions([]);
        setSelectedConsumptionsError(result.error.message);
      } else {
        setSelectedConsumptions((result.data || []) as Consumo[]);
        setSelectedConsumptionsTotal(result.count || 0);
      }
      setSelectedConsumptionsBusy(false);
    };

    void loadSelectedConsumptions().catch(error => {
      if (!active) return;
      setSelectedConsumptions([]);
      setSelectedConsumptionsError(
        error instanceof Error
          ? error.message
          : "Não foi possível consultar os consumos."
      );
      setSelectedConsumptionsBusy(false);
    });
    return () => {
      active = false;
    };
  }, [bounds.end, bounds.start, orgaoId, selectedConsumptionsPage, selectedId]);

  useEffect(() => {
    setSelectedConsumptionsPage(1);
  }, [bounds.end, bounds.start, orgaoId, selectedId]);

  const summary = snapshot?.resumo || {};
  const metrics = {
    contracted: Number(summary.contratado_qtd || 0),
    available: Number(summary.saldo_armazenado_qtd || 0),
    reserved: Number(summary.reservado_qtd || 0),
    consumed: Number(summary.consumo_periodo_qtd || 0),
    value: Number(summary.consumo_periodo_valor || 0),
    critical: Number(summary.itens_criticos || 0),
  };
  const totalRows = Number(summary.itens_total || 0);
  const pageMetadata = getPageMetadata(page, PAGE_SIZE, totalRows);
  const selected =
    rows.find(row => row.item.item_ata_id === selectedId) || null;

  useEffect(() => {
    if (snapshot && pageMetadata.page !== page) setPage(pageMetadata.page);
  }, [page, pageMetadata.page, snapshot]);

  const adjust = (currentItemId: number, ataItemId: number) => {
    onStartJourney?.("ajuste_saldo", {
      itemId: currentItemId,
      ataId: ataItemId,
    });
  };

  const reconcile = () => {
    onStartJourney?.("reconciliacao", {
      ataId: ataId === "TODAS" ? null : Number(ataId),
    });
  };

  const changeFilter = (update: () => void) => {
    update();
    setPage(1);
    setSelectedId(null);
  };

  const clearFilters = () => {
    setQuery("");
    setDebouncedQuery("");
    setAtaId("TODAS");
    setItemId("TODOS");
    setOrgaoId("TODOS");
    setPeriod("");
    setPage(1);
    setSelectedId(null);
  };

  const statusLabel = !snapshot
    ? "aguardando consulta canônica"
    : snapshot.status === "INCONSISTENTE"
      ? "inconsistências no recorte"
      : snapshot.status === "PENDENTE_VALIDACAO"
        ? "pendências de validação"
        : "consulta reconciliada";

  return (
    <div className="proc-page proc-balances-page">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Execução contratual</span>
          <h1>Saldos e consumo</h1>
          <p>
            Consulte o saldo oficial por Ata, item, órgão e período. A lista é
            paginada no servidor; os indicadores consideram todo o recorte
            filtrado.
          </p>
        </div>
        <div className="proc-actions">
          <button
            className="proc-button"
            onClick={reconcile}
            disabled={busy || snapshotBusy}
          >
            <ShieldCheck size={15} /> Reconciliar
          </button>
          <button
            className="proc-button"
            onClick={() => void loadSnapshot()}
            disabled={snapshotBusy}
          >
            <RefreshCw size={15} /> Atualizar
          </button>
        </div>
      </div>

      <section className="proc-balance-summary" aria-label="Resumo da execução">
        <article>
          <BarChart3 size={17} />
          <div>
            <strong>{formatNumber(metrics.contracted)}</strong>
            <span>contratado</span>
            <small>{totalRows} itens no recorte completo</small>
          </div>
        </article>
        <article>
          <WalletCards size={17} />
          <div>
            <strong>{formatNumber(metrics.available)}</strong>
            <span>disponível oficial</span>
            <small>
              {metrics.contracted
                ? `${Math.round((metrics.available / metrics.contracted) * 100)}% do contratado`
                : "sem base"}
            </small>
          </div>
        </article>
        <article>
          <CheckCircle2 size={17} />
          <div>
            <strong>{formatNumber(metrics.reserved)}</strong>
            <span>reservado</span>
            <small>reservas ativas ou reservadas</small>
          </div>
        </article>
        <article>
          <CalendarDays size={17} />
          <div>
            <strong>{formatNumber(metrics.consumed)}</strong>
            <span>consumido {period ? `em ${period}` : "no histórico"}</span>
            <small>{formatMoney(metrics.value)} conciliado no recorte</small>
          </div>
        </article>
        <article className={metrics.critical ? "is-warning" : ""}>
          <span className="proc-balance-risk-dot" />
          <div>
            <strong>{metrics.critical}</strong>
            <span>itens críticos</span>
            <small>saldo abaixo de 20%</small>
          </div>
        </article>
      </section>

      <div className="proc-toolbar proc-balance-toolbar">
        <label className="proc-search">
          <Search size={16} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Buscar item, descrição ou Ata"
            aria-label="Buscar item, descrição ou Ata"
          />
        </label>
        <select
          value={ataId}
          onChange={event => changeFilter(() => setAtaId(event.target.value))}
          aria-label="Filtrar por Ata"
        >
          <option value="TODAS">Todas as Atas</option>
          {data.atas.map(ata => (
            <option key={ata.id} value={ata.id}>
              {ata.numero_ata}
            </option>
          ))}
        </select>
        <select
          value={itemId}
          onChange={event => changeFilter(() => setItemId(event.target.value))}
          aria-label="Filtrar por item"
        >
          <option value="TODOS">Todos os itens</option>
          {data.itens
            .filter(item => ataId === "TODAS" || String(item.ata_id) === ataId)
            .map(item => (
              <option key={item.id} value={item.id}>
                {item.item_numero} · {item.descricao.slice(0, 45)}
              </option>
            ))}
        </select>
        <select
          value={orgaoId}
          onChange={event => changeFilter(() => setOrgaoId(event.target.value))}
          aria-label="Filtrar por órgão"
        >
          <option value="TODOS">Todos os órgãos</option>
          {data.orgaos.map(orgao => (
            <option key={orgao.id} value={orgao.id}>
              {orgao.nome}
            </option>
          ))}
        </select>
        <label className="proc-date-filter">
          <CalendarDays size={15} />
          <input
            type="month"
            value={period}
            onChange={event =>
              changeFilter(() => setPeriod(event.target.value))
            }
            aria-label="Filtrar por período"
          />
          <span>{period ? "Período filtrado" : "Todo período"}</span>
        </label>
        <button className="proc-button" onClick={clearFilters}>
          <Filter size={15} /> Limpar
        </button>
        <span className="proc-balance-count" role="status" aria-live="polite">
          {snapshotBusy
            ? "consultando Supabase..."
            : `${totalRows} item(ns) · ${statusLabel}`}
        </span>
      </div>

      {snapshotError && (
        <div className="proc-alert" role="alert">
          <span>
            {snapshotError} Nenhum cálculo local é usado enquanto a fonte
            canônica estiver indisponível.
          </span>
          <button onClick={() => void loadSnapshot()}>Tentar novamente</button>
        </div>
      )}

      <div className="proc-balance-layout">
        <div className="proc-table-wrap">
          <table className="proc-table proc-balance-table">
            <thead>
              <tr>
                <th>Item / Ata</th>
                <th>Contratado</th>
                <th>Execução no período</th>
                <th>Reservado</th>
                <th>Saldo oficial</th>
                <th>Valor consumido</th>
                <th>Reconciliação</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(
                ({
                  item,
                  execution,
                  periodConsumed,
                  periodValue,
                  canonical,
                }) => {
                  const availableRate = execution.total
                    ? Math.max(
                        0,
                        Math.round(
                          (execution.available / execution.total) * 100
                        )
                      )
                    : 0;
                  const critical = execution.total > 0 && availableRate <= 20;
                  return (
                    <tr
                      key={item.item_ata_id}
                      className={`${selectedId === item.item_ata_id ? "is-selected " : ""}${critical ? "is-critical" : ""}`}
                      onClick={() => setSelectedId(item.item_ata_id)}
                    >
                      <td>
                        <strong>
                          {item.item_numero} · {item.descricao}
                        </strong>
                        <small>
                          {item.numero_ata || `Ata #${item.ata_id}`} ·{" "}
                          {item.unidade_medida}
                        </small>
                      </td>
                      <td>{formatNumber(execution.total)}</td>
                      <td>
                        <strong>{formatNumber(periodConsumed)}</strong>
                        <small>
                          {period ? "no período filtrado" : "no histórico"}
                        </small>
                      </td>
                      <td>{formatNumber(execution.reserved)}</td>
                      <td>
                        <strong>{formatNumber(execution.available)}</strong>
                        <small>{availableRate}% disponível</small>
                        <div className="proc-balance-progress">
                          <span style={{ width: `${availableRate}%` }} />
                        </div>
                      </td>
                      <td>{formatMoney(periodValue)}</td>
                      <td>
                        <span
                          className={`proc-tag ${canonical.reconciliacao_status === "INCONSISTENTE" ? "proc-tag--danger" : canonical.reconciliacao_status === "PENDENTE_VALIDACAO" ? "proc-tag--warning" : "proc-tag--ok"}`}
                        >
                          {canonical.reconciliacao_status ||
                            "aguardando consulta"}
                        </span>
                      </td>
                      <td>
                        <button
                          className="proc-button proc-button--small"
                          onClick={event => {
                            event.stopPropagation();
                            adjust(item.item_ata_id, item.ata_id);
                          }}
                          disabled={busy}
                        >
                          <Edit3 size={14} /> Ajustar
                        </button>
                      </td>
                    </tr>
                  );
                }
              )}
              {snapshotBusy && !rows.length && (
                <tr>
                  <td colSpan={8} className="proc-empty">
                    Consultando o recorte autorizado...
                  </td>
                </tr>
              )}
              {!snapshotBusy && !snapshotError && snapshot && !rows.length && (
                <tr>
                  <td colSpan={8} className="proc-empty">
                    Nenhum item corresponde aos filtros atuais.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <BalancePagination
            page={pageMetadata.page}
            pageSize={PAGE_SIZE}
            total={totalRows}
            busy={snapshotBusy}
            onChange={setPage}
          />
        </div>

        {selected && (
          <aside className="proc-balance-drilldown">
            <header>
              <div>
                <span>Detalhamento de execução</span>
                <h2>{selected.item.item_numero}</h2>
                <p>{selected.item.descricao}</p>
              </div>
              <button
                className="proc-icon-button"
                onClick={() => setSelectedId(null)}
                aria-label="Fechar detalhamento"
              >
                ×
              </button>
            </header>
            <div className="proc-balance-drilldown-grid">
              <div>
                <span>Contratado</span>
                <strong>{formatNumber(selected.execution.total)}</strong>
              </div>
              <div>
                <span>Reservado</span>
                <strong>{formatNumber(selected.execution.reserved)}</strong>
              </div>
              <div>
                <span>Consumido</span>
                <strong>{formatNumber(selected.execution.consumed)}</strong>
              </div>
              <div>
                <span>Disponível oficial</span>
                <strong>{formatNumber(selected.execution.available)}</strong>
              </div>
            </div>
            <section>
              <strong>Reconciliação canônica</strong>
              <p>
                {selected.canonical.formula_aplicada ||
                  snapshot?.formula ||
                  "contratado - reservado_ativo - consumido"}
              </p>
              <p>Status: {selected.canonical.reconciliacao_status}</p>
              <p>
                Divergência: {formatNumber(selected.canonical.divergencia_qtd)}{" "}
                qtd. · {formatMoney(selected.canonical.divergencia_valor)}
              </p>
            </section>
            <section>
              <strong>Consumos vinculados</strong>
              {selectedConsumptionsBusy && <p>Consultando consumos autorizados…</p>}
              {selectedConsumptionsError && (
                <p role="alert">
                  Falha ao consultar consumos: {selectedConsumptionsError}
                </p>
              )}
              {!selectedConsumptionsBusy &&
                !selectedConsumptionsError &&
                selectedConsumptions.map(consumo => (
                  <div key={consumo.id}>
                    <span>
                      {formatDate(consumo.data_consumo)} ·{" "}
                      {formatNumber(consumo.quantidade)}
                    </span>
                    <small>
                      {formatMoney(consumo.valor_total)}
                      {consumo.pedido_id
                        ? ` · pedido #${consumo.pedido_id}`
                        : " · legado sem pedido"}
                    </small>
                  </div>
                ))}
              {selectedConsumptionsTotal > 10 && (() => {
                const metadata = getPageMetadata(selectedConsumptionsPage, 10, selectedConsumptionsTotal);
                const range = getPageRange(metadata);
                return (
                  <nav className="proc-pagination" aria-label="Paginação dos consumos vinculados">
                    <span>Mostrando {range.start}–{range.end} de {metadata.total}</span>
                    <div className="proc-pagination-controls">
                      <button type="button" className="proc-button proc-button--small" onClick={() => setSelectedConsumptionsPage(value => value - 1)} disabled={selectedConsumptionsBusy || !metadata.hasPrevious}>Anterior</button>
                      <strong>Página {metadata.page} de {metadata.pageCount}</strong>
                      <button type="button" className="proc-button proc-button--small" onClick={() => setSelectedConsumptionsPage(value => value + 1)} disabled={selectedConsumptionsBusy || !metadata.hasNext}>Próxima</button>
                    </div>
                  </nav>
                );
              })()}
              {!selectedConsumptionsBusy &&
                !selectedConsumptionsError &&
                !selectedConsumptions.length && (
                  <p>Nenhum consumo retornado para o período selecionado.</p>
                )}
            </section>
            <footer>
              <button
                className="proc-primary"
                onClick={() =>
                  adjust(selected.item.item_ata_id, selected.item.ata_id)
                }
                disabled={busy}
              >
                <Edit3 size={14} /> Ajustar saldo com justificativa
              </button>
            </footer>
          </aside>
        )}
      </div>

      <section className="proc-balance-note">
        <ShieldCheck size={16} />
        <span>
          Fonte canônica: Supabase. A consulta usa a fórmula contratado −
          reservado ativo − consumido; ajustes passam por RPC, permissão
          municipal, justificativa e auditoria.{" "}
          {Number(summary.itens_pendentes || 0)} item(ns) pendente(s) no recorte
          completo.
        </span>
      </section>
    </div>
  );
}
