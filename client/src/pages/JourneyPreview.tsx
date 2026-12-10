// Prévia local (somente desenvolvimento) das jornadas do balcão da Biblioteca.
// Usa um serviço simulado para navegar pelos estados sem gravar no banco real.
import { useMemo, useState } from "react";
import LibraryServiceDesk from "@/components/LibraryServiceDesk";
import type { JourneyRequest } from "@/components/LibraryServiceDesk";
import type {
  LibraryService,
  PessoaResult,
  ReaderDetailRow,
} from "@/lib/libraryService";

const pessoas: (PessoaResult & { detail?: Partial<ReaderDetailRow> })[] = [
  {
    pessoa_id: "p1",
    nome_exibicao: "Ana Souza",
    cpf_mascarado: "***.456.789-**",
    leitor_id: 1,
    codigo_carteirinha: "2026-0001",
    leitor_status: "ATIVO",
    tipo_leitor: "COMUNIDADE",
    emprestimos_ativos: 1,
    atrasados: 0,
    bloqueio_ativo: false,
  },
  {
    pessoa_id: "p2",
    nome_exibicao: "Carlos Lima",
    cpf_mascarado: "***.123.456-**",
    leitor_id: 2,
    codigo_carteirinha: "2026-0002",
    leitor_status: "ATIVO",
    tipo_leitor: "ESTUDANTE",
    emprestimos_ativos: 2,
    atrasados: 2,
    bloqueio_ativo: false,
  },
  {
    pessoa_id: "p3",
    nome_exibicao: "Mariana Alves",
    cpf_mascarado: "***.987.654-**",
    leitor_id: 3,
    codigo_carteirinha: "2026-0003",
    leitor_status: "ATIVO",
    tipo_leitor: "PROFESSOR",
    emprestimos_ativos: 1,
    atrasados: 0,
    bloqueio_ativo: true,
    motivo_bloqueio: "Exemplar não devolvido em 2026",
  },
  {
    pessoa_id: "p4",
    nome_exibicao: "João Pereira",
    cpf_mascarado: "***.222.333-**",
    leitor_id: 4,
    codigo_carteirinha: "2026-0004",
    leitor_status: "SUSPENSO",
    tipo_leitor: "COMUNIDADE",
    emprestimos_ativos: 0,
    atrasados: 0,
    bloqueio_ativo: false,
  },
  {
    pessoa_id: "p5",
    nome_exibicao: "Pedro Santos",
    cpf_mascarado: "***.555.666-**",
    leitor_id: 5,
    codigo_carteirinha: "2026-0005",
    leitor_status: "ATIVO",
    tipo_leitor: "COMUNIDADE",
    emprestimos_ativos: 3,
    atrasados: 0,
    bloqueio_ativo: false,
  },
  {
    pessoa_id: "p6",
    nome_exibicao: "Beatriz Nogueira",
    cpf_mascarado: "***.777.888-**",
    leitor_id: null,
    leitor_status: null,
    tipo_leitor: null,
    emprestimos_ativos: 0,
    atrasados: 0,
    bloqueio_ativo: false,
  },
];

const returned = new Set<number>();

const details: Record<number, ReaderDetailRow> = {
  1: {
    id: 1,
    pessoa_id: "p1",
    nome: "Ana Souza",
    cpf_mascarado: "***.456.789-**",
    codigo_carteirinha: "2026-0001",
    tipo_leitor: "COMUNIDADE",
    status: "ATIVO",
    exemplares_ativos: 1,
    atrasados: 0,
    bloqueio_ativo: false,
    limite_livros_por_leitor: 3,
  },
  2: {
    id: 2,
    pessoa_id: "p2",
    nome: "Carlos Lima",
    cpf_mascarado: "***.123.456-**",
    codigo_carteirinha: "2026-0002",
    tipo_leitor: "ESTUDANTE",
    status: "ATIVO",
    exemplares_ativos: 2,
    atrasados: 2,
    bloqueio_ativo: false,
    limite_livros_por_leitor: 3,
  },
  3: {
    id: 3,
    pessoa_id: "p3",
    nome: "Mariana Alves",
    cpf_mascarado: "***.987.654-**",
    codigo_carteirinha: "2026-0003",
    tipo_leitor: "PROFESSOR",
    status: "ATIVO",
    exemplares_ativos: 1,
    atrasados: 0,
    bloqueio_ativo: true,
    motivo_bloqueio: "Exemplar não devolvido em 2026",
    limite_livros_por_leitor: 3,
  },
  4: {
    id: 4,
    pessoa_id: "p4",
    nome: "João Pereira",
    cpf_mascarado: "***.222.333-**",
    codigo_carteirinha: "2026-0004",
    tipo_leitor: "COMUNIDADE",
    status: "SUSPENSO",
    exemplares_ativos: 0,
    atrasados: 0,
    bloqueio_ativo: false,
    limite_livros_por_leitor: 3,
  },
  5: {
    id: 5,
    pessoa_id: "p5",
    nome: "Pedro Santos",
    cpf_mascarado: "***.555.666-**",
    codigo_carteirinha: "2026-0005",
    tipo_leitor: "COMUNIDADE",
    status: "ATIVO",
    exemplares_ativos: 3,
    atrasados: 0,
    bloqueio_ativo: false,
    limite_livros_por_leitor: 3,
  },
};

const books = [
  {
    id: 1,
    titulo: "Dom Casmurro",
    isbn: "9788535910663",
    ano_publicacao: 1899,
  },
  { id: 2, titulo: "Capitães da Areia", ano_publicacao: 1937 },
  { id: 3, titulo: "Grande Sertão: Veredas", ano_publicacao: 1956 },
  { id: 4, titulo: "A Hora da Estrela", ano_publicacao: 1977 },
  { id: 5, titulo: "Quincas Borba", ano_publicacao: 1891 },
];
const copies = [
  {
    id: 11,
    livro_id: 1,
    codigo: "DC-001",
    codigo_tombo: "2024/010",
    situacao: "DISPONIVEL",
    ativo: true,
  },
  {
    id: 12,
    livro_id: 1,
    codigo: "DC-002",
    situacao: "EMPRESTADO",
    ativo: true,
  },
  {
    id: 13,
    livro_id: 2,
    codigo: "CA-001",
    situacao: "DISPONIVEL",
    ativo: true,
  },
  {
    id: 14,
    livro_id: 3,
    codigo: "GS-001",
    situacao: "EMPRESTADO",
    ativo: true,
  },
  {
    id: 17,
    livro_id: 3,
    codigo: "GS-002",
    situacao: "DISPONIVEL",
    ativo: true,
  },
  {
    id: 15,
    livro_id: 4,
    codigo: "HE-001",
    situacao: "DISPONIVEL",
    ativo: true,
  },
  {
    id: 16,
    livro_id: 5,
    codigo: "QB-001",
    situacao: "DISPONIVEL",
    ativo: true,
  },
];
const reservations = [{ id: 55, livro_id: 3, leitor_id: 9, status: "AGUARDANDO_RETIRADA", data_expiracao: "2026-12-20" }];

export default function JourneyPreview() {
  const [request, setRequest] = useState<JourneyRequest>(null);
  const [clock, setClock] = useState(0);

  const service = useMemo<LibraryService>(
    () => ({
      async searchPessoas(term) {
        const needle = term.toLowerCase();
        return pessoas.filter(pessoa =>
          pessoa.nome_exibicao.toLowerCase().includes(needle)
        );
      },
      async detalharLeitor(id) {
        return details[id] ?? null;
      },
      async criarLeitor() {
        return { id: 6, codigo_carteirinha: "2026-0006" };
      },
      async alterarStatusLeitor(id, status) {
        if (details[id]) details[id] = { ...details[id], status };
      },
      async bloqueioAtivo() {
        return {
          id: 31,
          motivo: "Exemplar não devolvido em 2026",
          fim: "2026-12-31",
        };
      },
      async resolverBloqueio() {
        details[3] = {
          ...details[3],
          bloqueio_ativo: false,
          motivo_bloqueio: null,
        };
      },
      async registrarEmprestimo(_leitorId, exemplares, dias) {
        return {
          id: 100 + clock,
          codigo: `EMP-${100 + clock}`,
          prazo_devolucao: new Date(Date.now() + dias * 86400000)
            .toISOString()
            .slice(0, 10),
          itens: exemplares.length,
        };
      },
      async registrarDevolucao(emprestimoId, itens) {
        returned.add(Number(emprestimoId));
        const open = [42, 43].filter(id => !returned.has(id)).length;
        details[2] = {
          ...details[2],
          atrasados: returned.has(42) ? open : 2,
          exemplares_ativos: open,
        };
        return { itens_devolvidos: itens?.length ?? 1 };
      },
      async renovarEmprestimo(_emprestimoId, dias) {
        return {
          id: 42,
          prazo_devolucao: new Date(Date.now() + dias * 86400000)
            .toISOString()
            .slice(0, 10),
          renovacoes: 1,
        };
      },
      async registrarReserva() {
        /* simulado */
      },
      async retirarReserva(reservaId, exemplarId, dias) {
        return {
          reserva: { id: reservaId, status: "RETIRADA" },
          exemplar_id: exemplarId ?? 14,
          emprestimo: {
            id: 100 + clock,
            codigo: `EMP-${100 + clock}`,
            prazo_devolucao: new Date(Date.now() + (dias ?? 14) * 86400000).toISOString().slice(0, 10),
            itens: 1,
          },
        };
      },
    }),
    [clock]
  );

  const loans = [
    {
      id: 41,
      codigo: "EMP-0041",
      leitor_id: 1,
      status: "ABERTO",
      prazo_devolucao: "2026-12-20",
      renovacoes: 0,
      data_retirada: "2026-12-06",
    },
    {
      id: 42,
      codigo: "EMP-0042",
      leitor_id: 2,
      status: "ATRASADO",
      prazo_devolucao: "2026-12-01",
      renovacoes: 1,
      data_retirada: "2026-11-17",
    },
    {
      id: 43,
      codigo: "EMP-0043",
      leitor_id: 2,
      status: "ABERTO",
      prazo_devolucao: "2026-12-10",
      renovacoes: 0,
      data_retirada: "2026-11-26",
    },
    {
      id: 44,
      codigo: "EMP-0044",
      leitor_id: 5,
      status: "ABERTO",
      prazo_devolucao: "2026-12-18",
      renovacoes: 2,
      data_retirada: "2026-12-04",
    },
  ];
  const loanItems = [
    { id: 101, emprestimo_id: 41, exemplar_id: 12 },
    { id: 102, emprestimo_id: 42, exemplar_id: 14 },
    { id: 103, emprestimo_id: 43, exemplar_id: 16 },
    { id: 104, emprestimo_id: 44, exemplar_id: 15 },
  ];

  const names: Record<number, string> = {
    1: "Ana Souza",
    2: "Carlos Lima",
    5: "Pedro Santos",
  };
  const titles: Record<number, string> = {
    1: "Dom Casmurro",
    2: "Capitães da Areia",
    3: "Grande Sertão: Veredas",
    4: "A Hora da Estrela",
    5: "Quincas Borba",
  };

  return (
    <div className="library-shell" style={{ minHeight: "100vh" }}>
      <main className="library-main" style={{ paddingTop: 32 }}>
        <div className="library-main-content">
          <LibraryServiceDesk
            userName="Kauan Senac"
            config={{
              prazo_padrao_dias: 14,
              prazo_maximo_dias: 30,
              renovacoes_maximas: 3,
              limite_livros_por_leitor: 3,
              permite_reserva: true,
            }}
            books={books}
            copies={copies}
            reservations={reservations}
            loans={loans}
            loanItems={loanItems}
            readerName={id => names[Number(id)] ?? ""}
            bookTitle={id => titles[Number(id)] ?? `Livro #${id}`}
            authorNames={{
              1: ["Machado de Assis"],
              2: ["Jorge Amado"],
              3: ["João Guimarães Rosa"],
              4: ["Clarice Lispector"],
              5: ["Machado de Assis"],
            }}
            canManage
            request={request}
            onRequestHandled={() => setRequest(null)}
            onReload={async () => {
              setClock(value => value + 1);
            }}
            onNotice={() => undefined}
            onGoTo={() => undefined}
            service={service}
          />
          <div style={{ marginTop: 16, display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "emprestimo", readerId: 2 })
              }
            >
              prévia: empréstimo do Carlos (atraso)
            </button>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "emprestimo", readerId: 3 })
              }
            >
              prévia: empréstimo da Mariana (bloqueio)
            </button>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "devolucao", readerId: 2 })
              }
            >
              prévia: devolução
            </button>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "emprestimo", readerId: 5 })
              }
            >
              prévia: Pedro (limite)
            </button>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "emprestimo", readerId: 4 })
              }
            >
              prévia: João (inativo)
            </button>
            <button
              type="button"
              onClick={() => setRequest({ id: Date.now(), type: "renovacao" })}
            >
              prévia: renovação
            </button>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "reserva", readerId: 1 })
              }
            >
              prévia: reserva do Grande Sertão
            </button>
            <button
              type="button"
              onClick={() =>
                setRequest({ id: Date.now(), type: "retirada_reserva", reservationId: 55 })
              }
            >
              prévia: retirada de reserva
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
