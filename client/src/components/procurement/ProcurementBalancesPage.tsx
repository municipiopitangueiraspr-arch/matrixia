import { BarChart3, CalendarDays, CheckCircle2, Edit3, Filter, RefreshCw, Search, ShieldCheck, WalletCards } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { formatDate, formatMoney, formatNumber } from "@/lib/atas";
import { callAtaRpc, itemExecution } from "@/lib/atasOperations";

type Props = { data: AtasWorkspaceData; busy: boolean; onRefresh: () => void; onFeedback: (message: string, error?: boolean) => void };
type Execution = ReturnType<typeof itemExecution>;
type BalanceSnapshotItem = { item_ata_id: number; ata_id: number; contratado_qtd: number; saldo_armazenado_qtd: number; saldo_armazenado_valor: number; reservado_qtd: number; consumido_qtd: number; consumido_valor: number; reservado_qtd_consulta: number; consumido_qtd_consulta: number; consumo_periodo_qtd: number; consumo_periodo_valor: number; consumos_periodo: number; divergencia_qtd: number; divergencia_valor: number; reconciliacao_status: string; formula_aplicada: string };
type BalanceSnapshot = { status?: string; itens?: BalanceSnapshotItem[]; resumo?: { itens_total?: number; itens_pendentes?: number; itens_divergentes?: number; consumo_periodo_qtd?: number; consumo_periodo_valor?: number }; formula?: string };
type BalanceRow = { item: AtasWorkspaceData["itens"][number]; ata: AtasWorkspaceData["atas"][number] | undefined; execution: Execution; periodConsumed: number; periodValue: number; canonical?: BalanceSnapshotItem };

function belongsToOrgao(data: AtasWorkspaceData, ataId: number, orgaoId: string) {
  if (orgaoId === "TODOS") return true;
  const links = data.atasOrgaos.filter((link) => link.ata_id === ataId && link.ativo);
  return links.length ? links.some((link) => String(link.orgao_id) === orgaoId) : data.atas.find((ata) => ata.id === ataId)?.orgao_responsavel_id === Number(orgaoId);
}

function periodBounds(period: string) {
  if (!period) return { start: null, end: null };
  const [year, month] = period.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { start: `${period}-01`, end: `${period}-${String(lastDay).padStart(2, "0")}` };
}

export function ProcurementBalancesPage({ data, busy, onRefresh, onFeedback }: Props) {
  const [query, setQuery] = useState("");
  const [ataId, setAtaId] = useState("TODAS");
  const [itemId, setItemId] = useState("TODOS");
  const [orgaoId, setOrgaoId] = useState("TODOS");
  const [period, setPeriod] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<BalanceSnapshot>({});
  const [snapshotReady, setSnapshotReady] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [snapshotError, setSnapshotError] = useState("");
  const bounds = periodBounds(period);

  const loadSnapshot = async () => {
    setSnapshotBusy(true);
    setSnapshotError("");
    setSnapshotReady(false);
    try {
      const result = await callAtaRpc<BalanceSnapshot>("gestao_atas_consulta_saldos", {
        p_ata_id: ataId === "TODAS" ? null : Number(ataId),
        p_item_ata_id: itemId === "TODOS" ? null : Number(itemId),
        p_orgao_id: orgaoId === "TODOS" ? null : Number(orgaoId),
        p_periodo_inicio: bounds.start,
        p_periodo_fim: bounds.end,
        p_limite: 2000,
      });
      setSnapshot(result || {});
      setSnapshotReady(true);
    } catch (error) {
      setSnapshotError(error instanceof Error ? error.message : "A consulta canônica não pôde ser carregada.");
    } finally {
      setSnapshotBusy(false);
    }
  };

  useEffect(() => { void loadSnapshot(); }, [ataId, itemId, orgaoId, period]);

  const snapshotByItem = useMemo(() => new Map((snapshot.itens || []).map((row) => [row.item_ata_id, row])), [snapshot]);
  const rows = useMemo<BalanceRow[]>(() => data.itens.filter((item) => snapshotByItem.has(item.id)).map((item) => {
    const ata = data.atas.find((row) => row.id === item.ata_id);
    const canonical = snapshotByItem.get(item.id)!;
    const execution: Execution = {
      consumed: Number(canonical?.consumido_qtd_consulta ?? canonical?.consumido_qtd ?? 0),
      reserved: Number(canonical?.reservado_qtd_consulta ?? canonical?.reservado_qtd ?? 0),
      total: Number(canonical.contratado_qtd || 0),
      available: Number(canonical.saldo_armazenado_qtd || 0),
      percentage: Number(canonical.contratado_qtd) ? Math.min(100, ((Number(canonical.contratado_qtd) - Number(canonical.saldo_armazenado_qtd)) / Number(canonical.contratado_qtd)) * 100) : 0,
    };
    return { item, ata, execution, periodConsumed: Number(canonical.consumo_periodo_qtd || 0), periodValue: Number(canonical.consumo_periodo_valor || 0), canonical };
  }).filter(({ item, ata }) => {
    const text = `${item.item_numero} ${item.descricao} ${ata?.numero_ata || ""}`.toLocaleLowerCase("pt-BR");
    return (!query || text.includes(query.toLocaleLowerCase("pt-BR"))) && (ataId === "TODAS" || String(item.ata_id) === ataId) && (itemId === "TODOS" || String(item.id) === itemId) && belongsToOrgao(data, item.ata_id, orgaoId);
  }), [ataId, data, itemId, orgaoId, period, query, snapshotByItem]);

  const metrics = useMemo(() => ({ contracted: rows.reduce((sum, row) => sum + row.execution.total, 0), available: rows.reduce((sum, row) => sum + row.execution.available, 0), reserved: rows.reduce((sum, row) => sum + row.execution.reserved, 0), consumed: rows.reduce((sum, row) => sum + row.periodConsumed, 0), value: rows.reduce((sum, row) => sum + row.periodValue, 0), critical: rows.filter((row) => row.execution.total > 0 && row.execution.available / row.execution.total <= .2).length }), [rows]);
  const selected = rows.find((row) => row.item.id === selectedId) || null;
  const selectedConsumptions = selected ? data.consumos.filter((row) => row.item_ata_id === selected.item.id && (!period || row.data_consumo?.slice(0, 7) === period) && (orgaoId === "TODOS" || row.orgao_solicitante_id === Number(orgaoId))).slice(0, 10) : [];

  const adjust = async (currentItemId: number, current: number) => {
    const next = window.prompt("Novo saldo de quantidade", String(current));
    if (next === null) return;
    const value = Number(next);
    const justification = window.prompt("Justificativa obrigatória para auditoria (mínimo de 10 caracteres)", "Recontagem documental");
    if (!Number.isFinite(value) || value < 0 || !justification || justification.trim().length < 10) { onFeedback("Informe saldo válido e justificativa com pelo menos 10 caracteres.", true); return; }
    try { await callAtaRpc("gestao_atas_ajustar_saldo", { p_item_ata_id: currentItemId, p_saldo_novo: value, p_justificativa: justification.trim() }); onFeedback("Saldo ajustado com auditoria pelo Supabase."); await loadSnapshot(); onRefresh(); } catch (error) { onFeedback(error instanceof Error ? error.message : "O ajuste foi recusado.", true); }
  };

  const reconcile = async () => {
    try {
      const result = await callAtaRpc<BalanceSnapshot>("gestao_atas_reconciliacao", { p_ata_id: ataId === "TODAS" ? null : Number(ataId), p_limite: 2000 });
      setSnapshot(result || {});
      setSnapshotReady(true);
      onFeedback(`Reconciliação global da ata concluída: ${result?.resumo?.itens_divergentes || 0} divergência(s) identificada(s). Os filtros de órgão e período permanecem apenas na consulta.`);
      onRefresh();
    } catch (error) { onFeedback(error instanceof Error ? error.message : "A reconciliação foi recusada.", true); }
  };

  const clearFilters = () => { setQuery(""); setAtaId("TODAS"); setItemId("TODOS"); setOrgaoId("TODOS"); setPeriod(""); };
  const statusLabel = !snapshotReady ? "aguardando consulta canônica" : snapshot.status === "INCONSISTENTE" ? "inconsistências" : snapshot.status === "PENDENTE_VALIDACAO" ? "pendências de validação" : "consulta reconciliada";

  return <div className="proc-page proc-balances-page"><div className="proc-page-heading"><div><span className="section-kicker">Execução contratual</span><h1>Saldos e consumo</h1><p>Consulte o saldo oficial por ata, item, órgão e período. A fórmula, a reconciliação e as correções autorizadas são processadas no Supabase.</p></div><div className="proc-actions"><button className="proc-button" onClick={reconcile} disabled={busy || snapshotBusy}><ShieldCheck size={15} /> Reconciliar</button><button className="proc-button" onClick={() => { void loadSnapshot(); onRefresh(); }} disabled={busy || snapshotBusy}><RefreshCw size={15} /> Atualizar</button></div></div>
    <section className="proc-balance-summary" aria-label="Resumo da execução"><article><BarChart3 size={17} /><div><strong>{formatNumber(metrics.contracted)}</strong><span>contratado</span><small>{rows.length} itens no recorte</small></div></article><article><WalletCards size={17} /><div><strong>{formatNumber(metrics.available)}</strong><span>disponível oficial</span><small>{metrics.contracted ? `${Math.round((metrics.available / metrics.contracted) * 100)}% do contratado` : "sem base"}</small></div></article><article><CheckCircle2 size={17} /><div><strong>{formatNumber(metrics.reserved)}</strong><span>reservado</span><small>reservas ativas ou reservadas</small></div></article><article><CalendarDays size={17} /><div><strong>{formatNumber(metrics.consumed)}</strong><span>consumido {period ? `em ${period}` : "no histórico"}</span><small>{formatMoney(metrics.value)} conciliado no recorte</small></div></article><article className={metrics.critical ? "is-warning" : ""}><span className="proc-balance-risk-dot" /><div><strong>{metrics.critical}</strong><span>itens críticos</span><small>saldo abaixo de 20%</small></div></article></section>
    <div className="proc-toolbar proc-balance-toolbar"><label className="proc-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar item, descrição ou ata" /></label><select value={ataId} onChange={(event) => setAtaId(event.target.value)} aria-label="Filtrar por ata"><option value="TODAS">Todas as atas</option>{data.atas.map((ata) => <option key={ata.id} value={ata.id}>{ata.numero_ata}</option>)}</select><select value={itemId} onChange={(event) => setItemId(event.target.value)} aria-label="Filtrar por item"><option value="TODOS">Todos os itens</option>{data.itens.filter((item) => ataId === "TODAS" || String(item.ata_id) === ataId).map((item) => <option key={item.id} value={item.id}>{item.item_numero} · {item.descricao.slice(0, 45)}</option>)}</select><select value={orgaoId} onChange={(event) => setOrgaoId(event.target.value)} aria-label="Filtrar por órgão"><option value="TODOS">Todos os órgãos</option>{data.orgaos.map((orgao) => <option key={orgao.id} value={orgao.id}>{orgao.nome}</option>)}</select><label className="proc-date-filter"><CalendarDays size={15} /><input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /><span>{period ? "Período filtrado" : "Todo período"}</span></label><button className="proc-button" onClick={clearFilters}><Filter size={15} /> Limpar</button><span className="proc-balance-count">{rows.length} item(ns) · {snapshotBusy ? "consultando Supabase..." : statusLabel}</span></div>
    {snapshotError && <div className="proc-alert"><span>{snapshotError} Nenhum cálculo local é usado enquanto a fonte canônica estiver indisponível.</span><button onClick={() => void loadSnapshot()}>Tentar novamente</button></div>}
    <div className="proc-balance-layout"><div className="proc-table-wrap"><table className="proc-table proc-balance-table"><thead><tr><th>Item / ata</th><th>Contratado</th><th>Execução no período</th><th>Reservado</th><th>Saldo oficial</th><th>Valor consumido</th><th>Reconciliação</th><th>Ação</th></tr></thead><tbody>{rows.map(({ item, ata, execution, periodConsumed, periodValue, canonical }) => { const availableRate = execution.total ? Math.max(0, Math.round((execution.available / execution.total) * 100)) : 0; const critical = execution.total > 0 && availableRate <= 20; return <tr key={item.id} className={`${selectedId === item.id ? "is-selected " : ""}${critical ? "is-critical" : ""}`} onClick={() => setSelectedId(item.id)}><td><strong>{item.item_numero} · {item.descricao}</strong><small>{ata?.numero_ata || "Ata não localizada"} · {item.unidade_medida}</small></td><td>{formatNumber(execution.total)}</td><td><strong>{formatNumber(periodConsumed)}</strong><small>{period ? "no período filtrado" : "no histórico"}</small></td><td>{formatNumber(execution.reserved)}</td><td><strong>{formatNumber(execution.available)}</strong><small>{availableRate}% disponível</small><div className="proc-balance-progress"><span style={{ width: `${availableRate}%` }} /></div></td><td>{formatMoney(periodValue)}</td><td><span className={`proc-tag ${canonical?.reconciliacao_status === "INCONSISTENTE" ? "proc-tag--danger" : canonical?.reconciliacao_status === "PENDENTE_VALIDACAO" ? "proc-tag--warning" : "proc-tag--ok"}`}>{canonical?.reconciliacao_status || "aguardando consulta"}</span></td><td><button className="proc-button proc-button--small" onClick={(event) => { event.stopPropagation(); void adjust(item.id, execution.available); }} disabled={busy}><Edit3 size={14} /> Ajustar</button></td></tr>; })}</tbody></table>{!rows.length && <div className="proc-empty">Nenhum item corresponde aos filtros atuais.</div>}</div>
      {selected && <aside className="proc-balance-drilldown"><header><div><span>Detalhamento de execução</span><h2>{selected.item.item_numero}</h2><p>{selected.item.descricao}</p></div><button className="proc-icon-button" onClick={() => setSelectedId(null)} aria-label="Fechar detalhamento">×</button></header><div className="proc-balance-drilldown-grid"><div><span>Contratado</span><strong>{formatNumber(selected.execution.total)}</strong></div><div><span>Reservado</span><strong>{formatNumber(selected.execution.reserved)}</strong></div><div><span>Consumido</span><strong>{formatNumber(selected.execution.consumed)}</strong></div><div><span>Disponível oficial</span><strong>{formatNumber(selected.execution.available)}</strong></div></div><section><strong>Reconciliação canônica</strong><p>{selected.canonical?.formula_aplicada || snapshot.formula || "contratado - reservado_ativo - consumido"}</p><p>Status: {selected.canonical?.reconciliacao_status || "aguardando consulta"}</p>{selected.canonical && <p>Divergência: {formatNumber(selected.canonical.divergencia_qtd)} qtd. · {formatMoney(selected.canonical.divergencia_valor)}</p>}</section><section><strong>Consumos vinculados</strong>{selectedConsumptions.map((consumo) => <div key={consumo.id}><span>{formatDate(consumo.data_consumo)} · {formatNumber(consumo.quantidade)}</span><small>{formatMoney(consumo.valor_total)}{consumo.pedido_id ? ` · pedido #${consumo.pedido_id}` : " · legado sem pedido"}</small></div>)}{!selectedConsumptions.length && <p>Nenhum consumo retornado para o período selecionado.</p>}</section><footer><button className="proc-primary" onClick={() => void adjust(selected.item.id, selected.execution.available)} disabled={busy}><Edit3 size={14} /> Ajustar saldo com justificativa</button></footer></aside>}
    </div><section className="proc-balance-note"><ShieldCheck size={16} /><span>Fonte canônica: Supabase. A consulta usa a fórmula contratado − reservado ativo − consumido; ajustes passam por RPC, permissão municipal, justificativa e auditoria. {snapshot.resumo?.itens_pendentes || 0} item(ns) pendente(s) no recorte.</span></section></div>;
}
