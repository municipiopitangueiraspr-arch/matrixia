import { RefreshCw, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import type { AtasWorkspaceData, Entrega, Pedido } from "@/lib/atas";
import { formatDate, formatNumber } from "@/lib/atas";
import { loadOrderDetail, loadScalePage, type OrderDetail } from "@/lib/procurementScale";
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
  const [serverOrders, setServerOrders] = useState<Pedido[] | null>(null);
  const [serverDeliveries, setServerDeliveries] = useState<Entrega[] | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [orderDetail, setOrderDetail] = useState<OrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([
      loadScalePage({ resource: "pedidos", page: 1, pageSize: 100, states: [...RECEIPT_STATES] }),
      loadScalePage({ resource: "entregas", page: 1, pageSize: 100 }),
    ]).then(([ordersPage, deliveriesPage]) => {
      if (!active) return;
      setServerOrders(ordersPage.rows);
      setServerDeliveries(deliveriesPage.rows);
    }).catch(() => {
      if (active) {
        setServerOrders(null);
        setServerDeliveries(null);
      }
    });
    return () => { active = false; };
  }, [data]);
  useEffect(() => {
    if (selectedOrderId === null) {
      setOrderDetail(null);
      setDetailError(null);
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError(null);
    void loadOrderDetail(selectedOrderId).then(result => {
      if (active) setOrderDetail(result);
    }).catch(error => {
      if (active) setDetailError(error instanceof Error ? error.message : "Não foi possível consultar o detalhe autorizado.");
    }).finally(() => {
      if (active) setDetailLoading(false);
    });
    return () => { active = false; };
  }, [selectedOrderId]);
  const orders = (serverOrders ?? data.pedidos).filter(order => RECEIPT_STATES.has(pedidoEstado(order)));
  const deliveries = [...(serverDeliveries ?? data.entregas)].sort((a, b) =>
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
                <button type="button" className="proc-button proc-button--small" onClick={() => setSelectedOrderId(order.id)}>Consultar detalhe operacional</button>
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
                  <button type="button" className="proc-button proc-button--small" onClick={() => setSelectedOrderId(delivery.pedido_id)}>Consultar pedido e reservas</button>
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
        {selectedOrderId !== null && (
          <section className="journey-monitor-section" aria-labelledby="journey-receipt-detail-title">
            <header>
              <div><span>Consulta server-side</span><h2 id="journey-receipt-detail-title">Detalhe operacional do pedido</h2></div>
              <button type="button" className="proc-button proc-button--small" onClick={() => setSelectedOrderId(null)}>Fechar detalhe</button>
            </header>
            {detailLoading && <p className="journey-hint">Consultando pedido, reservas e entregas no servidor…</p>}
            {detailError && <p className="proc-error">{detailError}</p>}
            {orderDetail && <div className="journey-monitor-detail">
              <strong>{orderLabel(orderDetail.pedido)}</strong>
              <span>{orderDetail.itens.length} item(ns) · {orderDetail.reservas.length} reserva(s) · {orderDetail.entregas.length} entrega(s) · {orderDetail.ocorrencias.length} ocorrência(s)</span>
              {orderDetail.reservas.length > 0 && <div><b>Reservas</b>{orderDetail.reservas.map(row => <p key={row.id}>{formatNumber(row.quantidade)} unidade(s) · {row.status} · {row.motivo_liberacao || "sem liberação registrada"}</p>)}</div>}
              {orderDetail.entregas.map(row => <div key={row.entrega.id}><b>Entrega {row.entrega.numero} · {formatDate(row.entrega.data_entrega)}</b>{row.itens.map(item => <p key={item.id}>Item do pedido #{item.item_pedido_id}: {formatNumber(item.quantidade)}{item.observacao ? ` · ${item.observacao}` : ""}</p>)}</div>)}
            </div>}
          </section>
        )}
        <p className="journey-monitor-disclosure">Pedidos e recebimentos são consultados no servidor com paginação; os itens exibidos no detalhe usam o contexto autorizado disponível para o pedido.</p>
      </section>
    </main>
  );
}
