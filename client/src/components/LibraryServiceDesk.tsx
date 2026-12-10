import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  RotateCcw,
  Search,
  ShieldAlert,
  Plus,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import {
  LibraryServiceError,
  supabaseLibraryService,
} from "@/lib/libraryService";
import type { LibraryService, PessoaResult } from "@/lib/libraryService";
import {
  activeReservationFor,
  addDaysISO,
  analyzeReader,
  clampLoanDays,
  createLibraryJourney,
  copyLabel,
  defaultLoanDays,
  describeReader,
  formatDateBR,
  friendlyError,
  isOverdue,
  daysLate,
  loanReceiptFromRpc,
  loanLimit,
  maxLoanDays,
  maxRenewals,
  loadLibraryJourney,
  parseDateOnly,
  readerFromDetail,
  saveLibraryJourney,
  updateLibraryJourney,
  searchBooks,
  statusLabel,
} from "@/lib/libraryJourney";
import type {
  BlockRow,
  BookRow,
  CopyRow,
  FriendlyError,
  LibraryConfig,
  LoanReceipt,
  ReaderCheck,
  ReaderIssue,
  ReaderSnapshot,
  ReservationRow,
  LibraryJourneyContext,
} from "@/lib/libraryJourney";

type Row = Record<string, any>;
export type JourneyType =
  | "emprestimo"
  | "devolucao"
  | "renovacao"
  | "reserva"
  | "retirada_reserva"
  | "leitor";

export type JourneyRequest = {
  id: number;
  type: JourneyType;
  readerId?: number | null;
  loanId?: number | null;
  reservationId?: number | null;
  context?: LibraryJourneyContext | null;
} | null;

export type ServiceDeskProps = {
  userName: string;
  config: LibraryConfig;
  books: BookRow[];
  copies: CopyRow[];
  reservations: ReservationRow[];
  loans: Row[];
  loanItems: Row[];
  readerName: (id: any) => string;
  bookTitle: (id: any) => string;
  authorNames?: Record<number, string[]>;
  canManage: boolean;
  request: JourneyRequest;
  onRequestHandled: () => void;
  onReload: () => Promise<void>;
  onNotice: (notice: { kind: "ok" | "error"; text: string }) => void;
  onGoTo: (tab: string) => void;
  journeyContext?: LibraryJourneyContext | null;
  onJourneyContextChange?: (context: LibraryJourneyContext) => void;
  service?: LibraryService;
};

type Message = { id: number; role: "agent" | "user"; text: string };

const OPEN_STATUS = ["ABERTO", "PARCIAL", "ATRASADO"];
const ACTIVE_RESERVATION = ["ATIVA", "AGUARDANDO_RETIRADA", "PENDENTE"];
const JOURNEY_LABEL: Record<JourneyType, string> = {
  emprestimo: "Empréstimo",
  devolucao: "Devolução",
  renovacao: "Renovação",
  reserva: "Reserva",
  retirada_reserva: "Retirada de reserva",
  leitor: "Atendimento do leitor",
};

function firstName(name: string) {
  const clean = String(name || "").trim();
  return clean ? clean.split(" ")[0] : "colega";
}

function pendingItemsOf(loan: Row, loanItems: Row[]) {
  return loanItems.filter(
    item =>
      Number(item.emprestimo_id) === Number(loan.id) && !item.data_devolucao
  );
}

function openLoansOf(loans: Row[], readerId: number) {
  return loans.filter(
    loan =>
      Number(loan.leitor_id) === readerId &&
      OPEN_STATUS.includes(String(loan.status))
  );
}

function errorText(error: unknown) {
  if (error instanceof LibraryServiceError) return error.message;
  return error instanceof Error ? error.message : String(error ?? "");
}

// ---------------------------------------------------------------------------
// Átomos visuais da conversa
// ---------------------------------------------------------------------------

function AgentMessage({
  children,
  prompt = false,
}: {
  children: ReactNode;
  prompt?: boolean;
}) {
  return (
    <div
      className={`library-msg library-msg--agent${prompt ? " is-prompt" : ""}`}
    >
      <span className="library-msg-avatar" aria-hidden="true">
        <Sparkles size={15} />
      </span>
      <div className="library-msg-bubble">{children}</div>
    </div>
  );
}

function UserMessage({ children }: { children: ReactNode }) {
  return (
    <div className="library-msg library-msg--user">
      <div className="library-msg-bubble">{children}</div>
      <span className="library-msg-avatar" aria-hidden="true">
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
  icon,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  onClick: () => void;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      className="library-choice"
      onClick={onClick}
      disabled={disabled}
    >
      {icon && (
        <span className="library-choice-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="library-choice-body">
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
  busy,
  onAction,
}: {
  issue: ReaderIssue;
  busy?: boolean;
  onAction?: (action: ReaderIssue["action"]) => void;
}) {
  return (
    <div className={`library-issue library-issue--${issue.tone}`}>
      <div className="library-issue-head">
        <span className="library-issue-icon" aria-hidden="true">
          <ShieldAlert size={17} />
        </span>
        <strong>{issue.title}</strong>
      </div>
      <p>{issue.detail}</p>
      <div className="library-issue-solution">
        <span>Como resolver</span>
        <p>{issue.solution}</p>
      </div>
      {issue.action && onAction && (
        <button
          type="button"
          className="library-primary"
          disabled={busy}
          onClick={() => onAction(issue.action)}
        >
          {issue.action.label} <ArrowRight size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ErrorCard({
  error,
  busy,
  onAction,
  onDismiss,
}: {
  error: FriendlyError;
  busy?: boolean;
  onAction?: (action: FriendlyError["action"]) => void;
  onDismiss: () => void;
}) {
  return (
    <div className="library-issue library-issue--danger" role="alert">
      <div className="library-issue-head">
        <span className="library-issue-icon" aria-hidden="true">
          <CircleAlert size={17} />
        </span>
        <strong>{error.title}</strong>
      </div>
      <p>{error.detail}</p>
      <div className="library-issue-solution">
        <span>O que fazer agora</span>
        <p>{error.solution}</p>
      </div>
      <div className="library-issue-actions">
        {error.action && onAction && (
          <button
            type="button"
            className="library-primary"
            disabled={busy}
            onClick={() => onAction(error.action)}
          >
            {error.action === "devolver"
              ? "Registrar devolução agora"
              : error.action === "reativar"
                ? "Reativar inscrição"
                : "Resolver bloqueio"}
          </button>
        )}
        <button type="button" onClick={onDismiss}>
          Entendi, voltar
        </button>
      </div>
    </div>
  );
}

function Badge({
  tone,
  children,
}: {
  tone: "green" | "orange" | "red" | "blue" | "gray";
  children: ReactNode;
}) {
  return (
    <span className={`library-pill library-pill--${tone}`}>{children}</span>
  );
}

function JourneyFrame({
  title,
  steps,
  activeStep,
  onExit,
  onRestart,
  aside,
  children,
}: {
  title: string;
  steps: string[];
  activeStep: number;
  onExit: () => void;
  onRestart: () => void;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className="library-console"
      aria-label={`Jornada de ${title.toLowerCase()}`}
    >
      <header className="library-console-head">
        <button type="button" className="library-console-back" onClick={onExit}>
          <ArrowLeft size={15} aria-hidden="true" /> Balcão
        </button>
        <div className="library-console-title">
          <span>Atendimento assistido</span>
          <strong>{title}</strong>
        </div>
        <ol
          className="library-console-steps"
          aria-label="Etapas do atendimento"
        >
          {steps.map((step, index) => (
            <li
              key={step}
              className={index + 1 <= activeStep ? "is-done" : ""}
              aria-current={index + 1 === activeStep ? "step" : undefined}
            >
              <i>{index + 1}</i>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="library-console-restart"
          onClick={onRestart}
          title="Recomeçar atendimento"
        >
          <RotateCcw size={15} aria-hidden="true" /> Recomeçar
        </button>
      </header>
      <div className={`library-console-body${aside ? " has-aside" : ""}`}>
        <div className="library-chat" role="log" aria-live="polite">
          {children}
        </div>
        {aside && <aside className="library-console-aside">{aside}</aside>}
      </div>
    </section>
  );
}

function ChatScroll({ children }: { children: ReactNode }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [children]);
  return (
    <>
      <div className="library-chat-flow">{children}</div>
      <div ref={end} />
    </>
  );
}

function ReaderSearch({
  service,
  onPick,
  disabled,
}: {
  service: LibraryService;
  onPick: (pessoa: PessoaResult) => void;
  disabled?: boolean;
}) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<PessoaResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const query = term.trim();
    if (query.length < 3) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      service
        .searchPessoas(query, 0, 8)
        .then(rows => {
          if (active) {
            setResults(rows);
            setError(null);
          }
        })
        .catch(err => {
          if (active) {
            setResults([]);
            setError(friendlyError(err).title);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 320);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [term, service]);

  return (
    <div className="library-reader-search">
      <label className="library-search-field">
        <Search size={16} aria-hidden="true" />
        <input
          value={term}
          disabled={disabled}
          onChange={event => {
            setTerm(event.target.value);
            setTouched(true);
          }}
          placeholder="Nome, CPF ou carteirinha"
          autoComplete="off"
          aria-label="Buscar leitor por nome, CPF ou carteirinha"
        />
        {term && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => setTerm("")}
          >
            <X size={14} />
          </button>
        )}
      </label>
      <p className="library-hint">
        Digite ao menos 3 letras. A busca consulta o cadastro compartilhado de
        Pessoas.
      </p>
      {loading && <p className="library-hint">Procurando no cadastro…</p>}
      {error && <p className="library-hint library-hint--error">{error}</p>}
      {!loading &&
        touched &&
        term.trim().length >= 3 &&
        !error &&
        results.length === 0 && (
          <div className="library-issue library-issue--warning">
            <div className="library-issue-head">
              <span className="library-issue-icon">
                <CircleAlert size={16} />
              </span>
              <strong>Não encontrei ninguém com esse termo</strong>
            </div>
            <p>
              Confira a grafia ou tente o CPF completo. Se a pessoa é nova na
              cidade, ela precisa existir no cadastro de Pessoas antes de virar
              leitora.
            </p>
            <div className="library-issue-solution">
              <span>Como resolver</span>
              <p>
                Abra o cadastro de leitores, inclua a pessoa no cadastro
                compartilhado e volte ao balcão — eu retomo o empréstimo de onde
                paramos.
              </p>
            </div>
          </div>
        )}
      {results.length > 0 && (
        <ul className="library-choice-list">
          {results.map(pessoa => (
            <li key={pessoa.pessoa_id}>
              <Choice
                title={pessoa.nome_exibicao}
                subtitle={`${pessoa.cpf_mascarado || "CPF não informado"}${pessoa.leitor_id ? ` · carteirinha ${pessoa.codigo_carteirinha || `#${pessoa.leitor_id}`}` : " · ainda não é leitor"}`}
                meta={
                  [
                    pessoa.leitor_status
                      ? `Inscrição ${statusLabel(pessoa.leitor_status)}`
                      : null,
                    Number(pessoa.atrasados || 0) > 0
                      ? `${pessoa.atrasados} em atraso`
                      : null,
                    pessoa.bloqueio_ativo ? "bloqueio ativo" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
                onClick={() => onPick(pessoa)}
                disabled={disabled}
                icon={<UserRound size={16} />}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Jornada de empréstimo
// ---------------------------------------------------------------------------

type ReaderJourneyPhase =
  | "search"
  | "loading"
  | "issues"
  | "create_confirm"
  | "reactivate_confirm"
  | "resolve_confirm"
  | "done";

function ReaderJourney({
  props,
  initialReaderId,
}: {
  props: ServiceDeskProps;
  initialReaderId?: number | null;
}) {
  const service = props.service ?? supabaseLibraryService;
  const [phase, setPhase] = useState<ReaderJourneyPhase>(
    initialReaderId ? "loading" : "search"
  );
  const [reader, setReader] = useState<ReaderSnapshot | null>(null);
  const [check, setCheck] = useState<ReaderCheck | null>(null);
  const [pessoa, setPessoa] = useState<PessoaResult | null>(null);
  const [block, setBlock] = useState<BlockRow | null>(null);
  const [blockReason, setBlockReason] = useState(
    "Pendência regularizada no atendimento"
  );
  const [error, setError] = useState<FriendlyError | null>(null);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: "agent",
      text: initialReaderId
        ? "Vou conferir a situação do leitor que você selecionou."
        : "Vamos atender um leitor. Quem você quer consultar?",
    },
  ]);
  const nextId = useRef(2);

  const push = (role: Message["role"], text: string) =>
    setMessages(current => [...current, { id: nextId.current++, role, text }]);

  const inspect = async (readerId: number, announce = true) => {
    setBusy(true);
    setError(null);
    try {
      const detail = await service.detalharLeitor(readerId);
      if (!detail) throw new LibraryServiceError("Leitor não encontrado.");
      const snapshot = readerFromDetail(detail, props.config);
      const result = analyzeReader(snapshot, props.config);
      setReader(snapshot);
      setCheck(result);
      setPessoa(null);
      setPhase(result.ok ? "done" : "issues");
      if (announce) {
        push(
          "agent",
          result.ok
            ? `Encontrei ${snapshot.nome}. A inscrição está ${statusLabel(snapshot.status)} e não há pendências de circulação.`
            : `Encontrei ${snapshot.nome}, mas há ${result.issues.length > 1 ? "pendências que precisam de atenção" : "uma pendência que precisa de atenção"}. Vou mostrar o caminho para resolver.`
        );
      }
    } catch (err) {
      setError(friendlyError(err));
      setPhase("issues");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialReaderId) void inspect(initialReaderId);
    // A consulta inicial só deve ocorrer quando a jornada abre contextualizada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReaderId]);

  useEffect(() => {
    if (phase !== "resolve_confirm" || !reader) return;
    let active = true;
    service
      .bloqueioAtivo(reader.id)
      .then(row => active && setBlock(row))
      .catch(() => active && setBlock(null));
    return () => {
      active = false;
    };
  }, [phase, reader, service]);

  const pickPessoa = (row: PessoaResult) => {
    push("user", row.nome_exibicao);
    if (!row.leitor_id) {
      setPessoa(row);
      setPhase("create_confirm");
      push(
        "agent",
        `${row.nome_exibicao} ainda não possui inscrição na Biblioteca. Confira os dados e confirme para criar a carteirinha.`
      );
      return;
    }
    void inspect(Number(row.leitor_id));
  };

  const createReader = async () => {
    if (!pessoa) return;
    setBusy(true);
    setError(null);
    try {
      const created = await service.criarLeitor(pessoa.pessoa_id);
      await props.onReload();
      push(
        "agent",
        `Inscrição criada${created.codigo_carteirinha ? ` com a carteirinha ${created.codigo_carteirinha}` : ""}. Agora vou conferir a situação do leitor.`
      );
      await inspect(Number(created.id), false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const reactivate = async () => {
    if (!reader) return;
    setBusy(true);
    setError(null);
    try {
      await service.alterarStatusLeitor(reader.id, "ATIVO");
      await props.onReload();
      push(
        "agent",
        "Inscrição reativada e registrada na auditoria. Vou conferir novamente."
      );
      await inspect(reader.id, false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const resolveBlock = async () => {
    if (!reader || !block) return;
    setBusy(true);
    setError(null);
    try {
      await service.resolverBloqueio(
        block.id,
        blockReason.trim() || "Pendência regularizada no atendimento"
      );
      await props.onReload();
      push(
        "agent",
        "Bloqueio resolvido e registrado na auditoria. Vou conferir novamente."
      );
      await inspect(reader.id, false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const action = (item: ReaderIssue["action"]) => {
    if (!item) return;
    if (item.id === "reativar") setPhase("reactivate_confirm");
    if (item.id === "resolver_bloqueio") setPhase("resolve_confirm");
    if (item.id === "abrir_cadastro") props.onGoTo("leitores");
  };

  let panel: ReactNode;
  if (phase === "search" || phase === "loading") {
    panel = (
      <AgentMessage prompt>
        {phase === "loading" ? (
          <p>Conferindo a situação do leitor…</p>
        ) : (
          <>
            <p>Quem é o leitor?</p>
            <ReaderSearch
              service={service}
              onPick={pickPessoa}
              disabled={busy}
            />
          </>
        )}
      </AgentMessage>
    );
  } else if (phase === "create_confirm" && pessoa) {
    panel = (
      <AgentMessage prompt>
        <p>Confira os dados antes de criar a inscrição.</p>
        <div className="library-summary">
          <span>
            <strong>Pessoa</strong>
            <span className="library-summary-value">
              {pessoa.nome_exibicao}
              <small>{pessoa.cpf_mascarado || pessoa.pessoa_id}</small>
            </span>
          </span>
          <span>
            <strong>Operação</strong>
            <span className="library-summary-value">
              Criar inscrição<small>Carteirinha gerada pela Biblioteca</small>
            </span>
          </span>
        </div>
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            disabled={busy}
            onClick={() => void createReader()}
          >
            <Check size={15} /> Confirmar criação
          </button>
          <button type="button" onClick={() => setPhase("search")}>
            Escolher outra pessoa
          </button>
        </div>
      </AgentMessage>
    );
  } else if (phase === "reactivate_confirm" && reader) {
    panel = (
      <AgentMessage prompt>
        <p>
          A inscrição de <strong>{reader.nome}</strong> está{" "}
          {statusLabel(reader.status)}. Posso reativá-la?
        </p>
        <p className="library-hint">
          A alteração será registrada na auditoria e a inscrição voltará a poder
          realizar operações.
        </p>
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            disabled={busy}
            onClick={() => void reactivate()}
          >
            <Check size={15} /> Confirmar reativação
          </button>
          <button type="button" onClick={() => setPhase("issues")}>
            Voltar
          </button>
        </div>
      </AgentMessage>
    );
  } else if (phase === "resolve_confirm" && reader) {
    panel = (
      <AgentMessage prompt>
        <p>
          Vamos resolver o bloqueio de <strong>{reader.nome}</strong>.
        </p>
        <div className="library-block-card">
          <span>
            <strong>Motivo</strong>
            <small>
              {block?.motivo || reader.motivoBloqueio || "Não informado"}
            </small>
          </span>
          <span>
            <strong>Vigência</strong>
            <small>
              {block?.fim
                ? `Até ${formatDateBR(String(block.fim))}`
                : "Sem data de término"}
            </small>
          </span>
        </div>
        <label className="library-field">
          Motivo da resolução
          <input
            value={blockReason}
            onChange={event => setBlockReason(event.target.value)}
            maxLength={200}
          />
        </label>
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            disabled={busy || !block}
            onClick={() => void resolveBlock()}
          >
            <Check size={15} /> Confirmar resolução
          </button>
          <button type="button" onClick={() => setPhase("issues")}>
            Voltar
          </button>
        </div>
        {!block && (
          <p className="library-hint">Consultando o bloqueio ativo…</p>
        )}
      </AgentMessage>
    );
  } else if (phase === "issues" && reader && check) {
    panel = (
      <AgentMessage prompt>
        <p className="library-msg-lead">
          Esta é a situação encontrada para <strong>{reader.nome}</strong>:
        </p>
        {check.issues.map(issue => (
          <IssueCard
            key={issue.id}
            issue={issue}
            busy={busy}
            onAction={action}
          />
        ))}
        <div className="library-msg-actions">
          <button
            type="button"
            onClick={() => {
              setReader(null);
              setCheck(null);
              setPhase("search");
            }}
          >
            Trocar leitor
          </button>
          <button type="button" onClick={() => props.onGoTo("leitores")}>
            Abrir cadastro técnico
          </button>
        </div>
      </AgentMessage>
    );
  } else {
    panel = (
      <AgentMessage prompt>
        <div className="library-receipt">
          <span className="library-receipt-icon">
            <Check size={20} />
          </span>
          <div>
            <span>ATENDIMENTO CONFERIDO</span>
            <strong>{reader?.nome || "Leitor"}</strong>
            <small>
              {reader?.carteirinha || "Inscrição sem carteirinha informada"}
            </small>
          </div>
        </div>
        <p className="library-hint">
          A ficha foi conferida. Você pode iniciar um empréstimo, uma devolução
          ou uma reserva já com este leitor.
        </p>
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            onClick={() => props.onGoTo("balcao")}
          >
            Voltar ao balcão
          </button>
          <button
            type="button"
            onClick={() => {
              setReader(null);
              setCheck(null);
              setPhase("search");
            }}
          >
            Atender outro leitor
          </button>
        </div>
      </AgentMessage>
    );
  }

  return (
    <JourneyFrame
      title="Atendimento do leitor"
      steps={["Leitor", "Conferência", "Solução"]}
      activeStep={
        phase === "search" || phase === "loading" ? 1 : phase === "done" ? 3 : 2
      }
      onExit={() => props.onGoTo("balcao")}
      onRestart={() => {
        setReader(null);
        setCheck(null);
        setPessoa(null);
        setError(null);
        setPhase("search");
      }}
    >
      <ChatScroll>
        {messages.map(message =>
          message.role === "agent" ? (
            <AgentMessage key={message.id}>{message.text}</AgentMessage>
          ) : (
            <UserMessage key={message.id}>{message.text}</UserMessage>
          )
        )}
        {panel}
      </ChatScroll>
    </JourneyFrame>
  );
}

type LoanPhase =
  | "reader"
  | "loading"
  | "issues"
  | "no_reader"
  | "create_reader_confirm"
  | "reactivate"
  | "resolve"
  | "return"
  | "book"
  | "reserve_confirm"
  | "more"
  | "due"
  | "confirm"
  | "done";

function LoanJourney({
  props,
  initialReaderId,
}: {
  props: ServiceDeskProps;
  initialReaderId?: number | null;
}) {
  const service = props.service ?? supabaseLibraryService;
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: "agent",
      text: initialReaderId
        ? "Vamos registrar o empréstimo. Já recebi o leitor da ficha de atendimento e estou conferindo a situação dele."
        : "Vamos registrar um empréstimo. Quem é o leitor? Você pode digitar o nome, o CPF ou a carteirinha.",
    },
  ]);
  const [phase, setPhase] = useState<LoanPhase>(
    initialReaderId ? "loading" : "reader"
  );
  const [reader, setReader] = useState<ReaderSnapshot | null>(null);
  const [check, setCheck] = useState<ReaderCheck | null>(null);
  const [pessoa, setPessoa] = useState<PessoaResult | null>(null);
  const [cart, setCart] = useState<number[]>([]);
  const [days, setDays] = useState(() => defaultLoanDays(props.config));
  const [receipt, setReceipt] = useState<LoanReceipt | null>(null);
  const [block, setBlock] = useState<BlockRow | null>(null);
  const [blockReason, setBlockReason] = useState(
    "Pendência regularizada no balcão"
  );
  const [pendingReserve, setPendingReserve] = useState<
    (typeof bookMatches)[number] | null
  >(null);
  const [journeyContext, setJourneyContext] = useState<LibraryJourneyContext>(
    () =>
      props.journeyContext ??
      createLibraryJourney(
        "emprestimo",
        initialReaderId ? "atendimento_360" : "balcao"
      )
  );
  const [bookTerm, setBookTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [returnLoan, setReturnLoan] = useState<Row | null>(null);
  const [returnItems, setReturnItems] = useState<number[]>([]);
  const nextId = useRef(2);
  const maxDays = maxLoanDays(props.config);
  const limit = reader ? reader.limite : loanLimit(props.config);
  const disponivel = check?.disponivel ?? limit;

  useEffect(() => {
    saveLibraryJourney(journeyContext);
    props.onJourneyContextChange?.(journeyContext);
  }, [journeyContext, props.onJourneyContextChange]);

  const push = (role: Message["role"], text: string) =>
    setMessages(current => [...current, { id: nextId.current++, role, text }]);

  const bookMatches = useMemo(
    () =>
      searchBooks(props.books, props.copies, bookTerm, {
        reservations: props.reservations,
        readerId: reader?.id,
        authorNames: props.authorNames,
        limit: 5,
      }),
    [
      props.books,
      props.copies,
      props.reservations,
      props.authorNames,
      bookTerm,
      reader?.id,
    ]
  );
  const cartDetails = cart
    .map(id => props.copies.find(copy => Number(copy.id) === Number(id)))
    .filter(Boolean) as CopyRow[];

  const describeBookPrompt = (snapshot: ReaderSnapshot) =>
    `Agora me diga o livro. Pode ser o título, o autor, o ISBN ou o número do tombo. ${snapshot.nome.split(" ")[0]} pode levar até ${Math.max(0, snapshot.limite - snapshot.ativos)} exemplar${snapshot.limite - snapshot.ativos === 1 ? "" : "es"} agora.`;

  const inspectReader = async (
    leitorId: number,
    options: { announce?: boolean; snapshot?: ReaderSnapshot | null } = {}
  ) => {
    setBusy(true);
    setError(null);
    try {
      const detail = await service.detalharLeitor(leitorId);
      if (!detail)
        throw new LibraryServiceError(
          "Não encontrei a inscrição deste leitor na Biblioteca."
        );
      const snapshot = readerFromDetail(detail, props.config);
      setReader(snapshot);
      setJourneyContext(current =>
        updateLibraryJourney(
          current,
          {
            step: "leitor_confirmado",
            status: "consultando",
            ids: { ...current.ids, leitorId: snapshot.id },
            data: { ...current.data, leitorNome: snapshot.nome },
          },
          "etapa_concluida"
        )
      );
      setPessoa(null);
      const result = analyzeReader(snapshot, props.config);
      setCheck(result);
      if (result.ok) {
        setPhase("book");
        if (options.announce !== false) {
          push(
            "agent",
            `Encontrei ${snapshot.nome}${snapshot.carteirinha ? ` (carteirinha ${snapshot.carteirinha})` : ""}. Conferi a situação: ${describeReader(snapshot)}. Tudo certo para emprestar. ${describeBookPrompt(snapshot)}`
          );
        }
      } else {
        setPhase("issues");
        if (options.announce !== false) {
          push(
            "agent",
            `Encontrei ${snapshot.nome}${snapshot.carteirinha ? ` (carteirinha ${snapshot.carteirinha})` : ""}, mas achei ${result.issues.length > 1 ? "algumas restrições" : "uma restrição"} antes de emprestar. Veja o que é e como resolver:`
          );
        }
      }
      return { snapshot, result };
    } catch (err) {
      setError(friendlyError(err));
      setPhase("issues");
      return null;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialReaderId)
      void inspectReader(initialReaderId, { announce: true });
    // Executa apenas na abertura da jornada com leitor pré-selecionado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReaderId]);

  useEffect(() => {
    if (phase !== "resolve" || !reader) return;
    let active = true;
    service
      .bloqueioAtivo(reader.id)
      .then(row => {
        if (active) setBlock(row);
      })
      .catch(() => {
        if (active) setBlock(null);
      });
    return () => {
      active = false;
    };
  }, [phase, reader, service]);

  const pickPessoa = (row: PessoaResult) => {
    push("user", row.nome_exibicao);
    if (!row.leitor_id) {
      setPessoa(row);
      setPhase("no_reader");
      push(
        "agent",
        `Encontrei ${row.nome_exibicao}, mas ela ainda não tem inscrição na Biblioteca. Posso criar a carteirinha agora com os dados do cadastro compartilhado.`
      );
      return;
    }
    void inspectReader(Number(row.leitor_id));
  };

  const createReader = async () => {
    if (!pessoa) return;
    setBusy(true);
    setError(null);
    try {
      const created = await service.criarLeitor(pessoa.pessoa_id);
      await props.onReload();
      push(
        "agent",
        `Inscrição criada${created.codigo_carteirinha ? ` com a carteirinha ${created.codigo_carteirinha}` : ""}. Vou conferir a situação e já seguimos.`
      );
      const checked = await inspectReader(Number(created.id), {
        announce: false,
      });
      if (checked) {
        push(
          "agent",
          checked.result.ok
            ? `Inscrição ativa. ${describeReader(checked.snapshot)}. ${describeBookPrompt(checked.snapshot)}`
            : "A inscrição foi criada, mas ainda há uma pendência antes de emprestar. Veja abaixo o que resolver."
        );
      }
      await props.onReload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const requestReaderCreation = () => {
    setJourneyContext(current =>
      updateLibraryJourney(
        current,
        {
          step: "confirmar_inscricao",
          status: "aguardando_confirmacao",
          data: { pessoaId: pessoa?.pessoa_id, nome: pessoa?.nome_exibicao },
        },
        "confirmacao_exibida"
      )
    );
    setPhase("create_reader_confirm");
  };

  const reactivate = async () => {
    if (!reader) return;
    setBusy(true);
    setError(null);
    try {
      await service.alterarStatusLeitor(reader.id, "ATIVO");
      await props.onReload();
      push(
        "agent",
        "Inscrição reativada e registrada na auditoria. Vou conferir de novo a situação do leitor."
      );
      const checked = await inspectReader(reader.id, { announce: false });
      if (checked) {
        push(
          "agent",
          checked.result.ok
            ? `Inscrição ativa novamente. ${describeReader(checked.snapshot)}. ${describeBookPrompt(checked.snapshot)}`
            : "Inscrição reativada, mas ainda há outra pendência para resolver antes de emprestar."
        );
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const resolveBlock = async () => {
    if (!reader || !block) return;
    setBusy(true);
    setError(null);
    try {
      await service.resolverBloqueio(
        Number(block.id),
        blockReason.trim() || "Pendência regularizada no balcão"
      );
      await props.onReload();
      push(
        "agent",
        "Bloqueio resolvido e registrado na auditoria. Conferindo novamente a situação do leitor."
      );
      const checked = await inspectReader(reader.id, { announce: false });
      if (checked) {
        push(
          "agent",
          checked.result.ok
            ? `Tudo certo agora. ${describeReader(checked.snapshot)}. ${describeBookPrompt(checked.snapshot)}`
            : "O bloqueio saiu, mas ainda há outra pendência. Veja abaixo."
        );
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const readerLoans = reader ? openLoansOf(props.loans, reader.id) : [];
  const startReturn = () => {
    if (!reader) return;
    setPhase("return");
    setReturnLoan(readerLoans.length === 1 ? readerLoans[0] : null);
    setReturnItems(
      readerLoans.length === 1
        ? pendingItemsOf(readerLoans[0], props.loanItems).map(item =>
            Number(item.id)
          )
        : []
    );
    push(
      "agent",
      readerLoans.length
        ? "Vamos regularizar isso agora mesmo: escolha o empréstimo que está voltando e confirme os exemplares."
        : "Não encontrei empréstimos abertos para este leitor. Atualize a tela ou fale com a coordenação da Biblioteca."
    );
  };

  const confirmReturn = async () => {
    if (!reader || !returnLoan || !returnItems.length) return;
    setBusy(true);
    setError(null);
    try {
      const result = await service.registrarDevolucao(
        Number(returnLoan.id),
        returnItems
      );
      await props.onReload();
      push(
        "agent",
        `${result.itens_devolvidos} exemplar${result.itens_devolvidos > 1 ? "es" : ""} devolvido${result.itens_devolvidos > 1 ? "s" : ""}. Vou conferir a situação de ${reader.nome} para liberar o empréstimo.`
      );
      setReturnLoan(null);
      setReturnItems([]);
      const resultCheck = await inspectReader(reader.id, { announce: false });
      if (resultCheck?.result.ok) {
        push(
          "agent",
          `Atraso regularizado. ${reader.nome.split(" ")[0]} está liberado. ${describeBookPrompt(resultCheck.snapshot)}`
        );
      } else if (resultCheck) {
        push(
          "agent",
          "Ainda há uma pendência para resolver antes de emprestar. Veja o que falta:"
        );
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const availableFor = (match: (typeof bookMatches)[number]) =>
    match.available.filter(copy => !cart.includes(Number(copy.id)));

  const pickBook = (match: (typeof bookMatches)[number]) => {
    const free = availableFor(match);
    if (match.reservedForOther || free.length === 0) {
      if (!match.reservedForOther) {
        push(
          "agent",
          `Todos os exemplares livres de “${match.book.titulo}” já estão nesta retirada. Quer escolher outra obra ou definir o prazo?`
        );
        setPhase("more");
      }
      return;
    }
    const copy = free[0];
    const nextCart = [...cart, Number(copy.id)];
    setCart(nextCart);
    push("user", `${match.book.titulo}`);
    const title = String(match.book.titulo ?? "");
    if (nextCart.length >= disponivel) {
      push(
        "agent",
        `Separei o exemplar ${copyLabel(copy)} de “${title}”. Com ele, ${reader?.nome.split(" ")[0] ?? "o leitor"} chega ao limite de ${disponivel} exemplar${disponivel > 1 ? "es" : ""}. Vamos definir o prazo?`
      );
      setPhase("due");
      return;
    }
    push(
      "agent",
      `Separei o exemplar ${copyLabel(copy)} de “${title}”. Quer incluir mais algum livro?`
    );
    setPhase("more");
  };

  const reserveBook = (match: (typeof bookMatches)[number]) => {
    if (!reader) return;
    setPendingReserve(match);
    setJourneyContext(current =>
      updateLibraryJourney(
        current,
        {
          step: "confirmar_reserva",
          status: "aguardando_confirmacao",
          ids: { ...current.ids, leitorId: reader.id, livroId: match.book.id },
          data: {
            titulo: match.book.titulo,
            disponibilidade: match.available.length,
          },
        },
        "confirmacao_exibida"
      )
    );
    setPhase("reserve_confirm");
  };

  const confirmReserve = async () => {
    if (!reader || !pendingReserve) return;
    setBusy(true);
    setError(null);
    try {
      setJourneyContext(current =>
        updateLibraryJourney(
          current,
          { status: "executando" },
          "confirmacao_aceita"
        )
      );
      await service.registrarReserva(Number(pendingReserve.book.id), reader.id);
      await props.onReload();
      push(
        "agent",
        `Reserva registrada para ${reader.nome} em “${pendingReserve.book.titulo}”. Quando um exemplar voltar, a equipe avisa e a prioridade é dele.`
      );
      setJourneyContext(current =>
        updateLibraryJourney(
          current,
          { status: "concluida", step: "finalizado" },
          "sucesso"
        )
      );
      setPendingReserve(null);
      setPhase("more");
    } catch (err) {
      setJourneyContext(current =>
        updateLibraryJourney(current, { status: "falha_recuperavel" }, "erro")
      );
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmLoan = async () => {
    if (!reader || !cart.length) return;
    setBusy(true);
    setError(null);
    try {
      const data = await service.registrarEmprestimo(reader.id, cart, days);
      const result = loanReceiptFromRpc(data, days);
      setReceipt(result);
      setPhase("done");
      push(
        "agent",
        `Pronto! Empréstimo ${result.codigo || `#${result.id}`} registrado para ${reader.nome}. Devolução prevista para ${formatDateBR(result.prazo)}. Já está gravado e auditado.`
      );
      props.onNotice({
        kind: "ok",
        text: `Empréstimo ${result.codigo || `#${result.id}`} registrado.`,
      });
      await props.onReload();
    } catch (err) {
      const friendly = friendlyError(err);
      setError(friendly);
      props.onNotice({ kind: "error", text: friendly.title });
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setMessages([
      {
        id: nextId.current++,
        role: "agent",
        text: "Novo atendimento de empréstimo. Quem é o leitor?",
      },
    ]);
    setPhase("reader");
    setReader(null);
    setCheck(null);
    setPessoa(null);
    setCart([]);
    setDays(defaultLoanDays(props.config));
    setReceipt(null);
    setError(null);
    setBookTerm("");
    setReturnLoan(null);
    setReturnItems([]);
    setBlock(null);
  };

  const runAction = (action: ReaderIssue["action"]) => {
    if (!action) return;
    if (action.id === "devolver") startReturn();
    else if (action.id === "reativar") setPhase("reactivate");
    else if (action.id === "resolver_bloqueio") setPhase("resolve");
    else if (action.id === "criar_inscricao") void createReader();
    else if (action.id === "abrir_cadastro") props.onGoTo("leitores");
  };

  const stepIndex =
    phase === "done" || phase === "confirm"
      ? 4
      : phase === "due"
        ? 3
        : phase === "more" || phase === "book"
          ? 2
          : 1;
  const panel = (() => {
    if (phase === "reader" || phase === "loading") {
      return (
        <AgentMessage prompt>
          {phase === "loading" ? (
            <p>Carregando a situação do leitor…</p>
          ) : (
            <>
              <p>Quem é o leitor?</p>
              <ReaderSearch
                service={service}
                onPick={pickPessoa}
                disabled={busy}
              />
            </>
          )}
        </AgentMessage>
      );
    }
    if (phase === "issues" && error) {
      return (
        <AgentMessage prompt>
          <ErrorCard
            error={error}
            busy={busy}
            onAction={action => action && runAction({ id: action, label: "" })}
            onDismiss={() => setError(null)}
          />
        </AgentMessage>
      );
    }
    if (phase === "issues" && reader && check) {
      return (
        <AgentMessage prompt>
          <p className="library-msg-lead">
            Antes de emprestar, preciso que você resolva{" "}
            {check.issues.length > 1 ? "estas pendências" : "esta pendência"}:
          </p>
          {check.issues.map(issue => (
            <IssueCard
              key={issue.id}
              issue={issue}
              busy={busy}
              onAction={runAction}
            />
          ))}
          <div className="library-msg-actions">
            <button
              type="button"
              onClick={() => {
                setReader(null);
                setCheck(null);
                setPhase("reader");
                push("agent", "Sem problema. Quem é o leitor?");
              }}
            >
              Trocar leitor
            </button>
            <button type="button" onClick={() => props.onGoTo("leitores")}>
              Abrir cadastro de leitores
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "no_reader" && pessoa) {
      return (
        <AgentMessage prompt>
          <p>
            {pessoa.nome_exibicao} ainda não tem inscrição na Biblioteca. Quer
            que eu crie a carteirinha agora, usando os dados do cadastro
            compartilhado?
          </p>
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy}
              onClick={requestReaderCreation}
            >
              <Check size={15} /> Criar inscrição e continuar
            </button>
            <button
              type="button"
              onClick={() => {
                setPessoa(null);
                setPhase("reader");
              }}
            >
              Escolher outra pessoa
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "create_reader_confirm" && pessoa) {
      return (
        <AgentMessage prompt>
          <p>Confira os dados antes de criar a inscrição na Biblioteca.</p>
          <div className="library-summary">
            <span>
              <strong>Pessoa</strong>
              <span className="library-summary-value">
                {pessoa.nome_exibicao}
                <small>{pessoa.cpf_mascarado || pessoa.pessoa_id}</small>
              </span>
            </span>
            <span>
              <strong>Operação</strong>
              <span className="library-summary-value">
                Criar inscrição
                <small>Carteirinha gerada pelo sistema</small>
              </span>
            </span>
          </div>
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy}
              onClick={() => {
                setJourneyContext(current =>
                  updateLibraryJourney(
                    current,
                    { status: "executando" },
                    "confirmacao_aceita"
                  )
                );
                void createReader();
              }}
            >
              <Check size={15} /> Confirmar criação
            </button>
            <button type="button" onClick={() => setPhase("no_reader")}>
              Voltar
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "reactivate" && reader) {
      return (
        <AgentMessage prompt>
          <p>
            Reativar a inscrição de <strong>{reader.nome}</strong>? A ação fica
            registrada na auditoria com seu usuário e a data.
          </p>
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy}
              onClick={() => void reactivate()}
            >
              <Check size={15} /> Confirmar reativação
            </button>
            <button type="button" onClick={() => setPhase("issues")}>
              Voltar
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "resolve" && reader) {
      return (
        <AgentMessage prompt>
          <p>
            Vamos resolver o bloqueio de <strong>{reader.nome}</strong>. Confira
            o motivo com o leitor antes de confirmar.
          </p>
          <div className="library-block-card">
            <span>
              <strong>Motivo do bloqueio</strong>
              <small>
                {block?.motivo || reader.motivoBloqueio || "Não informado"}
              </small>
            </span>
            <span>
              <strong>Vigência</strong>
              <small>
                {block?.fim
                  ? `Até ${formatDateBR(String(block.fim))}`
                  : "Sem data de término"}
              </small>
            </span>
          </div>
          <label className="library-field">
            Motivo da resolução
            <input
              value={blockReason}
              onChange={event => setBlockReason(event.target.value)}
              maxLength={200}
            />
          </label>
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy || !block}
              onClick={() => void resolveBlock()}
            >
              <Check size={15} /> Registrar resolução e continuar
            </button>
            <button type="button" onClick={() => setPhase("issues")}>
              Voltar
            </button>
          </div>
          {!block && (
            <p className="library-hint">
              Procurando o bloqueio ativo… Se ele já foi resolvido em outro
              atendimento, volte e confira a situação.
            </p>
          )}
        </AgentMessage>
      );
    }
    if (phase === "return" && reader) {
      return (
        <AgentMessage prompt>
          <p>Escolha o empréstimo que está voltando:</p>
          {readerLoans.length === 0 && (
            <p className="library-hint">
              Nenhum empréstimo aberto encontrado para este leitor.
            </p>
          )}
          <div className="library-choice-list">
            {readerLoans.map(loan => {
              const pending = pendingItemsOf(loan, props.loanItems);
              const late = isOverdue(loan.prazo_devolucao);
              return (
                <button
                  type="button"
                  key={loan.id}
                  className={`library-choice${returnLoan?.id === loan.id ? " is-selected" : ""}`}
                  onClick={() => {
                    setReturnLoan(loan);
                    setReturnItems(pending.map(item => Number(item.id)));
                  }}
                >
                  <span className="library-choice-body">
                    <strong>{loan.codigo || `Empréstimo #${loan.id}`}</strong>
                    <small>
                      Prazo {formatDateBR(loan.prazo_devolucao)} ·{" "}
                      {pending.length} exemplar{pending.length > 1 ? "es" : ""}{" "}
                      pendente{pending.length > 1 ? "s" : ""}
                    </small>
                    <em>
                      {late
                        ? `${daysLate(loan.prazo_devolucao)} dia(s) de atraso`
                        : "Dentro do prazo"}
                    </em>
                  </span>
                  {late ? (
                    <Badge tone="red">Atrasado</Badge>
                  ) : (
                    <Badge tone="blue">No prazo</Badge>
                  )}
                </button>
              );
            })}
          </div>
          {returnLoan && (
            <div className="library-return-items">
              <span className="library-field-label">
                Exemplares que estão voltando
              </span>
              {pendingItemsOf(returnLoan, props.loanItems).map(item => {
                const copy = props.copies.find(
                  row => Number(row.id) === Number(item.exemplar_id)
                );
                return (
                  <label className="library-check" key={item.id}>
                    <input
                      type="checkbox"
                      checked={returnItems.includes(Number(item.id))}
                      onChange={event =>
                        setReturnItems(current =>
                          event.target.checked
                            ? [...current, Number(item.id)]
                            : current.filter(id => id !== Number(item.id))
                        )
                      }
                    />
                    <span>
                      {copy ? copyLabel(copy) : `Exemplar #${item.exemplar_id}`}{" "}
                      · {copy ? props.bookTitle(copy.livro_id) : "Obra"}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy || !returnLoan || !returnItems.length}
              onClick={() => void confirmReturn()}
            >
              <Check size={15} /> Confirmar devolução
            </button>
            <button type="button" onClick={() => setPhase("issues")}>
              Voltar
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "book") {
      return (
        <AgentMessage prompt>
          <p>Qual é o livro?</p>
          <label className="library-search-field">
            <Search size={16} aria-hidden="true" />
            <input
              value={bookTerm}
              onChange={event => setBookTerm(event.target.value)}
              placeholder="Título, autor, ISBN ou tombo"
              aria-label="Buscar livro no acervo"
              autoComplete="off"
            />
            {bookTerm && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setBookTerm("")}
              >
                <X size={14} />
              </button>
            )}
          </label>
          {bookTerm.trim().length < 2 && (
            <p className="library-hint">
              Digite ao menos 2 letras. Mostro os exemplares disponíveis de cada
              obra.
            </p>
          )}
          {bookTerm.trim().length >= 2 && bookMatches.length === 0 && (
            <div className="library-issue library-issue--warning">
              <div className="library-issue-head">
                <span className="library-issue-icon">
                  <CircleAlert size={16} />
                </span>
                <strong>Nenhuma obra encontrada</strong>
              </div>
              <p>
                Confira o título ou o tombo. O acervo pode não ter essa obra
                cadastrada ainda.
              </p>
              <div className="library-issue-solution">
                <span>Como resolver</span>
                <p>
                  Cadastre a obra e o exemplar na aba Livros/Exemplares e volte
                  ao balcão — o atendimento continua do mesmo ponto.
                </p>
              </div>
              <button type="button" onClick={() => props.onGoTo("livros")}>
                Abrir acervo
              </button>
            </div>
          )}
          {bookMatches.length > 0 && (
            <ul className="library-choice-list">
              {bookMatches.map(match => {
                const blocked = match.reservedForOther;
                const free = availableFor(match);
                const unavailable = free.length === 0;
                return (
                  <li key={match.book.id}>
                    <Choice
                      title={String(match.book.titulo ?? "Obra sem título")}
                      subtitle={`${match.authors.join(", ") || "Autor não informado"}${match.book.ano_publicacao ? ` · ${match.book.ano_publicacao}` : ""}${match.book.isbn ? ` · ISBN ${match.book.isbn}` : ""}`}
                      meta={
                        blocked
                          ? "Reservado para outro leitor — escolha outro título ou registre uma reserva"
                          : unavailable
                            ? `Sem exemplar disponível (${match.loaned} em circulação)`
                            : `${free.length} de ${match.total} exemplar${match.total > 1 ? "es" : ""} disponível${free.length > 1 ? "eis" : ""}${cart.length ? ` · ${match.available.length} livre(s) no acervo` : ""}`
                      }
                      icon={<BookOpen size={16} />}
                      disabled={busy || blocked || unavailable}
                      onClick={() => pickBook(match)}
                    />
                    {unavailable &&
                      !blocked &&
                      props.config.permite_reserva !== false && (
                        <button
                          type="button"
                          className="library-choice-aux"
                          disabled={busy}
                          onClick={() => void reserveBook(match)}
                        >
                          Reservar para{" "}
                          {reader?.nome.split(" ")[0] ?? "o leitor"}
                        </button>
                      )}
                  </li>
                );
              })}
            </ul>
          )}
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
        </AgentMessage>
      );
    }
    if (phase === "reserve_confirm" && reader && pendingReserve) {
      return (
        <AgentMessage prompt>
          <p>
            Encontrei uma obra sem exemplar livre. Confira a reserva antes de
            gravar.
          </p>
          <div className="library-summary">
            <span>
              <strong>Leitor</strong>
              <span className="library-summary-value">{reader.nome}</span>
            </span>
            <span>
              <strong>Obra</strong>
              <span className="library-summary-value">
                {pendingReserve.book.titulo}
                <small>
                  {pendingReserve.authors.join(", ") || "Autor não informado"}
                </small>
              </span>
            </span>
            <span>
              <strong>Próximo passo</strong>
              <span className="library-summary-value">
                Aguardar devolução
                <small>
                  A equipe será notificada quando houver disponibilidade
                </small>
              </span>
            </span>
          </div>
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy}
              onClick={() => void confirmReserve()}
            >
              <Check size={15} /> Confirmar reserva
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingReserve(null);
                setPhase("book");
              }}
            >
              Trocar obra
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "more" && reader) {
      return (
        <AgentMessage prompt>
          <p>
            {cart.length} exemplar{cart.length > 1 ? "es" : ""} separado
            {cart.length > 1 ? "s" : ""}. Quer incluir mais algum livro?
          </p>
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              onClick={() => setPhase("book")}
            >
              <Plus size={15} /> Adicionar outro livro
            </button>
            <button type="button" onClick={() => setPhase("due")}>
              Definir prazo
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "due") {
      const options = [7, defaultLoanDays(props.config), 21, maxDays]
        .filter(
          (value, index, list) =>
            value <= maxDays && list.indexOf(value) === index
        )
        .sort((a, b) => a - b);
      return (
        <AgentMessage prompt>
          <p>
            Qual prazo de devolução? O padrão da Biblioteca é{" "}
            {defaultLoanDays(props.config)} dias.
          </p>
          <div className="library-chip-row">
            {options.map(value => (
              <button
                key={value}
                type="button"
                className={`library-chip${days === value ? " is-active" : ""}`}
                onClick={() => setDays(value)}
              >
                {value} dias
              </button>
            ))}
            <label className="library-chip-input">
              Outro
              <input
                type="number"
                min={1}
                max={maxDays}
                value={days}
                onChange={event =>
                  setDays(
                    clampLoanDays(Number(event.target.value), props.config)
                  )
                }
              />
            </label>
          </div>
          <p className="library-hint">
            Devolução prevista:{" "}
            <strong>{formatDateBR(addDaysISO(days))}</strong> · máximo de{" "}
            {maxDays} dias.
          </p>
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              onClick={() => setPhase("confirm")}
            >
              Revisar empréstimo <ArrowRight size={15} />
            </button>
            <button type="button" onClick={() => setPhase("book")}>
              Trocar livro
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "confirm" && reader && check) {
      return (
        <AgentMessage prompt>
          <p>
            Confira o resumo. Ao confirmar, eu gravo o empréstimo e o leitor já
            pode levar os exemplares.
          </p>
          <div className="library-summary">
            <span>
              <strong>Leitor</strong>
              <span className="library-summary-value">
                {reader.nome}
                <small>{reader.carteirinha || `#${reader.id}`}</small>
              </span>
            </span>
            <span>
              <strong>Exemplares</strong>
              <span className="library-summary-value">
                {cartDetails.map(copy => (
                  <small key={copy.id}>
                    {copyLabel(copy)} · {props.bookTitle(copy.livro_id)}
                  </small>
                ))}
              </span>
            </span>
            <span>
              <strong>Retirada</strong>
              <span className="library-summary-value">
                Hoje<small>{new Date().toLocaleDateString("pt-BR")}</small>
              </span>
            </span>
            <span>
              <strong>Devolução</strong>
              <span className="library-summary-value">
                {formatDateBR(addDaysISO(days))}
                <small>
                  {days} dias · limite {limit}
                </small>
              </span>
            </span>
          </div>
          {error && (
            <ErrorCard
              error={error}
              busy={busy}
              onAction={action =>
                action && runAction({ id: action, label: "" })
              }
              onDismiss={() => setError(null)}
            />
          )}
          <div className="library-msg-actions">
            <button
              type="button"
              className="library-primary"
              disabled={busy}
              onClick={() => void confirmLoan()}
            >
              <Check size={15} /> Confirmar empréstimo
            </button>
            <button type="button" onClick={() => setPhase("due")}>
              Ajustar prazo
            </button>
            <button
              type="button"
              onClick={() => {
                setCart([]);
                setPhase("book");
              }}
            >
              Trocar livros
            </button>
          </div>
        </AgentMessage>
      );
    }
    if (phase === "done" && receipt) {
      return (
        <AgentMessage prompt>
          <div className="library-receipt">
            <span className="library-receipt-icon" aria-hidden="true">
              <Check size={20} />
            </span>
            <div>
              <span>Empréstimo registrado</span>
              <strong>{receipt.codigo || `#${receipt.id}`}</strong>
              <small>
                {receipt.itens} exemplar{receipt.itens > 1 ? "es" : ""} ·
                devolver até {formatDateBR(receipt.prazo)}
              </small>
            </div>
          </div>
          <p className="library-hint">
            O leitor pode levar os exemplares. A operação ficou registrada na
            auditoria com seu usuário e o horário.
          </p>
          <div className="library-msg-actions">
            <button type="button" className="library-primary" onClick={reset}>
              Novo empréstimo
            </button>
            <button type="button" onClick={() => props.onGoTo("emprestimos")}>
              Ver empréstimos
            </button>
          </div>
        </AgentMessage>
      );
    }
    return null;
  })();

  return (
    <JourneyFrame
      title="Empréstimo"
      steps={["Leitor", "Livro", "Prazo", "Confirmação"]}
      activeStep={stepIndex}
      onExit={() => props.onGoTo("balcao")}
      onRestart={reset}
      aside={
        <LoanAside
          reader={reader}
          check={check}
          cart={cartDetails}
          bookTitle={props.bookTitle}
          days={days}
          maxDays={maxDays}
        />
      }
    >
      <ChatScroll>
        {messages.map(message =>
          message.role === "agent" ? (
            <AgentMessage key={message.id}>{message.text}</AgentMessage>
          ) : (
            <UserMessage key={message.id}>{message.text}</UserMessage>
          )
        )}
        {panel}
      </ChatScroll>
    </JourneyFrame>
  );
}

function LoanAside({
  reader,
  check,
  cart,
  bookTitle,
  days,
  maxDays,
}: {
  reader: ReaderSnapshot | null;
  check: ReaderCheck | null;
  cart: CopyRow[];
  bookTitle: (id: any) => string;
  days: number;
  maxDays: number;
}) {
  return (
    <>
      <div className="library-aside-head">
        <span>Ficha do atendimento</span>
        <Badge tone={reader ? "blue" : "gray"}>
          {reader ? "Leitor identificado" : "Aguardando leitor"}
        </Badge>
      </div>
      {reader ? (
        <>
          <div className="library-aside-reader">
            <strong>{reader.nome}</strong>
            <small>
              {reader.carteirinha
                ? `Carteirinha ${reader.carteirinha}`
                : `Leitor #${reader.id}`}
            </small>
            <small>{describeReader(reader)}</small>
          </div>
          {check && !check.ok && (
            <div className="library-aside-alert">
              <CircleAlert size={15} aria-hidden="true" />
              <span>
                {check.issues.length} pendência
                {check.issues.length > 1 ? "s" : ""} para resolver
              </span>
            </div>
          )}
        </>
      ) : (
        <p className="library-hint">
          O leitor aparece aqui assim que você escolher a pessoa.
        </p>
      )}
      <div className="library-aside-block">
        <span className="library-field-label">Exemplares selecionados</span>
        {cart.length ? (
          cart.map(copy => (
            <div className="library-aside-item" key={copy.id}>
              <BookOpen size={14} aria-hidden="true" />
              <span>
                <strong>{bookTitle(copy.livro_id)}</strong>
                <small>{copyLabel(copy)}</small>
              </span>
            </div>
          ))
        ) : (
          <p className="library-hint">Nenhum exemplar ainda.</p>
        )}
      </div>
      <div className="library-aside-block">
        <span className="library-field-label">Prazo previsto</span>
        <strong className="library-aside-date">
          <CalendarDays size={15} aria-hidden="true" />{" "}
          {formatDateBR(addDaysISO(days))}
        </strong>
        <small className="library-hint">
          {days} dias · máximo {maxDays} dias
        </small>
      </div>
      <p className="library-aside-foot">
        <ShieldAlert size={13} aria-hidden="true" /> Cada passo é gravado com
        usuário, data e auditoria.
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Jornada de devolução
// ---------------------------------------------------------------------------

type ReservationPhase =
  | "reader"
  | "loading"
  | "no_reader"
  | "issues"
  | "book"
  | "confirm"
  | "done";

type ReservationReceipt = {
  title: string;
  readerName: string;
  queueNote: string;
};

function ReservationJourney({
  props,
  initialReaderId,
}: {
  props: ServiceDeskProps;
  initialReaderId?: number | null;
}) {
  const service = props.service ?? supabaseLibraryService;
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: "agent",
      text: initialReaderId
        ? "Vamos registrar uma reserva. Já recebi o leitor da ficha e estou conferindo a inscrição."
        : "Vamos registrar uma reserva. Quem é o leitor? Você pode digitar o nome, o CPF ou a carteirinha.",
    },
  ]);
  const [phase, setPhase] = useState<ReservationPhase>(
    initialReaderId ? "loading" : "reader"
  );
  const [reader, setReader] = useState<ReaderSnapshot | null>(null);
  const [pessoa, setPessoa] = useState<PessoaResult | null>(null);
  const [bookTerm, setBookTerm] = useState("");
  const [selected, setSelected] = useState<(typeof matches)[number] | null>(
    null
  );
  const [receipt, setReceipt] = useState<ReservationReceipt | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [busy, setBusy] = useState(false);
  const nextId = useRef(2);
  const push = (role: Message["role"], text: string) =>
    setMessages(current => [...current, { id: nextId.current++, role, text }]);

  const matches = useMemo(
    () =>
      searchBooks(props.books, props.copies, bookTerm, {
        reservations: props.reservations,
        authorNames: props.authorNames,
        limit: 6,
      }),
    [props.books, props.copies, props.reservations, props.authorNames, bookTerm]
  );
  const readerIssues = reader
    ? analyzeReader(reader, props.config).issues.filter(
        issue => issue.id === "inativa" || issue.id === "bloqueio"
      )
    : [];
  const activeReservation =
    selected && reader
      ? activeReservationFor(props.reservations, selected.book.id, reader.id)
      : null;

  const inspectReader = async (leitorId: number, announce = true) => {
    setBusy(true);
    setError(null);
    try {
      const detail = await service.detalharLeitor(leitorId);
      if (!detail) throw new LibraryServiceError("Leitor não encontrado.");
      const snapshot = readerFromDetail(detail, props.config);
      setReader(snapshot);
      setPessoa(null);
      const issues = analyzeReader(snapshot, props.config).issues.filter(
        issue => issue.id === "inativa" || issue.id === "bloqueio"
      );
      setPhase(issues.length ? "issues" : "book");
      if (announce) {
        push(
          "agent",
          issues.length
            ? `Encontrei ${snapshot.nome}, mas preciso regularizar a inscrição antes de reservar. Veja a pendência abaixo.`
            : `Encontrei ${snapshot.nome}${snapshot.carteirinha ? ` (carteirinha ${snapshot.carteirinha})` : ""}. A inscrição está apta para reserva. Qual livro você quer reservar?`
        );
      }
    } catch (err) {
      setError(friendlyError(err));
      setPhase("issues");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialReaderId) void inspectReader(initialReaderId);
    // Executa apenas na abertura da jornada com leitor pré-selecionado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReaderId]);

  const pickPessoa = (row: PessoaResult) => {
    push("user", row.nome_exibicao);
    if (!row.leitor_id) {
      setPessoa(row);
      setPhase("no_reader");
      push(
        "agent",
        `Encontrei ${row.nome_exibicao}, mas ainda não existe inscrição na Biblioteca. Crie a inscrição na aba Leitores e volte para reservar.`
      );
      return;
    }
    void inspectReader(Number(row.leitor_id));
  };

  const pickBook = (match: (typeof matches)[number]) => {
    if (!reader) return;
    setSelected(match);
    push("user", String(match.book.titulo ?? "Obra sem título"));
    const title = String(match.book.titulo ?? "Obra sem título");
    const current = activeReservationFor(
      props.reservations,
      match.book.id,
      reader.id
    );
    if (current) {
      push(
        "agent",
        `O leitor já tem uma reserva ativa para “${title}”. Não vou duplicar a solicitação.`
      );
      setPhase("confirm");
      return;
    }
    if (match.available.length > 0) {
      push(
        "agent",
        `“${title}” tem ${match.available.length} exemplar${match.available.length > 1 ? "es" : ""} disponível${match.available.length > 1 ? "eis" : ""}. O caminho mais rápido é iniciar um empréstimo.`
      );
    } else {
      push(
        "agent",
        `“${title}” está sem exemplar disponível. A reserva entra na fila e a equipe avisa quando houver uma devolução.`
      );
    }
    setPhase("confirm");
  };

  const confirmReservation = async () => {
    if (!reader || !selected || activeReservation) return;
    setBusy(true);
    setError(null);
    try {
      await service.registrarReserva(selected.book.id, reader.id);
      const title = String(selected.book.titulo ?? "Obra sem título");
      const nextReceipt = {
        title,
        readerName: reader.nome,
        queueNote:
          selected.available.length > 0
            ? "A obra tem exemplar disponível. Se a retirada for imediata, prefira iniciar um empréstimo."
            : "A equipe avisará quando um exemplar estiver disponível para retirada.",
      };
      setReceipt(nextReceipt);
      setPhase("done");
      push(
        "agent",
        `Reserva registrada para ${reader.nome} em “${title}”. A operação ficou gravada e auditada.`
      );
      props.onNotice({
        kind: "ok",
        text: `Reserva registrada para ${reader.nome}.`,
      });
      await props.onReload();
    } catch (err) {
      const friendly = friendlyError(err);
      setError(friendly);
      props.onNotice({ kind: "error", text: friendly.title });
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setMessages([
      {
        id: nextId.current++,
        role: "agent",
        text: "Nova reserva. Quem é o leitor?",
      },
    ]);
    setPhase("reader");
    setReader(null);
    setPessoa(null);
    setSelected(null);
    setReceipt(null);
    setBookTerm("");
    setError(null);
  };

  const step =
    phase === "done" ? 3 : phase === "confirm" ? 3 : phase === "book" ? 2 : 1;
  const aside = (
    <>
      <div className="library-aside-heading">
        <span>Ficha do atendimento</span>
        <Badge tone={reader ? "blue" : "gray"}>
          {reader ? "Leitor identificado" : "Aguardando leitor"}
        </Badge>
      </div>
      {reader ? (
        <div className="library-reader-mini">
          <strong>{reader.nome}</strong>
          <small>{reader.carteirinha || "Sem carteirinha informada"}</small>
          <small>
            {reader.status === "ATIVO"
              ? "Inscrição ativa"
              : statusLabel(reader.status)}
          </small>
        </div>
      ) : (
        <p className="library-aside-empty">
          A conversa começa identificando o leitor.
        </p>
      )}
      <div className="library-aside-section">
        <span>Livro da reserva</span>
        {selected ? (
          <div className="library-aside-book">
            <BookOpen size={15} />
            <span>
              <strong>{selected.book.titulo}</strong>
              <small>
                {selected.available.length
                  ? `${selected.available.length} disponível(is)`
                  : "Sem exemplar disponível"}
              </small>
            </span>
          </div>
        ) : (
          <p className="library-aside-empty">Nenhum livro escolhido.</p>
        )}
      </div>
      <div className="library-aside-section">
        <span>Situação</span>
        <p className="library-aside-empty">
          {selected
            ? selected.available.length
              ? "Disponível para empréstimo"
              : "Aguardando devolução"
            : "Aguardando escolha"}
        </p>
      </div>
    </>
  );

  let panel: ReactNode = null;
  if (phase === "reader" || phase === "loading") {
    panel = (
      <AgentMessage prompt>
        <p>Qual é o leitor da reserva?</p>
        <ReaderSearch service={service} disabled={busy} onPick={pickPessoa} />
        <p className="library-hint">
          Busque pelo nome, CPF ou número da carteirinha.
        </p>
      </AgentMessage>
    );
  } else if (phase === "no_reader") {
    panel = (
      <AgentMessage prompt>
        <p>{pessoa?.nome_exibicao} ainda não possui inscrição bibliotecária.</p>
        <div className="library-issue library-issue--warning">
          <div className="library-issue-head">
            <span className="library-issue-icon">
              <CircleAlert size={16} />
            </span>
            <strong>Antes de reservar, crie a inscrição</strong>
          </div>
          <p>
            O leitor precisa ter uma carteirinha ativa para entrar na fila de
            uma obra.
          </p>
          <button
            type="button"
            className="library-primary"
            onClick={() => props.onGoTo("leitores")}
          >
            Abrir cadastro de leitores <ArrowRight size={15} />
          </button>
        </div>
      </AgentMessage>
    );
  } else if (phase === "issues") {
    panel = (
      <AgentMessage prompt>
        <p>Antes de reservar, preciso que você resolva esta pendência:</p>
        {readerIssues.map(issue => (
          <IssueCard key={issue.id} issue={issue} busy={busy} />
        ))}
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
        <div className="library-msg-actions">
          <button type="button" onClick={() => setPhase("reader")}>
            Trocar leitor
          </button>
        </div>
      </AgentMessage>
    );
  } else if (phase === "book") {
    panel = (
      <AgentMessage prompt>
        <p>Qual livro você quer reservar?</p>
        <label className="library-search-field">
          <Search size={16} aria-hidden="true" />
          <input
            value={bookTerm}
            onChange={event => setBookTerm(event.target.value)}
            placeholder="Título, autor, ISBN ou tombo"
            aria-label="Buscar livro para reservar"
            autoComplete="off"
          />
          {bookTerm && (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => setBookTerm("")}
            >
              <X size={14} />
            </button>
          )}
        </label>
        {bookTerm.trim().length < 2 && (
          <p className="library-hint">
            Digite ao menos 2 letras. Mostro a disponibilidade e as reservas já
            existentes.
          </p>
        )}
        {bookTerm.trim().length >= 2 && matches.length === 0 && (
          <div className="library-issue library-issue--warning">
            <div className="library-issue-head">
              <span className="library-issue-icon">
                <CircleAlert size={16} />
              </span>
              <strong>Nenhuma obra encontrada</strong>
            </div>
            <p>
              Confira o título, autor ou tombo. O acervo pode não ter essa obra
              cadastrada.
            </p>
            <button type="button" onClick={() => props.onGoTo("livros")}>
              Abrir acervo
            </button>
          </div>
        )}
        {matches.length > 0 && (
          <ul className="library-choice-list">
            {matches.map(match => {
              const duplicate = reader
                ? activeReservationFor(
                    props.reservations,
                    match.book.id,
                    reader.id
                  )
                : null;
              return (
                <li key={match.book.id}>
                  <Choice
                    title={String(match.book.titulo ?? "Obra sem título")}
                    subtitle={`${match.authors.join(", ") || "Autor não informado"}${match.book.ano_publicacao ? ` · ${match.book.ano_publicacao}` : ""}`}
                    meta={
                      duplicate
                        ? "Este leitor já tem uma reserva ativa"
                        : match.available.length
                          ? `${match.available.length} exemplar${match.available.length > 1 ? "es" : ""} disponível${match.available.length > 1 ? "eis" : ""} — use empréstimo para retirar agora`
                          : match.reservedForOther
                            ? "Sem exemplar livre — sua reserva entra na fila"
                            : "Sem exemplar disponível — reserva recomendada"
                    }
                    icon={<BookOpen size={16} />}
                    disabled={busy || Boolean(duplicate)}
                    onClick={() => pickBook(match)}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
      </AgentMessage>
    );
  } else if (phase === "confirm" && selected && reader) {
    panel = (
      <AgentMessage prompt>
        <p>
          Confira a reserva antes de gravar. A confirmação registra a
          solicitação no banco.
        </p>
        <div className="library-summary">
          <div>
            <span>Leitor</span>
            <strong>{reader.nome}</strong>
            <small>{reader.carteirinha || "Sem carteirinha"}</small>
          </div>
          <div>
            <span>Livro</span>
            <strong>{selected.book.titulo}</strong>
            <small>
              {selected.authors.join(", ") || "Autor não informado"}
            </small>
          </div>
          <div>
            <span>Fila</span>
            <strong>
              {selected.available.length
                ? "Há exemplar disponível"
                : "Aguardando devolução"}
            </strong>
            <small>
              {selected.reservedForOther
                ? "Já existe uma reserva anterior"
                : "A reserva será registrada para este leitor"}
            </small>
          </div>
        </div>
        {activeReservation ? (
          <div className="library-issue library-issue--warning">
            <strong>Esta reserva já existe</strong>
            <p>Não é necessário registrar outra solicitação para este livro.</p>
          </div>
        ) : null}
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            disabled={busy || Boolean(activeReservation)}
            onClick={() => void confirmReservation()}
          >
            <Check size={15} /> Confirmar reserva
          </button>
          <button type="button" onClick={() => setPhase("book")}>
            Trocar livro
          </button>
        </div>
      </AgentMessage>
    );
  } else if (phase === "done" && receipt) {
    panel = (
      <AgentMessage prompt>
        <div className="library-receipt">
          <span className="library-receipt-icon" aria-hidden="true">
            <Check size={20} />
          </span>
          <div>
            <span>RESERVA REGISTRADA</span>
            <strong>{receipt.title}</strong>
            <small>Leitor: {receipt.readerName}</small>
          </div>
        </div>
        <p className="library-hint">{receipt.queueNote}</p>
        <div className="library-msg-actions">
          <button type="button" className="library-primary" onClick={reset}>
            Nova reserva
          </button>
          <button type="button" onClick={() => props.onGoTo("reservas")}>
            Ver reservas
          </button>
        </div>
      </AgentMessage>
    );
  }

  return (
    <JourneyFrame
      title="Reserva"
      steps={["Leitor", "Livro", "Confirmação"]}
      activeStep={step}
      onExit={() => props.onGoTo("balcao")}
      onRestart={reset}
      aside={aside}
    >
      <ChatScroll>
        {messages.map(message =>
          message.role === "agent" ? (
            <AgentMessage key={message.id}>{message.text}</AgentMessage>
          ) : (
            <UserMessage key={message.id}>{message.text}</UserMessage>
          )
        )}
        {panel}
      </ChatScroll>
    </JourneyFrame>
  );
}

function ReservationPickupJourney({
  props,
  reservationId,
}: {
  props: ServiceDeskProps;
  reservationId: number;
}) {
  const service = props.service ?? supabaseLibraryService;
  const reservation = props.reservations.find(
    row => Number(row.id) === reservationId
  );
  const book = reservation
    ? props.books.find(row => Number(row.id) === Number(reservation.livro_id))
    : null;
  const available = book
    ? props.copies.filter(
        copy =>
          Number(copy.livro_id) === Number(book.id) &&
          copy.situacao === "DISPONIVEL" &&
          copy.ativo !== false
      )
    : [];
  const [selectedCopy, setSelectedCopy] = useState<number | null>(
    available[0]?.id ?? null
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [done, setDone] = useState<{ code: string; due: string } | null>(null);

  useEffect(() => {
    if (selectedCopy === null && available[0])
      setSelectedCopy(Number(available[0].id));
  }, [available, selectedCopy]);

  const confirmPickup = async () => {
    if (!reservation || selectedCopy === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await service.retirarReserva(
        reservation.id!,
        selectedCopy,
        props.config.prazo_padrao_dias
      );
      const loan = result.emprestimo;
      setDone({
        code: String(loan?.codigo || `#${loan?.id || "—"}`),
        due: String(loan?.prazo_devolucao || "—"),
      });
      props.onNotice({ kind: "ok", text: "Retirada da reserva registrada." });
      await props.onReload();
    } catch (err) {
      const friendly = friendlyError(err);
      setError(friendly);
      props.onNotice({ kind: "error", text: friendly.title });
    } finally {
      setBusy(false);
    }
  };

  const title = String(book?.titulo || props.bookTitle(reservation?.livro_id));
  const reader = reservation
    ? props.readerName(reservation.leitor_id) ||
      `Leitor #${reservation.leitor_id}`
    : "Leitor não encontrado";
  const aside = (
    <>
      <div className="library-aside-heading">
        <span>Ficha da retirada</span>
        <Badge tone={done ? "green" : "blue"}>
          {done ? "Concluída" : "Aguardando confirmação"}
        </Badge>
      </div>
      <div className="library-reader-mini">
        <strong>{reader}</strong>
        <small>Reserva #{reservationId}</small>
        <small>{title}</small>
      </div>
      <div className="library-aside-section">
        <span>Prazo</span>
        <p className="library-aside-empty">
          {props.config.prazo_padrao_dias} dias após a retirada.
        </p>
      </div>
    </>
  );
  let panel: ReactNode;
  if (!reservation || !book) {
    panel = (
      <AgentMessage prompt>
        <p>
          Não encontrei a reserva ou a obra correspondente. Atualize a lista de
          reservas e tente novamente.
        </p>
        <button
          type="button"
          className="library-primary"
          onClick={() => props.onGoTo("reservas")}
        >
          Voltar para reservas
        </button>
      </AgentMessage>
    );
  } else if (done) {
    panel = (
      <AgentMessage prompt>
        <div className="library-receipt">
          <span className="library-receipt-icon" aria-hidden="true">
            <Check size={20} />
          </span>
          <div>
            <span>RETIRADA REGISTRADA</span>
            <strong>{title}</strong>
            <small>
              Empréstimo: {done.code} · devolução: {formatDateBR(done.due)}
            </small>
          </div>
        </div>
        <p className="library-hint">
          A reserva foi encerrada e o exemplar ficou vinculado ao novo
          empréstimo.
        </p>
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            onClick={() => props.onGoTo("reservas")}
          >
            Ver reservas
          </button>
          <button type="button" onClick={() => props.onGoTo("balcao")}>
            Voltar ao balcão
          </button>
        </div>
      </AgentMessage>
    );
  } else {
    panel = (
      <AgentMessage prompt>
        <p>
          Encontrei a reserva de <strong>{reader}</strong> para{" "}
          <strong>“{title}”</strong>. Qual exemplar foi entregue?
        </p>
        {available.length ? (
          <div className="library-choice-list">
            {available.map(copy => (
              <Choice
                key={copy.id}
                title={String(copy.codigo || `Exemplar #${copy.id}`)}
                subtitle={
                  copy.codigo_tombo
                    ? `Tombo ${copy.codigo_tombo}`
                    : "Exemplar disponível"
                }
                meta={
                  selectedCopy === copy.id
                    ? "Selecionado para retirada"
                    : "Disponível"
                }
                icon={<BookOpen size={16} />}
                onClick={() => setSelectedCopy(Number(copy.id))}
              />
            ))}
          </div>
        ) : (
          <div className="library-issue library-issue--warning">
            <div className="library-issue-head">
              <span className="library-issue-icon">
                <CircleAlert size={16} />
              </span>
              <strong>Nenhum exemplar disponível</strong>
            </div>
            <p>
              A reserva está liberada, mas o exemplar ainda não está disponível.
              Atualize o acervo antes de registrar a retirada.
            </p>
          </div>
        )}
        {error && (
          <ErrorCard
            error={error}
            busy={busy}
            onDismiss={() => setError(null)}
          />
        )}
        <div className="library-msg-actions">
          <button
            type="button"
            className="library-primary"
            disabled={busy || selectedCopy === null}
            onClick={() => void confirmPickup()}
          >
            <Check size={15} /> Confirmar retirada
          </button>
          <button type="button" onClick={() => props.onGoTo("reservas")}>
            Cancelar
          </button>
        </div>
      </AgentMessage>
    );
  }
  return (
    <JourneyFrame
      title="Retirada de reserva"
      steps={["Reserva", "Exemplar", "Confirmação"]}
      activeStep={done ? 3 : 2}
      onExit={() => props.onGoTo("reservas")}
      onRestart={() => props.onGoTo("reservas")}
      aside={aside}
    >
      <ChatScroll>{panel}</ChatScroll>
    </JourneyFrame>
  );
}

function ReturnJourney({
  props,
  initialLoanId,
  initialReaderId,
  onSwitch,
}: {
  props: ServiceDeskProps;
  initialLoanId?: number | null;
  initialReaderId?: number | null;
  onSwitch?: () => void;
}) {
  const service = props.service ?? supabaseLibraryService;
  const openForReader = initialReaderId
    ? props.loans.filter(
        loan =>
          Number(loan.leitor_id) === Number(initialReaderId) &&
          OPEN_STATUS.includes(String(loan.status)) &&
          pendingItemsOf(loan, props.loanItems).length > 0
      )
    : [];
  const initialLoan =
    props.loans.find(loan => Number(loan.id) === Number(initialLoanId)) ??
    (openForReader.length === 1 ? openForReader[0] : null);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: "agent",
      text: initialLoan
        ? `Vamos devolver o empréstimo ${initialLoan.codigo || `#${initialLoan.id}`} de ${props.readerName(initialLoan.leitor_id)}. Confira os exemplares que estão voltando.`
        : "Vamos registrar uma devolução. De quem é o empréstimo? Digite o nome do leitor ou o código do empréstimo.",
    },
  ]);
  const [phase, setPhase] = useState<"search" | "items" | "done">(
    initialLoan ? "items" : "search"
  );
  const [term, setTerm] = useState("");
  const [loan, setLoan] = useState<Row | null>(initialLoan);
  const [items, setItems] = useState<number[]>(
    initialLoan
      ? pendingItemsOf(initialLoan, props.loanItems).map(item =>
          Number(item.id)
        )
      : []
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [result, setResult] = useState<{
    itens: number;
    remaining: number;
  } | null>(null);
  const nextId = useRef(2);

  const openLoans = props.loans.filter(
    row =>
      OPEN_STATUS.includes(String(row.status)) &&
      pendingItemsOf(row, props.loanItems).length > 0
  );
  const query = term.trim().toLowerCase();
  const filtered = openLoans.filter(row =>
    `${row.codigo ?? ""} ${props.readerName(row.leitor_id)}`
      .toLowerCase()
      .includes(query)
  );
  const pending = loan ? pendingItemsOf(loan, props.loanItems) : [];

  const pickLoan = (row: Row) => {
    setLoan(row);
    setItems(pendingItemsOf(row, props.loanItems).map(item => Number(item.id)));
    setPhase("items");
    setMessages(current => [
      ...current,
      {
        id: nextId.current++,
        role: "user",
        text: `${row.codigo || `Empréstimo #${row.id}`} — ${props.readerName(row.leitor_id)}`,
      },
      {
        id: nextId.current++,
        role: "agent",
        text: `Empréstimo ${row.codigo || `#${row.id}`}, prazo ${formatDateBR(row.prazo_devolucao)}. Confira os exemplares que estão voltando.`,
      },
    ]);
  };

  const confirm = async () => {
    if (!loan || !items.length) return;
    setBusy(true);
    setError(null);
    try {
      const data = await service.registrarDevolucao(Number(loan.id), items);
      const remaining = pending.length - data.itens_devolvidos;
      setResult({ itens: data.itens_devolvidos, remaining });
      setPhase("done");
      setMessages(current => [
        ...current,
        {
          id: nextId.current++,
          role: "agent",
          text: `${data.itens_devolvidos} exemplar${data.itens_devolvidos > 1 ? "es" : ""} devolvido${data.itens_devolvidos > 1 ? "s" : ""}${remaining > 0 ? `. O empréstimo segue aberto com ${remaining} item(ns) pendente(s).` : ". Empréstimo encerrado e exemplares liberados no acervo."}`,
        },
      ]);
      props.onNotice({
        kind: "ok",
        text: `${data.itens_devolvidos} item(ns) devolvido(s).`,
      });
      await props.onReload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPhase("search");
    setTerm("");
    setLoan(null);
    setItems([]);
    setResult(null);
    setError(null);
    setMessages([
      {
        id: nextId.current++,
        role: "agent",
        text: "Nova devolução. De quem é o empréstimo?",
      },
    ]);
  };

  return (
    <JourneyFrame
      title="Devolução"
      steps={["Empréstimo", "Exemplares", "Confirmação"]}
      activeStep={phase === "done" ? 3 : phase === "items" ? 2 : 1}
      onExit={() => props.onGoTo("balcao")}
      onRestart={reset}
    >
      <ChatScroll>
        {messages.map(message =>
          message.role === "agent" ? (
            <AgentMessage key={message.id}>{message.text}</AgentMessage>
          ) : (
            <UserMessage key={message.id}>{message.text}</UserMessage>
          )
        )}
        {phase === "search" && (
          <AgentMessage prompt>
            <p>De quem é o empréstimo?</p>
            <label className="library-search-field">
              <Search size={16} aria-hidden="true" />
              <input
                value={term}
                onChange={event => setTerm(event.target.value)}
                placeholder="Nome do leitor ou código do empréstimo"
                aria-label="Buscar empréstimo por leitor ou código"
                autoComplete="off"
              />
            </label>
            {openLoans.length === 0 && (
              <p className="library-hint">
                Nenhum empréstimo aberto com itens pendentes. Tudo em dia por
                aqui.
              </p>
            )}
            {filtered.length > 0 && (
              <div className="library-choice-list">
                {filtered.slice(0, 8).map(row => (
                  <button
                    type="button"
                    className="library-choice"
                    key={row.id}
                    onClick={() => pickLoan(row)}
                  >
                    <span className="library-choice-icon" aria-hidden="true">
                      <BookOpen size={16} />
                    </span>
                    <span className="library-choice-body">
                      <strong>
                        {props.readerName(row.leitor_id) || "Leitor"}
                      </strong>
                      <small>
                        {row.codigo || `Empréstimo #${row.id}`} · prazo{" "}
                        {formatDateBR(row.prazo_devolucao)}
                      </small>
                      <em>
                        {pendingItemsOf(row, props.loanItems).length}{" "}
                        exemplar(es) pendente(s)
                      </em>
                    </span>
                    {isOverdue(row.prazo_devolucao) ? (
                      <Badge tone="red">
                        {daysLate(row.prazo_devolucao)}d atraso
                      </Badge>
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                ))}
              </div>
            )}
            {filtered.length === 0 && openLoans.length > 0 && (
              <p className="library-hint">
                Nenhum empréstimo corresponde à busca.
              </p>
            )}
          </AgentMessage>
        )}
        {phase === "items" && loan && (
          <AgentMessage prompt>
            <p>Confira os exemplares que estão voltando:</p>
            <div className="library-return-items">
              {pending.map(item => {
                const copy = props.copies.find(
                  row => Number(row.id) === Number(item.exemplar_id)
                );
                return (
                  <label className="library-check" key={item.id}>
                    <input
                      type="checkbox"
                      checked={items.includes(Number(item.id))}
                      onChange={event =>
                        setItems(current =>
                          event.target.checked
                            ? [...current, Number(item.id)]
                            : current.filter(id => id !== Number(item.id))
                        )
                      }
                    />
                    <span>
                      {copy ? copyLabel(copy) : `Exemplar #${item.exemplar_id}`}{" "}
                      · {copy ? props.bookTitle(copy.livro_id) : "Obra"}
                    </span>
                  </label>
                );
              })}
            </div>
            {error && (
              <ErrorCard
                error={error}
                busy={busy}
                onDismiss={() => setError(null)}
              />
            )}
            <div className="library-msg-actions">
              <button
                type="button"
                className="library-primary"
                disabled={busy || !items.length}
                onClick={() => void confirm()}
              >
                <Check size={15} /> Confirmar devolução
              </button>
              <button type="button" onClick={reset}>
                Escolher outro empréstimo
              </button>
            </div>
          </AgentMessage>
        )}
        {phase === "done" && result && (
          <AgentMessage prompt>
            <div className="library-receipt">
              <span className="library-receipt-icon" aria-hidden="true">
                <Check size={20} />
              </span>
              <div>
                <span>Devolução registrada</span>
                <strong>
                  {result.itens} exemplar{result.itens > 1 ? "es" : ""}
                </strong>
                <small>
                  {result.remaining > 0
                    ? `${result.remaining} item(ns) ainda pendente(s)`
                    : "Empréstimo encerrado"}
                </small>
              </div>
            </div>
            <div className="library-msg-actions">
              <button type="button" className="library-primary" onClick={reset}>
                Nova devolução
              </button>
              <button type="button" onClick={() => props.onGoTo("emprestimos")}>
                Ver empréstimos
              </button>
              {onSwitch && (
                <button type="button" onClick={onSwitch}>
                  Voltar ao balcão
                </button>
              )}
            </div>
          </AgentMessage>
        )}
      </ChatScroll>
    </JourneyFrame>
  );
}

// ---------------------------------------------------------------------------
// Jornada de renovação
// ---------------------------------------------------------------------------

function RenewJourney({
  props,
  onSwitchToReturn,
}: {
  props: ServiceDeskProps;
  onSwitchToReturn: (loanId: number) => void;
}) {
  const service = props.service ?? supabaseLibraryService;
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: "agent",
      text: "Vamos renovar um empréstimo. Digite o nome do leitor ou o código do empréstimo.",
    },
  ]);
  const [phase, setPhase] = useState<"search" | "confirm" | "done">("search");
  const [term, setTerm] = useState("");
  const [loan, setLoan] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [result, setResult] = useState<{
    prazo: string | null;
    renovacoes: number;
  } | null>(null);
  const nextId = useRef(2);
  const max = maxRenewals(props.config);
  const dias = defaultLoanDays(props.config);
  const openLoans = props.loans.filter(row =>
    OPEN_STATUS.includes(String(row.status))
  );
  const query = term.trim().toLowerCase();
  const filtered = openLoans.filter(row =>
    `${row.codigo ?? ""} ${props.readerName(row.leitor_id)}`
      .toLowerCase()
      .includes(query)
  );

  const pickLoan = (row: Row) => {
    setLoan(row);
    setError(null);
    const late = isOverdue(row.prazo_devolucao);
    const used = Number(row.renovacoes || 0);
    setMessages(current => [
      ...current,
      {
        id: nextId.current++,
        role: "user",
        text: `${row.codigo || `Empréstimo #${row.id}`} — ${props.readerName(row.leitor_id)}`,
      },
    ]);
    if (late) {
      setError({
        title: "Empréstimo vencido não pode ser renovado",
        detail: `O prazo terminou em ${formatDateBR(row.prazo_devolucao)} (${daysLate(row.prazo_devolucao)} dia(s) de atraso). A renovação só vale para empréstimos dentro do prazo.`,
        solution:
          "Registre a devolução dos exemplares e, se o leitor quiser continuar com a obra, faça um novo empréstimo em seguida.",
        action: "devolver",
        permission: false,
      });
      setPhase("confirm");
      return;
    }
    if (used >= max) {
      setError({
        title: "Limite de renovações atingido",
        detail: `Esta obra já foi renovada ${used} vez(es), que é o máximo configurado pela Biblioteca.`,
        solution:
          "Registre a devolução e faça um novo empréstimo, respeitando o limite de exemplares do leitor.",
        action: "devolver",
        permission: false,
      });
      setPhase("confirm");
      return;
    }
    setPhase("confirm");
    setMessages(current => [
      ...current,
      {
        id: nextId.current++,
        role: "agent",
        text: `Empréstimo ${row.codigo || `#${row.id}`} de ${props.readerName(row.leitor_id)}. Hoje o prazo vai até ${formatDateBR(row.prazo_devolucao)} e já foram usadas ${used} de ${max} renovação(ões).`,
      },
    ]);
  };

  const confirm = async () => {
    if (!loan) return;
    setBusy(true);
    setError(null);
    try {
      const data = await service.renovarEmprestimo(Number(loan.id), dias);
      const renovacoes = Number(
        data.renovacoes ?? Number(loan.renovacoes || 0) + 1
      );
      setResult({
        prazo: (data.prazo_devolucao as string | undefined) ?? null,
        renovacoes,
      });
      setPhase("done");
      setMessages(current => [
        ...current,
        {
          id: nextId.current++,
          role: "agent",
          text: `Renovado até ${formatDateBR((data.prazo_devolucao as string | undefined) ?? null)}. Agora são ${renovacoes} de ${max} renovações usadas.`,
        },
      ]);
      props.onNotice({
        kind: "ok",
        text: "Empréstimo renovado com auditoria.",
      });
      await props.onReload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPhase("search");
    setTerm("");
    setLoan(null);
    setError(null);
    setResult(null);
    setMessages([
      {
        id: nextId.current++,
        role: "agent",
        text: "Nova renovação. De quem é o empréstimo?",
      },
    ]);
  };

  return (
    <JourneyFrame
      title="Renovação"
      steps={["Empréstimo", "Confirmação"]}
      activeStep={phase === "done" ? 2 : 1}
      onExit={() => props.onGoTo("balcao")}
      onRestart={reset}
    >
      <ChatScroll>
        {messages.map(message =>
          message.role === "agent" ? (
            <AgentMessage key={message.id}>{message.text}</AgentMessage>
          ) : (
            <UserMessage key={message.id}>{message.text}</UserMessage>
          )
        )}
        {phase === "search" && (
          <AgentMessage prompt>
            <p>Qual empréstimo vamos renovar?</p>
            <label className="library-search-field">
              <Search size={16} aria-hidden="true" />
              <input
                value={term}
                onChange={event => setTerm(event.target.value)}
                placeholder="Nome do leitor ou código do empréstimo"
                aria-label="Buscar empréstimo para renovação"
                autoComplete="off"
              />
            </label>
            {filtered.length > 0 && (
              <div className="library-choice-list">
                {filtered.slice(0, 8).map(row => (
                  <button
                    type="button"
                    className="library-choice"
                    key={row.id}
                    onClick={() => pickLoan(row)}
                  >
                    <span className="library-choice-icon" aria-hidden="true">
                      <Clock3 size={16} />
                    </span>
                    <span className="library-choice-body">
                      <strong>
                        {props.readerName(row.leitor_id) || "Leitor"}
                      </strong>
                      <small>
                        {row.codigo || `Empréstimo #${row.id}`} · prazo{" "}
                        {formatDateBR(row.prazo_devolucao)}
                      </small>
                      <em>
                        {Number(row.renovacoes || 0)} de {max} renovação(ões)
                        usadas
                      </em>
                    </span>
                    {isOverdue(row.prazo_devolucao) ? (
                      <Badge tone="red">Vencido</Badge>
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                ))}
              </div>
            )}
            {!filtered.length && (
              <p className="library-hint">
                Nenhum empréstimo em aberto corresponde à busca.
              </p>
            )}
          </AgentMessage>
        )}
        {phase === "confirm" && loan && (
          <AgentMessage prompt>
            {error ? (
              <ErrorCard
                error={error}
                busy={busy}
                onAction={action =>
                  action === "devolver" && onSwitchToReturn(Number(loan.id))
                }
                onDismiss={() => setPhase("search")}
              />
            ) : (
              <>
                <p>
                  Posso renovar por mais {dias} dias. O novo prazo fica para{" "}
                  <strong>
                    {formatDateBR(
                      addDaysISO(
                        dias,
                        (isOverdue(loan.prazo_devolucao)
                          ? null
                          : parseDateOnly(loan.prazo_devolucao)) ?? new Date()
                      )
                    )}
                  </strong>
                  .
                </p>
                <p className="library-hint">
                  Renovação {Number(loan.renovacoes || 0) + 1} de {max}{" "}
                  permitidas.
                </p>
                <div className="library-msg-actions">
                  <button
                    type="button"
                    className="library-primary"
                    disabled={busy}
                    onClick={() => void confirm()}
                  >
                    <Check size={15} /> Confirmar renovação
                  </button>
                  <button type="button" onClick={reset}>
                    Escolher outro
                  </button>
                </div>
              </>
            )}
          </AgentMessage>
        )}
        {phase === "done" && result && (
          <AgentMessage prompt>
            <div className="library-receipt">
              <span className="library-receipt-icon" aria-hidden="true">
                <Check size={20} />
              </span>
              <div>
                <span>Empréstimo renovado</span>
                <strong>Até {formatDateBR(result.prazo)}</strong>
                <small>
                  {result.renovacoes} de {max} renovações usadas
                </small>
              </div>
            </div>
            <div className="library-msg-actions">
              <button type="button" className="library-primary" onClick={reset}>
                Nova renovação
              </button>
              <button type="button" onClick={() => props.onGoTo("emprestimos")}>
                Ver empréstimos
              </button>
            </div>
          </AgentMessage>
        )}
      </ChatScroll>
    </JourneyFrame>
  );
}

// ---------------------------------------------------------------------------
// Balcão e roteamento das jornadas
// ---------------------------------------------------------------------------

export function LibraryServiceDesk(props: ServiceDeskProps) {
  const [journey, setJourney] = useState<{
    type: JourneyType;
    readerId?: number | null;
    loanId?: number | null;
    reservationId?: number | null;
    context?: LibraryJourneyContext | null;
  } | null>(null);
  const [savedJourney, setSavedJourney] =
    useState<LibraryJourneyContext | null>(
      () => props.journeyContext ?? loadLibraryJourney()
    );
  const requestId = props.request?.id;

  useEffect(() => {
    if (!props.request) return;
    setJourney({
      type: props.request.type,
      readerId: props.request.readerId ?? null,
      loanId: props.request.loanId ?? null,
      reservationId: props.request.reservationId ?? null,
      context: props.request.context ?? null,
    });
    props.onRequestHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  const navigate = (tab: string) => {
    setJourney(null);
    props.onGoTo(tab);
  };
  const startJourney = (next: {
    type: JourneyType;
    readerId?: number | null;
    loanId?: number | null;
    reservationId?: number | null;
    context?: LibraryJourneyContext | null;
  }) => setJourney(next);
  const resumeJourney = () => {
    if (!savedJourney) return;
    startJourney({
      type: savedJourney.type as JourneyType,
      readerId: Number(savedJourney.ids.leitorId ?? 0) || null,
      context: savedJourney,
    });
  };
  const deskProps: ServiceDeskProps = {
    ...props,
    journeyContext: journey
      ? (journey.context ??
        (journey.type === "emprestimo" ? null : savedJourney))
      : savedJourney,
    onJourneyContextChange: context => setSavedJourney(context),
    onGoTo: navigate,
  };

  if (journey) {
    if (journey.type === "leitor") {
      return (
        <ReaderJourney
          key={`reader-${journey.readerId ?? "novo"}`}
          props={deskProps}
          initialReaderId={journey.readerId ?? null}
        />
      );
    }
    if (journey.type === "emprestimo") {
      return (
        <LoanJourney
          key={`loan-${journey.readerId ?? "novo"}`}
          props={deskProps}
          initialReaderId={journey.readerId ?? null}
        />
      );
    }
    if (journey.type === "reserva") {
      return (
        <ReservationJourney
          key={`reservation-${journey.readerId ?? "novo"}`}
          props={deskProps}
          initialReaderId={journey.readerId ?? null}
        />
      );
    }
    if (journey.type === "retirada_reserva" && journey.reservationId) {
      return (
        <ReservationPickupJourney
          key={`reservation-pickup-${journey.reservationId}`}
          props={deskProps}
          reservationId={journey.reservationId}
        />
      );
    }
    if (journey.type === "devolucao") {
      return (
        <ReturnJourney
          key={`return-${journey.loanId ?? journey.readerId ?? "novo"}`}
          props={deskProps}
          initialLoanId={journey.loanId ?? null}
          initialReaderId={journey.readerId ?? null}
          onSwitch={() => setJourney(null)}
        />
      );
    }
    return (
      <RenewJourney
        key={`renew-${journey.loanId ?? "novo"}`}
        props={deskProps}
        onSwitchToReturn={loanId => setJourney({ type: "devolucao", loanId })}
      />
    );
  }

  const openLoans = props.loans.filter(loan =>
    OPEN_STATUS.includes(String(loan.status))
  );
  const lateLoans = openLoans.filter(loan => isOverdue(loan.prazo_devolucao));
  const available = props.copies.filter(
    copy => copy.situacao === "DISPONIVEL" && copy.ativo !== false
  ).length;
  const reserved = props.reservations.filter(row =>
    ACTIVE_RESERVATION.includes(String(row.status ?? "").toUpperCase())
  ).length;

  return (
    <section
      className="library-desk"
      aria-label="Balcão de atendimento da Biblioteca"
    >
      <div className="library-desk-hero">
        <span className="library-desk-agent" aria-hidden="true">
          <Sparkles size={22} />
        </span>
        <div>
          <span className="library-page-kicker">Balcão de atendimento</span>
          <h1>Oi, {firstName(props.userName)}. O que vamos resolver?</h1>
          <p>
            Eu conduzo o atendimento conversando com você: pergunto um dado por
            vez, confiro as regras da Biblioteca e gravo tudo no sistema. Quando
            algo impedir, explico o motivo e já ofereço o caminho para resolver.
          </p>
        </div>
      </div>

      {savedJourney &&
        savedJourney.status !== "concluida" &&
        savedJourney.status !== "cancelada" &&
        savedJourney.type === "emprestimo" && (
          <div className="library-issue library-issue--warning">
            <div className="library-issue-head">
              <span className="library-issue-icon" aria-hidden="true">
                <Clock3 size={16} />
              </span>
              <strong>Você tem um atendimento em andamento</strong>
            </div>
            <p>
              {savedJourney.ids.leitorId
                ? "O leitor já foi identificado e o atendimento pode continuar de onde parou."
                : "A jornada foi pausada antes da identificação do leitor."}
            </p>
            <button
              type="button"
              className="library-primary"
              onClick={resumeJourney}
            >
              Retomar atendimento
            </button>
          </div>
        )}

      <div className="library-journey-grid">
        <button
          type="button"
          className="library-journey-card"
          onClick={() => startJourney({ type: "leitor" })}
        >
          <span className="library-journey-icon" aria-hidden="true">
            <UserRound size={20} />
          </span>
          <span className="library-journey-body">
            <strong>Atender um leitor</strong>
            <small>
              Localizo a pessoa, confiro inscrição, atrasos e bloqueios e
              conduzo a solução.
            </small>
            <em>Leitor → situação → solução ou encaminhamento</em>
          </span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="library-journey-card is-primary"
          onClick={() => startJourney({ type: "emprestimo" })}
        >
          <span className="library-journey-icon" aria-hidden="true">
            <BookOpen size={20} />
          </span>
          <span className="library-journey-body">
            <strong>Iniciar um empréstimo</strong>
            <small>
              Identifico o leitor, confiro restrições, busco o livro e
              oficializo a retirada.
            </small>
            <em>Leitor → livro → prazo → confirmação</em>
          </span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="library-journey-card"
          onClick={() => startJourney({ type: "reserva" })}
        >
          <span className="library-journey-icon" aria-hidden="true">
            <CalendarDays size={20} />
          </span>
          <span className="library-journey-body">
            <strong>Reservar um livro</strong>
            <small>
              Identifico o leitor, consulto a fila e registro a reserva quando a
              obra estiver indisponível.
            </small>
            <em>Leitor → livro → confirmação</em>
          </span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="library-journey-card"
          onClick={() => startJourney({ type: "devolucao" })}
        >
          <span className="library-journey-icon" aria-hidden="true">
            <RotateCcw size={20} />
          </span>
          <span className="library-journey-body">
            <strong>Registrar uma devolução</strong>
            <small>
              Encontro o empréstimo, confiro os exemplares e libero o acervo.
            </small>
            <em>Empréstimo → exemplares → confirmação</em>
          </span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="library-journey-card"
          onClick={() => startJourney({ type: "renovacao" })}
        >
          <span className="library-journey-icon" aria-hidden="true">
            <Clock3 size={20} />
          </span>
          <span className="library-journey-body">
            <strong>Renovar um empréstimo</strong>
            <small>
              Confiro prazo e limite de renovações antes de estender a
              devolução.
            </small>
            <em>Empréstimo → confirmação</em>
          </span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="library-desk-grid">
        <article className="library-desk-card">
          <header>
            <span className="section-kicker">Agora na Biblioteca</span>
            <h2>Situação do dia</h2>
          </header>
          <div className="library-desk-stats">
            <span>
              <strong>{openLoans.length}</strong>
              <small>empréstimos abertos</small>
            </span>
            <span className={lateLoans.length ? "is-alert" : ""}>
              <strong>{lateLoans.length}</strong>
              <small>em atraso</small>
            </span>
            <span>
              <strong>{available}</strong>
              <small>exemplares disponíveis</small>
            </span>
            <span>
              <strong>{reserved}</strong>
              <small>reservas ativas</small>
            </span>
          </div>
        </article>
        <article className="library-desk-card">
          <header>
            <span className="section-kicker">Como funciona</span>
            <h2>Conversa, não formulário</h2>
          </header>
          <ul className="library-desk-rules">
            <li>
              <Check size={15} aria-hidden="true" /> Uma pergunta por vez, com
              busca assistida.
            </li>
            <li>
              <Check size={15} aria-hidden="true" /> Restrição explicada com
              solução e atalho na própria tela.
            </li>
            <li>
              <Check size={15} aria-hidden="true" /> Cada confirmação grava no
              banco com auditoria.
            </li>
          </ul>
        </article>
      </div>
    </section>
  );
}

export default LibraryServiceDesk;
