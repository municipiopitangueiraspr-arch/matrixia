import { RefreshCw, Truck } from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { formatDate, formatNumber } from "@/lib/atas";
import { pedidoEstado, pedidoEstadoLabel } from "@/lib/procurementStates";
import { orderLabel } from "@/lib/procurementJourney";

const RECEIPT_STATES = new Set([
  "APROVADO",
  "EM_RECEBIMENTO",
  "PARCIALMENTE_RECEBIDO",
  "COM_DIVERGENCIA",
  "RECEBIDO",
]);

type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
};

export function ReceiptsMonitorPage({ data, busy, onRefresh }: Props) {
  const orders = data.pedidos.filter(order => RECEIPT_STATES.has(pedidoEstado(order)));
  const deliveries = [...data.entregas].sort((a, b) =>
    b.data_entrega.localeCompare(a.data_entrega) || b.numero - a.numero
  );
  const waitingOrders = orders.filter(order =>
    pedidoEstado(order) === "APROVADO" &&
    !deliveries.some(delivery => delivery.pedido_id === order.id)
  );

  return (
    <main className="proc-page journey-receipt-monitor">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Acompanhamento</span>
          <h1>Recebimentos</h1>
          <p>Consulte os lançamentos realizados pelo módulo responsável pelo almoxarifado. Esta tela não registra entrada nem altera estoque.</p>
        </div>
        <button type="button" className="proc-button" onClick={onRefresh} disabled={busy}>
          <RefreshCw size={15} /> Atualizar registros
        </button>
      </div>

      {waitingOrders.length > 0 && (
        <section className="journey-monitor-section" aria-labelledby="journey-receipt-waiting-title">
          <header>
            <div><span>Aguardando registro</span><h2 id="journey-receipt-waiting-title">Pedidos aprovados sem recebimento lançado</h2></div>
            <strong>{waitingOrders.length}</strong>
          </header>
          <div className="journey-monitor-list">
            {waitingOrders.map(order => (
              <article className="journey-monitor-card" key={order.id}>
                <div><strong>{orderLabel(order)}</strong><span>{pedidoEstadoLabel(pedidoEstado(order))}</span></div>
                <p>{data.atas.find(ata => ata.id === order.ata_id)?.numero_ata ?? "Ata não localizada"} · previsão {formatDate(order.data_prevista_entrega)}</p>
                <small>O lançamento de recebimento é feito pelo módulo do almoxarifado.</small>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="journey-monitor-section" aria-labelledby="journey-receipt-records-title">
        <header>
          <div><span>Histórico operacional</span><h2 id="journey-receipt-records-title">Registros de recebimento</h2></div>
          <strong>{deliveries.length}</strong>
        </header>
        {deliveries.length ? (
          <div className="journey-monitor-list">
            {deliveries.map(delivery => {
              const order = data.pedidos.find(row => row.id === delivery.pedido_id);
              const rows = data.entregasItens.filter(row => row.entrega_id === delivery.id);
              return (
                <article className="journey-monitor-card" key={delivery.id}>
                  <div className="journey-monitor-card-heading">
                    <span className="journey-card-icon" aria-hidden="true"><Truck size={16} /></span>
                    <div>
                      <strong>{order ? orderLabel(order) : `Pedido #${delivery.pedido_id}`}</strong>
                      <span>Recebimento {delivery.numero} · {formatDate(delivery.data_entrega)}</span>
                    </div>
                    <em>{delivery.tipo || "Recebimento"}</em>
                  </div>
                  <dl>
                    <div><dt>Documento</dt><dd>{delivery.documento_referencia || "Não informado"}</dd></div>
                    <div><dt>Itens registrados</dt><dd>{rows.length}</dd></div>
                    {delivery.observacao && <div><dt>Observação</dt><dd>{delivery.observacao}</dd></div>}
                  </dl>
                  {rows.length > 0 && (
                    <ul className="journey-monitor-items">
                      {rows.map(row => {
                        const orderItem = data.itensPedidos.find(item => item.id === row.item_pedido_id);
                        const ataItem = data.itens.find(item => item.id === orderItem?.item_ata_id);
                        return <li key={row.id}>
                          <span>{ataItem ? `${ataItem.item_numero} · ${ataItem.descricao}` : `Item do pedido #${row.item_pedido_id}`}</span>
                          <strong>{formatNumber(row.quantidade)}{ataItem?.unidade_medida ? ` ${ataItem.unidade_medida}` : ""}</strong>
                          {row.observacao && <small>{row.observacao}</small>}
                        </li>;
                      })}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="journey-hint">Não há lançamentos de recebimento nos registros carregados.</p>
        )}
        <p className="journey-monitor-disclosure">A lista reflete os registros disponíveis no carregamento atual e pode estar sujeita aos limites de consulta da Central.</p>
      </section>
    </main>
  );
}
