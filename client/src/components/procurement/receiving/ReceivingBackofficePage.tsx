import { AlertTriangle, CheckCircle2, ClipboardList, History, Search } from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import type { ReceivingQueueRow } from "./receivingQueue";
import type { ReceivingScreen } from "./ReceivingSidebar";
import { ReceivingOrderLookup } from "./ReceivingOrderLookup";

const titles: Record<Exclude<ReceivingScreen, "mesa">, { kicker: string; title: string; description: string }> = {
  conferencias: { kicker: "Retaguarda operacional", title: "Conferências e recebimentos", description: "Consulte as conferências abertas e retome um recebimento iniciado." },
  pendencias: { kicker: "Retaguarda operacional", title: "Pendências e divergências", description: "Acompanhe atrasos, diferenças de composição e ocorrências que precisam de tratamento." },
  historico: { kicker: "Retaguarda administrativa", title: "Histórico de recebimentos", description: "Consulte os pedidos que já tiveram entradas registradas." },
  consultas: { kicker: "Retaguarda administrativa", title: "Consultar pedidos", description: "Localize pedidos aprovados por número, fornecedor ou local da entrega." },
};

type Props = {
  screen: Exclude<ReceivingScreen, "mesa">;
  data: AtasWorkspaceData;
  rows: ReceivingQueueRow[];
  onStartReceipt: (pedidoId: number) => void;
};

export function ReceivingBackofficePage({ screen, data, rows, onStartReceipt }: Props) {
  const content = titles[screen];
  const received = data.pedidos.filter((pedido) => ["RECEBIDO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA"].includes(pedido.estado_fluxo || ""));
  const items = screen === "historico" ? received : screen === "pendencias" ? rows.filter((row) => row.divergence || row.late) : rows;
  const Icon = screen === "pendencias" ? AlertTriangle : screen === "historico" ? History : screen === "consultas" ? Search : ClipboardList;

  return (
    <div className="receiving-backoffice-page">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">{content.kicker}</span>
          <h1>{content.title}</h1>
          <p>{content.description}</p>
        </div>
      </div>
      {screen === "consultas" && <ReceivingOrderLookup data={data} onStartReceipt={onStartReceipt} />}
      <section className="receiving-backoffice-panel" aria-label={content.title}>
        <header><div><Icon size={18} /><strong>{screen === "historico" ? `${items.length} registro(s)` : `${items.length} item(ns) na fila`}</strong></div></header>
        {items.length ? (
          <div className="receiving-backoffice-rows">
            {items.map((item) => {
              const isQueueRow = "pedido" in item;
              const row = isQueueRow ? item : null;
              const pedido = isQueueRow ? item.pedido : item;
              const label = pedido.numero_pedido || `Pedido #${pedido.id}`;
              return <article key={pedido.id}>
                <div><strong>{label}</strong><span>{row ? `${row.pendingUnits} unidade(s) pendente(s)` : pedido.estado_fluxo || "Recebimento registrado"}</span></div>
                {row ? <button type="button" className="proc-primary" onClick={() => onStartReceipt(pedido.id)}>Abrir conferência</button> : <span className="receiving-history-state"><CheckCircle2 size={14} /> Consulta</span>}
              </article>;
            })}
          </div>
        ) : <div className="receiving-backoffice-empty"><CheckCircle2 size={22} /><strong>Nenhum registro para exibir</strong><span>A fila será preenchida conforme pedidos aprovados e recebimentos forem registrados.</span></div>}
      </section>
    </div>
  );
}
