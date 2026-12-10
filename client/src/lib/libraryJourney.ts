// Jornadas de atendimento da Biblioteca: regras de conversa, checagem de
// restrições e mensagens amigáveis com solução e atalho.
//
// A ideia central é que o balcão não seja um formulário: o sistema pergunta,
// confere as regras de circulação e, quando algo impede o empréstimo, explica
// em linguagem simples o que aconteceu, como resolver e oferece o caminho
// direto para resolver na mesma tela.

export type LibraryConfig = {
  prazo_padrao_dias?: number | null;
  prazo_maximo_dias?: number | null;
  renovacoes_maximas?: number | null;
  limite_livros_por_leitor?: number | null;
  permite_reserva?: boolean | null;
};

export type LibraryJourneyType =
  | "emprestimo"
  | "devolucao"
  | "renovacao"
  | "reserva"
  | "retirada_reserva"
  | "leitor"
  | "bloqueio"
  | "inventario";

export type LibraryJourneyStatus =
  | "aguardando_entrada"
  | "consultando"
  | "restricao_encontrada"
  | "aguardando_confirmacao"
  | "executando"
  | "concluida"
  | "falha_recuperavel"
  | "cancelada";

export type LibraryJourneyEventName =
  | "iniciada"
  | "etapa_concluida"
  | "restricao_exibida"
  | "solucao_iniciada"
  | "navegacao"
  | "retomada"
  | "confirmacao_exibida"
  | "confirmacao_aceita"
  | "confirmacao_cancelada"
  | "sucesso"
  | "erro"
  | "abandono";

export type LibraryJourneyEvent = {
  name: LibraryJourneyEventName;
  at: string;
  step?: string;
  detail?: string;
};

export type LibraryJourneyContext = {
  journeyId: string;
  type: LibraryJourneyType;
  origin: string;
  operatorId: string | null;
  step: string;
  ids: Record<string, number | string | null>;
  data: Record<string, unknown>;
  restrictions: string[];
  confirmations: string[];
  queryVersion: string | null;
  status: LibraryJourneyStatus;
  expiresAt: string;
  events: LibraryJourneyEvent[];
};

export function createLibraryJourney(
  type: LibraryJourneyType,
  origin: string,
  options: {
    journeyId?: string;
    operatorId?: string | null;
    now?: Date;
    ttlMinutes?: number;
  } = {}
): LibraryJourneyContext {
  const now = options.now ?? new Date();
  const ttl = Math.max(5, options.ttlMinutes ?? 120);
  const journeyId =
    options.journeyId ??
    `bib-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
  const context: LibraryJourneyContext = {
    journeyId,
    type,
    origin,
    operatorId: options.operatorId ?? null,
    step: "inicio",
    ids: {},
    data: {},
    restrictions: [],
    confirmations: [],
    queryVersion: null,
    status: "aguardando_entrada",
    expiresAt: new Date(now.getTime() + ttl * 60_000).toISOString(),
    events: [],
  };
  return recordLibraryJourneyEvent(context, "iniciada", { at: now });
}

export function recordLibraryJourneyEvent(
  context: LibraryJourneyContext,
  name: LibraryJourneyEventName,
  details: { step?: string; detail?: string; at?: Date } = {}
): LibraryJourneyContext {
  const event: LibraryJourneyEvent = {
    name,
    at: (details.at ?? new Date()).toISOString(),
    ...(details.step ? { step: details.step } : {}),
    ...(details.detail ? { detail: details.detail } : {}),
  };
  return { ...context, events: [...context.events, event] };
}

export function updateLibraryJourney(
  context: LibraryJourneyContext,
  patch: Partial<
    Pick<
      LibraryJourneyContext,
      | "step"
      | "ids"
      | "data"
      | "restrictions"
      | "confirmations"
      | "queryVersion"
      | "status"
    >
  >,
  event?: LibraryJourneyEventName
): LibraryJourneyContext {
  const next = { ...context, ...patch };
  return event
    ? recordLibraryJourneyEvent(next, event, { step: patch.step })
    : next;
}

export function isLibraryJourneyExpired(
  context: LibraryJourneyContext,
  now: Date = new Date()
): boolean {
  return new Date(context.expiresAt).getTime() <= now.getTime();
}

export function serializeLibraryJourney(
  context: LibraryJourneyContext
): string {
  return JSON.stringify(context);
}

export function restoreLibraryJourney(
  serialized: string,
  now: Date = new Date()
): LibraryJourneyContext | null {
  try {
    const parsed = JSON.parse(serialized) as LibraryJourneyContext;
    if (
      !parsed ||
      typeof parsed.journeyId !== "string" ||
      typeof parsed.type !== "string" ||
      !Array.isArray(parsed.events) ||
      isLibraryJourneyExpired(parsed, now)
    ) {
      return null;
    }
    return recordLibraryJourneyEvent(parsed, "retomada", { at: now });
  } catch {
    return null;
  }
}

export const LIBRARY_JOURNEY_STORAGE_KEY = "matrixia:biblioteca:jornada-ativa";

export function saveLibraryJourney(context: LibraryJourneyContext): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(
    LIBRARY_JOURNEY_STORAGE_KEY,
    serializeLibraryJourney(context)
  );
}

export function loadLibraryJourney(
  now: Date = new Date()
): LibraryJourneyContext | null {
  if (typeof window === "undefined") return null;
  const serialized = window.sessionStorage.getItem(LIBRARY_JOURNEY_STORAGE_KEY);
  if (!serialized) return null;
  const context = restoreLibraryJourney(serialized, now);
  if (!context) window.sessionStorage.removeItem(LIBRARY_JOURNEY_STORAGE_KEY);
  return context;
}

export function clearLibraryJourney(): void {
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(LIBRARY_JOURNEY_STORAGE_KEY);
  }
}

export type ReaderSnapshot = {
  id: number;
  pessoaId: string | null;
  nome: string;
  cpf: string | null;
  carteirinha: string | null;
  tipo: string | null;
  status: string | null;
  ativos: number;
  atrasados: number;
  bloqueioAtivo: boolean;
  motivoBloqueio: string | null;
  limite: number;
};

export type ReaderIssueAction =
  | "devolver"
  | "reativar"
  | "resolver_bloqueio"
  | "criar_inscricao"
  | "abrir_cadastro";

export type ReaderIssue = {
  id: "inativa" | "bloqueio" | "atraso" | "limite";
  tone: "danger" | "warning";
  title: string;
  detail: string;
  solution: string;
  action: { id: ReaderIssueAction; label: string } | null;
};

export type ReaderCheck = {
  ok: boolean;
  issues: ReaderIssue[];
  ativos: number;
  atrasados: number;
  limite: number;
  /** Quantos exemplares ainda cabem no limite do leitor. */
  disponivel: number;
};

export type BlockRow = {
  id: number;
  motivo?: string | null;
  fim?: string | null;
  inicio?: string | null;
};

export type CopyRow = {
  id: number;
  livro_id: number;
  codigo?: string | null;
  codigo_tombo?: string | null;
  situacao?: string | null;
  ativo?: boolean | null;
};

export type BookRow = {
  id: number;
  titulo?: string | null;
  subtitulo?: string | null;
  isbn?: string | null;
  ano_publicacao?: number | null;
  ativo?: boolean | null;
};

export type ReservationRow = {
  id?: number;
  livro_id: number;
  leitor_id: number;
  status?: string | null;
  data_reserva?: string | null;
  data_expiracao?: string | null;
  observacoes?: string | null;
};

export type BookMatch = {
  book: BookRow;
  authors: string[];
  available: CopyRow[];
  total: number;
  loaned: number;
  reservedForOther: boolean;
};

export const DEFAULT_LOAN_DAYS = 14;
export const MAX_LOAN_DAYS = 30;

const ACTIVE_RESERVATION = new Set([
  "ATIVA",
  "AGUARDANDO_RETIRADA",
  "PENDENTE",
]);

export function activeReservationFor(
  reservations: ReservationRow[],
  livroId: number,
  leitorId: number
): ReservationRow | null {
  return (
    reservations.find(
      reservation =>
        Number(reservation.livro_id) === Number(livroId) &&
        Number(reservation.leitor_id) === Number(leitorId) &&
        ACTIVE_RESERVATION.has(String(reservation.status ?? "").toUpperCase())
    ) ?? null
  );
}

export function normalize(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function asNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loanLimit(
  config: LibraryConfig | null | undefined,
  fallback = 3
): number {
  const value = asNumber(config?.limite_livros_por_leitor, fallback);
  return value > 0 ? value : fallback;
}

export function defaultLoanDays(
  config: LibraryConfig | null | undefined
): number {
  const max = maxLoanDays(config);
  const value = Math.round(
    asNumber(config?.prazo_padrao_dias, DEFAULT_LOAN_DAYS)
  );
  return Math.min(Math.max(value, 1), max);
}

export function maxLoanDays(config: LibraryConfig | null | undefined): number {
  const value = asNumber(config?.prazo_maximo_dias, MAX_LOAN_DAYS);
  return value > 0 ? value : MAX_LOAN_DAYS;
}

export function clampLoanDays(
  days: number,
  config: LibraryConfig | null | undefined
): number {
  const max = maxLoanDays(config);
  const value = Math.round(asNumber(days, DEFAULT_LOAN_DAYS));
  return Math.min(Math.max(value, 1), max);
}

export function maxRenewals(config: LibraryConfig | null | undefined): number {
  return asNumber(config?.renovacoes_maximas, 0);
}

/** Converte o retorno de bib_detalhar_leitor/bib_buscar_pessoas em um retrato único. */
export function readerFromDetail(
  detail: Record<string, unknown>,
  config: LibraryConfig | null | undefined
): ReaderSnapshot {
  return {
    id: Number(detail.id ?? detail.leitor_id ?? 0),
    pessoaId: (detail.pessoa_id as string | undefined) ?? null,
    nome: String(detail.nome ?? detail.nome_exibicao ?? "Leitor"),
    cpf: (detail.cpf_mascarado as string | undefined) ?? null,
    carteirinha: (detail.codigo_carteirinha as string | undefined) ?? null,
    tipo: (detail.tipo_leitor as string | undefined) ?? null,
    status:
      String(detail.status ?? detail.leitor_status ?? "").toUpperCase() || null,
    ativos: asNumber(detail.exemplares_ativos ?? detail.emprestimos_ativos, 0),
    atrasados: asNumber(detail.atrasados, 0),
    bloqueioAtivo: detail.bloqueio_ativo === true,
    motivoBloqueio: (detail.motivo_bloqueio as string | undefined) ?? null,
    limite: asNumber(detail.limite_livros_por_leitor, loanLimit(config)),
  };
}

/**
 * Regras que a RPC de empréstimo aplica no banco, traduzidas para a conversa.
 * A ordem importa: primeiro o que impede de vez (inscrição/bloqueio), depois o
 * que o próprio balcão resolve na hora (atraso/limite).
 */
export function analyzeReader(
  reader: ReaderSnapshot,
  config?: LibraryConfig | null
): ReaderCheck {
  const issues: ReaderIssue[] = [];
  const limite = reader.limite > 0 ? reader.limite : loanLimit(config);
  const disponivel = Math.max(0, limite - reader.ativos);

  if (reader.status && reader.status !== "ATIVO") {
    issues.push({
      id: "inativa",
      tone: "danger",
      title: "A inscrição deste leitor está inativa",
      detail: `A carteirinha ${reader.carteirinha ? `(${reader.carteirinha}) ` : ""}de ${reader.nome} está com status ${statusLabel(reader.status)}. A política da biblioteca só permite empréstimos para inscrições ativas.`,
      solution:
        "Reative a inscrição do leitor. É uma ação registrada na auditoria e libera o empréstimo imediatamente.",
      action: { id: "reativar", label: "Reativar inscrição" },
    });
  }

  if (reader.bloqueioAtivo) {
    issues.push({
      id: "bloqueio",
      tone: "danger",
      title: "O leitor está com um bloqueio ativo",
      detail: reader.motivoBloqueio
        ? `Motivo registrado: ${reader.motivoBloqueio}`
        : "Há um bloqueio ativo que impede novas retiradas até ser resolvido.",
      solution:
        "Converse com o leitor, confirme que a pendência foi resolvida e registre a resolução do bloqueio. O sistema libera o empréstimo na sequência.",
      action: { id: "resolver_bloqueio", label: "Resolver bloqueio" },
    });
  }

  if (reader.atrasados > 0) {
    issues.push({
      id: "atraso",
      tone: "danger",
      title: `${reader.atrasados} empréstimo${reader.atrasados > 1 ? "s" : ""} em atraso`,
      detail: `Enquanto existir atraso, ${reader.nome} não pode retirar novos exemplares.`,
      solution:
        "Registre a devolução dos exemplares pendentes. Assim que o atraso zerar, o empréstimo é liberado automaticamente — sem abrir chamado.",
      action: { id: "devolver", label: "Registrar devolução agora" },
    });
  }

  if (disponivel <= 0) {
    issues.push({
      id: "limite",
      tone: "warning",
      title: `Limite de ${limite} exemplar${limite > 1 ? "es" : ""} atingido`,
      detail: `${reader.nome} já está com ${reader.ativos} exemplar${reader.ativos > 1 ? "es" : ""} em circulação.`,
      solution:
        "Devolva pelo menos um dos exemplares em uso para abrir espaço. O limite é da política da biblioteca e não pode ser contornado no balcão.",
      action: { id: "devolver", label: "Devolver um exemplar" },
    });
  }

  return {
    ok: issues.length === 0,
    issues,
    ativos: reader.ativos,
    atrasados: reader.atrasados,
    limite,
    disponivel,
  };
}

export function statusLabel(value: string | null | undefined): string {
  const labels: Record<string, string> = {
    ATIVO: "ativa",
    INATIVO: "inativa",
    SUSPENSO: "suspensa",
    ABERTO: "aberto",
    PARCIAL: "parcial",
    ATRASADO: "atrasado",
    DEVOLVIDO: "devolvido",
  };
  const key = String(value ?? "").toUpperCase();
  return (
    labels[key] ||
    (key ? key.replaceAll("_", " ").toLocaleLowerCase("pt-BR") : "—")
  );
}

export function describeReader(reader: ReaderSnapshot): string {
  const parts = [
    `${reader.ativos} de ${reader.limite} exemplar${reader.limite > 1 ? "es" : ""} em uso`,
  ];
  parts.push(
    reader.atrasados > 0 ? `${reader.atrasados} em atraso` : "nenhum atraso"
  );
  parts.push(reader.bloqueioAtivo ? "com bloqueio" : "sem bloqueio");
  return parts.join(" · ");
}

/** Data (ISO yyyy-mm-dd) a partir de hoje + dias, sem deslocamento de fuso. */
export function addDaysISO(days: number, base: Date = new Date()): string {
  const date = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return null;
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    12,
    0,
    0
  );
}

export function formatDateBR(value: string | null | undefined): string {
  const parsed = parseDateOnly(value);
  return parsed ? parsed.toLocaleDateString("pt-BR") : "—";
}

export function isOverdue(
  prazo: string | null | undefined,
  today: Date = new Date()
): boolean {
  const parsed = parseDateOnly(prazo);
  if (!parsed) return false;
  const reference = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    12,
    0,
    0
  );
  return parsed.getTime() < reference.getTime();
}

export function daysLate(
  prazo: string | null | undefined,
  today: Date = new Date()
): number {
  const parsed = parseDateOnly(prazo);
  if (!parsed) return 0;
  const reference = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    12,
    0,
    0
  );
  const diff = reference.getTime() - parsed.getTime();
  return diff > 0 ? Math.round(diff / 86_400_000) : 0;
}

export type FriendlyError = {
  title: string;
  detail: string;
  solution: string;
  action: ReaderIssueAction | null;
  permission: boolean;
};

const ERROR_RULES: { test: RegExp; error: FriendlyError }[] = [
  {
    test: /sem permiss[aã]o/i,
    error: {
      title: "Seu perfil não pode fazer esta operação",
      detail:
        "A Biblioteca restringe a circulação a usuários da Secretaria de Cultura e Turismo.",
      solution:
        "Peça ao responsável pela Biblioteca para liberar seu acesso em Governança. O atendimento pode continuar quando a permissão for concedida.",
      action: null,
      permission: true,
    },
  },
  {
    test: /bloqueio ativo/i,
    error: {
      title: "O leitor ainda está bloqueado",
      detail:
        "O bloqueio foi registrado depois da conferência e continua ativo.",
      solution:
        "Resolva o bloqueio na tela de bloqueios e tente confirmar de novo.",
      action: "resolver_bloqueio",
      permission: false,
    },
  },
  {
    test: /em atraso/i,
    error: {
      title: "Existe um empréstimo em atraso",
      detail: "O sistema só libera novas retiradas quando não há atraso.",
      solution:
        "Registre a devolução dos exemplares pendentes e confirme o empréstimo novamente.",
      action: "devolver",
      permission: false,
    },
  },
  {
    test: /limite de exemplares/i,
    error: {
      title: "O limite de exemplares foi atingido",
      detail:
        "O leitor já tem exemplares em circulação e o próximo passaria do limite configurado.",
      solution:
        "Devolva um exemplar antes de continuar. O limite é definido nas configurações da Biblioteca.",
      action: "devolver",
      permission: false,
    },
  },
  {
    test: /inscri[cç][aã]o do leitor n[aã]o est[aá] ativa/i,
    error: {
      title: "A inscrição não está ativa",
      detail: "A carteirinha precisa estar ativa para registrar o empréstimo.",
      solution: "Reative a inscrição do leitor e repita a operação.",
      action: "reativar",
      permission: false,
    },
  },
  {
    test: /n[aã]o existem ou n[aã]o est[aã]o dispon/i,
    error: {
      title: "O exemplar deixou de estar disponível",
      detail:
        "Outro atendimento pode ter emprestado o mesmo exemplar enquanto você escolhia.",
      solution: "Escolha outro exemplar do mesmo título ou outra obra.",
      action: null,
      permission: false,
    },
  },
  {
    test: /n[aã]o est[aã]o dispon[ií]veis para empr[eé]stimo/i,
    error: {
      title: "O exemplar não pode ser emprestado",
      detail:
        "O exemplar saiu do status disponível (emprestado, reservado ou inativo).",
      solution: "Volte à busca do acervo e escolha outro exemplar disponível.",
      action: null,
      permission: false,
    },
  },
  {
    test: /reserva ativa de outro leitor/i,
    error: {
      title: "Há uma reserva de outro leitor",
      detail: "A obra está reservada e a prioridade é de quem reservou.",
      solution:
        "Escolha outro título ou registre uma reserva para este leitor entrar na fila.",
      action: null,
      permission: false,
    },
  },
  {
    test: /empr[eé]stimo j[aá] est[aá] encerrado/i,
    error: {
      title: "Este empréstimo já foi encerrado",
      detail: "Todos os itens já foram devolvidos ou o registro foi cancelado.",
      solution:
        "Confira a lista de empréstimos abertos do leitor para escolher o registro correto.",
      action: null,
      permission: false,
    },
  },
  {
    test: /nenhum item pendente/i,
    error: {
      title: "Não há itens pendentes neste empréstimo",
      detail: "Os exemplares já voltaram para o acervo.",
      solution:
        "Atualize a lista de empréstimos para ver a situação atual do leitor.",
      action: null,
      permission: false,
    },
  },
  {
    test: /limite de renova[cç][oõ]es/i,
    error: {
      title: "O limite de renovações foi atingido",
      detail: "Esta obra já foi renovada o número máximo de vezes permitido.",
      solution:
        "Registre a devolução e, se necessário, faça um novo empréstimo para o leitor.",
      action: "devolver",
      permission: false,
    },
  },
  {
    test: /vencido ou encerrado n[aã]o pode ser renovado/i,
    error: {
      title: "Empréstimo vencido não pode ser renovado",
      detail: "Renovações só valem para empréstimos dentro do prazo.",
      solution:
        "Registre a devolução. O leitor poderá retirar a obra novamente depois.",
      action: "devolver",
      permission: false,
    },
  },
  {
    test: /leitor n[aã]o encontrado/i,
    error: {
      title: "O leitor não foi localizado",
      detail: "A inscrição pode ter sido alterada em outro atendimento.",
      solution:
        "Busque novamente pelo nome ou CPF e selecione a pessoa correta.",
      action: null,
      permission: false,
    },
  },
];

/** Traduz a mensagem técnica da RPC em um cartão de erro com solução. */
export function friendlyError(raw: unknown): FriendlyError {
  const message =
    typeof raw === "string"
      ? raw
      : String((raw as { message?: unknown } | null)?.message ?? "");
  const rule = ERROR_RULES.find(entry => entry.test.test(message));
  if (rule) return rule.error;
  if (/failed to fetch|network|timeout/i.test(message)) {
    return {
      title: "Perdemos a conexão com o sistema",
      detail: "A operação não foi concluída e nada foi gravado.",
      solution:
        "Verifique a internet da recepção e tente novamente. Se o problema continuar, avise a equipe de TI.",
      action: null,
      permission: false,
    };
  }
  return {
    title: "Não consegui concluir esta etapa",
    detail: message
      ? `O sistema respondeu: ${message}`
      : "A operação não foi concluída e nada foi gravado.",
    solution:
      "Revise os dados do atendimento e tente novamente. Se persistir, acione o suporte com o horário do atendimento.",
    action: null,
    permission: false,
  };
}

export type CatalogSearchOptions = {
  reservations?: ReservationRow[];
  readerId?: number | null;
  authorNames?: Record<number, string[]>;
  limit?: number;
};

/** Busca local no acervo por título, autor, ISBN, tombo ou código do exemplar. */
export function searchBooks(
  books: BookRow[],
  copies: CopyRow[],
  term: string,
  options: CatalogSearchOptions = {}
): BookMatch[] {
  const needle = normalize(term);
  if (needle.length < 2) return [];
  const reservations = options.reservations ?? [];
  const authorNames = options.authorNames ?? {};
  const limit = options.limit ?? 6;
  const byBook = new Map<number, CopyRow[]>();
  copies.forEach(copy => {
    if (copy.ativo === false) return;
    const list = byBook.get(copy.livro_id) ?? [];
    list.push(copy);
    byBook.set(copy.livro_id, list);
  });

  const matches: BookMatch[] = [];
  books.forEach(book => {
    if (book.ativo === false) return;
    const bookCopies = byBook.get(book.id) ?? [];
    const authors = authorNames[book.id] ?? [];
    const haystack = [
      book.titulo,
      book.subtitulo,
      book.isbn,
      book.ano_publicacao,
      ...authors,
      ...bookCopies.map(
        copy => `${copy.codigo ?? ""} ${copy.codigo_tombo ?? ""}`
      ),
    ]
      .map(normalize)
      .join(" ");
    if (!haystack.includes(needle)) return;
    const available = bookCopies.filter(copy => copy.situacao === "DISPONIVEL");
    const reservedForOther = reservations.some(
      reservation =>
        Number(reservation.livro_id) === Number(book.id) &&
        ACTIVE_RESERVATION.has(
          String(reservation.status ?? "").toUpperCase()
        ) &&
        Number(reservation.leitor_id) !== Number(options.readerId ?? -1)
    );
    matches.push({
      book,
      authors,
      available,
      total: bookCopies.length,
      loaned: bookCopies.length - available.length,
      reservedForOther,
    });
  });

  return matches
    .sort((a, b) => {
      const aStarts = normalize(a.book.titulo).startsWith(needle) ? 0 : 1;
      const bStarts = normalize(b.book.titulo).startsWith(needle) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return String(a.book.titulo ?? "").localeCompare(
        String(b.book.titulo ?? ""),
        "pt-BR"
      );
    })
    .slice(0, limit);
}

export type LoanReceipt = {
  id: number;
  codigo: string | null;
  prazo: string | null;
  itens: number;
  dias: number;
};

export function loanReceiptFromRpc(
  data: Record<string, unknown> | null,
  dias: number
): LoanReceipt {
  return {
    id: Number(data?.id ?? 0),
    codigo: (data?.codigo as string | undefined) ?? null,
    prazo: (data?.prazo_devolucao as string | undefined) ?? null,
    itens: Number(data?.itens ?? 0),
    dias,
  };
}

/** Rótulo curto de um exemplar para a conversa. */
export function copyLabel(copy: CopyRow): string {
  return copy.codigo_tombo || copy.codigo || `Exemplar #${copy.id}`;
}
