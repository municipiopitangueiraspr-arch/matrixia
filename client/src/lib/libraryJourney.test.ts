import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  activeReservationFor,
  analyzeReader,
  clampLoanDays,
  createLibraryJourney,
  daysLate,
  describeReader,
  formatDateBR,
  friendlyError,
  isOverdue,
  loanReceiptFromRpc,
  readerFromDetail,
  restoreLibraryJourney,
  serializeLibraryJourney,
  searchBooks,
  type BookRow,
  type CopyRow,
  type ReaderSnapshot,
} from "./libraryJourney";

const config = {
  prazo_padrao_dias: 14,
  prazo_maximo_dias: 30,
  renovacoes_maximas: 3,
  limite_livros_por_leitor: 3,
};

const reader = (overrides: Partial<ReaderSnapshot> = {}): ReaderSnapshot => ({
  id: 7,
  pessoaId: "pessoa-1",
  nome: "Ana Souza",
  cpf: "***.***.123-**",
  carteirinha: "2026-0007",
  tipo: "COMUNIDADE",
  status: "ATIVO",
  ativos: 1,
  atrasados: 0,
  bloqueioAtivo: false,
  motivoBloqueio: null,
  limite: 3,
  ...overrides,
});

describe("contexto serializável das jornadas", () => {
  it("cria uma jornada com expiração e evento de início", () => {
    const context = createLibraryJourney("emprestimo", "balcao", {
      journeyId: "bib-teste-1",
      now: new Date("2026-12-10T10:00:00Z"),
      ttlMinutes: 60,
    });

    expect(context.journeyId).toBe("bib-teste-1");
    expect(context.status).toBe("aguardando_entrada");
    expect(context.expiresAt).toBe("2026-12-10T11:00:00.000Z");
    expect(context.events[0].name).toBe("iniciada");
  });

  it("serializa e retoma um contexto válido", () => {
    const context = createLibraryJourney("reserva", "balcao", {
      journeyId: "bib-teste-2",
      now: new Date("2026-12-10T10:00:00Z"),
    });
    const restored = restoreLibraryJourney(
      serializeLibraryJourney({
        ...context,
        step: "confirmar_reserva",
        status: "aguardando_confirmacao",
      }),
      new Date("2026-12-10T10:30:00Z")
    );

    expect(restored?.step).toBe("confirmar_reserva");
    expect(restored?.events.at(-1)?.name).toBe("retomada");
  });

  it("recusa contexto expirado ou inválido", () => {
    const expired = createLibraryJourney("devolucao", "balcao", {
      now: new Date("2026-12-10T10:00:00Z"),
      ttlMinutes: 5,
    });
    expect(
      restoreLibraryJourney(
        serializeLibraryJourney(expired),
        new Date("2026-12-10T10:06:00Z")
      )
    ).toBeNull();
    expect(restoreLibraryJourney("não é JSON")).toBeNull();
  });
});

describe("reservas ativas", () => {
  it("encontra apenas a reserva ativa do mesmo leitor e obra", () => {
    const reservations = [
      { id: 1, livro_id: 10, leitor_id: 7, status: "CANCELADA" },
      { id: 2, livro_id: 10, leitor_id: 8, status: "ATIVA" },
      { id: 3, livro_id: 10, leitor_id: 7, status: "ATIVA" },
    ];

    expect(activeReservationFor(reservations, 10, 7)?.id).toBe(3);
    expect(activeReservationFor(reservations, 11, 7)).toBeNull();
  });
});

describe("checagem do leitor antes do empréstimo", () => {
  it("libera o empréstimo quando não há restrição", () => {
    const result = analyzeReader(reader(), config);
    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.disponivel).toBe(2);
  });

  it("explica inscrição inativa com atalho de reativação", () => {
    const result = analyzeReader(reader({ status: "INATIVO" }), config);
    expect(result.ok).toBe(false);
    expect(result.issues[0].id).toBe("inativa");
    expect(result.issues[0].action).toEqual({
      id: "reativar",
      label: "Reativar inscrição",
    });
  });

  it("mostra o motivo do bloqueio e o caminho para resolvê-lo", () => {
    const result = analyzeReader(
      reader({
        bloqueioAtivo: true,
        motivoBloqueio: "Livro não devolvido em 2025",
      }),
      config
    );
    const issue = result.issues.find(item => item.id === "bloqueio");
    expect(issue?.detail).toContain("Livro não devolvido em 2025");
    expect(issue?.action?.id).toBe("resolver_bloqueio");
    expect(issue?.solution).toMatch(/registre a resolução/i);
  });

  it("oferece devolução imediata quando há atraso", () => {
    const result = analyzeReader(reader({ atrasados: 2 }), config);
    const issue = result.issues.find(item => item.id === "atraso");
    expect(issue?.title).toBe("2 empréstimos em atraso");
    expect(issue?.action?.id).toBe("devolver");
  });

  it("sinaliza limite atingido e sugere devolver um exemplar", () => {
    const result = analyzeReader(reader({ ativos: 3 }), config);
    const issue = result.issues.find(item => item.id === "limite");
    expect(issue?.title).toBe("Limite de 3 exemplares atingido");
    expect(result.disponivel).toBe(0);
    expect(issue?.action?.id).toBe("devolver");
  });

  it("acumula pendências sem esconder nenhuma", () => {
    const result = analyzeReader(
      reader({
        status: "SUSPENSO",
        bloqueioAtivo: true,
        atrasados: 1,
        ativos: 3,
      }),
      config
    );
    expect(result.issues.map(issue => issue.id)).toEqual([
      "inativa",
      "bloqueio",
      "atraso",
      "limite",
    ]);
  });

  it("usa o limite do próprio leitor quando ele existe", () => {
    const result = analyzeReader(reader({ limite: 5, ativos: 4 }), config);
    expect(result.ok).toBe(true);
    expect(result.disponivel).toBe(1);
  });
});

describe("mensagens amigáveis de erro", () => {
  it("traduz bloqueio do banco em solução com atalho", () => {
    const friendly = friendlyError({
      message: "O leitor possui bloqueio ativo",
    });
    expect(friendly.title).toBe("O leitor ainda está bloqueado");
    expect(friendly.action).toBe("resolver_bloqueio");
  });

  it("traduz atraso e limite", () => {
    expect(friendlyError("O leitor possui empréstimos em atraso").action).toBe(
      "devolver"
    );
    expect(
      friendlyError(
        "O limite de exemplares em circulação do leitor seria ultrapassado"
      ).title
    ).toBe("O limite de exemplares foi atingido");
  });

  it("trata reserva de outro leitor e exemplar indisponível", () => {
    expect(
      friendlyError(
        "Há reserva ativa de outro leitor para uma das obras selecionadas"
      ).title
    ).toBe("Há uma reserva de outro leitor");
    expect(
      friendlyError(
        "Um ou mais exemplares não estão disponíveis para empréstimo"
      ).title
    ).toBe("O exemplar não pode ser emprestado");
  });

  it("identifica falta de permissão sem oferecer atalho", () => {
    const friendly = friendlyError("Sem permissão para a Biblioteca");
    expect(friendly.permission).toBe(true);
    expect(friendly.action).toBeNull();
  });

  it("mantém uma saída clara para erros desconhecidos", () => {
    const friendly = friendlyError("relation does not exist");
    expect(friendly.title).toBe("Não consegui concluir esta etapa");
    expect(friendly.solution).toMatch(/tente novamente/i);
  });
});

describe("busca no acervo", () => {
  const books: BookRow[] = [
    {
      id: 1,
      titulo: "Dom Casmurro",
      isbn: "9788535910663",
      ano_publicacao: 1899,
    },
    { id: 2, titulo: "Capitães da Areia", ano_publicacao: 1937 },
    { id: 3, titulo: "A Hora da Estrela", ativo: false },
  ];
  const copies: CopyRow[] = [
    {
      id: 10,
      livro_id: 1,
      codigo: "DC-001",
      codigo_tombo: "2024/010",
      situacao: "DISPONIVEL",
    },
    { id: 11, livro_id: 1, codigo: "DC-002", situacao: "EMPRESTADO" },
    { id: 12, livro_id: 2, codigo: "CA-001", situacao: "DISPONIVEL" },
    { id: 13, livro_id: 3, codigo: "HE-001", situacao: "DISPONIVEL" },
  ];

  it("encontra por título sem acento e informa disponibilidade", () => {
    const [match] = searchBooks(books, copies, "capitaes");
    expect(match.book.id).toBe(2);
    expect(match.available.map(copy => copy.id)).toEqual([12]);
    expect(match.total).toBe(1);
  });

  it("encontra por ISBN e por tombo", () => {
    expect(searchBooks(books, copies, "9788535910663")[0].book.id).toBe(1);
    expect(searchBooks(books, copies, "2024/010")[0].book.id).toBe(1);
  });

  it("conta emprestados e ignora obra inativa", () => {
    const [match] = searchBooks(books, copies, "casmurro");
    expect(match.loaned).toBe(1);
    expect(match.available).toHaveLength(1);
    expect(searchBooks(books, copies, "hora da estrela")).toHaveLength(0);
  });

  it("marca reserva ativa de outro leitor", () => {
    const [match] = searchBooks(books, copies, "casmurro", {
      readerId: 5,
      reservations: [{ livro_id: 1, leitor_id: 9, status: "ATIVA" }],
    });
    expect(match.reservedForOther).toBe(true);
    const [own] = searchBooks(books, copies, "casmurro", {
      readerId: 9,
      reservations: [{ livro_id: 1, leitor_id: 9, status: "ATIVA" }],
    });
    expect(own.reservedForOther).toBe(false);
  });

  it("ignora reservas já encerradas", () => {
    const [match] = searchBooks(books, copies, "casmurro", {
      readerId: 5,
      reservations: [{ livro_id: 1, leitor_id: 9, status: "CANCELADA" }],
    });
    expect(match.reservedForOther).toBe(false);
  });

  it("não busca com menos de duas letras", () => {
    expect(searchBooks(books, copies, "d")).toEqual([]);
  });
});

describe("prazos e recibos", () => {
  it("calcula datas sem deslocamento de fuso", () => {
    const base = new Date(2026, 11, 9, 18, 30);
    expect(addDaysISO(14, base)).toBe("2026-12-23");
    expect(formatDateBR("2026-12-23")).toBe("23/12/2026");
  });

  it("respeita o máximo configurado", () => {
    expect(clampLoanDays(45, config)).toBe(30);
    expect(clampLoanDays(0, config)).toBe(1);
  });

  it("identifica atraso em dias inteiros", () => {
    const today = new Date(2026, 11, 9, 10, 0);
    expect(isOverdue("2026-12-08", today)).toBe(true);
    expect(daysLate("2026-12-05", today)).toBe(4);
    expect(isOverdue("2026-12-09", today)).toBe(false);
  });

  it("monta o recibo a partir da RPC", () => {
    const receipt = loanReceiptFromRpc(
      { id: 12, codigo: "EMP-0012", prazo_devolucao: "2026-12-23", itens: 2 },
      14
    );
    expect(receipt).toEqual({
      id: 12,
      codigo: "EMP-0012",
      prazo: "2026-12-23",
      itens: 2,
      dias: 14,
    });
  });

  it("descreve a situação do leitor em uma linha", () => {
    expect(describeReader(reader({ ativos: 2 }))).toBe(
      "2 de 3 exemplares em uso · nenhum atraso · sem bloqueio"
    );
  });
});

describe("mapeamento do leitor", () => {
  it("converte o retorno da RPC de detalhamento", () => {
    const snapshot = readerFromDetail(
      {
        id: 4,
        pessoa_id: "abc",
        nome: "Carlos Lima",
        cpf_mascarado: "***.123.456-**",
        codigo_carteirinha: "2026-0004",
        tipo_leitor: "ESTUDANTE",
        status: "ATIVO",
        exemplares_ativos: 2,
        atrasados: 1,
        bloqueio_ativo: true,
        motivo_bloqueio: "Pendência",
        limite_livros_por_leitor: 4,
      },
      config
    );
    expect(snapshot).toMatchObject({
      id: 4,
      nome: "Carlos Lima",
      ativos: 2,
      atrasados: 1,
      limite: 4,
      bloqueioAtivo: true,
    });
  });
});
