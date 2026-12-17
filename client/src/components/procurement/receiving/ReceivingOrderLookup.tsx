import { useState } from "react";
import { AlertTriangle, MapPin, PackageCheck, Search, Truck } from "lucide-react";
import { formatDate, formatMoney, type AtasWorkspaceData, type Pedido } from "@/lib/atas";
import { loadScalePage } from "@/lib/procurementScale";
import { pedidoEstadoLabel } from "@/lib/procurementStates";
import { RECEIVING_STATES } from "./receivingQueue";

type Props = {
  data: AtasWorkspaceData;
  onStartReceipt: (pedidoId: number) => void;
};

function supplierName(data: AtasWorkspaceData, pedido: Pedido) {
  const supplierId = pedido.fornecedor_id ?? data.atas.find(ata => ata.id === pedido.ata_id)?.fornecedor_id;
  const supplier = data.fornecedores.find(row => row.id === supplierId);
  return supplier?.nome_fantasia || supplier?.razao_social || "Fornecedor não informado";
}

function unitName(data: AtasWorkspaceData, pedido: Pedido) {
  return data.unidades.find(unit => unit.id === pedido.unidade_organizacional_id)?.nome ?? null;
}

export function ReceivingOrderLookup({ data, onStartReceipt }: Props) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Pedido[]>([]);
  const [searchedTerm, setSearchedTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const search = async () => {
    const query = term.trim();
    if (query.length < 2) {
      setError("Informe pelo menos 2 caracteres do pedido, fornecedor ou local.");
      setResults([]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const page = await loadScalePage({
        resource: "pedidos",
        page: 1,
        pageSize: 8,
        search: query,
        states: [...RECEIVING_STATES],
      });
      setResults(page.rows);
      setSearchedTerm(query);
    } catch (reason) {
      setResults([]);
      setError(reason instanceof Error ? reason.message : "Não foi possível consultar os pedidos autorizados.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="receiving-lookup receiving-panel" aria-labelledby="receiving-lookup-title">
      <header className="receiving-panel-header receiving-lookup-header">
        <div>
          <span className="section-kicker">Iniciar conferência</span>
          <h2 id="receiving-lookup-title">Localizar o pedido informado pelo fornecedor</h2>
          <p>Busque pelo número do pedido, fornecedor ou local de entrega. O destino vem do pedido e não precisa ser escolhido novamente.</p>
        </div>
        <Search size={20} aria-hidden="true" />
      </header>
      <div className="receiving-lookup-form">
        <label htmlFor="receiving-order-search">Pedido, fornecedor ou local</label>
        <div className="receiving-lookup-input-row">
          <input
            id="receiving-order-search"
            value={term}
            onChange={event => setTerm(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") void search(); }}
            placeholder="Ex.: PED-2026 · Papelaria Silva · Almoxarifado"
            autoComplete="off"
          />
          <button type="button" className="proc-primary" onClick={() => void search()} disabled={busy}>
            <Search size={15} /> {busy ? "Buscando..." : "Buscar"}
          </button>
        </div>
        {error && <p className="receiving-lookup-message receiving-lookup-message--error" role="alert"><AlertTriangle size={15} /> {error}</p>}
        {!error && searchedTerm && !busy && !results.length && <p className="receiving-lookup-message" role="status">Nenhum pedido aprovado com saldo pendente corresponde a “{searchedTerm}”. Pedidos fora dessa fila continuam disponíveis apenas para consulta.</p>}
      </div>
      {!!results.length && (
        <div className="receiving-lookup-results" aria-live="polite">
          {results.map(pedido => {
            const unit = unitName(data, pedido);
            return (
              <article className="receiving-lookup-result" key={pedido.id}>
                <div className="receiving-lookup-result-icon"><Truck size={18} /></div>
                <div className="receiving-lookup-result-main">
                  <strong>{pedido.numero_pedido || `Pedido #${pedido.id}`}</strong>
                  <span>{supplierName(data, pedido)} · {pedidoEstadoLabel(pedido.estado_fluxo || pedido.status_aprovacao || pedido.status)}</span>
                  <small><MapPin size={13} /> {pedido.local_entrega || "Local de entrega não informado"}{unit ? ` · ${unit}` : ""}</small>
                  <small>{pedido.data_prevista_entrega ? `Previsão ${formatDate(pedido.data_prevista_entrega)}` : "Sem previsão informada"} · {formatMoney(pedido.valor_total)}</small>
                </div>
                <button type="button" className="proc-primary" onClick={() => onStartReceipt(pedido.id)}>
                  <PackageCheck size={14} /> Conferir neste local
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
