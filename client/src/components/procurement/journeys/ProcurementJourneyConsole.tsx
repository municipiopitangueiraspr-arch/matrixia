import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  PackageCheck,
  RotateCcw,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import type { AtasWorkspaceData, ItemAta, Pedido } from "@/lib/atas";
import { formatMoney, formatNumber } from "@/lib/atas";
import { pedidoEstado } from "@/lib/procurementStates";
import {
  downloadPurchaseOrderPdfs,
  downloadUnifiedPurchaseListPdf,
  type PurchaseListPdfInput,
} from "@/lib/purchaseListPdf";
import {
  analyzeBalanceAdjustment,
  ataLabel,
  formatDateBR,
  friendlyProcurementError,
  hasBlockingIssue,
  itemBalance,
  itemLabel,
  JOURNEY_LABEL,
  nextQueuedOrder,
  nextStepForOrder,
  orderIssues,
  orderLabel,
  orderProgress,
  orderStateLabel,
  pendingReversalsOf,
  procurementJourneyUrl,
  searchAtas,
  searchItems,
  searchOrders,
  saveProcurementJourney,
  todayISO,
  updateProcurementJourney,
  validateOrderItemAdjustment,
  visibleSteps,
  type ProcurementFriendlyError,
  type ProcurementIssue,
  type ProcurementIssueAction,
  type ProcurementJourneyContext,
  type ProcurementJourneyEventName,
  type ProcurementJourneyIds,
  type ProcurementJourneyType,
} from "@/lib/procurementJourney";
import {
  supabaseProcurementService,
  type ProcurementService,
} from "@/lib/procurementService";
import { calculateCompositionEquivalence } from "@/lib/receivingComposition";
import { loadAllScalePages, loadOrderDetail, type OrderDetail } from "@/lib/procurementScale";
import "./ProcurementJourney.css";

type SharedProps = {
  journey: ProcurementJourneyContext;
  operatorName?: string;
  service?: ProcurementService;
  loadServerOrderDetail?: boolean;
  allowedApprovalOrderIds?: number[];
  completedApprovalOrderIds?: number[];
  onChange: (journey: ProcurementJourneyContext) => void;
  onClose: () => void;
  onRestart: () => void;
  onRefresh: () => Promise<void> | void;
  onStartJourney: (
    type: ProcurementJourneyType,
    ids?: ProcurementJourneyIds
  ) => void;
  onOpenScreen?: (screen: string) => void;
};

type Props = SharedProps & (
  | { data: AtasWorkspaceData; loadServerOrderDetail?: boolean }
  | { data?: never; loadServerOrderDetail: true }
);

type Patch = Partial<
  Pick<
    ProcurementJourneyContext,
    "step" | "ids" | "data" | "restrictions" | "confirmations" | "status"
  >
>;

const APPROVAL_STATES = ["ENVIADO_PARA_ANALISE", "EM_ANALISE"];
const RECEIPT_STATES = [
  "APROVADO",
  "EM_RECEBIMENTO",
  "PARCIALMENTE_RECEBIDO",
  "COM_DIVERGENCIA",
];
const CONSUMPTION_STATES = [...RECEIPT_STATES, "RECEBIDO"];
const EMPTY_JOURNEY_WORKSPACE: AtasWorkspaceData = {
  atas: [], fornecedores: [], orgaos: [], itens: [], pedidos: [], itensPedidos: [],
  atasOrgaos: [], historico: [], unidades: [], reservas: [], entregas: [], entregasItens: [],
  eventos: [], ocorrencias: [], consumos: [], documentos: [], importacoes: [], estornos: [],
  listasCompra: [], saldosCanonicos: [],
};
const EDITABLE_STATES = [
  "RASCUNHO",
  "ENVIADO_PARA_ANALISE",
  "EM_ANALISE",
  "DEVOLVIDO",
];

function firstName(name?: string) {
  const clean = String(name || "").trim();
  return clean ? clean.split(" ")[0] : "colega";
}

function qty(value: number | null | undefined) {
  return formatNumber(Number(value || 0));
}

function operationPayload(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function operationIdentifier(value: unknown, keys: string[]): string | null {
  const payload = operationPayload(value);
  for (const key of keys) {
    const candidate = payload[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate;
    if (typeof candidate === "number" && Number.isFinite(candidate)) return String(candidate);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Átomos da conversa
// ---------------------------------------------------------------------------

function AgentBubble({
  children,
  prompt = false,
}: {
  children: ReactNode;
  prompt?: boolean;
}) {
  return (
    <div className={`journey-msg journey-msg--agent${prompt ? " is-prompt" : ""}`}>
      <span className="journey-msg-avatar" aria-hidden="true">
        <Sparkles size={15} />
      </span>
      <div className="journey-msg-bubble">{children}</div>
    </div>
  );
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="journey-msg journey-msg--user">
      <div className="journey-msg-bubble">{children}</div>
      <span className="journey-msg-avatar" aria-hidden="true">
        <UserRound size={15} />
      </span>
    </div>
  );
}

function Choice({
  title,
  subtitle,
  meta,
  onClick,
  disabled,
  tone,
  icon,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "warning" | "danger" | "success";
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`journey-choice${tone ? ` is-${tone}` : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {icon && (
        <span className="journey-choice-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="journey-choice-body">
        <strong>{title}</strong>
        {subtitle && <small>{subtitle}</small>}
        {meta && <em>{meta}</em>}
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

function IssueCard({
  issue,
  onAction,
  busy,
}: {
  issue: ProcurementIssue;
  onAction?: (issue: ProcurementIssue) => void;
  busy?: boolean;
}) {
  return (
    <div className={`journey-issue journey-issue--${issue.tone}`}>
      <div className="journey-issue-head">
        <span className="journey-issue-icon" aria-hidden="true">
          {issue.tone === "danger" ? (
            <CircleAlert size={16} />
          ) : (
            <AlertTriangle size={16} />
          )}
        </span>
        <strong>{issue.title}</strong>
      </div>
      <p>{issue.detail}</p>
      <div className="journey-issue-solution">
        <span>Como resolver</span>
        <p>{issue.solution}</p>
      </div>
      {issue.action && onAction && (
        <div className="journey-issue-actions">
          <button
            type="button"
            className="journey-primary"
            onClick={() => onAction(issue)}
            disabled={busy}
          >
            {issueActionLabel(issue.action)}
          </button>
        </div>
      )}
    </div>
  );
}

function issueActionLabel(action: ProcurementIssueAction) {
  switch (action) {
    case "resolver_pendencia":
      return "Resolver pendência agora";
    case "abrir_saldo":
      return "Consultar este saldo";
    case "abrir_entrega":
      return "Registrar entrega";
    case "abrir_consumo":
      return "Conciliar consumo";
    case "abrir_encerramento":
      return "Ir para o encerramento";
    case "abrir_saldos":
      return "Abrir saldos e consumo";
    case "atualizar":
      return "Atualizar dados";
    default:
      return "Continuar";
  }
}

function SummaryCard({
  title,
  rows,
  note,
  children,
}: {
  title: string;
  rows: Array<{ label: string; value: ReactNode }>;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="journey-summary">
      <header>
        <ShieldCheck size={16} />
        <strong>{title}</strong>
      </header>
      <dl>
        {rows.map(row => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="journey-summary-note">{note}</p>}
      {children}
    </div>
  );
}

function Receipt({
  title,
  rows,
  note,
}: {
  title: string;
  rows: Array<{ label: string; value: ReactNode }>;
  note?: string;
}) {
  return (
    <div className="journey-receipt">
      <span className="journey-receipt-icon" aria-hidden="true">
        <Check size={20} />
      </span>
      <div>
        <strong>{title}</strong>
        <dl>
          {rows.map(row => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        {note && <p>{note}</p>}
      </div>
    </div>
  );
}

function ProcurementAuditTrail({
  events,
  historico,
  pedidoId,
  ataId,
  itemId,
  onRefresh,
}: {
  events: AtasWorkspaceData["eventos"];
  historico: AtasWorkspaceData["historico"];
  pedidoId?: number | null;
  ataId?: number | null;
  itemId?: number | null;
  onRefresh: () => void;
}) {
  if (!pedidoId && !ataId) return null;
  const orderEvents = events
    .filter(event => pedidoId && Number(event.pedido_id) === Number(pedidoId))
    .sort((a, b) => String(b.ocorrido_em).localeCompare(String(a.ocorrido_em)));
  const balanceHistory = historico
    .filter(entry => {
      if (!ataId || Number(entry.ata_id) !== Number(ataId) || entry.campo_alterado !== "AJUSTE_SALDO") return false;
      if (!itemId) return true;
      try {
        const before = JSON.parse(entry.valor_antigo ?? "{}") as { item_ata_id?: number };
        const after = JSON.parse(entry.valor_novo ?? "{}") as { item_ata_id?: number };
        return Number(before.item_ata_id ?? after.item_ata_id) === Number(itemId);
      } catch {
        return false;
      }
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const hasEntries = orderEvents.length > 0 || balanceHistory.length > 0;

  return (
    <section className="journey-audit-trail" aria-label="Trilha de auditoria do pedido">
      <header>
        <ClipboardList size={16} aria-hidden="true" />
        <div>
          <strong>Trilha de auditoria</strong>
          <p>Eventos confirmados pelo servidor e carregados pela Mesa de trabalho.</p>
        </div>
      </header>
      {!hasEntries ? (
        <div className="journey-audit-empty">
          <p>O evento desta operação ainda não apareceu no snapshot.</p>
          <button type="button" className="journey-secondary" onClick={onRefresh}>
            Atualizar Mesa
          </button>
        </div>
      ) : (
        <ol>
          {orderEvents.map(event => (
            <li key={`pedido-${event.id}`}>
              <span className="journey-audit-dot" aria-hidden="true" />
              <div>
                <strong>{event.evento}</strong>
                <span>ID do evento: {event.id}</span>
                <small>
                  {event.status_anterior || "inicial"} → {event.status_novo || "sem alteração de status"} · {formatDateBR(event.ocorrido_em)}
                </small>
                {event.justificativa && <p>Justificativa registrada: {event.justificativa}</p>}
              </div>
            </li>
          ))}
          {balanceHistory.map(entry => {
            let details: { saldo_quantidade?: number; saldo_disponivel_novo?: number; justificativa?: string } = {};
            try {
              details = JSON.parse(entry.valor_novo ?? "{}") as typeof details;
            } catch {
              details = {};
            }
            return (
              <li key={`ata-${entry.id}`}>
                <span className="journey-audit-dot" aria-hidden="true" />
                <div>
                  <strong>{entry.campo_alterado}</strong>
                  <span>ID do histórico: {entry.id}</span>
                  <small>{formatDateBR(entry.created_at)} · saldo novo: {details.saldo_quantidade ?? details.saldo_disponivel_novo ?? "não informado"}</small>
                  {details.justificativa && <p>Justificativa registrada: {details.justificativa}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="journey-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

// ---------------------------------------------------------------------------
// Textos da conversa
// ---------------------------------------------------------------------------

function greetingFor(type: ProcurementJourneyType, name: string) {
  const who = firstName(name);
  switch (type) {
    case "saldo":
      return `Olá, ${who}. Vou consultar a execução de um item da ata e mostrar o saldo oficial, as reservas e o consumo conciliado.`;
    case "ajuste_saldo":
      return `Olá, ${who}. Vou conduzir o ajuste documental de saldo, conferir os limites aplicáveis, pedir a justificativa e mostrar o resumo antes de gravar.`;
    case "reconciliacao":
      return `Olá, ${who}. Vou recalcular os saldos a partir das reservas e do consumo conciliado e apresentar as divergências encontradas.`;
    case "pedido":
      return `Olá, ${who}. Vamos montar uma lista de compra pela descrição do item. Vou mostrar as opções com saldo, agrupar os pedidos por Ata e pedir órgão e unidade antes de revisar a gravação.`;
    case "enviar_pedido":
      return `Olá, ${who}. Vou revisar o rascunho, conferir os itens e o saldo disponível e só então encaminhar o pedido para aprovação, com sua confirmação.`;
    case "ajustar_itens":
      return `Olá, ${who}. Vou comparar as quantidades atuais e propostas, conferir o saldo e registrar a justificativa necessária antes de gravar o ajuste.`;
    case "responder_devolucao":
      return `Olá, ${who}. Vou apresentar a devolução para você escolher entre aceitar e contestar. Se contestar, registraremos o motivo antes da confirmação.`;
    case "aprovacao":
      return `Olá, ${who}. Vou trazer o pedido com os itens, o saldo disponível e as pendências antes de qualquer decisão. Nada é gravado sem a sua confirmação.`;
    case "entrega":
      return `Olá, ${who}. Vou conferir o que falta entregar, registrar as quantidades recebidas e abrir divergência quando necessário.`;
    case "previsao_entrega":
      return `Olá, ${who}. Vou atualizar a previsão de entrega do pedido, mostrar o valor atual e pedir confirmação antes de gravar.`;
    case "consumo":
      return `Olá, ${who}. Vou conciliar o consumo do que já foi entregue e conferir se o pedido pode seguir para o encerramento.`;
    case "liberacao_reserva":
      return `Olá, ${who}. Vou localizar uma reserva ativa, explicar o impacto e pedir o motivo antes de liberá-la. A alteração só acontece após sua confirmação.`;
    case "encerramento":
      return `Olá, ${who}. Vou conferir recebimento, consumo e pendências antes de encerrar o pedido.`;
    case "estorno":
      return `Olá, ${who}. Vou tratar o estorno de saldo: solicitar com justificativa ou decidir uma solicitação pendente.`;
    case "cancelamento":
      return `Olá, ${who}. Vou conferir se o pedido pode ser cancelado e registrar a justificativa obrigatória.`;
    case "pendencia":
      return `Olá, ${who}. Vou tratar a pendência do pedido: entender a ocorrência, registrar a resolução ou abrir uma nova divergência.`;
  }
}

function promptFor(journey: ProcurementJourneyContext): string {
  const { type, step } = journey;
  if (type === "saldo")
    return step === "item"
      ? "Qual item você quer consultar? Digite o número, a descrição ou o número da ata."
      : "Encontrei a execução oficial deste item. Confira o saldo, as reservas e o consumo.";
  if (type === "ajuste_saldo") {
    if (step === "item") return "Qual item terá o saldo ajustado?";
    if (step === "novo_saldo")
      return "Informe o saldo. Em itens com abertura, o valor é líquido após reservas ainda não consumidas e consumo posterior; em itens legados, ajusta o saldo armazenado.";
    if (step === "justificativa")
      return "Descreva o motivo do ajuste. A justificativa fica na auditoria e precisa de pelo menos 10 caracteres.";
    if (step === "confirmacao") return "Revise o resumo. Ao confirmar, o saldo e a auditoria são gravados na mesma operação.";
    return "Ajuste concluído. O saldo oficial já reflete a alteração.";
  }
  if (type === "reconciliacao") {
    if (step === "escopo") return "Qual escopo você quer reconciliar?";
    if (step === "confirmacao") return "A reconciliação recalcula o saldo de cada item a partir das reservas e do consumo. Confirme o escopo.";
    return "Reconciliação concluída. Veja abaixo o resultado por status.";
  }
  if (type === "pedido") {
    if (step === "ata") return "A seleção direta por Ata foi desativada. Busque o item para ver as opções disponíveis.";
    if (step === "itens") return "O que você precisa comprar? Busque pela descrição e escolha a variante com especificação e saldo suficiente.";
    if (step === "orgao") return "Qual órgão solicita este pedido?";
    if (step === "unidade") return "Qual unidade organizacional vai receber?";
    if (step === "prazo") return "Informe o número da lista de compra, o local de entrega e o prazo previsto.";
    if (step === "confirmacao") return "Confira a lista e a divisão automática por Ata. Ao confirmar, todos os pedidos-filhos serão gravados juntos em rascunho.";
    return "Lista criada. Os pedidos-filhos foram agrupados por Ata em uma única transação; nenhuma reserva foi feita.";
  }
  if (type === "enviar_pedido") {
    if (step === "pedido") return "Qual rascunho será encaminhado para aprovação?";
    if (step === "conferencia") return "Confira o pedido, os itens, o valor e o saldo. O banco revalida os dados antes de receber o envio.";
    if (step === "confirmacao") return "Confirme o envio deste rascunho para a fila de aprovação.";
    return "Pedido enviado. Confira o recibo e o próximo passo.";
  }
  if (type === "ajustar_itens") {
    if (step === "pedido") return "Qual pedido terá as quantidades ajustadas?";
    if (step === "itens") return "Revise a quantidade de cada item. Nenhuma mudança será gravada nesta etapa.";
    if (step === "revisao") return "Confira o antes e depois; pedidos já enviados exigem justificativa de pelo menos 10 caracteres.";
    if (step === "confirmacao") return "Confirme o ajuste e o registro de auditoria deste pedido.";
    return "Ajuste concluído. Confira o recibo da operação.";
  }
  if (type === "responder_devolucao") {
    if (step === "pedido") return "Qual pedido devolvido você quer responder?";
    if (step === "decisao") return "Você quer aceitar a devolução ou contestá-la?";
    if (step === "justificativa") return "Explique a contestação com pelo menos 10 caracteres. O motivo será enviado junto à resposta.";
    if (step === "confirmacao") return "Revise a decisão e confirme a resposta à devolução.";
    return "Resposta registrada. Confira o recibo e a situação atualizada do pedido.";
  }
  if (type === "aprovacao") {
    if (step === "pedido") return "Qual pedido você quer decidir? A fila mostra somente os pedidos enviados para análise.";
    if (step === "conferencia") return "Conferi os itens, o saldo utilizável e as pendências. Leia os riscos antes de decidir.";
    if (step === "decisao") return "Qual é a decisão para este pedido?";
    if (step === "justificativa")
      return journey.data.decisao === "devolver"
        ? "Explique o que deve ser corrigido e ajuste a quantidade sugerida de cada item."
        : "Explique o motivo da rejeição. A justificativa precisa de pelo menos 10 caracteres.";
    if (step === "confirmacao") return "Confirme a decisão. O banco revalida permissão, alçada, saldo e concorrência antes de gravar.";
    return "Decisão registrada. Veja o resultado abaixo.";
  }
  if (type === "entrega") {
    if (step === "pedido") return "Qual pedido recebeu mercadoria?";
    if (step === "itens") return "Informe a quantidade recebida de cada item. O pendente aparece como sugestão.";
    if (step === "divergencia") return "Há alguma divergência nesta conferência?";
    if (step === "documento") return "Informe o documento de referência e uma observação, se existirem.";
    if (step === "confirmacao") return "Confirme a entrega. Se houver divergência, a pendência é aberta na mesma operação.";
    return "Entrega registrada. Veja abaixo o estado do pedido e o próximo passo.";
  }
  if (type === "previsao_entrega") {
    if (step === "pedido") return "Qual pedido terá a previsão de entrega atualizada?";
    if (step === "nova_data") return "Informe a nova data prevista de entrega.";
    if (step === "confirmacao") return "Confira a nova previsão. Nada será alterado sem sua confirmação.";
    return "Previsão de entrega atualizada.";
  }
  if (type === "consumo") {
    if (step === "pedido") return "De qual pedido você quer conciliar o consumo?";
    if (step === "lancamentos") return "Informe quanto foi efetivamente consumido de cada item entregue.";
    if (step === "confirmacao") return "Ao confirmar, o consumo é gravado e a reserva ativa do pedido é baixada.";
    return "Consumo conciliado. O pedido pode seguir para o encerramento quando a execução estiver completa.";
  }
  if (type === "liberacao_reserva") {
    if (step === "pedido") return "De qual pedido você quer liberar uma reserva?";
    if (step === "reserva") return "Qual reserva ativa deve ser liberada? Confira item e quantidade.";
    if (step === "justificativa") return "Informe o motivo da liberação. Esse texto será registrado na auditoria.";
    if (step === "confirmacao") return "Revise pedido, item, quantidade e motivo. Confirme somente se a reserva deve ser liberada agora.";
    return "Reserva liberada. Confira o recibo da operação idempotente.";
  }
  if (type === "encerramento") {
    if (step === "pedido") return "Qual pedido você quer encerrar?";
    if (step === "conferencia") return "Conferi recebimento, consumo e pendências. Veja o que ainda falta, se houver.";
    if (step === "confirmacao") return "Confirme o encerramento. O pedido sai da fila operacional e fica registrado na auditoria.";
    return "Pedido encerrado.";
  }
  if (type === "estorno") {
    if (step === "pedido") return "Qual pedido precisa de estorno? Pedidos com solicitação pendente aparecem para decisão.";
    if (step === "itens") return "Informe quanto será estornado de cada item.";
    if (step === "justificativa") return "Descreva o motivo do estorno com pelo menos 10 caracteres.";
    if (step === "confirmacao") return "Confirme a solicitação de estorno. A decisão é registrada na auditoria.";
    return "Estorno tratado.";
  }
  if (type === "cancelamento") {
    if (step === "pedido") return "Qual pedido você quer cancelar?";
    if (step === "justificativa") return "Descreva o motivo do cancelamento com pelo menos 10 caracteres.";
    if (step === "confirmacao") return "Ao confirmar, o pedido é cancelado e a justificativa entra na auditoria. Não há estorno automático.";
    return "Pedido cancelado.";
  }
  if (step === "selecao")
    return journey.data.pendenciaModo === "abrir"
      ? "Qual pedido recebe a nova pendência?"
      : "Qual pendência você quer resolver?";
  if (step === "detalhe")
    return journey.data.pendenciaModo === "abrir"
      ? "Descreva a divergência e classifique o tipo e a severidade."
      : "Descreva a resolução aplicada. Ela fica registrada na auditoria do pedido.";
  if (step === "confirmacao") return "Confirme o registro da pendência.";
  return "Pendência tratada. O estado do pedido foi recalculado pelo banco.";
}

function answerFor(
  journey: ProcurementJourneyContext,
  stepId: string,
  data: AtasWorkspaceData
): string | null {
  const { ids, data: values } = journey;
  const ata = data.atas.find(row => row.id === ids.ataId);
  const item = data.itens.find(row => row.id === ids.itemId);
  const pedido = data.pedidos.find(row => row.id === ids.pedidoId);
  const orgao = data.orgaos.find(row => row.id === ids.orgaoId);
  const unidade = data.unidades.find(row => row.id === ids.unidadeId);
  switch (stepId) {
    case "item":
      return item ? `Item: ${itemLabel(item)}` : null;
    case "novo_saldo":
      return values.novoSaldo !== undefined && values.novoSaldo !== null
        ? `Novo saldo: ${qty(values.novoSaldo)}`
        : null;
    case "justificativa":
      return values.justificativa ? `Justificativa: ${values.justificativa}` : null;
    case "escopo":
      return journey.ids.ataId
        ? `Escopo: ${ataLabel(ata)}`
        : "Escopo: todas as atas";
    case "ata":
      return ata ? `Ata: ${ataLabel(ata)}` : null;
    case "itens": {
      if (journey.type === "pedido" && values.pedidoItens?.length) {
        const units = values.pedidoItens.reduce((sum, row) => sum + row.quantidade, 0);
        return `Itens: ${values.pedidoItens.length} item(ns), ${qty(units)} unidade(s)`;
      }
      if (journey.type === "estorno" && values.itens?.length)
        return `Itens: ${values.itens.length} item(ns) para estorno`;
      if (values.itens?.length) {
        const units = values.itens.reduce((sum, row) => sum + row.quantidade, 0);
        return `Conferência: ${qty(units)} unidade(s)`;
      }
      return null;
    }
    case "orgao":
      return orgao ? `Órgão: ${orgao.nome}` : null;
    case "unidade":
      return unidade ? `Unidade: ${unidade.nome}` : null;
    case "prazo":
      return values.numeroPedido
        ? `Pedido: ${values.numeroPedido}${values.dataPrevistaEntrega ? ` · prazo ${formatDateBR(values.dataPrevistaEntrega)}` : ""}`
        : null;
    case "pedido":
      return pedido ? `Pedido: ${orderLabel(pedido)}` : null;
    case "conferencia":
      return journey.type === "enviar_pedido" && pedido
        ? `Conferência: ${orderLabel(pedido)} · ${values.itens?.length ?? 0} item(ns) · ${formatMoney(pedido.valor_total)}`
        : null;
    case "revisao":
      return journey.type === "ajustar_itens"
        ? `Revisão: ${values.itens?.length ?? 0} item(ns) · ${values.justificativa ? "justificativa informada" : "sem justificativa"}`
        : null;
    case "decisao":
      if (journey.type === "responder_devolucao")
        return values.respostaDevolucao
          ? `Resposta: ${values.respostaDevolucao === "aceitar" ? "aceitar a devolução" : "contestar a devolução"}`
          : null;
      return values.decisao
        ? `Decisão: ${values.decisao === "aprovar" ? "aprovar" : values.decisao === "devolver" ? "devolver para ajuste" : "rejeitar"}`
        : null;
    case "divergencia":
      return values.divergencia
        ? `Divergência: ${values.divergencia.tipo} (${values.divergencia.severidade})`
        : "Divergência: sem divergência";
    case "documento":
      return values.documento ? `Documento: ${values.documento}` : "Documento: não informado";
    case "selecao": {
      if (journey.data.pendenciaModo === "abrir") return null;
      const ocorrencia = data.ocorrencias.find(row => row.id === journey.ids.ocorrenciaId);
      if (ocorrencia) return `Pendência: ${ocorrencia.descricao}`;
      return pedido ? `Pedido: ${orderLabel(pedido)}` : null;
    }
    case "detalhe":
      return values.resumo ?? null;
    case "nova_data":
      return values.dataPrevistaEntrega ? `Nova previsão: ${formatDateBR(values.dataPrevistaEntrega)}` : null;
    case "lancamentos":
      return values.itens?.length
        ? `Consumo: ${qty(values.itens.reduce((sum, row) => sum + row.quantidade, 0))} unidade(s)`
        : null;
    case "reserva": {
      const reserva = data.reservas.find(row => row.id === journey.ids.reservaId);
      return reserva ? `Reserva: ${qty(reserva.quantidade)} unidade(s) · item #${reserva.item_ata_id}` : null;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Console
// ---------------------------------------------------------------------------

export function ProcurementJourneyConsole({
  data: providedData,
  journey,
  operatorName,
  service = supabaseProcurementService,
  loadServerOrderDetail = false,
  allowedApprovalOrderIds = [],
  completedApprovalOrderIds = [],
  onChange,
  onClose,
  onRestart,
  onRefresh,
  onStartJourney,
  onOpenScreen,
}: Props) {
  // Server-detail callers may omit the legacy workspace prop. Generic helpers
  // retain an empty base while the selected order is loaded from the RPC.
  const data = providedData ?? EMPTY_JOURNEY_WORKSPACE;
  const [term, setTerm] = useState("");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<ProcurementFriendlyError | null>(null);
  const [busy, setBusy] = useState(false);
  const [newItemId, setNewItemId] = useState("");
  const [newItemQty, setNewItemQty] = useState("1");
  const [linkCopyStatus, setLinkCopyStatus] = useState("");
  const [serverOrderDetail, setServerOrderDetail] = useState<OrderDetail | null>(null);
  const [serverDetailError, setServerDetailError] = useState<string | null>(null);
  const [serverApprovalQueue, setServerApprovalQueue] = useState<Pedido[] | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const steps = visibleSteps(journey.type);
  const currentIndex = steps.findIndex(step => step.id === journey.step);
  const done = journey.status === "completed";
  const journeyData = useMemo(() => serverOrderDetail ? {
    ...data,
    atas: serverOrderDetail.ata ? [serverOrderDetail.ata] : data.atas,
    fornecedores: serverOrderDetail.fornecedor ? [serverOrderDetail.fornecedor] : data.fornecedores,
    orgaos: serverOrderDetail.orgao ? [serverOrderDetail.orgao] : data.orgaos,
    unidades: serverOrderDetail.unidade ? [serverOrderDetail.unidade] : data.unidades,
    itens: serverOrderDetail.itensAta ?? data.itens,
    pedidos: data.pedidos.some(row => row.id === serverOrderDetail.pedido.id)
      ? data.pedidos.map(row => row.id === serverOrderDetail.pedido.id ? serverOrderDetail.pedido : row)
      : [...data.pedidos, serverOrderDetail.pedido],
    itensPedidos: serverOrderDetail.itens,
    reservas: serverOrderDetail.reservas,
    entregas: serverOrderDetail.entregas.map(row => row.entrega),
    entregasItens: serverOrderDetail.entregas.flatMap(row => row.itens),
    ocorrencias: serverOrderDetail.ocorrencias,
  } : data, [data, serverOrderDetail]);
  const queueData = useMemo(() => serverApprovalQueue ? { ...data, pedidos: serverApprovalQueue } : data, [data, serverApprovalQueue]);
  const ata = journeyData.atas.find(row => row.id === journey.ids.ataId) ?? (serverOrderDetail?.ata ?? null);
  const item = journeyData.itens.find(row => row.id === journey.ids.itemId) ?? null;
  const pedido = journeyData.pedidos.find(row => row.id === journey.ids.pedidoId) ?? serverOrderDetail?.pedido ?? null;
  const balance = item ? itemBalance(item, journeyData) : null;
  const progress = pedido ? orderProgress(pedido.id, journeyData) : [];
  const pendingReversal = pedido ? pendingReversalsOf(pedido.id, journeyData) : [];
  const issuePurpose =
    journey.type === "aprovacao"
      ? "aprovacao"
      : journey.type === "entrega"
        ? "entrega"
        : journey.type === "consumo"
          ? "consumo"
          : journey.type === "encerramento"
            ? "encerramento"
            : journey.type === "estorno"
              ? "estorno"
              : journey.type === "cancelamento"
                ? "cancelamento"
                : null;
  const issues = pedido && issuePurpose
    ? orderIssues(pedido, journeyData, issuePurpose)
    : [];
  const blocked = hasBlockingIssue(issues);
  const sendBlockers = !pedido
    ? ["O pedido selecionado não está disponível nos dados carregados."]
    : [
        ...(pedidoEstado(pedido) !== "RASCUNHO"
          ? ["Somente pedidos em rascunho podem ser enviados para aprovação."]
          : []),
        ...(progress.length === 0 ? ["O rascunho não possui itens."] : []),
        ...progress.flatMap(row => {
          if (!row.ataItem) return [`O item ${row.item.item_ata_id} não foi localizado na ata.`];
          if (!Number.isFinite(row.requested) || row.requested <= 0)
            return [`A quantidade do item ${row.ataItem.item_numero} precisa ser maior que zero.`];
          const available = itemBalance(row.ataItem, journeyData).available;
          return row.requested > available
            ? [`O item ${row.ataItem.item_numero} tem saldo ${qty(available)} e o rascunho solicita ${qty(row.requested)}.`]
            : [];
        }),
      ];

  useEffect(() => {
    if (logRef.current)
      logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [journey.step, journey.status, error]);

  useEffect(() => {
    if (!loadServerOrderDetail || !journey.ids.pedidoId) {
      setServerOrderDetail(null);
      setServerDetailError(null);
      return;
    }
    let active = true;
    void loadOrderDetail(Number(journey.ids.pedidoId)).then(detail => {
      if (active) setServerOrderDetail(detail);
    }).catch(error => {
      if (active) setServerDetailError(error instanceof Error ? error.message : "Detalhe server-side indisponível; usando o contexto autorizado disponível.");
    });
    return () => { active = false; };
  }, [loadServerOrderDetail, journey.ids.pedidoId]);

  useEffect(() => {
    if (journey.type !== "aprovacao") {
      setServerApprovalQueue(null);
      return;
    }
    let active = true;
    void loadAllScalePages({ resource: "pedidos", states: ["ENVIADO_PARA_ANALISE", "EM_ANALISE"] })
      .then(rows => { if (active) setServerApprovalQueue(rows); })
      .catch(() => { if (active) setServerApprovalQueue(null); });
    return () => { active = false; };
  }, [journey.type, journey.status]);

  const detailLoading = loadServerOrderDetail && Boolean(journey.ids.pedidoId) && !serverOrderDetail && !serverDetailError;

  const go = (
    step: string,
    patch: Patch = {},
    event?: ProcurementJourneyEventName
  ) => {
    setError(null);
    const status: ProcurementJourneyContext["status"] =
      step === "confirmacao"
        ? "awaiting_confirmation"
        : step === "resultado"
          ? "completed"
          : "active";
    onChange(
      updateProcurementJourney(
        journey,
        { step, status, ...patch },
        event ??
          (step === "confirmacao"
            ? "confirmacao_exibida"
            : "etapa_concluida")
      )
    );
  };

  const fail = (reason: unknown, context: ProcurementJourneyContext = journey) => {
    const serviceError = reason as { code?: unknown } | null;
    const code = typeof serviceError?.code === "string" ? serviceError.code : null;
    setError(friendlyProcurementError(reason));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("matrixia:journey-error", {
        detail: {
          journeyType: context.type,
          step: context.step,
          code,
          hasPedido: Boolean(context.ids.pedidoId),
          hasItem: Boolean(context.ids.itemId),
        },
      }));
    }
    onChange(
      updateProcurementJourney(context, {}, "erro")
    );
  };

  const complete = (
    patch: Patch,
    resumo: string,
    result?: unknown
  ) => {
    const payload = operationPayload(result);
    const protocolo = operationIdentifier(payload, ["protocolo", "protocol", "request_id", "requestId"]);
    const eventoId = operationIdentifier(payload, ["evento_id", "event_id", "eventoId"]);
    const entidadeId = operationIdentifier(payload, [
      "entidade_id", "entity_id", "pedido_id", "entrega_id", "consumo_id",
      "ocorrencia_id", "estorno_id", "lista_id", "id",
    ]);
    onChange(
      updateProcurementJourney(
        journey,
        {
          ...patch,
          step: "resultado",
          status: "completed",
          data: {
            ...journey.data,
            ...(patch.data ?? {}),
            resumo,
            protocolo,
            resultadoOperacao: Object.keys(payload).length ? payload : null,
            eventoId,
            entidadeId,
          },
        },
        "sucesso"
      )
    );
    setError(null);
    void onRefresh();
  };

  const handleIssueAction = (issue: ProcurementIssue) => {
    const firstInsufficient = progress.find(row => {
      if (!row.ataItem) return false;
      return row.requested > itemBalance(row.ataItem, journeyData).available;
    });
    switch (issue.action) {
      case "resolver_pendencia":
        onStartJourney("pendencia", {
          pedidoId: pedido?.id ?? null,
          ocorrenciaId:
            (pedido && journeyData.ocorrencias.find(
              row => row.pedido_id === pedido.id && row.bloqueante && !row.resolvida
            )?.id) ??
            null,
        });
        break;
      case "abrir_saldo":
        onStartJourney("saldo", {
          itemId: firstInsufficient?.item.item_ata_id ?? null,
        });
        break;
      case "abrir_entrega":
        onStartJourney("entrega", { pedidoId: pedido?.id ?? null });
        break;
      case "abrir_consumo":
        onStartJourney("consumo", { pedidoId: pedido?.id ?? null });
        break;
      case "abrir_encerramento":
        onStartJourney("encerramento", { pedidoId: pedido?.id ?? null });
        break;
      case "abrir_saldos":
        onOpenScreen?.("saldos");
        break;
      case "atualizar":
        void onRefresh();
        break;
      default:
        break;
    }
  };

  // -- seleção de item -------------------------------------------------------

  const criticalItems = useMemo(
    () =>
      data.itens
        .filter(row => Number(row.quantidade_contratada || 0) > 0)
        .map(row => ({ row, balance: itemBalance(row, data) }))
        .sort((a, b) => a.balance.availablePercent - b.balance.availablePercent)
        .slice(0, 6),
    [data]
  );

  const itemResults = useMemo(
    () => searchItems(data, term, null, 8),
    [data, term]
  );

  const chooseItem = (chosen: ItemAta) => {
    const nextStep = journey.type === "saldo" ? "resultado" : "novo_saldo";
    go(
      nextStep,
      {
        ids: { itemId: chosen.id, ataId: chosen.ata_id },
        data:
          journey.type === "ajuste_saldo"
            ? { novoSaldo: itemBalance(chosen, data).available }
            : {},
      },
      "etapa_concluida"
    );
    setTerm("");
    setDraft({});
  };

  // -- seleção de pedido -----------------------------------------------------

  const orderStates =
    journey.type === "enviar_pedido"
      ? ["RASCUNHO"]
      : journey.type === "responder_devolucao"
        ? ["DEVOLVIDO"]
        : journey.type === "aprovacao"
      ? APPROVAL_STATES
      : journey.type === "entrega"
        ? RECEIPT_STATES
        : journey.type === "previsao_entrega"
          ? ["RASCUNHO", "ENVIADO_PARA_ANALISE", "EM_ANALISE", "DEVOLVIDO", "APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA", "RECEBIDO"]
        : journey.type === "consumo"
          ? CONSUMPTION_STATES
          : journey.type === "liberacao_reserva"
            ? ["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA", "RECEBIDO"]
          : journey.type === "encerramento"
            ? ["RECEBIDO"]
            : journey.type === "estorno"
              ? ["APROVADO"]
              : EDITABLE_STATES;

  const orderResults = useMemo(
    () => searchOrders(journeyData, term, orderStates, 8),
    [journeyData, term, orderStates]
  );

  const chooseOrder = (chosen: Pedido) => {
    const nextStep =
      journey.type === "enviar_pedido"
        ? "conferencia"
        : journey.type === "ajustar_itens"
          ? "itens"
          : journey.type === "responder_devolucao"
            ? "decisao"
            : journey.type === "aprovacao" || journey.type === "encerramento"
              ? "conferencia"
              : journey.type === "previsao_entrega"
                ? "nova_data"
                : journey.type === "liberacao_reserva"
                  ? "reserva"
              : journey.type === "cancelamento"
                ? "justificativa"
                : "itens";
    go(
      nextStep,
      {
        ids: {
          pedidoId: chosen.id,
          ataId: chosen.ata_id,
          orgaoId: chosen.orgao_solicitante_id,
        },
        data: {
          itens: orderProgress(chosen.id, journeyData).map(row => ({
            itemPedidoId: row.item.id,
            quantidade: journey.type === "entrega" ? row.pendingDelivery : row.requested,
            ...(journey.type === "entrega" ? { modo: "COMPLETA" as const, observacao: null } : {}),
          })),
          justificativa: null,
          decisao: null,
          respostaDevolucao: null,
        },
      },
      "etapa_concluida"
    );
    setTerm("");
    setDraft({});
  };

  const activeReservations = useMemo(
    () => (serverOrderDetail?.reservas ?? data.reservas).filter(row =>
      Number(row.pedido_id) === Number(journey.ids.pedidoId) &&
      ["ATIVA", "RESERVADA"].includes(String(row.status ?? "").toUpperCase())
    ),
    [data.reservas, journey.ids.pedidoId, serverOrderDetail]
  );

  const chooseReservation = (reservation: (typeof activeReservations)[number]) => {
    go("justificativa", { ids: { reservaId: reservation.id } }, "etapa_concluida");
  };

  // -- quantidades -----------------------------------------------------------

  const qtyFor = (key: string, fallback: number) => {
    if (draft[key] !== undefined) return draft[key];
    const rows = journey.data.itens ?? [];
    const found = rows.find(row => String(row.itemPedidoId) === key);
    return String(found ? found.quantidade : fallback);
  };

  const setQty = (key: string, value: string) => {
    setDraft(current => ({ ...current, [key]: value }));
    const rows = [...(journey.data.itens ?? [])];
    const index = rows.findIndex(row => String(row.itemPedidoId) === key);
    const quantity = Number(value.replace(",", ".")) || 0;
    if (index >= 0) rows[index] = { itemPedidoId: Number(key), quantidade: quantity };
    else rows.push({ itemPedidoId: Number(key), quantidade: quantity });
    onChange(updateProcurementJourney(journey, { data: { itens: rows } }));
  };

  const selectedQty = (key: string, fallback: number) => {
    const rows = journey.data.itens ?? [];
    const found = rows.find(row => String(row.itemPedidoId) === key);
    return found ? found.quantidade : fallback;
  };

  const deliveryDraft = (itemPedidoId: number, pending: number) => {
    const found = journey.data.itens?.find(row => row.itemPedidoId === itemPedidoId);
    return {
      quantidade: found?.quantidade ?? pending,
      modo: found?.modo ?? "COMPLETA" as const,
      observacao: found?.observacao ?? "",
      composicao: found?.composicao ?? {
        quantidadeFisica: 0,
        unidadesEsperadas: 0,
        medidaEsperada: 0,
        unidadesRecebidas: 0,
        medidaRecebida: 0,
        unidadeMedida: null,
        conteudoEsperado: null,
        conteudoRecebido: null,
        fatorEquivalencia: null,
        quantidadeEquivalente: null,
        saldoEquivalente: pending,
      },
    };
  };

  const compositionResult = (itemPedidoId: number, pending: number) => {
    const composition = deliveryDraft(itemPedidoId, pending).composicao;
    try {
      return calculateCompositionEquivalence({ ...composition, saldoPendente: pending });
    } catch {
      return null;
    }
  };

  const deliveryQuantity = (itemPedidoId: number, pending: number) => {
    const current = deliveryDraft(itemPedidoId, pending);
    return current.modo === "COMPOSICAO"
      ? compositionResult(itemPedidoId, pending)?.quantidadeEquivalente ?? 0
      : current.quantidade;
  };

  const updateDeliveryDraft = (
    itemPedidoId: number,
    patch: Partial<{
      quantidade: number;
      modo: "COMPLETA" | "PARCIAL" | "COMPOSICAO";
      observacao: string | null;
      composicao: NonNullable<ProcurementJourneyContext["data"]["itens"]>[number]["composicao"];
    }>,
    pending: number,
  ) => {
    const rows = [...(journey.data.itens ?? [])];
    const index = rows.findIndex(row => row.itemPedidoId === itemPedidoId);
    const current = deliveryDraft(itemPedidoId, pending);
    const next = {
      itemPedidoId,
      quantidade: patch.modo === "COMPLETA" ? pending : patch.quantidade ?? current.quantidade,
      modo: patch.modo ?? current.modo,
      observacao: patch.observacao ?? current.observacao,
      composicao: patch.composicao ?? current.composicao,
    };
    if (index >= 0) rows[index] = next;
    else rows.push(next);
    onChange(updateProcurementJourney(journey, { data: { itens: rows } }));
  };

  const adjustmentIsDraft = pedido ? pedidoEstado(pedido) === "RASCUNHO" : false;
  const adjustmentCheck = validateOrderItemAdjustment(
    progress.map(row => ({
      itemPedidoId: row.item.id,
      requested: row.requested,
      quantity: selectedQty(String(row.item.id), row.requested),
      available: row.ataItem ? itemBalance(row.ataItem, data).available : null,
    })),
    adjustmentIsDraft,
    journey.data.justificativa ?? ""
  );

  // -- pedido: montagem de itens ---------------------------------------------

  const cartRows = (journey.data.pedidoItens ?? []).flatMap(row => {
    const ataItem = data.itens.find(itemRow => itemRow.id === row.itemAtaId);
    const itemAta = ataItem ? data.atas.find(ataRow => ataRow.id === ataItem.ata_id) : null;
    const supplier = itemAta ? data.fornecedores.find(s => s.id === itemAta.fornecedor_id) : null;
    return ataItem && itemAta
      ? [{ row, ataItem, ata: itemAta, supplier, balance: itemBalance(ataItem, data) }]
      : [];
  });
  const cartGroups = Array.from(
    cartRows.reduce((groups, entry) => {
      const group = groups.get(entry.ata.id) ?? [];
      group.push(entry);
      groups.set(entry.ata.id, group);
      return groups;
    }, new Map<number, typeof cartRows>()).entries()
  ).sort(([left], [right]) => left - right);
  const cartTotal = cartRows.reduce(
    (sum, entry) =>
      sum + entry.row.quantidade * Number(entry.ataItem.valor_unitario || 0),
    0
  );

  const addCartItem = () => {
    const ataItem = data.itens.find(row => row.id === Number(newItemId));
    if (!ataItem) return;
    const quantity = Number(newItemQty.replace(",", "."));
    const available = itemBalance(ataItem, data).available;
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError(
        friendlyProcurementError(
          "Quantidade inválida para o item."
        )
      );
      return;
    }
    if (quantity > available) {
      setError(
        friendlyProcurementError(
          `Saldo utilizável insuficiente para o item ${ataItem.item_numero}: disponível ${available}, solicitado ${quantity}`
        )
      );
      return;
    }
    const rows = [...(journey.data.pedidoItens ?? [])];
    const index = rows.findIndex(row => row.itemAtaId === ataItem.id);
    const nextQuantity = quantity + (index >= 0 ? rows[index].quantidade : 0);
    if (nextQuantity > available) {
      setError(
        friendlyProcurementError(
          `Saldo utilizável insuficiente para o item ${ataItem.item_numero}: disponível ${available}, total da lista ${nextQuantity}`
        )
      );
      return;
    }
    if (index >= 0) rows[index] = { itemAtaId: ataItem.id, quantidade: nextQuantity };
    else rows.push({ itemAtaId: ataItem.id, quantidade: quantity });
    onChange(
      updateProcurementJourney(journey, {
        data: { pedidoItens: rows },
      })
    );
    setError(null);
    setNewItemId("");
    setNewItemQty("1");
  };

  const removeCartItem = (itemAtaId: number) => {
    onChange(
      updateProcurementJourney(journey, {
        data: {
          pedidoItens: (journey.data.pedidoItens ?? []).filter(
            row => row.itemAtaId !== itemAtaId
          ),
        },
      })
    );
  };

  // -- confirmação -----------------------------------------------------------

  const confirm = async () => {
    setBusy(true);
    setError(null);
    let operationContext = journey;
    try {
      if (journey.type === "ajuste_saldo" && item) {
        const value = Number(journey.data.novoSaldo ?? 0);
        const adjustment = await service.ajustarSaldo(
          item.id,
          value,
          String(journey.data.justificativa ?? "").trim(),
          journey.data.requestId ?? journey.journeyId
        );
        const canonical = Number(adjustment.saldo_canonico_depois);
        const reconciliation = String(adjustment.reconciliacao_status_depois ?? "");
        const reconciliationNote = Number.isFinite(canonical)
          ? ` Saldo canônico após a gravação: ${qty(canonical)}${reconciliation ? ` (${reconciliation.replaceAll("_", " ").toLowerCase()})` : ""}.`
          : " Confira a reconciliação atualizada antes de considerar o saldo conciliado.";
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `Ajuste de saldo do item ${item.item_numero} para ${qty(value)}`,
            ],
          },
          `Saldo do item ${item.item_numero} ajustado para ${qty(value)}.${reconciliationNote}`,
          adjustment
        );
        return;
      }

      if (journey.type === "reconciliacao") {
        const result = await service.reconciliar(journey.ids.ataId ?? null);
        const divergences = Number(result?.resumo?.itens_divergentes || 0);
        const pending = Number(result?.resumo?.itens_pendentes || 0);
        complete(
          { restrictions: [] },
          `Reconciliação concluída: ${divergences} divergência(s) e ${pending} item(ns) pendente(s).`,
          result
        );
        return;
      }

      if (journey.type === "pedido") {
        const unidade = data.unidades.find(row => row.id === journey.ids.unidadeId);
        const requestId = journey.data.requestId || crypto.randomUUID();
        if (!journey.data.requestId) {
          operationContext = updateProcurementJourney(
            journey,
            { data: { requestId } },
            "confirmacao_exibida"
          );
          saveProcurementJourney(operationContext);
          onChange(operationContext);
        }
        const groups = cartGroups.map(([ataId, entries]) => ({
          ataId,
          fornecedorId: entries[0].ata.fornecedor_id,
          itens: entries.map(entry => ({
            item_ata_id: entry.ataItem.id,
            quantidade: entry.row.quantidade,
          })),
        }));
        const result = await service.criarListaCompra({
          requestId,
          numero: String(journey.data.numeroPedido ?? "").trim(),
          orgaoId: Number(journey.ids.orgaoId),
          unidadeId: String(journey.ids.unidadeId),
          unidadeLegado: unidade?.legacy_unidade_id ?? null,
          localEntrega: journey.data.localEntrega ?? null,
          dataPrevistaEntrega: journey.data.dataPrevistaEntrega ?? null,
          groups,
        });
        const orders = (result?.pedidos ?? []).map((createdOrder, index) => ({
          id: Number(createdOrder.id),
          ataId: groups[index]?.ataId ?? 0,
          numero: String(createdOrder.numero_pedido ?? `${String(journey.data.numeroPedido ?? "").trim()}-${String(index + 1).padStart(2, "2")}`),
        }));
        const serverItemSnapshots = (result?.pedidos ?? []).flatMap(
          createdOrder => createdOrder.itensPedidoSnapshot ?? []
        );
        const snapshotCompleto = orders.length === groups.length &&
          serverItemSnapshots.length === cartRows.length &&
          groups.every(group => serverItemSnapshots.some(row => Number(row.ataId) === group.ataId));
        complete(
          {
            data: {
              requestId,
              listaCompraId: result?.lista_id ?? null,
              orgaoNome: result?.orgaoNome ?? data.orgaos.find(row => row.id === journey.ids.orgaoId)?.nome ?? null,
              unidadeNome: result?.unidadeNome ?? unidade?.nome ?? null,
              pedidosCriados: orders,
              itensPedidoSnapshot: snapshotCompleto ? serverItemSnapshots : [],
              snapshotCompleto,
            },
            confirmations: [
              ...journey.confirmations,
              `Lista ${journey.data.numeroPedido} gravada com ${orders.length} pedido(s)-filho`,
            ],
          },
          snapshotCompleto
            ? `Lista ${journey.data.numeroPedido} criada com ${orders.length} pedido(s)-filho em ${groups.length} Ata(s).`
            : `Lista ${journey.data.numeroPedido} gravada, mas o snapshot oficial de itens veio incompleto. PDFs foram bloqueados; atualize a Mesa e reabra a lista para conferir o resultado persistido.`,
          result
        );
        return;
      }

      if (journey.type === "enviar_pedido" && pedido) {
        if (sendBlockers.length) throw new Error(sendBlockers.join(" "));
        const sendResult = await service.enviarAprovacao(pedido.id);
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `${orderLabel(pedido)} enviado para aprovação`,
            ],
          },
          `${orderLabel(pedido)} enviado para aprovação com ${progress.length} item(ns).`,
          sendResult
        );
        return;
      }

      if (journey.type === "ajustar_itens" && pedido) {
        if (!adjustmentCheck.ok)
          throw new Error(adjustmentCheck.issues.map(issue => issue.detail).join(" "));
        const items = progress.map(row => ({
          itemPedidoId: row.item.id,
          itemAtaId: row.item.item_ata_id,
          quantidade: selectedQty(String(row.item.id), row.requested),
        }));
        const itemsResult = await service.ajustarItensPedido(
          pedido.id,
          adjustmentIsDraft,
          items,
          journey.data.justificativa ?? null,
          journey.data.requestId ?? journey.journeyId
        );
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `${orderLabel(pedido)} teve ${items.length} item(ns) revisado(s)`,
            ],
          },
          `Quantidades de ${items.length} item(ns) atualizadas em ${orderLabel(pedido)}.`,
          itemsResult
        );
        return;
      }

      if (journey.type === "responder_devolucao" && pedido) {
        const response = journey.data.respostaDevolucao;
        if (!response) throw new Error("Escolha aceitar ou contestar a devolução.");
        const justification = String(journey.data.justificativa ?? "").trim();
        if (response === "contestar" && justification.length < 10)
          throw new Error("A contestação deve ter pelo menos 10 caracteres.");
        const returnResult = await service.responderDevolucao(
          pedido.id,
          response === "aceitar",
          response === "contestar" ? justification : null,
          journey.data.requestId ?? journey.journeyId
        );
        const outcome = response === "aceitar" ? "aceita" : "contestada";
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `${orderLabel(pedido)}: devolução ${outcome}`,
            ],
          },
          `Resposta registrada: devolução ${outcome} em ${orderLabel(pedido)}.`,
          returnResult
        );
        return;
      }

      if (journey.type === "aprovacao" && pedido) {
        const decision = journey.data.decisao;
        if (!decision) return;
        const decisionResult = await service.decidirPedido(pedido.id, decision, {
          justificativa: journey.data.justificativa ?? null,
          itens: progress.map(row => ({
            item_pedido_id: row.item.id,
            quantidade_sugerida:
              selectedQty(String(row.item.id), row.requested) || row.requested,
          })),
          requestId: journey.data.requestId ?? journey.journeyId,
        });
        const label =
          decision === "aprovar"
            ? "aprovado"
            : decision === "devolver"
              ? "devolvido para ajuste"
              : "rejeitado";
        complete(
          {
            confirmations: [...journey.confirmations, `${orderLabel(pedido)} ${label}`],
          },
          `${orderLabel(pedido)} ${label}.`,
          decisionResult
        );
        return;
      }

      if (journey.type === "entrega" && pedido) {
        const rows = progress
          .map(row => {
            const itemDraft = deliveryDraft(row.item.id, row.pendingDelivery);
            const quantity = deliveryQuantity(row.item.id, row.pendingDelivery);
            return {
              item_pedido_id: row.item.id,
              quantidade: quantity,
              observacao: itemDraft.observacao ?? null,
              ...(itemDraft.modo === "COMPOSICAO" ? {
                composicao: {
                  ...itemDraft.composicao,
                  ...(compositionResult(row.item.id, row.pendingDelivery) ?? {}),
                },
              } : {}),
            };
          })
          .filter(row => row.quantidade > 0);
        const tipo = progress.every(row => deliveryQuantity(row.item.id, row.pendingDelivery) >= row.pendingDelivery)
          ? "FINAL" as const
          : "PARCIAL" as const;
        const deliveryResult = await service.registrarEntrega({
          pedidoId: pedido.id,
          requestId: journey.data.requestId ?? journey.journeyId,
          itens: rows,
          tipo,
          dataEntrega: todayISO(),
          documento: journey.data.documento ?? null,
          observacao: journey.data.observacao ?? null,
          ocorrencia: journey.data.divergencia
            ? { ...journey.data.divergencia, bloqueante: true }
            : null,
        });
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `Entrega de ${rows.length} item(ns) em ${orderLabel(pedido)}`,
            ],
          },
          `Entrega registrada em ${orderLabel(pedido)} com ${rows.length} item(ns) conferido(s).`,
          deliveryResult
        );
        return;
      }

      if (journey.type === "previsao_entrega" && pedido) {
        const date = String(journey.data.dataPrevistaEntrega ?? "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
          throw new Error("Informe uma data válida no formato AAAA-MM-DD.");
        const result = await service.atualizarDataPrevistaEntrega(pedido.id, date);
        complete(
          { confirmations: [...journey.confirmations, `${orderLabel(pedido)}: previsão ${formatDateBR(date)}`] },
          `Previsão de entrega de ${orderLabel(pedido)} atualizada para ${formatDateBR(date)}.`,
          result
        );
        return;
      }

      if (journey.type === "consumo" && pedido) {
        const lancamentos = progress
          .map(row => {
            const quantity = selectedQty(String(row.item.id), row.pendingConsumption);
            if (quantity <= 0) return null;
            const latestDelivery = journeyData.entregasItens
              .filter(delivery => Number(delivery.item_pedido_id) === Number(row.item.id))
              .sort((a, b) => a.id.localeCompare(b.id))
              .at(-1);
            return {
              item_pedido_id: row.item.id,
              quantidade: quantity,
              entrega_item_id: latestDelivery?.id ?? null,
            };
          })
          .filter(
            (
              row
            ): row is {
              item_pedido_id: number;
              quantidade: number;
              entrega_item_id: string | null;
            } => Boolean(row)
          );
        const consumptionResult = await service.conciliarConsumo({
          pedidoId: pedido.id,
          lancamentos,
          observacao: journey.data.observacao ?? null,
          dataConsumo: todayISO(),
          requestId: journey.data.requestId ?? journey.journeyId,
        });
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `Consumo conciliado em ${orderLabel(pedido)}`,
            ],
          },
          `Consumo conciliado em ${orderLabel(pedido)}: ${lancamentos.length} item(ns).`,
          consumptionResult
        );
        return;
      }

      if (journey.type === "liberacao_reserva" && journey.ids.reservaId) {
        const motivo = String(journey.data.justificativa ?? "").trim();
        if (motivo.length < 3) throw new Error("Informe o motivo da liberação da reserva.");
        if (!service.liberarReserva) throw new Error("A operação de liberação de reserva não está disponível neste ambiente.");
        const requestId = journey.data.requestId || journey.journeyId;
        const result = await service.liberarReserva(journey.ids.reservaId, motivo, requestId);
        complete(
          {
            data: { requestId },
            confirmations: [...journey.confirmations, `Reserva ${journey.ids.reservaId} liberada`],
          },
          `Reserva ${journey.ids.reservaId} liberada com motivo registrado na auditoria.`,
          result
        );
        return;
      }

      if (journey.type === "encerramento" && pedido) {
        const closingResult = await service.encerrarPedido(
          pedido.id,
          journey.data.observacao ?? null,
          journey.data.requestId ?? journey.journeyId
        );
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `${orderLabel(pedido)} encerrado`,
            ],
          },
          `${orderLabel(pedido)} encerrado.`,
          closingResult
        );
        return;
      }

      if (journey.type === "estorno" && pedido) {
        if (pendingReversal.length) {
          const estorno = pendingReversal[0];
          const aprovar = journey.data.decisao === "aprovar";
          const reversalDecisionResult = await service.decidirEstorno(
            estorno.id,
            aprovar,
            journey.data.observacao ?? null,
            journey.data.requestId ?? journey.journeyId
          );
          complete(
            {
              confirmations: [
                ...journey.confirmations,
                `Estorno #${estorno.id} ${aprovar ? "aprovado" : "recusado"}`,
              ],
            },
            `Estorno #${estorno.id} ${aprovar ? "aprovado" : "recusado"}.`,
            reversalDecisionResult
          );
          return;
        }
        const rows = progress
          .map(row => ({
            item_pedido_id: row.item.id,
            quantidade: selectedQty(String(row.item.id), 0),
          }))
          .filter(row => row.quantidade > 0);
        const reversalResult = await service.solicitarEstorno({
          pedidoId: pedido.id,
          itens: rows,
          justificativa: String(journey.data.justificativa ?? "").trim(),
          requestId: journey.data.requestId ?? journey.journeyId,
        });
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `Estorno solicitado em ${orderLabel(pedido)}`,
            ],
          },
          `Solicitação de estorno registrada em ${orderLabel(pedido)} com ${rows.length} item(ns).`,
          reversalResult
        );
        return;
      }

      if (journey.type === "cancelamento" && pedido) {
        const cancelResult = await service.cancelarPedido(
          pedido.id,
          String(journey.data.justificativa ?? "").trim()
        );
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `${orderLabel(pedido)} cancelado`,
            ],
          },
          `${orderLabel(pedido)} cancelado.`,
          cancelResult
        );
        return;
      }

      if (journey.type === "pendencia") {
        if (journey.data.pendenciaModo === "abrir") {
          const occurrenceResult = await service.registrarOcorrencia({
            pedidoId: Number(journey.ids.pedidoId),
            tipo: journey.data.pendencia?.tipo ?? "DIVERGENCIA",
            descricao: journey.data.pendencia?.descricao ?? "",
            severidade: journey.data.pendencia?.severidade ?? "ALTA",
            entregaId:
              journeyData.entregas
                .filter(row => row.pedido_id === journey.ids.pedidoId)
                .sort((a, b) => b.numero - a.numero)[0]?.id ?? null,
          });
          complete(
            {
              confirmations: [
                ...journey.confirmations,
                `Pendência aberta no pedido #${journey.ids.pedidoId}`,
              ],
            },
            `Pendência aberta no pedido #${journey.ids.pedidoId}.`,
            occurrenceResult
          );
          return;
        }
        const resolvedOccurrenceResult = await service.resolverOcorrencia(
          Number(journey.ids.ocorrenciaId),
          String(journey.data.justificativa ?? "").trim()
        );
        complete(
          {
            confirmations: [
              ...journey.confirmations,
              `Pendência #${journey.ids.ocorrenciaId} resolvida`,
            ],
          },
          `Pendência #${journey.ids.ocorrenciaId} resolvida.`,
          resolvedOccurrenceResult
        );
        return;
      }

      setError(
        friendlyProcurementError(
          "A jornada não tem uma operação de gravação para esta etapa."
        )
      );
    } catch (reason) {
      fail(reason, operationContext);
    } finally {
      setBusy(false);
    }
  };

  // -- passos ----------------------------------------------------------------

  function renderItemStep() {
    return (
      <>
        <Field label="Buscar item" hint="Digite número, descrição ou ata">
          <input
            value={term}
            onChange={event => setTerm(event.target.value)}
            placeholder="Ex.: 12 · papel A4 · Ata 045"
            autoFocus
          />
        </Field>
        <div className="journey-choices">
          {(term ? itemResults : criticalItems.map(entry => entry.row)).map(
            ataItem => {
              const itemExec = itemBalance(ataItem, journeyData);
              return (
                <Choice
                  key={ataItem.id}
                  title={itemLabel(ataItem)}
                  subtitle={ataLabel(itemExec.ata)}
                  meta={`saldo ${qty(itemExec.available)} de ${qty(itemExec.contracted)} · ${Math.round(itemExec.availablePercent)}% disponível`}
                  tone={itemExec.critical ? "warning" : undefined}
                  onClick={() => chooseItem(ataItem)}
                  icon={<WalletCards size={16} />}
                />
              );
            }
          )}
          {!itemResults.length && term && (
            <p className="journey-hint">
              Nenhum item encontrado. Confira o número ou busque pela ata.
            </p>
          )}
          {!term && (
            <p className="journey-hint">
              Sugestões: itens com o menor saldo disponível.
            </p>
          )}
        </div>
      </>
    );
  }

  function renderOrderStep() {
    return (
      <>
        <Field label="Buscar pedido" hint="Número do pedido ou da ata">
          <input
            value={term}
            onChange={event => setTerm(event.target.value)}
            placeholder="Ex.: PED-20261210 · Ata 045"
            autoFocus
          />
        </Field>
        <div className="journey-choices">
          {orderResults.map(row => {
            const rowProgress = orderProgress(row.id, journeyData);
            const next = nextStepForOrder(row, journeyData);
            const reversals = pendingReversalsOf(row.id, journeyData);
            return (
              <Choice
                key={row.id}
                title={orderLabel(row)}
                subtitle={`${ataLabel(journeyData.atas.find(ataRow => ataRow.id === row.ata_id))} · ${orderStateLabel(row)}${journey.type === "entrega" ? ` · local: ${row.local_entrega || "não informado"}` : ""}`}
                meta={`${rowProgress.length} item(ns) · ${formatMoney(row.valor_total)}${row.data_prevista_entrega ? ` · prazo ${formatDateBR(row.data_prevista_entrega)}` : ""}${reversals.length ? " · estorno pendente" : ""}`}
                onClick={() => chooseOrder(row)}
                tone={next.journey === "pendencia" ? "warning" : undefined}
                icon={
                  journey.type === "entrega" ? (
                    <Truck size={16} />
                  ) : (
                    <PackageCheck size={16} />
                  )
                }
              />
            );
          })}
          {!orderResults.length && (
            <p className="journey-hint">
              Nenhum pedido nesta fila. Atualize os dados ou consulte outra jornada.
            </p>
          )}
        </div>
      </>
    );
  }

  function renderReservationStep() {
    return (
      <div className="journey-choices">
        {activeReservations.map(reservation => (
          <Choice
            key={reservation.id}
            title={`Reserva ${reservation.id}`}
            subtitle={`Item #${reservation.item_ata_id} · status ${reservation.status}`}
            meta={`${qty(reservation.quantidade)} unidade(s) reservada(s)`}
            onClick={() => chooseReservation(reservation)}
            icon={<PackageCheck size={16} />}
          />
        ))}
        {!activeReservations.length && (
          <p className="journey-hint">Nenhuma reserva ativa foi encontrada no detalhe server-side deste pedido.</p>
        )}
      </div>
    );
  }

  function renderBalanceResult() {
    if (!item || !balance) return null;
    return (
      <>
        <SummaryCard
          title="Execução oficial do item"
          rows={[
            { label: "Item", value: `${item.item_numero} · ${item.descricao}` },
            { label: "Ata", value: ataLabel(balance.ata) },
            { label: "Contratado", value: qty(balance.contracted) },
            { label: "Reservado", value: qty(balance.reserved) },
            { label: "Consumido", value: qty(balance.consumed) },
            {
              label: "Saldo disponível",
              value: `${qty(balance.available)} (${Math.round(balance.availablePercent)}%)`,
            },
          ]}
          note={
            balance.divergent
              ? "O saldo armazenado diverge da fórmula contratado − reservado − consumido. Consulte a reconciliação antes de ajustar."
              : "Saldo armazenado conferido com a fórmula contratado − reservado − consumo conciliado."
          }
        />
        {balance.divergent && (
          <IssueCard
            issue={{
              id: "divergencia",
              tone: "warning",
              title: "Divergência entre saldo armazenado e fórmula",
              detail: "O valor gravado não fecha com reservas ativas e consumo conciliado.",
              solution:
                "Reconcilie a ata para recalcular os saldos e depois revise o resultado.",
              action: "abrir_saldos",
            }}
            onAction={handleIssueAction}
          />
        )}
        <div className="journey-actions">
          <button
            type="button"
            className="journey-primary"
            onClick={() =>
              onStartJourney("ajuste_saldo", { itemId: item.id, ataId: item.ata_id })
            }
          >
            Ajustar este saldo
          </button>
          <button
            type="button"
            className="journey-secondary"
            onClick={() => {
              setTerm("");
              go("item", { ids: { itemId: null }, data: {} });
            }}
          >
            Consultar outro item
          </button>
          <button
            type="button"
            className="journey-secondary"
            onClick={() => onOpenScreen?.("saldos")}
          >
            Ver execução completa
          </button>
        </div>
      </>
    );
  }

  function renderApprovalConference() {
    if (!pedido) return null;
    const totalRequested = progress.reduce((sum, row) => sum + row.requested, 0);
    return (
      <>
        <SummaryCard
          title={`Conferência de ${orderLabel(pedido)}`}
          rows={[
            { label: "Ata", value: ataLabel(data.atas.find(row => row.id === pedido.ata_id)) },
            { label: "Órgão", value: data.orgaos.find(row => row.id === pedido.orgao_solicitante_id)?.nome ?? "Não informado" },
            { label: "Situação", value: orderStateLabel(pedido) },
            { label: "Valor", value: formatMoney(pedido.valor_total) },
            { label: "Itens", value: `${progress.length} · ${qty(totalRequested)} unidade(s)` },
          ]}
        />
        <div className="journey-items">
          {progress.map(row => {
            const available = row.ataItem ? itemBalance(row.ataItem, data).available : 0;
            const short = row.requested > available;
            return (
              <div
                className={`journey-item-row${short ? " is-warning" : ""}`}
                key={row.item.id}
              >
                <div>
                  <strong>
                    {row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} ·{" "}
                    {row.ataItem?.descricao ?? "Item"}
                  </strong>
                  <small>
                    solicitado {qty(row.requested)} · disponível {qty(available)}
                  </small>
                </div>
                <span>{formatMoney(row.value)}</span>
              </div>
            );
          })}
        </div>
        {issues.length ? (
          issues.map(issue => (
            <IssueCard
              key={issue.id}
              issue={issue}
              onAction={handleIssueAction}
              busy={busy}
            />
          ))
        ) : (
          <div className="journey-ok">
            <ShieldCheck size={16} />
            <span>
              Nenhum risco detectado no snapshot. A RPC ainda revalida permissão,
              alçada, saldo e concorrência.
            </span>
          </div>
        )}
        <div className="journey-actions">
          <button
            type="button"
            className="journey-primary"
            onClick={() => go("decisao")}
          >
            Ir para a decisão
          </button>
          <button
            type="button"
            className="journey-secondary"
            onClick={() => {
              setTerm("");
              go("pedido", { ids: { pedidoId: null }, data: {} });
            }}
          >
            Escolher outro pedido
          </button>
        </div>
      </>
    );
  }

  function renderDecision() {
    if (!pedido) return null;
    return (
      <>
        <div className="journey-choices">
          <Choice
            title="Aprovar"
            subtitle="Cria reserva ativa do saldo solicitado."
            meta={
              blocked
                ? "Há bloqueio no snapshot: resolva antes de aprovar."
                : "Não baixa saldo nem registra consumo."
            }
            tone="success"
            disabled={blocked}
            onClick={() => {
              go("confirmacao", { data: { decisao: "aprovar", justificativa: null } });
            }}
            icon={<Check size={16} />}
          />
          <Choice
            title="Devolver para ajuste"
            subtitle="Volta ao solicitante com justificativa e quantidades sugeridas."
            meta="Use quando a quantidade ou o saldo precisam de correção."
            onClick={() => {
              go("justificativa", {
                data: {
                  decisao: "devolver",
                  justificativa: null,
                  itens: progress.map(row => ({
                    itemPedidoId: row.item.id,
                    quantidade: Math.min(
                      row.requested,
                      row.ataItem ? itemBalance(row.ataItem, data).available : 0
                    ),
                  })),
                },
              });
            }}
            icon={<RotateCcw size={16} />}
          />
          <Choice
            title="Rejeitar"
            subtitle="Encerra a análise do pedido como rejeitado."
            meta="A justificativa fica registrada na auditoria."
            tone="danger"
            onClick={() => {
              go("justificativa", { data: { decisao: "rejeitar", justificativa: null } });
            }}
            icon={<X size={16} />}
          />
        </div>
      </>
    );
  }

  function renderApprovalJustification() {
    if (!pedido) return null;
    const devolver = journey.data.decisao === "devolver";
    return (
      <>
        {devolver && (
          <div className="journey-items">
            <p className="journey-hint">
              Quantidade sugerida para a correção — o padrão é o mínimo entre o
              solicitado e o saldo disponível.
            </p>
            {progress.map(row => {
              const available = row.ataItem
                ? itemBalance(row.ataItem, data).available
                : 0;
              const suggestion = Math.min(row.requested, available);
              return (
                <label className="journey-item-row" key={row.item.id}>
                  <div>
                    <strong>
                      {row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} ·{" "}
                      {row.ataItem?.descricao ?? "Item"}
                    </strong>
                    <small>solicitado {qty(row.requested)} · saldo {qty(available)}</small>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={row.requested}
                    value={qtyFor(String(row.item.id), suggestion)}
                    onChange={event => setQty(String(row.item.id), event.target.value)}
                    aria-label={`Quantidade sugerida de ${row.ataItem?.descricao ?? row.item.id}`}
                  />
                </label>
              );
            })}
          </div>
        )}
        <Field
          label={devolver ? "O que deve ser corrigido?" : "Por que o pedido será rejeitado?"}
          hint="Mínimo de 10 caracteres"
        >
          <textarea
            rows={4}
            value={journey.data.justificativa ?? ""}
            onChange={event =>
              onChange(
                updateProcurementJourney(journey, {
                  data: { justificativa: event.target.value },
                })
              )
            }
            placeholder={
              devolver
                ? "Ex.: reduza a quantidade do item 3 para o saldo disponível."
                : "Ex.: o pedido não corresponde à necessidade da unidade."
            }
          />
        </Field>
        <div className="journey-actions">
          <button
            type="button"
            className="journey-primary"
            disabled={(journey.data.justificativa ?? "").trim().length < 10}
            onClick={() => go("confirmacao")}
          >
            Continuar
          </button>
          <button
            type="button"
            className="journey-secondary"
            onClick={() => go("decisao", { data: { decisao: null } })}
          >
            Voltar à decisão
          </button>
        </div>
      </>
    );
  }

  function renderReceiptStep() {
    const resumo = journey.data.resumo ?? "Operação concluída.";
    const protocolo = journey.data.protocolo;
    const listOrders = journey.data.pedidosCriados ?? [];
    const listPdfInput: PurchaseListPdfInput | null = journey.type === "pedido" &&
      journey.data.snapshotCompleto === true &&
      (journey.data.itensPedidoSnapshot?.length ?? 0) > 0
      ? {
          lista: String(journey.data.numeroPedido ?? "Lista"),
          orgao: journey.data.orgaoNome ?? data.orgaos.find(row => row.id === journey.ids.orgaoId)?.nome ?? "",
          unidade: journey.data.unidadeNome ?? data.unidades.find(row => row.id === journey.ids.unidadeId)?.nome ?? "",
          pedidos: listOrders,
          itens: journey.data.itensPedidoSnapshot ?? [],
        }
      : null;
    const recommendation = !pedido
      ? { label: "Escolher a próxima tarefa", journey: null }
      : journey.type === "aprovacao"
        ? { label: "Aguardar a próxima etapa do pedido", journey: null }
        : journey.type === "enviar_pedido" || journey.type === "responder_devolucao"
          ? { label: "Aguardando decisão da Secretaria responsável", journey: null }
          : nextStepForOrder(pedido, data);
    const queuedOrder = pedido
      ? nextQueuedOrder(queueData, pedido.id, journey.type, allowedApprovalOrderIds, completedApprovalOrderIds)
      : null;
    const hasDeepLinkContext = Boolean(
      journey.ids.pedidoId || journey.ids.itemId || journey.ids.ataId ||
      journey.ids.estornoId || journey.ids.ocorrenciaId
    );
    return (
      <>
        <Receipt
          title={resumo}
          rows={[
            {
              label: journey.data.eventoId ? "ID do evento" : "Identificador retornado",
              value: journey.data.eventoId ?? journey.data.entidadeId ?? protocolo ?? "Não fornecido pela RPC",
            },
            ...(journey.type === "pedido"
              ? [
                  { label: "Lista de compra", value: journey.data.numeroPedido ?? "—" },
                  { label: "Pedidos-filhos", value: String(listOrders.length) },
                  { label: "Atas", value: [...new Set((journey.data.itensPedidoSnapshot ?? []).map(row => row.numeroAta))].join(", ") || "—" },
                ]
              : []),
            ...(pedido
              ? [{ label: "Pedido", value: orderLabel(pedido) }]
              : []),
            ...(item ? [{ label: "Item", value: itemLabel(item) }] : []),
            {
              label: "Próximo passo",
              value: pedido
                ? recommendation.label
                : item
                  ? "Consultar execução ou ajustar novamente"
                  : "Escolher a próxima tarefa",
            },
          ]}
          note="A gravação foi feita pela RPC transacional e registrada na auditoria do Supabase."
        />
        <ProcurementAuditTrail
          events={data.eventos}
          historico={data.historico}
          pedidoId={pedido?.id ?? journey.ids.pedidoId}
          ataId={item?.ata_id ?? journey.ids.ataId}
          itemId={item?.id ?? journey.ids.itemId}
          onRefresh={onRefresh}
        />
        <div className="journey-actions">
          {hasDeepLinkContext && journey.type !== "entrega" && (
            <button
              type="button"
              className="journey-secondary"
              onClick={async () => {
                try {
                  const basePath = window.location.pathname.startsWith("/matrixia/") ? "/matrixia/" : "/";
                  const url = new URL(procurementJourneyUrl(journey.type, journey.ids, basePath), window.location.origin).toString();
                  await navigator.clipboard.writeText(url);
                  setLinkCopyStatus("Link da jornada copiado.");
                } catch {
                  setLinkCopyStatus("Não foi possível copiar o link neste navegador.");
                }
              }}
            >
              Copiar link direto
            </button>
          )}
          {listPdfInput && listOrders.length > 0 && (
            <>
              <button
                type="button"
                className="journey-primary"
                onClick={() => void downloadPurchaseOrderPdfs(listPdfInput)}
              >
                Baixar PDFs separados por Ata
              </button>
              <button
                type="button"
                className="journey-secondary"
                onClick={() => void downloadUnifiedPurchaseListPdf(listPdfInput)}
              >
                Baixar PDF unificado
              </button>
            </>
          )}
          {pedido && recommendation.journey && (
            <button
              type="button"
              className="journey-primary"
              onClick={() => {
                const next = recommendation.journey;
                if (next) onStartJourney(next, { pedidoId: pedido.id });
              }}
            >
              {recommendation.label}
            </button>
          )}
          {queuedOrder && journey.type === "aprovacao" && (
            <button
              type="button"
              className="journey-primary"
              onClick={() => onStartJourney(journey.type, { pedidoId: queuedOrder.id })}
            >
              Próxima decisão: {orderLabel(queuedOrder)}
            </button>
          )}
          <button type="button" className="journey-secondary" onClick={onRestart}>
            Nova jornada
          </button>
          <button type="button" className="journey-secondary" onClick={onClose}>
            Voltar à mesa de trabalho
          </button>
          {linkCopyStatus && <span className="journey-link-copy-status" role="status" aria-live="polite">{linkCopyStatus}</span>}
        </div>
      </>
    );
  }

  function renderStep() {
    switch (journey.type) {
      case "saldo":
        return journey.step === "item" ? renderItemStep() : renderBalanceResult();

      case "ajuste_saldo":
        if (journey.step === "item") return renderItemStep();
        if (journey.step === "novo_saldo" && item && balance) {
          const value = Number(draft.novoSaldo ?? journey.data.novoSaldo ?? balance.available);
          const check = analyzeBalanceAdjustment(item, data, value);
          return (
            <>
              <div className="journey-items">
                <div className="journey-item-row">
                  <div>
                    <strong>{itemLabel(item)}</strong>
                    <small>
                      contratado {qty(balance.contracted)} · reservado {qty(balance.reserved)} · consumido {qty(balance.consumed)}
                    </small>
                  </div>
                  <span>saldo atual {qty(balance.available)}</span>
                </div>
              </div>
              <Field
                label={item.saldo_abertura_quantidade != null ? "Novo saldo disponível" : "Novo saldo armazenado"}
                hint={item.saldo_abertura_quantidade != null
                  ? `Valor líquido após reservas ainda não consumidas e consumo posterior · máximo ${qty(check.ceiling)}`
                  : `Saldo legado · mínimo ${qty(check.floor)} (reservas ativas) · máximo ${qty(check.ceiling)} (contratado)`}
              >
                <input
                  type="number"
                  min={0}
                  value={draft.novoSaldo ?? String(journey.data.novoSaldo ?? balance.available)}
                  onChange={event => {
                    setDraft(current => ({ ...current, novoSaldo: event.target.value }));
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { novoSaldo: Number(event.target.value) },
                      })
                    );
                  }}
                />
              </Field>
              {!check.ok &&
                check.issues.map(issue => (
                  <IssueCard key={issue.id} issue={issue} />
                ))}
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={!check.ok}
                  onClick={() => go("justificativa")}
                >
                  Continuar
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("item", { ids: { itemId: null }, data: {} })}
                >
                  Trocar item
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "justificativa" && item && balance) {
          const value = Number(journey.data.novoSaldo ?? balance.available);
          const text = journey.data.justificativa ?? "";
          return (
            <>
              <SummaryCard
                title="O que será gravado"
                rows={[
                  { label: "Item", value: itemLabel(item) },
                  { label: "Saldo atual", value: qty(balance.available) },
                  { label: "Novo saldo", value: qty(value) },
                  {
                    label: "Variação",
                    value: `${value - balance.available >= 0 ? "+" : ""}${qty(value - balance.available)}`,
                  },
                ]}
                note="A operação grava o saldo e um evento de auditoria com a justificativa na mesma chamada."
              />
              <Field
                label="Justificativa do ajuste"
                hint={`${text.trim().length}/10 caracteres mínimos`}
              >
                <textarea
                  rows={4}
                  value={text}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { justificativa: event.target.value },
                      })
                    )
                  }
                  placeholder="Ex.: recontagem documental após conferência do processo."
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={text.trim().length < 10}
                  onClick={() => go("confirmacao")}
                >
                  Revisar e confirmar
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("novo_saldo")}
                >
                  Voltar ao saldo
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && item && balance) {
          const value = Number(journey.data.novoSaldo ?? balance.available);
          return (
            <Confirmation
              title="Confirmar ajuste de saldo"
              rows={[
                { label: "Item", value: itemLabel(item) },
                { label: "Saldo atual", value: qty(balance.available) },
                { label: "Novo saldo", value: qty(value) },
                { label: "Justificativa", value: journey.data.justificativa ?? "—" },
              ]}
              effect="Grava o novo saldo e o evento de auditoria na mesma operação. Não altera reservas, consumo ou quantidades contratadas."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("justificativa")}
            />
          );
        }
        return renderReceiptStep();

      case "reconciliacao":
        if (journey.step === "escopo") {
          const ataOptions = searchAtas(data.atas, term, 8);
          const scopeCount = journey.ids.ataId
            ? data.itens.filter(row => row.ata_id === journey.ids.ataId).length
            : data.itens.length;
          return (
            <>
              <Field label="Filtrar ata" hint="Deixe em branco para ver todas">
                <input
                  value={term}
                  onChange={event => setTerm(event.target.value)}
                  placeholder="Número da ata ou objeto"
                  autoFocus
                />
              </Field>
              <div className="journey-choices">
                <Choice
                  title="Todas as atas"
                  subtitle={`${data.itens.length} item(ns) no município`}
                  meta="Recalcula todos os itens autorizados"
                  onClick={() => {
                    go("confirmacao", { ids: { ataId: null }, data: {} });
                  }}
                  icon={<ClipboardList size={16} />}
                />
                {ataOptions.map(row => (
                  <Choice
                    key={row.id}
                    title={ataLabel(row)}
                    subtitle={row.objeto ?? "Objeto não informado"}
                    meta={`${data.itens.filter(itemRow => itemRow.ata_id === row.id).length} item(ns)`}
                    onClick={() => go("confirmacao", { ids: { ataId: row.id }, data: {} })}
                    icon={<ClipboardList size={16} />}
                  />
                ))}
              </div>
              {journey.ids.ataId && (
                <p className="journey-hint">
                  Escopo selecionado: {ataLabel(ata)} · {scopeCount} item(ns).
                </p>
              )}
            </>
          );
        }
        if (journey.step === "confirmacao") {
          const count = journey.ids.ataId
            ? data.itens.filter(row => row.ata_id === journey.ids.ataId).length
            : data.itens.length;
          return (
            <Confirmation
              title="Confirmar reconciliação"
              rows={[
                { label: "Escopo", value: journey.ids.ataId ? ataLabel(ata) : "Todas as atas" },
                { label: "Itens recalculados", value: qty(count) },
                { label: "Fonte", value: "Reservas ativas + consumo conciliado" },
              ]}
              effect="Recalcula o saldo armazenado de cada item do escopo, registra o resultado e não apaga consumos nem reservas."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("escopo", { ids: { ataId: null } })}
            />
          );
        }
        return renderReceiptStep();

      case "pedido":
        if (journey.step === "itens" || journey.step === "ata") {
          const selectedItem = data.itens.find(row => row.id === Number(newItemId));
          const selectedAta = selectedItem
            ? data.atas.find(row => row.id === selectedItem.ata_id)
            : null;
          const selectedSupplier = selectedAta
            ? data.fornecedores.find(row => row.id === selectedAta.fornecedor_id)
            : null;
          return (
            <>
              <Field label="Buscar item" hint="Busque na descrição, especificação, número da Ata ou fornecedor">
                <input
                  value={term}
                  onChange={event => setTerm(event.target.value)}
                  placeholder="Ex.: papel higiênico, 30 m, fornecedor..."
                  autoFocus
                />
              </Field>
              <div className="journey-choices">
                {itemResults.map(row => {
                  const resultAta = data.atas.find(ataRow => ataRow.id === row.ata_id);
                  const resultSupplier = resultAta
                    ? data.fornecedores.find(s => s.id === resultAta.fornecedor_id)
                    : null;
                  const resultBalance = itemBalance(row, data).available;
                  return (
                    <Choice
                      key={row.id}
                      title={`${row.item_numero} · ${row.descricao}`}
                      subtitle={`${row.descricao_detalhada || row.especificacao_tecnica || "Especificação não informada"} · ${row.unidade_medida}`}
                      meta={`${ataLabel(resultAta)} · ${resultSupplier?.razao_social ?? "Fornecedor não informado"} · saldo ${qty(resultBalance)} · ${formatMoney(row.valor_unitario)}`}
                      onClick={() => setNewItemId(String(row.id))}
                      icon={<ClipboardList size={16} />}
                    />
                  );
                })}
                {!itemResults.length && (
                  <p className="journey-hint">
                    Nenhum item ativo com saldo disponível corresponde à busca.
                  </p>
                )}
              </div>
              {selectedItem && selectedAta && (
                <div className="journey-summary">
                  <strong>Selecionado: {selectedItem.item_numero} · {selectedItem.descricao}</strong>
                  <span>{ataLabel(selectedAta)} · {selectedSupplier?.razao_social ?? "Fornecedor não informado"} · saldo {qty(itemBalance(selectedItem, data).available)}</span>
                </div>
              )}
              <div className="journey-inline">
                <Field label="Quantidade">
                  <input
                    type="number"
                    min={0.0001}
                    max={selectedItem ? itemBalance(selectedItem, data).available : undefined}
                    step="any"
                    value={newItemQty}
                    onChange={event => setNewItemQty(event.target.value)}
                    disabled={!selectedItem}
                  />
                </Field>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={addCartItem}
                  disabled={!selectedItem}
                >
                  Incluir item na lista
                </button>
              </div>
              <div className="journey-items">
                {cartGroups.map(([ataId, entries]) => (
                  <section className="journey-order-group" key={ataId}>
                    <header>
                      <strong>{ataLabel(entries[0].ata)}</strong>
                      <small>{entries[0].supplier?.razao_social ?? "Fornecedor não informado"}</small>
                    </header>
                    {entries.map(entry => (
                      <div className="journey-item-row" key={entry.ataItem.id}>
                        <div>
                          <strong>{itemLabel(entry.ataItem)}</strong>
                          <small>saldo {qty(entry.balance.available)} · {formatMoney(entry.ataItem.valor_unitario)}</small>
                        </div>
                        <span>{qty(entry.row.quantidade)} {entry.ataItem.unidade_medida}</span>
                        <button
                          type="button"
                          className="journey-icon-button"
                          aria-label={`Remover ${entry.ataItem.descricao}`}
                          onClick={() => removeCartItem(entry.ataItem.id)}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </section>
                ))}
                {!cartRows.length && (
                  <p className="journey-hint">
                    A lista está vazia. Busque um item para começar.
                  </p>
                )}
              </div>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={!cartRows.length}
                  onClick={() => go("orgao")}
                >
                  Continuar · {formatMoney(cartTotal)}
                </button>
                <button type="button" className="journey-secondary" onClick={() => onChange(updateProcurementJourney(journey, { data: { pedidoItens: [] } }))} disabled={!cartRows.length}>Limpar lista</button>
              </div>
            </>
          );
        }
        if (journey.step === "orgao") {
          const options = data.orgaos.filter(row =>
            row.nome.toLocaleLowerCase("pt-BR").includes(term.toLocaleLowerCase("pt-BR"))
          );
          return (
            <>
              <Field label="Buscar órgão">
                <input
                  value={term}
                  onChange={event => setTerm(event.target.value)}
                  placeholder="Nome do órgão"
                  autoFocus
                />
              </Field>
              <div className="journey-choices">
                {options.map(row => (
                  <Choice
                    key={row.id}
                    title={row.nome}
                    subtitle={row.sigla ?? undefined}
                    onClick={() => {
                      go("unidade", { ids: { orgaoId: row.id } });
                      setTerm("");
                    }}
                  />
                ))}
                {!options.length && (
                  <p className="journey-hint">Nenhum órgão corresponde à busca.</p>
                )}
              </div>
            </>
          );
        }
        if (journey.step === "unidade") {
          const options = data.unidades.filter(row =>
            `${row.nome} ${row.sigla ?? ""}`
              .toLocaleLowerCase("pt-BR")
              .includes(term.toLocaleLowerCase("pt-BR"))
          );
          return (
            <>
              <Field label="Buscar unidade">
                <input
                  value={term}
                  onChange={event => setTerm(event.target.value)}
                  placeholder="Nome ou sigla da unidade"
                  autoFocus
                />
              </Field>
              <div className="journey-choices">
                {options.slice(0, 8).map(row => (
                  <Choice
                    key={row.id}
                    title={row.nome}
                    subtitle={row.sigla ?? undefined}
                    onClick={() => {
                      go("prazo", { ids: { unidadeId: row.id } });
                      setTerm("");
                    }}
                  />
                ))}
                {!options.length && (
                  <p className="journey-hint">Nenhuma unidade corresponde à busca.</p>
                )}
              </div>
            </>
          );
        }
        if (journey.step === "prazo") {
          const number =
            journey.data.numeroPedido ??
            `PED-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`;
          return (
            <>
              <Field label="Número do pedido" hint="Obrigatório">
                <input
                  value={number}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { numeroPedido: event.target.value },
                      })
                    )
                  }
                />
              </Field>
              <Field label="Local de entrega">
                <input
                  value={journey.data.localEntrega ?? ""}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { localEntrega: event.target.value },
                      })
                    )
                  }
                  placeholder="Almoxarifado, escola ou unidade"
                />
              </Field>
              <Field label="Data prevista de entrega">
                <input
                  type="date"
                  value={journey.data.dataPrevistaEntrega ?? ""}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { dataPrevistaEntrega: event.target.value },
                      })
                    )
                  }
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={!number.trim()}
                  onClick={() => {
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { numeroPedido: number },
                      })
                    );
                    go("confirmacao");
                  }}
                >
                  Revisar pedido
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("unidade")}
                >
                  Voltar à unidade
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao") {
          return (
            <Confirmation
              title="Confirmar criação do rascunho"
              rows={[
                { label: "Lista de compra", value: journey.data.numeroPedido ?? "—" },
                { label: "Pedidos-filhos", value: String(cartGroups.length) },
                { label: "Atas", value: cartGroups.map(([, entries]) => ataLabel(entries[0].ata)).join(" · ") },
                {
                  label: "Órgão",
                  value: data.orgaos.find(row => row.id === journey.ids.orgaoId)?.nome ?? "—",
                },
                {
                  label: "Unidade",
                  value: data.unidades.find(row => row.id === journey.ids.unidadeId)?.nome ?? "—",
                },
                {
                  label: "Prazo",
                  value: journey.data.dataPrevistaEntrega
                    ? formatDateBR(journey.data.dataPrevistaEntrega)
                    : "Não informado",
                },
                { label: "Itens e total", value: `${cartRows.length} · ${formatMoney(cartTotal)}` },
                { label: "Identificador da operação", value: journey.data.requestId ?? "Será gerado ao confirmar" },
              ]}
              effect="Grava um rascunho com os itens em uma chamada transacional. Nenhuma reserva é criada antes da aprovação."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("prazo")}
            />
          );
        }
        return renderReceiptStep();

      case "enviar_pedido":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "conferencia" && pedido) {
          return (
            <>
              <SummaryCard
                title={`Conferência de ${orderLabel(pedido)}`}
                rows={[
                  { label: "Ata", value: ataLabel(data.atas.find(row => row.id === pedido.ata_id)) },
                  { label: "Órgão", value: data.orgaos.find(row => row.id === pedido.orgao_solicitante_id)?.nome ?? "Não informado" },
                  { label: "Situação", value: orderStateLabel(pedido) },
                  { label: "Prazo", value: pedido.data_prevista_entrega ? formatDateBR(pedido.data_prevista_entrega) : "Não informado" },
                  { label: "Itens", value: progress.length },
                  { label: "Valor do pedido", value: formatMoney(pedido.valor_total) },
                ]}
                note="O saldo exibido é uma fotografia dos dados carregados; o Supabase revalida estado, permissões e regras ao receber o envio."
              />
              <div className="journey-items">
                {progress.map(row => {
                  const available = row.ataItem ? itemBalance(row.ataItem, data).available : 0;
                  return (
                    <div className={`journey-item-row${row.requested > available ? " is-warning" : ""}`} key={row.item.id}>
                      <div>
                        <strong>{row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} · {row.ataItem?.descricao ?? "Item não localizado"}</strong>
                        <small>solicitado {qty(row.requested)} · saldo disponível {qty(available)}</small>
                      </div>
                      <span>{formatMoney(row.value)}</span>
                    </div>
                  );
                })}
              </div>
              {sendBlockers.length > 0 && (
                <div className="journey-issue journey-issue--danger" role="alert">
                  <strong>O rascunho ainda não pode ser enviado</strong>
                  <ul>{sendBlockers.map(message => <li key={message}>{message}</li>)}</ul>
                  <p>Atualize os dados ou ajuste os itens; depois, a RPC fará a validação final.</p>
                </div>
              )}
              <div className="journey-actions">
                <button type="button" className="journey-primary" disabled={sendBlockers.length > 0} onClick={() => go("confirmacao")}>
                  Revisar envio
                </button>
                <button type="button" className="journey-secondary" onClick={() => go("pedido", { ids: { pedidoId: null } })}>
                  Trocar pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          return (
            <Confirmation
              title="Confirmar envio para aprovação"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                { label: "Situação atual", value: orderStateLabel(pedido) },
                { label: "Itens", value: progress.length },
                { label: "Valor", value: formatMoney(pedido.valor_total) },
                { label: "Prazo previsto", value: pedido.data_prevista_entrega ? formatDateBR(pedido.data_prevista_entrega) : "Não informado" },
              ]}
              effect="O rascunho será encaminhado à fila de aprovação. A RPC do Supabase revalida as permissões, o estado e a completude; nenhuma reserva é criada pelo envio."
              busy={busy || sendBlockers.length > 0}
              onConfirm={() => void confirm()}
              onBack={() => go("conferencia")}
            />
          );
        }
        return renderReceiptStep();

      case "ajustar_itens":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "itens" && pedido) {
          const blockingItemIssues = adjustmentCheck.issues.filter(issue => issue.id !== "justificativa");
          return (
            <>
              <SummaryCard
                title={`Itens atuais de ${orderLabel(pedido)}`}
                rows={[
                  { label: "Situação", value: orderStateLabel(pedido) },
                  { label: "Quantidade de itens", value: progress.length },
                ]}
                note="O saldo é uma referência carregada agora; as regras e concorrências serão verificadas novamente pela RPC."
              />
              <div className="journey-items">
                {progress.map(row => {
                  const available = row.ataItem ? itemBalance(row.ataItem, data).available : null;
                  return (
                    <label className="journey-item-row" key={row.item.id}>
                      <div>
                        <strong>{row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} · {row.ataItem?.descricao ?? "Item"}</strong>
                        <small>atual {qty(row.requested)}{available === null ? "" : ` · disponível ${qty(available)}`}</small>
                      </div>
                      <input
                        type="number"
                        min={0.0001}
                        value={qtyFor(String(row.item.id), row.requested)}
                        onChange={event => setQty(String(row.item.id), event.target.value)}
                        aria-label={`Nova quantidade para ${row.ataItem?.descricao ?? `item ${row.item.item_ata_id}`}`}
                      />
                    </label>
                  );
                })}
              </div>
              {blockingItemIssues.map(issue => (
                <div className="journey-issue journey-issue--danger" role="alert" key={issue.id}>
                  <strong>{issue.title}</strong><p>{issue.detail}</p>
                </div>
              ))}
              <div className="journey-actions">
                <button type="button" className="journey-primary" disabled={blockingItemIssues.length > 0} onClick={() => go("revisao")}>
                  Conferir diferenças
                </button>
                <button type="button" className="journey-secondary" onClick={() => go("pedido", { ids: { pedidoId: null }, data: { itens: [] } })}>
                  Trocar pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "revisao" && pedido) {
          const proposedTotal = progress.reduce((sum, row) => {
            const quantity = selectedQty(String(row.item.id), row.requested);
            const unitPrice = Number(row.ataItem?.valor_unitario ?? (row.requested ? row.value / row.requested : 0));
            return sum + quantity * unitPrice;
          }, 0);
          return (
            <>
              <SummaryCard
                title={`Resumo do ajuste de ${orderLabel(pedido)}`}
                rows={[
                  { label: "Situação", value: orderStateLabel(pedido) },
                  { label: "Valor atual", value: formatMoney(pedido.valor_total) },
                  { label: "Valor estimado após ajuste", value: formatMoney(proposedTotal) },
                ]}
                note="A alteração fica pendente de confirmação. Os itens e a auditoria são gravados pela operação transacional existente."
              >
                <div className="journey-items">
                  {progress.map(row => (
                    <div className="journey-item-row" key={row.item.id}>
                      <div><strong>{row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} · {row.ataItem?.descricao ?? "Item"}</strong></div>
                      <span>{qty(row.requested)} → {qty(selectedQty(String(row.item.id), row.requested))}</span>
                    </div>
                  ))}
                </div>
              </SummaryCard>
              {!adjustmentIsDraft && (
                <Field label="Justificativa do ajuste" hint={`${(journey.data.justificativa ?? "").trim().length}/10 caracteres mínimos`}>
                  <textarea
                    rows={4}
                    value={journey.data.justificativa ?? ""}
                    onChange={event => onChange(updateProcurementJourney(journey, { data: { justificativa: event.target.value } }))}
                    placeholder="Explique por que as quantidades do pedido precisam mudar."
                  />
                </Field>
              )}
              {adjustmentCheck.issues.map(issue => (
                <div className="journey-issue journey-issue--danger" role="alert" key={issue.id}>
                  <strong>{issue.title}</strong><p>{issue.detail}</p>
                </div>
              ))}
              <div className="journey-actions">
                <button type="button" className="journey-primary" disabled={!adjustmentCheck.ok} onClick={() => go("confirmacao")}>
                  Revisar confirmação
                </button>
                <button type="button" className="journey-secondary" onClick={() => go("itens")}>
                  Voltar aos itens
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          const diff = progress.map(row => `${row.ataItem?.item_numero ?? row.item.item_ata_id}: ${qty(row.requested)} → ${qty(selectedQty(String(row.item.id), row.requested))}`).join("; ");
          return (
            <Confirmation
              title="Confirmar ajuste dos itens"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                { label: "Situação", value: orderStateLabel(pedido) },
                { label: "Antes → depois", value: diff || "Sem alterações" },
                { label: "Justificativa", value: adjustmentIsDraft ? "Não exigida no rascunho" : journey.data.justificativa ?? "—" },
              ]}
              effect={adjustmentIsDraft ? "Substitui os itens do rascunho. O pedido continua em rascunho e ainda não reserva saldo." : "Ajusta os itens do pedido e registra a justificativa. A RPC revalida o estado atual antes de gravar."}
              busy={busy || !adjustmentCheck.ok}
              onConfirm={() => void confirm()}
              onBack={() => go("revisao")}
            />
          );
        }
        return renderReceiptStep();

      case "responder_devolucao":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "decisao" && pedido) {
          return (
            <>
              <SummaryCard
                title={`Pedido devolvido: ${orderLabel(pedido)}`}
                rows={[
                  { label: "Situação", value: orderStateLabel(pedido) },
                  { label: "Itens", value: progress.length },
                  { label: "Valor", value: formatMoney(pedido.valor_total) },
                  { label: "Última devolução", value: data.eventos.filter(event => event.pedido_id === pedido.id && /devol/i.test(event.evento)).sort((a, b) => b.ocorrido_em.localeCompare(a.ocorrido_em))[0]?.justificativa ?? "Consulte a timeline do pedido" },
                ]}
                note="Escolha como responder. A contestação exige justificativa; ambas as respostas são enviadas ao Supabase com confirmação."
              />
              <div className="journey-choices">
                <Choice
                  title="Aceitar a devolução"
                  subtitle="Reconhecer as correções solicitadas e retornar o pedido ao fluxo de aprovação."
                  onClick={() => go("confirmacao", { data: { respostaDevolucao: "aceitar", justificativa: null } })}
                  icon={<Check size={16} />}
                />
                <Choice
                  title="Contestar a devolução"
                  subtitle="Registrar por que a devolução não deve ser aceita."
                  meta="Justificativa obrigatória: mínimo de 10 caracteres."
                  tone="warning"
                  onClick={() => go("justificativa", { data: { respostaDevolucao: "contestar", justificativa: null } })}
                  icon={<RotateCcw size={16} />}
                />
              </div>
            </>
          );
        }
        if (journey.step === "justificativa" && pedido) {
          const text = journey.data.justificativa ?? "";
          return (
            <>
              <SummaryCard title={`Contestação de ${orderLabel(pedido)}`} rows={[{ label: "Decisão", value: "Contestar a devolução" }]} />
              <Field label="Motivo da contestação" hint={`${text.trim().length}/10 caracteres mínimos`}>
                <textarea
                  rows={4}
                  value={text}
                  onChange={event => onChange(updateProcurementJourney(journey, { data: { justificativa: event.target.value } }))}
                  placeholder="Explique com clareza por que a devolução não deve ser aceita."
                />
              </Field>
              <div className="journey-actions">
                <button type="button" className="journey-primary" disabled={text.trim().length < 10} onClick={() => go("confirmacao")}>
                  Revisar contestação
                </button>
                <button type="button" className="journey-secondary" onClick={() => go("decisao")}>
                  Voltar à decisão
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          const contest = journey.data.respostaDevolucao === "contestar";
          return (
            <Confirmation
              title={contest ? "Confirmar contestação da devolução" : "Confirmar aceite da devolução"}
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                { label: "Resposta", value: contest ? "Contestar" : "Aceitar" },
                { label: "Justificativa", value: contest ? journey.data.justificativa ?? "—" : "Não aplicável" },
              ]}
              effect="A resposta será gravada na operação de devolução já existente. Conforme o fluxo operacional atual, o pedido retorna à fila de aprovação; o Supabase valida se a devolução ainda está pendente."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go(contest ? "justificativa" : "decisao")}
            />
          );
        }
        return renderReceiptStep();

      case "aprovacao":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "conferencia") return renderApprovalConference();
        if (journey.step === "decisao") return renderDecision();
        if (journey.step === "justificativa") return renderApprovalJustification();
        if (journey.step === "confirmacao" && pedido) {
          const decision = journey.data.decisao;
          return (
            <Confirmation
              title="Confirmar decisão do pedido"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                {
                  label: "Decisão",
                  value:
                    decision === "aprovar"
                      ? "Aprovar"
                      : decision === "devolver"
                        ? "Devolver para ajuste"
                        : "Rejeitar",
                },
                { label: "Valor", value: formatMoney(pedido.valor_total) },
                { label: "Justificativa", value: journey.data.justificativa ?? "—" },
              ]}
              effect={
                decision === "aprovar"
                  ? "Cria a reserva ativa das quantidades aprovadas. Não reduz o saldo armazenado nem registra consumo — isso ocorre na entrega e na conciliação."
                  : decision === "devolver"
                    ? "Devolve o pedido ao solicitante com a justificativa e as quantidades sugeridas registradas na auditoria."
                    : "Encerra a análise como rejeitado, com a justificativa na auditoria."
              }
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() =>
                go(decision === "aprovar" ? "decisao" : "justificativa")
              }
            />
          );
        }
        return renderReceiptStep();

      case "entrega":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "itens" && pedido) {
          const pending = progress.filter(row => row.pendingDelivery > 0);
          const invalidPartial = pending.find(row => {
            const draft = deliveryDraft(row.item.id, row.pendingDelivery);
            if (draft.modo === "PARCIAL")
              return draft.quantidade <= 0 || draft.quantidade >= row.pendingDelivery || draft.observacao.trim().length < 5;
            if (draft.modo === "COMPOSICAO")
              return !compositionResult(row.item.id, row.pendingDelivery) || draft.observacao.trim().length < 5;
            return false;
          });
          return (
            <>
              {issues.map(issue => (
                <IssueCard
                  key={issue.id}
                  issue={issue}
                  onAction={handleIssueAction}
                  busy={busy}
                />
              ))}
              <div className="journey-items">
                {pending.map(row => {
                  const draft = deliveryDraft(row.item.id, row.pendingDelivery);
                  const composition = draft.modo === "COMPOSICAO" ? compositionResult(row.item.id, row.pendingDelivery) : null;
                  const saldo = Math.max(0, row.pendingDelivery - deliveryQuantity(row.item.id, row.pendingDelivery));
                  const updateComposition = (patch: Partial<NonNullable<typeof draft.composicao>>) =>
                    updateDeliveryDraft(row.item.id, {
                      composicao: { ...draft.composicao, ...patch },
                      quantidade: patch.quantidadeFisica ?? draft.composicao.quantidadeFisica,
                    }, row.pendingDelivery);
                  return (
                    <section className="receiving-conference-item" key={row.item.id}>
                      <div className="receiving-conference-item__heading">
                        <div>
                          <strong>
                            {row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} ·{" "}
                            {row.ataItem?.descricao ?? "Item"}
                          </strong>
                          <small>
                            solicitado {qty(row.requested)} · já entregue {qty(row.delivered)} · saldo pendente {qty(row.pendingDelivery)} {row.ataItem?.unidade_medida ?? "unidade(s)"}
                          </small>
                        </div>
                        <span className="receiving-conference-badge">Conferência {pending.indexOf(row) + 1}/{pending.length}</span>
                      </div>
                      <div className="receiving-conference-options" role="group" aria-label={`Tipo de entrega de ${row.ataItem?.descricao ?? row.item.id}`}>
                        <button
                          type="button"
                          className={`receiving-conference-option${draft.modo === "COMPLETA" ? " is-active" : ""}`}
                          onClick={() => updateDeliveryDraft(row.item.id, { modo: "COMPLETA" }, row.pendingDelivery)}
                        >
                          <strong>Entrega completa</strong>
                          <small>Recebi todo o saldo: {qty(row.pendingDelivery)}</small>
                        </button>
                        <button
                          type="button"
                          className={`receiving-conference-option${draft.modo === "PARCIAL" ? " is-active" : ""}`}
                          onClick={() => updateDeliveryDraft(row.item.id, { modo: "PARCIAL", quantidade: 0 }, row.pendingDelivery)}
                        >
                          <strong>Entrega parcial</strong>
                          <small>Informar quantidade e motivo</small>
                        </button>
                        <button
                          type="button"
                          className={`receiving-conference-option${draft.modo === "COMPOSICAO" ? " is-active" : ""}`}
                          onClick={() => updateDeliveryDraft(row.item.id, { modo: "COMPOSICAO", quantidade: 0 }, row.pendingDelivery)}
                        >
                          <strong>Composição alternativa</strong>
                          <small>Converter a embalagem recebida em quantidade equivalente</small>
                        </button>
                      </div>
                      {draft.modo === "PARCIAL" && (
                        <div className="receiving-conference-partial">
                          <Field label="Quantidade recebida" hint={`Saldo após esta entrada: ${qty(saldo)} ${row.ataItem?.unidade_medida ?? "unidade(s)"}`}>
                            <input
                              type="number"
                              min={0}
                              max={row.pendingDelivery}
                              step="any"
                              value={draft.quantidade || ""}
                              onChange={event => updateDeliveryDraft(row.item.id, { quantidade: Number(event.target.value.replace(",", ".")) || 0 }, row.pendingDelivery)}
                              aria-label={`Quantidade parcial recebida de ${row.ataItem?.descricao ?? row.item.id}`}
                            />
                          </Field>
                          <Field label="Motivo da entrega parcial" hint={`${draft.observacao.trim().length}/5 caracteres mínimos`}>
                            <textarea
                              rows={2}
                              value={draft.observacao}
                              onChange={event => updateDeliveryDraft(row.item.id, { observacao: event.target.value }, row.pendingDelivery)}
                              placeholder="Ex.: o fornecedor entregará o restante em 3 dias."
                              aria-label={`Observação da entrega parcial de ${row.ataItem?.descricao ?? row.item.id}`}
                            />
                          </Field>
                        </div>
                      )}
                      {draft.modo === "COMPOSICAO" && (
                        <div className="receiving-conference-composition">
                          <div className="receiving-composition-grid">
                            <Field label="Quantidade física recebida">
                              <input type="number" min={0} step="any" value={draft.composicao.quantidadeFisica || ""} onChange={event => updateComposition({ quantidadeFisica: Number(event.target.value.replace(",", ".")) || 0 })} />
                            </Field>
                            <Field label="Unidade de medida">
                              <input value={draft.composicao.unidadeMedida ?? row.ataItem?.unidade_medida ?? ""} onChange={event => updateComposition({ unidadeMedida: event.target.value })} placeholder="pacote" />
                            </Field>
                            <Field label="Esperado: unidades por embalagem">
                              <input type="number" min={0} step="any" value={draft.composicao.unidadesEsperadas || ""} onChange={event => updateComposition({ unidadesEsperadas: Number(event.target.value.replace(",", ".")) || 0 })} />
                            </Field>
                            <Field label="Esperado: medida de cada unidade">
                              <input type="number" min={0} step="any" value={draft.composicao.medidaEsperada || ""} onChange={event => updateComposition({ medidaEsperada: Number(event.target.value.replace(",", ".")) || 0 })} />
                            </Field>
                            <Field label="Recebido: unidades por embalagem">
                              <input type="number" min={0} step="any" value={draft.composicao.unidadesRecebidas || ""} onChange={event => updateComposition({ unidadesRecebidas: Number(event.target.value.replace(",", ".")) || 0 })} />
                            </Field>
                            <Field label="Recebido: medida de cada unidade">
                              <input type="number" min={0} step="any" value={draft.composicao.medidaRecebida || ""} onChange={event => updateComposition({ medidaRecebida: Number(event.target.value.replace(",", ".")) || 0 })} />
                            </Field>
                          </div>
                          <div className="receiving-composition-result">
                            <strong>Calculadora de equivalência</strong>
                            <span>Conteúdo esperado: {composition ? qty(composition.conteudoEsperado) : "—"}</span>
                            <span>Conteúdo recebido: {composition ? qty(composition.conteudoRecebido) : "—"}</span>
                            <span>Fator: {composition ? qty(composition.fatorEquivalencia) : "—"}</span>
                            <span>Quantidade equivalente: {composition ? qty(composition.quantidadeEquivalente) : "—"}</span>
                            <span>Saldo equivalente após entrada: {composition ? qty(composition.saldoEquivalente) : "—"}</span>
                            <span className={`receiving-composition-status receiving-composition-status--${composition?.tipoDivergencia?.toLowerCase() ?? "incompleta"}`}>
                              {composition?.tipoDivergencia === "ABAIXO" ? "Divergência abaixo do esperado — aceita, não bloqueante" : composition?.tipoDivergencia === "ACIMA" ? "Divergência acima do esperado — aceita, não bloqueante" : composition?.tipoDivergencia === "EXATA" ? "Composição equivalente ao esperado" : "Preencha a composição para calcular"}
                            </span>
                          </div>
                          <Field label="Justificativa/observação" hint={`${draft.observacao.trim().length}/5 caracteres mínimos`}>
                            <textarea rows={2} value={draft.observacao} onChange={event => updateDeliveryDraft(row.item.id, { observacao: event.target.value }, row.pendingDelivery)} placeholder="Ex.: embalagem aceita por equivalência física." />
                          </Field>
                        </div>
                      )}
                    </section>
                  );
                })}
                {!pending.length && (
                  <p className="journey-hint">Não há itens pendentes de entrega.</p>
                )}
              </div>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={!pending.length || Boolean(invalidPartial)}
                  onClick={() => {
                    go("divergencia");
                  }}
                >
                  Continuar
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("pedido", { ids: { pedidoId: null }, data: { itens: [] } })}
                >
                  Trocar pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "divergencia") {
          const divergence = journey.data.divergencia;
          return (
            <>
              <div className="journey-choices">
                <Choice
                  title="Sem divergência"
                  subtitle="A mercadoria confere com o pedido."
                  onClick={() => go("documento", { data: { divergencia: null } })}
                  icon={<Check size={16} />}
                />
                <Choice
                  title="Registrar divergência"
                  subtitle="Abre uma pendência bloqueante no pedido."
                  meta="Avaria, atraso, recusa, quantidade diferente ou outra ocorrência."
                  tone="warning"
                  onClick={() =>
                    go("documento", {
                      data: {
                        divergencia: {
                          tipo: "DIVERGENCIA",
                          descricao: "",
                          severidade: "ALTA",
                        },
                      },
                    })
                  }
                  icon={<AlertTriangle size={16} />}
                />
              </div>
              {divergence && (
                <>
                  <Field label="Tipo">
                    <select
                      value={divergence.tipo}
                      onChange={event =>
                        onChange(
                          updateProcurementJourney(journey, {
                            data: {
                              divergencia: { ...divergence, tipo: event.target.value },
                            },
                          })
                        )
                      }
                    >
                      <option value="DIVERGENCIA">Divergência</option>
                      <option value="AVARIA">Avaria</option>
                      <option value="ATRASO">Atraso</option>
                      <option value="RECUSA">Recusa</option>
                      <option value="DEVOLUCAO">Devolução</option>
                      <option value="OUTRA">Outra</option>
                    </select>
                  </Field>
                  <Field label="Severidade">
                    <select
                      value={divergence.severidade}
                      onChange={event =>
                        onChange(
                          updateProcurementJourney(journey, {
                            data: {
                              divergencia: {
                                ...divergence,
                                severidade: event.target.value,
                              },
                            },
                          })
                        )
                      }
                    >
                      <option value="NORMAL">Normal</option>
                      <option value="ALTA">Alta</option>
                      <option value="CRITICA">Crítica</option>
                    </select>
                  </Field>
                  <Field
                    label="Descrição"
                    hint={`${divergence.descricao.trim().length}/5 caracteres mínimos`}
                  >
                    <textarea
                      rows={3}
                      value={divergence.descricao}
                      onChange={event =>
                        onChange(
                          updateProcurementJourney(journey, {
                            data: {
                              divergencia: {
                                ...divergence,
                                descricao: event.target.value,
                              },
                            },
                          })
                        )
                      }
                      placeholder="Ex.: 2 caixas chegaram amassadas."
                    />
                  </Field>
                </>
              )}
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={
                    Boolean(divergence) &&
                    (divergence?.descricao.trim().length ?? 0) < 5
                  }
                  onClick={() => go("documento")}
                >
                  Continuar
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "documento") {
          return (
            <>
              <Field label="Documento de referência" hint="Opcional">
                <input
                  value={journey.data.documento ?? ""}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { documento: event.target.value },
                      })
                    )
                  }
                  placeholder="Nota fiscal, romaneio ou protocolo"
                />
              </Field>
              <Field label="Observação da entrega" hint="Opcional">
                <textarea
                  rows={3}
                  value={journey.data.observacao ?? ""}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { observacao: event.target.value },
                      })
                    )
                  }
                  placeholder="Ex.: conferência feita no almoxarifado."
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  onClick={() => go("confirmacao")}
                >
                  Revisar entrega
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("divergencia")}
                >
                  Voltar
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          const rows = progress
            .map(row => ({
              row,
              quantidade: deliveryQuantity(row.item.id, row.pendingDelivery),
              composition: compositionResult(row.item.id, row.pendingDelivery),
            }))
            .filter(entry => entry.quantidade > 0);
          const compositionRows = rows.filter(entry => entry.composition);
          return (
            <Confirmation
              title="Confirmar entrega"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                {
                  label: "Itens conferidos",
                  value: `${rows.length} · ${qty(rows.reduce((sum, entry) => sum + entry.quantidade, 0))} unidade(s)`,
                },
                {
                  label: "Composição física",
                  value: compositionRows.length
                    ? compositionRows.map(entry => `${entry.row.ataItem?.descricao ?? "Item"}: ${entry.composition?.tipoDivergencia === "ABAIXO" ? "abaixo" : entry.composition?.tipoDivergencia === "ACIMA" ? "acima" : "exata"} (${qty(entry.composition?.fatorEquivalencia)}x)`).join("; ")
                    : "Não utilizada",
                },
                {
                  label: "Divergência",
                  value: journey.data.divergencia
                    ? `${journey.data.divergencia.tipo} · ${journey.data.divergencia.severidade}`
                    : "Sem divergência",
                },
                { label: "Documento", value: journey.data.documento || "Não informado" },
              ]}
              effect="Registra a entrega, atualiza o estado do pedido e, quando há divergência, abre pendência bloqueante na mesma operação."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("documento")}
            />
          );
        }
        return renderReceiptStep();

      case "previsao_entrega":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "nova_data" && pedido) {
          const current = pedido.data_prevista_entrega ?? "";
          const value = journey.data.dataPrevistaEntrega ?? current;
          return (
            <>
              <SummaryCard
                title={`Previsão atual de ${orderLabel(pedido)}`}
                rows={[
                  { label: "Pedido", value: orderLabel(pedido) },
                  { label: "Situação", value: orderStateLabel(pedido) },
                  { label: "Previsão atual", value: current ? formatDateBR(current) : "Não informada" },
                ]}
                note="A nova data será gravada no pedido e ficará disponível para o monitoramento de atrasos."
              />
              <Field label="Nova data prevista" hint="Formato: AAAA-MM-DD">
                <input
                  type="date"
                  value={value}
                  onChange={event => onChange(updateProcurementJourney(journey, { data: { dataPrevistaEntrega: event.target.value } }))}
                />
              </Field>
              <div className="journey-actions">
                <button type="button" className="journey-primary" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(value)} onClick={() => go("confirmacao")}>
                  Revisar atualização
                </button>
                <button type="button" className="journey-secondary" onClick={() => go("pedido", { ids: { pedidoId: null }, data: { dataPrevistaEntrega: null } })}>
                  Trocar pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          return (
            <Confirmation
              title="Confirmar nova previsão de entrega"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                { label: "Previsão atual", value: pedido.data_prevista_entrega ? formatDateBR(pedido.data_prevista_entrega) : "Não informada" },
                { label: "Nova previsão", value: journey.data.dataPrevistaEntrega ? formatDateBR(journey.data.dataPrevistaEntrega) : "—" },
              ]}
              effect="Atualiza a data prevista do pedido. A alteração não registra entrega nem encerra o pedido."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("nova_data")}
            />
          );
        }
        return renderReceiptStep();

      case "consumo":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "lancamentos" && pedido) {
          const pending = progress.filter(row => row.pendingConsumption > 0);
          return (
            <>
              {issues.map(issue => (
                <IssueCard
                  key={issue.id}
                  issue={issue}
                  onAction={handleIssueAction}
                  busy={busy}
                />
              ))}
              <div className="journey-items">
                {pending.map(row => (
                  <label className="journey-item-row" key={row.item.id}>
                    <div>
                      <strong>
                        {row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} ·{" "}
                        {row.ataItem?.descricao ?? "Item"}
                      </strong>
                      <small>
                        entregue {qty(row.delivered)} · consumido {qty(row.consumed)} · a conciliar{" "}
                        {qty(row.pendingConsumption)}
                      </small>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={row.pendingConsumption}
                      value={qtyFor(String(row.item.id), row.pendingConsumption)}
                      onChange={event => setQty(String(row.item.id), event.target.value)}
                      aria-label={`Consumo de ${row.ataItem?.descricao ?? row.item.id}`}
                    />
                  </label>
                ))}
                {!pending.length && (
                  <p className="journey-hint">
                    Nenhuma quantidade pendente de conciliação.
                  </p>
                )}
              </div>
              <Field label="Observação da conciliação" hint="Opcional">
                <textarea
                  rows={3}
                  value={journey.data.observacao ?? ""}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { observacao: event.target.value },
                      })
                    )
                  }
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={
                    blocked ||
                    !progress.some(
                      row => selectedQty(String(row.item.id), row.pendingConsumption) > 0
                    )
                  }
                  onClick={() => go("confirmacao")}
                >
                  Revisar conciliação
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("pedido", { ids: { pedidoId: null }, data: { itens: [] } })}
                >
                  Trocar pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          const rows = progress
            .map(row => ({
              row,
              quantidade: selectedQty(String(row.item.id), row.pendingConsumption),
            }))
            .filter(entry => entry.quantidade > 0);
          return (
            <Confirmation
              title="Confirmar conciliação de consumo"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                {
                  label: "Itens",
                  value: `${rows.length} · ${qty(rows.reduce((sum, entry) => sum + entry.quantidade, 0))} unidade(s)`,
                },
                { label: "Observação", value: journey.data.observacao || "—" },
              ]}
              effect="Grava o consumo vinculado à última entrega do item e baixa a reserva ativa do pedido. O saldo oficial é recalculado pelo banco."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("lancamentos")}
            />
          );
        }
        return renderReceiptStep();

      case "liberacao_reserva":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "reserva") return renderReservationStep();
        if (journey.step === "justificativa") {
          const reservation = activeReservations.find(row => row.id === journey.ids.reservaId);
          return (
            <>
              <SummaryCard
                title="Reserva selecionada"
                rows={[
                  { label: "Pedido", value: pedido ? orderLabel(pedido) : "—" },
                  { label: "Reserva", value: reservation?.id ?? "—" },
                  { label: "Item", value: reservation ? `#${reservation.item_ata_id}` : "—" },
                  { label: "Quantidade", value: reservation ? qty(reservation.quantidade) : "—" },
                ]}
                note="A reserva precisa estar ativa no servidor no momento da confirmação; a RPC revalida essa condição."
              />
              <Field label="Motivo da liberação" hint="Será registrado na auditoria">
                <textarea
                  rows={4}
                  value={journey.data.justificativa ?? ""}
                  onChange={event => onChange(updateProcurementJourney(journey, { data: { justificativa: event.target.value } }))}
                  placeholder="Ex.: pedido cancelado pelo solicitante antes do recebimento."
                />
              </Field>
              <div className="journey-actions">
                <button type="button" className="journey-primary" disabled={(journey.data.justificativa ?? "").trim().length < 3} onClick={() => go("confirmacao")}>Revisar e confirmar</button>
                <button type="button" className="journey-secondary" onClick={() => go("reserva")}>Trocar reserva</button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao") {
          const reservation = activeReservations.find(row => row.id === journey.ids.reservaId);
          return (
            <Confirmation
              title="Confirmar liberação de reserva"
              rows={[
                { label: "Pedido", value: pedido ? orderLabel(pedido) : "—" },
                { label: "Reserva", value: reservation?.id ?? journey.ids.reservaId ?? "—" },
                { label: "Quantidade", value: reservation ? qty(reservation.quantidade) : "—" },
                { label: "Motivo", value: journey.data.justificativa ?? "—" },
              ]}
              effect="Marca a reserva como liberada, registra data, motivo e evento de auditoria na RPC idempotente."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("justificativa")}
            />
          );
        }
        return renderReceiptStep();

      case "encerramento":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "conferencia" && pedido) {
          return (
            <>
              {issues.length ? (
                issues.map(issue => (
                  <IssueCard
                    key={issue.id}
                    issue={issue}
                    onAction={handleIssueAction}
                    busy={busy}
                  />
                ))
              ) : (
                <div className="journey-ok">
                  <ShieldCheck size={16} />
                  <span>
                    Recebimento integral, consumo conciliado e nenhuma pendência
                    bloqueante. O pedido está pronto para encerrar.
                  </span>
                </div>
              )}
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={blocked}
                  onClick={() => go("confirmacao")}
                >
                  Ir para a confirmação
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("pedido", { ids: { pedidoId: null } })}
                >
                  Escolher outro pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          return (
            <Confirmation
              title="Confirmar encerramento"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                { label: "Valor", value: formatMoney(pedido.valor_total) },
                {
                  label: "Execução",
                  value: `${progress.length} item(ns) recebidos e conciliados`,
                },
              ]}
              effect="Encerra o pedido e o retira da fila operacional. A auditoria registra a observação informada."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("conferencia")}
            >
              <Field label="Observação de encerramento" hint="Opcional">
                <textarea
                  rows={3}
                  value={journey.data.observacao ?? ""}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { observacao: event.target.value },
                      })
                    )
                  }
                />
              </Field>
            </Confirmation>
          );
        }
        return renderReceiptStep();

      case "estorno":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "itens" && pedido) {
          if (pendingReversal.length) {
            return (
              <>
                <SummaryCard
                  title={`Estorno pendente · #${pendingReversal[0].id}`}
                  rows={[
                    { label: "Pedido", value: orderLabel(pedido) },
                    { label: "Justificativa", value: pendingReversal[0].justificativa },
                    { label: "Solicitado em", value: formatDateBR(pendingReversal[0].solicitado_em) },
                  ]}
                  note="Quem solicitou o estorno não pode aprová-lo. A RPC valida essa separação."
                />
                <div className="journey-choices">
                  <Choice
                    title="Aprovar estorno"
                    subtitle="Devolve o saldo reservado ao item."
                    tone="success"
                    onClick={() => go("confirmacao", { data: { decisao: "aprovar" } })}
                    icon={<Check size={16} />}
                  />
                  <Choice
                    title="Recusar estorno"
                    subtitle="Mantém a reserva como está."
                    tone="danger"
                    onClick={() => go("confirmacao", { data: { decisao: "rejeitar" } })}
                    icon={<X size={16} />}
                  />
                </div>
                <Field label="Observação da decisão" hint="Opcional">
                  <textarea
                    rows={3}
                    value={journey.data.observacao ?? ""}
                    onChange={event =>
                      onChange(
                        updateProcurementJourney(journey, {
                          data: { observacao: event.target.value },
                        })
                      )
                    }
                  />
                </Field>
              </>
            );
          }
          return (
            <>
              {issues.map(issue => (
                <IssueCard
                  key={issue.id}
                  issue={issue}
                  onAction={handleIssueAction}
                  busy={busy}
                />
              ))}
              <div className="journey-items">
                {progress.map(row => (
                  <label className="journey-item-row" key={row.item.id}>
                    <div>
                      <strong>
                        {row.ataItem?.item_numero ?? `#${row.item.item_ata_id}`} ·{" "}
                        {row.ataItem?.descricao ?? "Item"}
                      </strong>
                      <small>solicitado {qty(row.requested)} · valor {formatMoney(row.value)}</small>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={row.requested}
                      value={qtyFor(String(row.item.id), 0)}
                      onChange={event => setQty(String(row.item.id), event.target.value)}
                      aria-label={`Quantidade a estornar de ${row.ataItem?.descricao ?? row.item.id}`}
                    />
                  </label>
                ))}
              </div>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={
                    !progress.some(row => selectedQty(String(row.item.id), 0) > 0)
                  }
                  onClick={() => go("justificativa")}
                >
                  Continuar
                </button>
                <button
                  type="button"
                  className="journey-secondary"
                  onClick={() => go("pedido", { ids: { pedidoId: null }, data: { itens: [] } })}
                >
                  Trocar pedido
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "justificativa" && pedido) {
          const text = journey.data.justificativa ?? "";
          return (
            <>
              <Field
                label="Justificativa do estorno"
                hint={`${text.trim().length}/10 caracteres mínimos`}
              >
                <textarea
                  rows={4}
                  value={text}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { justificativa: event.target.value },
                      })
                    )
                  }
                  placeholder="Ex.: a unidade reduziu a necessidade antes da entrega."
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={text.trim().length < 10}
                  onClick={() => go("confirmacao")}
                >
                  Revisar solicitação
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          const pending = pendingReversal.length > 0;
          return (
            <Confirmation
              title={pending ? "Confirmar decisão do estorno" : "Confirmar solicitação de estorno"}
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                ...(pending
                  ? [
                      { label: "Estorno", value: `#${pendingReversal[0].id}` },
                      {
                        label: "Decisão",
                        value: journey.data.decisao === "aprovar" ? "Aprovar" : "Recusar",
                      },
                      { label: "Observação", value: journey.data.observacao || "—" },
                    ]
                  : [
                      {
                        label: "Itens",
                        value: `${progress.filter(row => selectedQty(String(row.item.id), 0) > 0).length} item(ns)`,
                      },
                      { label: "Justificativa", value: journey.data.justificativa ?? "—" },
                    ]),
              ]}
              effect={
                pending
                  ? "A decisão do estorno é registrada na auditoria. A aprovação libera o saldo reservado."
                  : "A solicitação fica pendente de decisão de outro usuário autorizado. Nada é baixado antes da aprovação."
              }
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go(pending ? "itens" : "justificativa")}
            />
          );
        }
        return renderReceiptStep();

      case "cancelamento":
        if (journey.step === "pedido") return renderOrderStep();
        if (journey.step === "justificativa" && pedido) {
          const text = journey.data.justificativa ?? "";
          return (
            <>
              {issues.map(issue => (
                <IssueCard
                  key={issue.id}
                  issue={issue}
                  onAction={handleIssueAction}
                  busy={busy}
                />
              ))}
              <Field
                label="Motivo do cancelamento"
                hint={`${text.trim().length}/10 caracteres mínimos`}
              >
                <textarea
                  rows={4}
                  value={text}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { justificativa: event.target.value },
                      })
                    )
                  }
                  placeholder="Ex.: pedido aberto em duplicidade pela unidade."
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={text.trim().length < 10 || blocked}
                  onClick={() => go("confirmacao")}
                >
                  Revisar cancelamento
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao" && pedido) {
          return (
            <Confirmation
              title="Confirmar cancelamento"
              rows={[
                { label: "Pedido", value: orderLabel(pedido) },
                { label: "Situação", value: orderStateLabel(pedido) },
                { label: "Justificativa", value: journey.data.justificativa ?? "—" },
              ]}
              effect="Cancela o pedido e registra a justificativa na auditoria. Não há estorno automático de reservas ou entregas."
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("justificativa")}
            />
          );
        }
        return renderReceiptStep();

      case "pendencia": {
        const mode = journey.data.pendenciaModo ?? "resolver";
        if (journey.step === "selecao") {
          const open = data.ocorrencias.filter(row => !row.resolvida);
          return (
            <>
              <div className="journey-choices">
                <Choice
                  title="Resolver pendência existente"
                  subtitle={`${open.length} ocorrência(s) aberta(s)`}
                  onClick={() =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { pendenciaModo: "resolver" },
                      })
                    )
                  }
                  icon={<ClipboardList size={16} />}
                />
                <Choice
                  title="Abrir nova pendência"
                  subtitle="Registra divergência em um recebimento"
                  onClick={() =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { pendenciaModo: "abrir" },
                      })
                    )
                  }
                  icon={<AlertTriangle size={16} />}
                />
              </div>
              <Field
                label={mode === "abrir" ? "Buscar pedido" : "Buscar pendência ou pedido"}
                hint={mode === "abrir" ? "Somente pedidos em recebimento" : undefined}
              >
                <input
                  value={term}
                  onChange={event => setTerm(event.target.value)}
                  placeholder="Pedido, ata ou descrição"
                  autoFocus
                />
              </Field>
              <div className="journey-choices">
                {mode === "abrir"
                  ? searchOrders(data, term, RECEIPT_STATES, 8).map(row => (
                      <Choice
                        key={row.id}
                        title={orderLabel(row)}
                        subtitle={`${ataLabel(data.atas.find(ataRow => ataRow.id === row.ata_id))} · ${orderStateLabel(row)}`}
                        meta={`${data.entregas.filter(entrega => entrega.pedido_id === row.id).length} entrega(s)`}
                        onClick={() =>
                          go("detalhe", {
                            ids: { pedidoId: row.id },
                            data: { pendenciaModo: "abrir" },
                          })
                        }
                        icon={<PackageCheck size={16} />}
                      />
                    ))
                  : open
                      .filter(row => {
                        const pedidoRow = data.pedidos.find(pedidoItem => pedidoItem.id === row.pedido_id);
                        const needle = term.toLocaleLowerCase("pt-BR");
                        return (
                          !needle ||
                          `${row.descricao} ${row.tipo} ${pedidoRow?.numero_pedido ?? ""}`
                            .toLocaleLowerCase("pt-BR")
                            .includes(needle)
                        );
                      })
                      .slice(0, 8)
                      .map(row => {
                        const pedidoRow = data.pedidos.find(pedidoItem => pedidoItem.id === row.pedido_id);
                        return (
                          <Choice
                            key={row.id}
                            title={row.descricao}
                            subtitle={`${row.tipo} · ${pedidoRow ? orderLabel(pedidoRow) : `Pedido #${row.pedido_id}`}`}
                            meta={`${row.severidade}${row.bloqueante ? " · bloqueante" : ""} · ${formatDateBR(row.created_at)}`}
                            tone={row.bloqueante ? "warning" : undefined}
                            onClick={() =>
                              go("detalhe", {
                                ids: {
                                  ocorrenciaId: row.id,
                                  pedidoId: row.pedido_id,
                                },
                                data: { pendenciaModo: "resolver" },
                              })
                            }
                            icon={<AlertTriangle size={16} />}
                          />
                        );
                      })}
                {mode === "resolver" && !open.length && (
                  <p className="journey-hint">
                    Nenhuma pendência aberta no snapshot atual.
                  </p>
                )}
              </div>
            </>
          );
        }
        if (journey.step === "detalhe") {
          const pendencia = journey.data.pendencia;
          if (mode === "abrir") {
            const value = pendencia ?? {
              tipo: "DIVERGENCIA",
              descricao: "",
              severidade: "ALTA",
            };
            return (
              <>
                <Field label="Tipo">
                  <select
                    value={value.tipo}
                    onChange={event =>
                      onChange(
                        updateProcurementJourney(journey, {
                          data: { pendencia: { ...value, tipo: event.target.value } },
                        })
                      )
                    }
                  >
                    <option value="DIVERGENCIA">Divergência</option>
                    <option value="AVARIA">Avaria</option>
                    <option value="ATRASO">Atraso</option>
                    <option value="RECUSA">Recusa</option>
                    <option value="DEVOLUCAO">Devolução</option>
                    <option value="OUTRA">Outra</option>
                  </select>
                </Field>
                <Field label="Severidade">
                  <select
                    value={value.severidade}
                    onChange={event =>
                      onChange(
                        updateProcurementJourney(journey, {
                          data: { pendencia: { ...value, severidade: event.target.value } },
                        })
                      )
                    }
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="ALTA">Alta</option>
                    <option value="CRITICA">Crítica</option>
                  </select>
                </Field>
                <Field
                  label="Descrição da divergência"
                  hint={`${value.descricao.trim().length}/5 caracteres mínimos`}
                >
                  <textarea
                    rows={4}
                    value={value.descricao}
                    onChange={event =>
                      onChange(
                        updateProcurementJourney(journey, {
                          data: { pendencia: { ...value, descricao: event.target.value } },
                        })
                      )
                    }
                  />
                </Field>
                <div className="journey-actions">
                  <button
                    type="button"
                    className="journey-primary"
                    disabled={value.descricao.trim().length < 5}
                    onClick={() => go("confirmacao")}
                  >
                    Revisar pendência
                  </button>
                </div>
              </>
            );
          }
          const text = journey.data.justificativa ?? "";
          return (
            <>
              <Field
                label="Resolução aplicada"
                hint={`${text.trim().length}/5 caracteres mínimos`}
              >
                <textarea
                  rows={4}
                  value={text}
                  onChange={event =>
                    onChange(
                      updateProcurementJourney(journey, {
                        data: { justificativa: event.target.value },
                      })
                    )
                  }
                  placeholder="Ex.: nota fiscal conferida e item substituído pelo fornecedor."
                />
              </Field>
              <div className="journey-actions">
                <button
                  type="button"
                  className="journey-primary"
                  disabled={text.trim().length < 5}
                  onClick={() => go("confirmacao")}
                >
                  Revisar resolução
                </button>
              </div>
            </>
          );
        }
        if (journey.step === "confirmacao") {
          const abre = mode === "abrir";
          return (
            <Confirmation
              title={abre ? "Confirmar abertura de pendência" : "Confirmar resolução da pendência"}
              rows={
                abre
                  ? [
                      { label: "Pedido", value: pedido ? orderLabel(pedido) : `#${journey.ids.pedidoId}` },
                      { label: "Tipo", value: journey.data.pendencia?.tipo ?? "DIVERGENCIA" },
                      { label: "Severidade", value: journey.data.pendencia?.severidade ?? "ALTA" },
                      { label: "Descrição", value: journey.data.pendencia?.descricao ?? "—" },
                    ]
                  : [
                      { label: "Pendência", value: `#${journey.ids.ocorrenciaId}` },
                      { label: "Pedido", value: pedido ? orderLabel(pedido) : `#${journey.ids.pedidoId}` },
                      { label: "Resolução", value: journey.data.justificativa ?? "—" },
                    ]
              }
              effect={
                abre
                  ? "Abre uma pendência bloqueante no pedido e encaminha para análise de divergência."
                  : "Resolve a pendência e o banco recalcula o estado do pedido na mesma operação."
              }
              busy={busy}
              onConfirm={() => void confirm()}
              onBack={() => go("detalhe")}
            />
          );
        }
        return renderReceiptStep();
      }

      default:
        return null;
    }
  }

  // -- histórico da conversa -------------------------------------------------

  const history = steps
    .slice(0, currentIndex < 0 ? steps.length : currentIndex)
    .map(step => answerFor(journey, step.id, data))
    .filter((value): value is string => Boolean(value));

  if (detailLoading) {
    return <div className="proc-boot"><RefreshCw className="proc-spin" /><strong>Carregando detalhe do pedido</strong><span>Consultando itens, entregas, reservas e pendências autorizadas...</span></div>;
  }

  if (serverDetailError && journey.type === "entrega" && journey.ids.pedidoId && !serverOrderDetail) {
    return <div className="proc-boot proc-boot--error"><strong>Não foi possível carregar o pedido</strong><span>{serverDetailError}</span><button className="proc-primary" type="button" onClick={() => void onRefresh()}>Atualizar Mesa</button></div>;
  }

  const title = JOURNEY_LABEL[journey.type];

  return (
    <section className="journey-console" aria-label={`Jornada: ${title}`}>
      <header className="journey-console-head">
        <button type="button" className="journey-console-back" onClick={onClose}>
          <ArrowLeft size={15} /> Mesa de trabalho
        </button>
        <div className="journey-console-title">
          <span>{title}</span>
          <small>
            {journey.journeyId} · {journey.status === "completed" ? "concluída" : journey.status === "awaiting_confirmation" ? "aguardando confirmação" : "em andamento"}
          </small>
        </div>
        <ol className="journey-console-steps" aria-label="Etapas da jornada">
          {steps.map((step, index) => (
            <li
              key={step.id}
              className={
                done || index < currentIndex
                  ? "is-done"
                  : index === currentIndex
                    ? "is-current"
                    : ""
              }
            >
              <span>{index + 1}</span>
              <small>{step.label}</small>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="journey-console-restart"
          onClick={onRestart}
          title="Recomeçar esta jornada"
        >
          <RotateCcw size={14} /> Recomeçar
        </button>
      </header>
      <div className="journey-console-body">
        <div className="journey-chat" role="log" aria-live="polite" ref={logRef}>
          <div className="journey-chat-flow">
            <AgentBubble>{greetingFor(journey.type, operatorName ?? "")}</AgentBubble>
            {history.map((line, index) => (
              <UserBubble key={`${line}-${index}`}>{line}</UserBubble>
            ))}
            <AgentBubble prompt>
              <p className="journey-msg-lead">{promptFor(journey)}</p>
            </AgentBubble>
            <div className="journey-step-card">{renderStep()}</div>
            {error && (
              <div className="journey-error">
                <div className="journey-issue-head">
                  <span className="journey-issue-icon" aria-hidden="true">
                    <CircleAlert size={16} />
                  </span>
                  <strong>{error.title}</strong>
                </div>
                <p>{error.detail}</p>
                <div className="journey-issue-solution">
                  <span>Como resolver</span>
                  <p>{error.solution}</p>
                </div>
                {error.permission && (
                  <button
                    type="button"
                    className="journey-secondary"
                    onClick={() => onOpenScreen?.("faq")}
                  >
                    Abrir FAQ e manual
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <aside className="journey-console-aside" aria-label="Ficha da jornada">
          <h3>Ficha da jornada</h3>
          <dl>
            <div>
              <dt>Operador</dt>
              <dd>{operatorName || "Sessão atual"}</dd>
            </div>
            <div>
              <dt>Tipo</dt>
              <dd>{title}</dd>
            </div>
            {ata && (
              <div>
                <dt>Ata</dt>
                <dd>{ataLabel(ata)}</dd>
              </div>
            )}
            {item && (
              <div>
                <dt>Item</dt>
                <dd>{itemLabel(item)}</dd>
              </div>
            )}
            {balance && (
              <div>
                <dt>Saldo</dt>
                <dd>
                  {qty(balance.available)} de {qty(balance.contracted)}
                </dd>
              </div>
            )}
            {pedido && (
              <div>
                <dt>Pedido</dt>
                <dd>
                  {orderLabel(pedido)} · {orderStateLabel(pedido)}
                </dd>
              </div>
            )}
            {journey.data.novoSaldo !== undefined &&
              journey.data.novoSaldo !== null && (
                <div>
                  <dt>Novo saldo</dt>
                  <dd>{qty(journey.data.novoSaldo)}</dd>
                </div>
              )}
            {journey.data.justificativa && (
              <div>
                <dt>Justificativa</dt>
                <dd>{journey.data.justificativa}</dd>
              </div>
            )}
          </dl>
          <div className="journey-console-note">
            <ShieldCheck size={15} />
            <span>
              Nada é gravado sem confirmação. Toda operação passa por RPC com
              permissão municipal, auditoria e idempotência.
            </span>
          </div>
          <ol className="journey-trail">
            {journey.events.slice(-6).map((event, index) => (
              <li key={`${event.at}-${index}`}>
                <span>{event.name.replaceAll("_", " ")}</span>
                <small>
                  {new Date(event.at).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </small>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Confirmação
// ---------------------------------------------------------------------------

function Confirmation({
  title,
  rows,
  effect,
  busy,
  onConfirm,
  onBack,
  children,
}: {
  title: string;
  rows: Array<{ label: string; value: ReactNode }>;
  effect: string;
  busy: boolean;
  onConfirm: () => void;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <SummaryCard title={title} rows={rows} note={effect}>
        {children}
      </SummaryCard>
      <div className="journey-actions">
        <button
          type="button"
          className="journey-primary"
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? "Gravando..." : "Confirmar"}
        </button>
        <button
          type="button"
          className="journey-secondary"
          onClick={onBack}
          disabled={busy}
        >
          Voltar e revisar
        </button>
      </div>
    </>
  );
}
