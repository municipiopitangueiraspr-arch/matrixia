import { AlertTriangle, FileDown, FileSpreadsheet, Info, Loader2, RefreshCw, ShieldAlert, Star, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { downloadBlob, downloadCsvText } from "@/lib/download";
import {
  FILTROS_VAZIOS, buildCsv, buildExportModel, codeTone, describeFilters, exportFileName, filterAditivoReports, formatCell, groupRelatorios, summaryValue, validateFiltros,
  type RelatorioColuna, type RelatorioFiltro, type RelatorioFiltrosForm, type RelatorioMeta, type RelatorioResultado,
} from "@/lib/relatorios";
import { alternarRelatorioFavorito, finalizarExportacaoAuditada, gerarRelatorio, iniciarExportacaoAuditada, loadRelatoriosCatalogo } from "@/lib/relatoriosApi";
import { describeRpcError, type RpcErrorInfo } from "@/lib/rpcErrors";
import { getPageMetadata, getPageRange } from "@/lib/pagination";
import "./ProcurementReports.css";

type Props = { data: AtasWorkspaceData };
type CatalogState = { status: "loading" } | { status: "error"; error: RpcErrorInfo } | { status: "ready"; relatorios: RelatorioMeta[]; favoritos: string[] };
type ReportState = { status: "idle" } | { status: "loading" } | { status: "error"; error: RpcErrorInfo } | { status: "ready"; result: RelatorioResultado };

const PAGE_SIZE = 100;
const NUMERIC_TYPES = new Set(["moeda", "numero", "percentual"]);

function ErrorPanel({ error, onRetry, title }: { error: RpcErrorInfo; onRetry?: () => void; title: string }) {
  const Icon = error.kind === "rede" ? WifiOff : error.kind === "permissao" || error.kind === "sessao" ? ShieldAlert : AlertTriangle;
  return (
    <div className={`proc-rep-state proc-rep-state--${error.kind === "permissao" || error.kind === "sessao" ? "locked" : "error"}`} role="alert">
      <Icon size={22} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{error.message}</p>
        {error.kind === "desconhecido" && error.detail && <small>Detalhe técnico: {error.detail}</small>}
      </div>
      {onRetry && error.kind !== "permissao" && <button type="button" className="proc-button" onClick={onRetry}><RefreshCw size={14} /> Tentar novamente</button>}
    </div>
  );
}

function Cell({ coluna, value }: { coluna: RelatorioColuna; value: unknown }) {
  const text = formatCell(value, coluna.tipo);
  if (!text) return <span className="proc-rep-empty-cell" aria-label="sem valor">—</span>;
  const tone = coluna.tipo === "texto" ? codeTone(value) : null;
  if (tone) return <span className={`proc-tag proc-tag--${tone}`}>{text}</span>;
  if (coluna.tipo === "estado") return <span className="proc-tag proc-tag--neutral">{text}</span>;
  if (coluna.tipo === "booleano") return <span className={`proc-tag proc-tag--${value === true ? "warning" : "neutral"}`}>{text}</span>;
  return <>{text}</>;
}

export function ProcurementReportsPage({ data }: Props) {
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<RelatorioFiltrosForm>(FILTROS_VAZIOS);
  const [report, setReport] = useState<ReportState>({ status: "idle" });
  const [formError, setFormError] = useState("");
  const [favoriteBusy, setFavoriteBusy] = useState<string | null>(null);
  const [favoriteError, setFavoriteError] = useState<RpcErrorInfo | null>(null);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  const [exportError, setExportError] = useState("");
  const [page, setPage] = useState(1);
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const relatorios = catalog.status === "ready" ? catalog.relatorios : [];
  const favoritos = catalog.status === "ready" ? catalog.favoritos : [];
  const selectedMeta = relatorios.find((item) => item.id === selectedId) ?? null;
  const groups = useMemo(() => groupRelatorios(relatorios), [relatorios]);
  const suportados: RelatorioFiltro[] = selectedMeta?.filtros ?? [];
  const atas = useMemo(() => data.atas.slice().sort((a, b) => a.numero_ata.localeCompare(b.numero_ata, "pt-BR", { numeric: true })), [data.atas]);

  const run = useCallback(async (meta: RelatorioMeta, filtros: RelatorioFiltrosForm, nextPage = 1) => {
    const seq = ++requestSeq.current;
    setReport({ status: "loading" });
    setExportError("");
    setPage(nextPage);
    try {
      const result = await gerarRelatorio(meta.id, filtros, meta.filtros, nextPage);
      if (!mounted.current || seq !== requestSeq.current) return;
      setReport({ status: "ready", result });
    } catch (error) {
      if (!mounted.current || seq !== requestSeq.current) return;
      setReport({ status: "error", error: describeRpcError(error, "Não foi possível gerar o relatório.") });
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    setCatalog({ status: "loading" });
    try {
      const result = await loadRelatoriosCatalogo();
      if (!mounted.current) return;
      const visibleReports = filterAditivoReports(result.relatorios);
      const visibleIds = new Set(visibleReports.map((item) => item.id));
      const visibleFavorites = result.favoritos.filter((id) => visibleIds.has(id));
      setCatalog({ status: "ready", relatorios: visibleReports, favoritos: visibleFavorites });
      const first = visibleReports.find((item) => visibleFavorites.includes(item.id)) ?? visibleReports[0];
      if (first) { setSelectedId(first.id); void run(first, FILTROS_VAZIOS); }
    } catch (error) {
      if (mounted.current) setCatalog({ status: "error", error: describeRpcError(error, "Não foi possível carregar o índice de relatórios.") });
    }
  }, [run]);

  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

  const select = (meta: RelatorioMeta) => {
    setSelectedId(meta.id);
    setFormError("");
    void run(meta, form);
  };

  const apply = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedMeta) return;
    const problem = validateFiltros(form);
    setFormError(problem ?? "");
    if (!problem) void run(selectedMeta, form);
  };

  const clear = () => {
    setForm(FILTROS_VAZIOS);
    setFormError("");
    if (selectedMeta) void run(selectedMeta, FILTROS_VAZIOS);
  };

  const toggleFavorite = async (id: string) => {
    if (favoriteBusy) return;
    setFavoriteBusy(id);
    setFavoriteError(null);
    try {
      const result = await alternarRelatorioFavorito(id);
      if (!mounted.current) return;
      setCatalog((current) => (current.status === "ready" ? { ...current, favoritos: result.favoritos } : current));
    } catch (error) {
      if (mounted.current) setFavoriteError(describeRpcError(error, "Não foi possível atualizar os favoritos."));
    } finally {
      if (mounted.current) setFavoriteBusy(null);
    }
  };

  const result = report.status === "ready" ? report.result : null;
  const pageMetadata = getPageMetadata(page, PAGE_SIZE, result?.total_linhas ?? 0);
  const pageRange = getPageRange(pageMetadata);
  const pageRows = result?.linhas ?? [];
  const lookup = useMemo(() => {
    if (!result) return {};
    const ata = data.atas.find((item) => item.id === result.filtros.ata_id);
    const orgao = data.orgaos.find((item) => item.id === result.filtros.orgao_id);
    return { ata: ata?.numero_ata ?? null, orgao: orgao ? orgao.sigla || orgao.nome : null };
  }, [data.atas, data.orgaos, result]);
  const appliedFilters = result ? describeFilters(result, lookup) : [];

  const runAuditedExport = async (
    format: "csv" | "pdf",
    createAndDownload: (currentResult: RelatorioResultado, labels: typeof lookup) => Promise<void> | void,
  ) => {
    const currentResult = result;
    if (!currentResult || exporting) return;
    const currentLookup = lookup;
    let requestId: string;
    try {
      requestId = crypto.randomUUID();
    } catch {
      setExportError("Não foi possível criar a chave segura da tentativa; nenhum arquivo foi baixado.");
      return;
    }
    setExporting(format);
    setExportError("");
    try {
      try {
        await iniciarExportacaoAuditada(currentResult, format === "csv" ? "CSV" : "PDF", requestId);
      } catch (error) {
        if (mounted.current) {
          setExportError(`A exportação foi bloqueada porque não foi possível iniciar sua auditoria. ${describeRpcError(error, "Falha ao registrar a tentativa.").message}`);
        }
        return;
      }

      try {
        await createAndDownload(currentResult, currentLookup);
      } catch (error) {
        const generationError = describeRpcError(error, `Não foi possível gerar o ${format.toUpperCase()}.`).message;
        try {
          await finalizarExportacaoAuditada(requestId, "FALHOU");
          if (mounted.current) setExportError(`${generationError} A falha foi registrada na auditoria.`);
        } catch (auditError) {
          if (mounted.current) {
            setExportError(`${generationError} Não foi possível confirmar a finalização da auditoria; a tentativa pode permanecer como INICIADA para reconciliação. ${describeRpcError(auditError, "Falha ao finalizar a auditoria.").message}`);
          }
        }
        return;
      }

      try {
        await finalizarExportacaoAuditada(requestId, "CONCLUIDA");
      } catch (error) {
        if (mounted.current) {
          setExportError(`O download foi acionado, mas não foi possível confirmar a finalização da auditoria. A tentativa pode permanecer como INICIADA para reconciliação. ${describeRpcError(error, "Falha ao finalizar a auditoria.").message}`);
        }
      }
    } finally {
      if (mounted.current) setExporting(null);
    }
  };

  const exportCsv = () => void runAuditedExport("csv", (currentResult, labels) => {
    const model = buildExportModel(currentResult, labels);
    downloadCsvText(exportFileName(model, "csv"), buildCsv(model));
  });

  const exportPdf = () => runAuditedExport("pdf", async (currentResult, labels) => {
    const model = buildExportModel(currentResult, labels);
    const { buildRelatorioPdf } = await import("@/lib/relatoriosPdf");
    const doc = await buildRelatorioPdf(model);
    downloadBlob(exportFileName(model, "pdf"), doc.output("blob"));
  });

  const favoriteCard = (meta: RelatorioMeta) => {
    const isFavorite = favoritos.includes(meta.id);
    return (
      <div key={meta.id} className={`proc-rep-card ${selectedId === meta.id ? "is-active" : ""}`}>
        <button type="button" className="proc-rep-card-main" aria-pressed={selectedId === meta.id} onClick={() => select(meta)}>
          <strong>{meta.titulo}</strong>
          <small>{meta.descricao}</small>
        </button>
        <button type="button" className={`proc-rep-star ${isFavorite ? "is-on" : ""}`} aria-pressed={isFavorite} disabled={favoriteBusy === meta.id}
          aria-label={isFavorite ? `Remover ${meta.titulo} dos favoritos` : `Adicionar ${meta.titulo} aos favoritos`} title={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
          onClick={() => void toggleFavorite(meta.id)}>
          {favoriteBusy === meta.id ? <Loader2 size={15} className="proc-rep-spin" /> : <Star size={15} fill={isFavorite ? "currentColor" : "none"} />}
        </button>
      </div>
    );
  };

  const favoriteMetas = relatorios.filter((item) => favoritos.includes(item.id));
  const canExport = !!result && exporting === null;

  return (
    <div className="proc-page proc-rep">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Informação para decisão</span>
          <h1>Relatórios</h1>
          <p>Cada relatório é calculado no Supabase com o seu perfil de acesso. A tela e as exportações mostram exatamente as linhas devolvidas.</p>
        </div>
        <div className="proc-actions">
          <button type="button" className="proc-button" onClick={exportCsv} disabled={!canExport} title="Exportar as linhas retornadas em CSV; a tentativa é registrada por metadados antes do download">{exporting === "csv" ? <Loader2 size={15} className="proc-rep-spin" /> : <FileSpreadsheet size={15} />} CSV</button>
          <button type="button" className="proc-button" onClick={() => void exportPdf()} disabled={!canExport} title="Gerar PDF com cabeçalho, filtros e paginação">
            {exporting === "pdf" ? <Loader2 size={15} className="proc-rep-spin" /> : <FileDown size={15} />} PDF
          </button>
        </div>
      </div>

      {exportError && <div className="proc-alert" role="alert"><span>{exportError}</span><button type="button" onClick={() => setExportError("")}>Fechar</button></div>}

      {catalog.status === "loading" && <div className="proc-rep-state" role="status" aria-live="polite"><Loader2 size={20} className="proc-rep-spin" /><div><strong>Carregando o índice de relatórios…</strong></div></div>}
      {catalog.status === "error" && <ErrorPanel error={catalog.error} title="Não foi possível abrir o índice de relatórios" onRetry={() => void loadCatalog()} />}

      {catalog.status === "ready" && (
        <>
          <section className="proc-rep-index" aria-label="Índice de relatórios">
            <div className="proc-rep-favorites">
              <h2><Star size={14} fill="currentColor" aria-hidden="true" /> Favoritos</h2>
              {favoriteMetas.length ? <div className="proc-rep-chips">{favoriteMetas.map((meta) => <button key={meta.id} type="button" className={selectedId === meta.id ? "is-active" : ""} onClick={() => select(meta)}>{meta.titulo}</button>)}</div> : <small>Marque a estrela de um relatório para acessá-lo rapidamente aqui. Os favoritos ficam salvos na sua conta.</small>}
              {favoriteError && <small className="proc-rep-inline-error" role="alert">{favoriteError.message}</small>}
            </div>
            {groups.map((group) => (
              <div className="proc-rep-group" key={group.nome}>
                <h2>{group.nome}</h2>
                <div className="proc-rep-cards">{group.relatorios.map(favoriteCard)}</div>
              </div>
            ))}
          </section>

          <form className="proc-rep-filters" onSubmit={apply} aria-label="Filtros do relatório">
            <label>Período — início<input type="date" value={form.periodoInicio} max={form.periodoFim || undefined} disabled={!suportados.includes("periodo")} onChange={(e) => setForm({ ...form, periodoInicio: e.target.value })} /></label>
            <label>Período — fim<input type="date" value={form.periodoFim} min={form.periodoInicio || undefined} disabled={!suportados.includes("periodo")} onChange={(e) => setForm({ ...form, periodoFim: e.target.value })} /></label>
            <label>Ata
              <select value={form.ataId} disabled={!suportados.includes("ata")} onChange={(e) => setForm({ ...form, ataId: e.target.value })}>
                <option value="">Todas as atas</option>
                {atas.map((ata) => <option key={ata.id} value={ata.id}>{ata.numero_ata}{ata.objeto ? ` — ${ata.objeto.slice(0, 60)}` : ""}</option>)}
              </select>
            </label>
            <label>Órgão
              <select value={form.orgaoId} disabled={!suportados.includes("orgao")} onChange={(e) => setForm({ ...form, orgaoId: e.target.value })}>
                <option value="">Todos os órgãos</option>
                {data.orgaos.map((orgao) => <option key={orgao.id} value={orgao.id}>{orgao.sigla ? `${orgao.sigla} — ${orgao.nome}` : orgao.nome}</option>)}
              </select>
            </label>
            <div className="proc-rep-filter-actions">
              <button type="submit" className="proc-primary" disabled={!selectedMeta || report.status === "loading"}>Aplicar filtros</button>
              <button type="button" className="proc-button" onClick={clear} disabled={!selectedMeta || report.status === "loading"}>Limpar</button>
            </div>
            <small className="proc-rep-filter-note">{selectedMeta && suportados.length < 3 ? `Filtros não aplicáveis a "${selectedMeta.titulo}" ficam desabilitados.` : "Os filtros respeitam o seu escopo de acesso no Supabase."}</small>
            {formError && <small className="proc-rep-inline-error" role="alert">{formError}</small>}
          </form>

          <section className="proc-rep-result" aria-live="polite" aria-busy={report.status === "loading"}>
            {report.status === "loading" && <div className="proc-rep-state" role="status"><Loader2 size={20} className="proc-rep-spin" /><div><strong>Gerando relatório…</strong><p>{selectedMeta?.titulo}</p></div></div>}
            {report.status === "error" && <ErrorPanel error={report.error} title={report.error.kind === "permissao" ? "Sem permissão para este relatório" : "Não foi possível gerar o relatório"} onRetry={selectedMeta ? () => void run(selectedMeta, form) : undefined} />}
            {result && (
              <>
                <header className="proc-rep-result-head">
                  <div>
                    <h2>{result.titulo}</h2>
                    <p>{result.descricao}</p>
                  </div>
                  <ul className="proc-rep-meta">
                    <li><span>Gerado em</span><b>{formatCell(result.gerado_em, "datahora")}</b></li>
                    <li><span>Gerado por</span><b>{result.gerado_por?.nome || "—"}</b></li>
                    <li><span>Município</span><b>{result.municipio?.nome || "—"}</b></li>
                    <li><span>Linhas</span><b>{result.linhas.length.toLocaleString("pt-BR")}</b></li>
                  </ul>
                </header>
                <p className="proc-rep-applied"><span>Filtros aplicados:</span> {appliedFilters.length ? appliedFilters.join(" · ") : "nenhum (todo o escopo autorizado ao seu perfil)"}</p>

                {result.resumo.length > 0 && (
                  <div className="proc-rep-summary" role="list" aria-label="Resumo do relatório">
                    {result.resumo.map((item) => <div role="listitem" key={item.chave}><span>{item.rotulo}</span><strong>{summaryValue(item)}</strong></div>)}
                  </div>
                )}

                <div className="proc-rep-calc" role="note"><Info size={15} aria-hidden="true" /><div><strong>Como este relatório é calculado</strong><p>{result.observacao_calculo || "Sem observação de cálculo registrada."}</p></div></div>

                {result.truncado && <div className="proc-alert" role="alert"><AlertTriangle size={15} aria-hidden="true" /><span>Resultado truncado: exibindo as primeiras {result.linhas.length.toLocaleString("pt-BR")} linhas (limite de {result.limite_aplicado.toLocaleString("pt-BR")}). Refine os filtros para ver o conjunto completo. As exportações contêm apenas estas linhas.</span></div>}

                {result.linhas.length === 0 ? (
                  <div className="proc-table-wrap"><div className="proc-empty">Nenhum registro encontrado para este relatório com os filtros informados.</div></div>
                ) : (
                  <>
                    <div className="proc-table-wrap proc-rep-table-wrap" tabIndex={0} role="region" aria-label={`Tabela: ${result.titulo}`}>
                      <table className="proc-table proc-rep-table">
                        <caption className="proc-rep-sr">{result.titulo} — {result.linhas.length} linhas</caption>
                        <thead><tr>{result.colunas.map((coluna) => <th scope="col" key={coluna.chave} className={NUMERIC_TYPES.has(coluna.tipo) ? "is-num" : ""}>{coluna.rotulo}</th>)}</tr></thead>
                        <tbody>
                            {pageRows.map((linha, index) => (
                            <tr key={index}>{result.colunas.map((coluna) => <td key={coluna.chave} className={NUMERIC_TYPES.has(coluna.tipo) ? "is-num" : ""}><Cell coluna={coluna} value={linha[coluna.chave]} /></td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {result.total_linhas > PAGE_SIZE && (
                      <div className="proc-rep-more" aria-label="Paginação do relatório">
                        <span>Exibindo {pageRange.start.toLocaleString("pt-BR")}–{pageRange.end.toLocaleString("pt-BR")} de {result.total_linhas.toLocaleString("pt-BR")} linhas.</span>
                        <div className="proc-pagination-controls">
                          <button type="button" className="proc-button" disabled={pageMetadata.page <= 1 || report.status === "loading"} onClick={() => selectedMeta && void run(selectedMeta, form, pageMetadata.page - 1)}>Anterior</button>
                          <span>Página {pageMetadata.page} de {pageMetadata.pageCount}</span>
                          <button type="button" className="proc-button" disabled={pageMetadata.page >= pageMetadata.pageCount || report.status === "loading"} onClick={() => selectedMeta && void run(selectedMeta, form, pageMetadata.page + 1)}>Próxima</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
