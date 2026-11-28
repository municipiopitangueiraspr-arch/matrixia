import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { AtasWorkspaceData, PedidoOcorrencia } from "@/lib/atas";
import { formatDate, formatNumber } from "@/lib/atas";
import { callAtaRpc } from "@/lib/atasOperations";
import { pedidoEstado, pedidoEstadoLabel } from "@/lib/procurementStates";

type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
};

export function ProcurementIssuesPage({
  data,
  busy,
  onRefresh,
  onFeedback,
}: Props) {
  const [search, setSearch] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [severity, setSeverity] = useState("TODAS");
  const openIssues = data.ocorrencias.filter(issue => !issue.resolvida);
  const filtered = useMemo(
    () =>
      data.ocorrencias.filter(issue => {
        const pedido = data.pedidos.find(row => row.id === issue.pedido_id);
        const text =
          `${issue.tipo} ${issue.descricao} ${pedido?.numero_pedido || ""}`.toLocaleLowerCase(
            "pt-BR"
          );
        return (
          (!onlyOpen || !issue.resolvida) &&
          (severity === "TODAS" || issue.severidade === severity) &&
          (!search.trim() ||
            text.includes(search.trim().toLocaleLowerCase("pt-BR")))
        );
      }),
    [data, onlyOpen, search, severity]
  );
  const run = async (
    name: string,
    args: Record<string, unknown>,
    message: string
  ) => {
    try {
      await callAtaRpc(name, args);
      onFeedback(message);
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "A operação foi recusada pelo Supabase.",
        true
      );
    }
  };
  const openIssue = async (pedidoId: number) => {
    const type = window
      .prompt(
        "Tipo da pendência: DIVERGENCIA, AVARIA, ATRASO, RECUSA ou DEVOLUCAO",
        "DIVERGENCIA"
      )
      ?.trim()
      .toUpperCase();
    const description = window
      .prompt("Descreva a divergência (mínimo de 5 caracteres)")
      ?.trim();
    if (!description || description.length < 5) return;
    const severityValue =
      window
        .prompt("Severidade: NORMAL, ALTA ou CRITICA", "ALTA")
        ?.trim()
        .toUpperCase() || "ALTA";
    const latestDelivery = data.entregas
      .filter(row => row.pedido_id === pedidoId)
      .sort((a, b) => b.numero - a.numero)[0];
    await run(
      "compras_registrar_ocorrencia",
      {
        p_pedido_id: pedidoId,
        p_tipo: type || "DIVERGENCIA",
        p_descricao: description,
        p_severidade: severityValue,
        p_entrega_id: latestDelivery?.id || null,
      },
      "Pendência aberta e pedido encaminhado para análise de divergência."
    );
  };
  const resolve = async (issue: PedidoOcorrencia) => {
    const resolution = window
      .prompt("Descreva a resolução aplicada (mínimo de 5 caracteres)")
      ?.trim();
    if (!resolution || resolution.length < 5) return;
    await run(
      "compras_resolver_ocorrencia",
      { p_ocorrencia_id: issue.id, p_resolucao: resolution },
      "Pendência resolvida e estado do pedido recalculado pelo backend."
    );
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
        <button className="proc-button" onClick={onRefresh} disabled={busy}>
          <RefreshCw size={15} /> Atualizar
        </button>
      </div>
      <section className="proc-kpi-grid">
        <article className="proc-kpi-card proc-kpi-card--warning">
          <span>
            <TriangleAlert size={16} /> Pendências abertas
          </span>
          <strong>{openIssues.length}</strong>
          <small>ocorrências que exigem ação</small>
        </article>
        <article className="proc-kpi-card">
          <span>
            <ClipboardCheck size={16} /> Pedidos em recebimento
          </span>
          <strong>
            {
              data.pedidos.filter(row =>
                [
                  "APROVADO",
                  "EM_RECEBIMENTO",
                  "PARCIALMENTE_RECEBIDO",
                ].includes(pedidoEstado(row))
              ).length
            }
          </strong>
          <small>aptos a registrar conferência</small>
        </article>
        <article className="proc-kpi-card proc-kpi-card--warning">
          <span>
            <AlertTriangle size={16} /> Críticas
          </span>
          <strong>
            {openIssues.filter(issue => issue.severidade === "CRITICA").length}
          </strong>
          <small>prioridade máxima</small>
        </article>
      </section>
      <div className="proc-toolbar">
        <label className="proc-search">
          <Search size={16} />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Buscar pendência ou pedido"
          />
        </label>
        <select
          value={severity}
          onChange={event => setSeverity(event.target.value)}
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
            onChange={event => setOnlyOpen(event.target.checked)}
          />{" "}
          Somente abertas
        </label>
      </div>
      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Recebimentos que podem gerar exceção</span>
            <strong>Abra uma pendência no contexto do pedido</strong>
          </div>
        </div>
        <div className="proc-orders-list">
          {data.pedidos
            .filter(row =>
              [
                "APROVADO",
                "EM_RECEBIMENTO",
                "PARCIALMENTE_RECEBIDO",
                "COM_DIVERGENCIA",
              ].includes(pedidoEstado(row))
            )
            .slice(0, 30)
            .map(pedido => (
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
                    onClick={() => void openIssue(pedido.id)}
                    disabled={busy}
                  >
                    <TriangleAlert size={14} /> Abrir pendência
                  </button>
                </header>
              </article>
            ))}
        </div>
      </section>
      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Fila de trabalho</span>
            <strong>{filtered.length} ocorrência(s) encontrada(s)</strong>
          </div>
        </div>
        <div className="proc-orders-list">
          {filtered.map(issue => {
            const pedido = data.pedidos.find(row => row.id === issue.pedido_id);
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
                      onClick={() => void resolve(issue)}
                      disabled={busy}
                    >
                      <CheckCircle2 size={14} /> Resolver pendência
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
          {!filtered.length && (
            <div className="proc-empty">
              Nenhuma pendência corresponde aos filtros.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
