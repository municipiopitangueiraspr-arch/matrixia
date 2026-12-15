import { Activity, AlertTriangle, ArrowRight, ClipboardCheck, FilePlus2, PackageCheck, RefreshCw, Truck, WalletCards } from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { formatDate, formatMoney } from "@/lib/atas";
import { pedidoEstado, pedidoEstadoLabel, pedidoEstadoTom, type EstadoPedidoNormalizado, type PedidoEstado } from "@/lib/procurementStates";
import { loadMesaResumo, type MesaResumo } from "@/lib/procurementScale";
import { useEffect, useState } from "react";
import "./ProcurementCentralOverview.css";

type Destination = "solicitacoes" | "aprovacoes" | "recebimentos" | "pedidos" | "consulta" | "saude" | "saldos" | "relatorios";
type Props = { data: AtasWorkspaceData; onNavigate: (screen: Destination) => void; onRefresh: () => void };
type QueueCard = { id: number; state: EstadoPedidoNormalizado; label: string; nextStep: string; destination: Destination; priority: string; dueDate: string | null; number: string; ata: string; unit: string; responsible: string; correlation: string | null; version: number; value: number; createdAt: string };

const priorityRank: Record<string, number> = { URGENTE: 0, ALTA: 1, NORMAL: 2, BAIXA: 3 };
const terminalStates = new Set<PedidoEstado>(["ENCERRADO", "REJEITADO", "CANCELADO"]);

export function ProcurementCentralOverview({ data, onNavigate, onRefresh }: Props) {
  const [serverSummary, setServerSummary] = useState<MesaResumo | null>(null);
  useEffect(() => {
    let active = true;
    void loadMesaResumo().then(result => {
      if (active) setServerSummary(result);
    }).catch(() => {
      if (active) setServerSummary(null);
    });
    return () => { active = false; };
  }, [data]);
  const stateOf = (pedido: AtasWorkspaceData["pedidos"][number]) => pedidoEstado(pedido);
  const requests = serverSummary ? serverSummary.drafts + serverSummary.returned : data.pedidos.filter((pedido) => ["RASCUNHO", "DEVOLVIDO"].includes(stateOf(pedido))).length;
  const approvals = serverSummary?.approvals ?? data.pedidos.filter((pedido) => ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(stateOf(pedido))).length;
  const receipts = serverSummary?.receipts ?? data.pedidos.filter((pedido) => ["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA", "RECEBIDO"].includes(stateOf(pedido))).length;
  const expiringMinutes = serverSummary?.expiring_minutes ?? data.atas.filter((ata) => {
    if (!ata.data_fim_vigencia) return false;
    const end = new Date(`${ata.data_fim_vigencia.slice(0, 10)}T23:59:59Z`).getTime();
    const now = Date.now();
    return end >= now && end <= now + 90 * 24 * 60 * 60 * 1000;
  }).length;

  const tasks: QueueCard[] = data.pedidos.flatMap((pedido) => {
    const state = stateOf(pedido);
    if (state !== "ESTADO_DESCONHECIDO" && terminalStates.has(state)) return [];
    const ata = data.atas.find((row) => row.id === pedido.ata_id);
    const unit = data.orgaos.find((row) => row.id === pedido.orgao_solicitante_id)?.nome || "Unidade não informada";
    const destination: Destination = ["RASCUNHO", "DEVOLVIDO"].includes(state)
      ? "solicitacoes"
      : ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(state)
        ? "aprovacoes"
        : state === "ESTADO_DESCONHECIDO" ? "pedidos" : "recebimentos";
    const label = state === "RASCUNHO" ? "Rascunho a concluir" : state === "DEVOLVIDO" ? "Correção solicitada" : ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(state) ? "Decisão pendente" : state === "COM_DIVERGENCIA" ? "Divergência registrada" : state === "RECEBIDO" ? "Recebido; encerramento pendente" : ["EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO"].includes(state) ? "Recebimento em acompanhamento" : state === "ESTADO_DESCONHECIDO" ? "Estado não reconhecido" : "Recebimento a acompanhar";
    const nextStep = state === "RASCUNHO" ? "Revisar e enviar" : state === "DEVOLVIDO" ? "Corrigir solicitação" : state === "ENVIADO_PARA_ANALISE" ? "Analisar pedido" : state === "EM_ANALISE" ? "Acompanhar análise" : state === "COM_DIVERGENCIA" ? "Consultar divergência" : state === "RECEBIDO" ? "Conferir e encerrar" : ["EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO"].includes(state) ? "Acompanhar recebimento" : state === "ESTADO_DESCONHECIDO" ? "Revisar estado" : "Acompanhar recebimento";
    return [{ id: pedido.id, state, label, nextStep, destination, priority: pedido.prioridade || "NORMAL", dueDate: pedido.data_prevista_entrega, number: pedido.numero_pedido || `Pedido #${pedido.id}`, ata: ata?.numero_ata || "Ata não localizada", unit, responsible: pedido.responsavel_id ? `#${pedido.responsavel_id}` : "Não atribuído", correlation: pedido.correlacao_id, version: pedido.versao, value: Number(pedido.valor_total || 0), createdAt: pedido.data_solicitacao || pedido.created_at }];
  }).sort((a, b) => (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2) || (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31") || b.createdAt.localeCompare(a.createdAt));

  const actions: Array<{ title: string; text: string; icon: typeof FilePlus2; destination: Destination; count?: number }> = [
    { title: "Nova solicitação", text: "Escolher uma ata e um item para iniciar um rascunho.", icon: FilePlus2, destination: "consulta" },
    { title: "Aprovações", text: "Revisar pedidos enviados para decisão.", icon: ClipboardCheck, destination: "aprovacoes", count: approvals },
    { title: "Recebimentos", text: "Acompanhar os lançamentos feitos pelo módulo do almoxarifado.", icon: Truck, destination: "recebimentos", count: receipts },
    { title: "Saldos e execução", text: "Consultar disponibilidade, consumo e reservas.", icon: WalletCards, destination: "saldos" },
  ];

  return <div className="proc-page proc-central-home">
    <div className="proc-page-heading proc-central-heading">
      <div><span className="proc-overview-kicker">Central operacional</span><h1>Fluxos de compras e execução</h1><p>Veja o que precisa de atenção e siga para a próxima etapa do trabalho.</p></div>
      <button className="proc-button" type="button" onClick={onRefresh}><RefreshCw size={15}/> Atualizar filas</button>
    </div>
    <section className="proc-central-metrics" aria-label="Resumo das filas de trabalho">
      <button type="button" onClick={() => onNavigate("solicitacoes")}><span>Solicitações em andamento</span><strong>{requests}</strong><small>Rascunhos e correções</small><ArrowRight size={16}/></button>
      <button type="button" onClick={() => onNavigate("aprovacoes")}><span>Decisões pendentes</span><strong>{approvals}</strong><small>Enviadas ou em análise</small><ArrowRight size={16}/></button>
      <button type="button" onClick={() => onNavigate("recebimentos")}><span>Execução e encerramento</span><strong>{receipts}</strong><small>Recebimentos e pedidos prontos para encerrar</small><ArrowRight size={16}/></button>
      <button type="button" onClick={() => onNavigate("saude")}><span>Atas a vencer em 90 dias</span><strong>{expiringMinutes}</strong><small>Revisar vigência e próximos passos</small><ArrowRight size={16}/></button>
    </section>
    <section className="proc-central-grid">
      <article className="proc-central-panel proc-central-task-panel">
        <header><div><span>Fila priorizada</span><h2>Tarefas que exigem atenção</h2></div><span className="proc-central-total">{tasks.length}</span></header>
        {tasks.length ? <div className="proc-central-task-list">{tasks.slice(0, 7).map((task) => {
          const tone = pedidoEstadoTom(task.state);
          const iconTone = tone === "success" ? "info" : tone;
          const tagTone = tone === "success" ? "ok" : tone;
          return <article key={task.id}>
            <div className={`proc-central-task-icon proc-central-task-icon--${iconTone}`}><Activity size={17}/></div>
            <div className="proc-central-task-copy"><div><strong>{task.label}</strong><span className={`proc-tag proc-tag--${tagTone}`}>{pedidoEstadoLabel(task.state)}</span></div><p>{task.number} · Ata {task.ata} · {task.unit}</p><small>{task.dueDate ? `Prazo de entrega ${formatDate(task.dueDate)}` : "Sem prazo de entrega informado"} · {formatMoney(task.value)} · Prioridade {task.priority.toLocaleLowerCase("pt-BR")} · Responsável {task.responsible} · v{task.version}{task.correlation ? ` · ${task.correlation}` : ""}</small></div>
            <button type="button" onClick={() => onNavigate(task.destination)} aria-label={`${task.nextStep}: ${task.number}`}><span>{task.nextStep}</span><ArrowRight size={15}/></button>
          </article>;
        })}</div> : <div className="proc-central-empty"><PackageCheck size={24}/><strong>Nenhuma solicitação aberta na fila.</strong><span>Você pode iniciar uma nova solicitação ou consultar atas e saldos.</span><button type="button" className="proc-primary" onClick={() => onNavigate("consulta")}>Iniciar solicitação</button></div>}
        {tasks.length > 7 && <button className="proc-central-more" type="button" onClick={() => onNavigate("pedidos")}>Ver as {tasks.length} tarefas nas filas <ArrowRight size={14}/></button>}
      </article>
      <aside className="proc-central-panel proc-central-actions-panel">
        <header><div><span>Atalhos por tarefa</span><h2>Para onde você quer ir?</h2></div></header>
        <div className="proc-central-actions">{actions.map(({ title, text, icon: Icon, destination, count }) => <button type="button" key={title} onClick={() => onNavigate(destination)}><span className="proc-central-action-icon"><Icon size={18}/></span><span><strong>{title}{count !== undefined && <small>{count}</small>}</strong><em>{text}</em></span><ArrowRight size={15}/></button>)}</div>
        <div className="proc-central-note"><AlertTriangle size={15}/><span>A aprovação reserva o saldo do pedido. O consumo só é registrado após o recebimento e a conciliação; o encerramento exige a execução integral e a resolução de pendências bloqueantes.</span></div>
        <button className="proc-central-secondary" type="button" onClick={() => onNavigate("consulta")}>Consultar atas e contratos <ArrowRight size={14}/></button>
        <button className="proc-central-secondary" type="button" onClick={() => onNavigate("relatorios")}>Abrir relatórios operacionais <ArrowRight size={14}/></button>
      </aside>
    </section>
  </div>;
}
