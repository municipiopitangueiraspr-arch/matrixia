// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryServiceDesk } from "./LibraryServiceDesk";
import type { LibraryService } from "@/lib/libraryService";
import { addDaysISO, formatDateBR } from "@/lib/libraryJourney";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const details: Record<number, Record<string, unknown>> = {
  1: {
    id: 1,
    pessoa_id: "p1",
    nome: "Ana Souza",
    codigo_carteirinha: "2026-0001",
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
    codigo_carteirinha: "2026-0002",
    status: "ATIVO",
    exemplares_ativos: 2,
    atrasados: 2,
    bloqueio_ativo: false,
    limite_livros_por_leitor: 3,
  },
};

const service: LibraryService = {
  async searchPessoas(term) {
    return [
      {
        pessoa_id: "p1",
        nome_exibicao: "Ana Souza",
        leitor_id: 1,
        codigo_carteirinha: "2026-0001",
        leitor_status: "ATIVO",
      },
      {
        pessoa_id: "p2",
        nome_exibicao: "Carlos Lima",
        leitor_id: 2,
        codigo_carteirinha: "2026-0002",
        leitor_status: "ATIVO",
      },
    ].filter(pessoa =>
      pessoa.nome_exibicao.toLowerCase().includes(term.toLowerCase())
    );
  },
  async detalharLeitor(id) {
    return (details[id] as never) ?? null;
  },
  async criarLeitor() {
    return { id: 9, codigo_carteirinha: "2026-0009" };
  },
  async alterarStatusLeitor() {
    /* simulado */
  },
  async bloqueioAtivo() {
    return { id: 3, motivo: "Pendência", fim: "2026-12-31" };
  },
  async resolverBloqueio() {
    /* simulado */
  },
  async registrarEmprestimo(leitorId, exemplares, dias) {
    return {
      id: 50,
      codigo: "EMP-0050",
      prazo_devolucao: "2026-12-23",
      itens: exemplares.length,
      leitorId,
      dias,
    };
  },
  async registrarDevolucao() {
    details[2] = { ...details[2], atrasados: 0, exemplares_ativos: 0 };
    return { itens_devolvidos: 1 };
  },
  async renovarEmprestimo() {
    return { id: 41, prazo_devolucao: "2027-01-06", renovacoes: 1 };
  },
  async registrarReserva() {
    /* simulado */
  },
  async retirarReserva() {
    return { exemplar_id: 11, emprestimo: { id: 51, codigo: "EMP-0051", prazo_devolucao: "2026-12-24", itens: 1 } };
  },
};

const loans = [
  {
    id: 41,
    codigo: "EMP-0041",
    leitor_id: 2,
    status: "ABERTO",
    prazo_devolucao: "2026-12-01",
    renovacoes: 0,
  },
];
const loanItems = [{ id: 101, emprestimo_id: 41, exemplar_id: 14 }];

function renderDesk(
  overrides: Partial<React.ComponentProps<typeof LibraryServiceDesk>> = {}
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onReload = vi.fn(async () => undefined);
  act(() => {
    root.render(
      <LibraryServiceDesk
        userName="Kauan Senac"
        config={{
          prazo_padrao_dias: 14,
          prazo_maximo_dias: 30,
          renovacoes_maximas: 3,
          limite_livros_por_leitor: 3,
          permite_reserva: true,
        }}
        books={[
          { id: 1, titulo: "Dom Casmurro", ano_publicacao: 1899 },
          { id: 2, titulo: "Grande Sertão: Veredas" },
        ]}
        copies={[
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
            livro_id: 2,
            codigo: "GS-001",
            situacao: "DISPONIVEL",
            ativo: true,
          },
        ]}
        reservations={[]}
        loans={loans}
        loanItems={loanItems}
        readerName={id => (Number(id) === 2 ? "Carlos Lima" : "Ana Souza")}
        bookTitle={id =>
          Number(id) === 1 ? "Dom Casmurro" : "Grande Sertão: Veredas"
        }
        authorNames={{ 1: ["Machado de Assis"] }}
        canManage
        request={null}
        onRequestHandled={() => undefined}
        onReload={onReload}
        onNotice={() => undefined}
        onGoTo={() => undefined}
        service={service}
        {...overrides}
      />
    );
  });
  return { container, root, onReload };
}

async function settle(ms = 0) {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
}

function clickByText(container: HTMLElement, text: string) {
  const target = [
    ...container.querySelectorAll<HTMLElement>("button, .library-choice"),
  ].find(element => element.textContent?.includes(text));
  if (!target) throw new Error(`Elemento com texto "${text}" não encontrado`);
  act(() => {
    target.click();
  });
  return target;
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("jornada de empréstimo no balcão", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container = null;
  });

  it("conduz leitor, livro, prazo e confirmação gravando o empréstimo", async () => {
    const rendered = renderDesk();
    root = rendered.root;
    container = rendered.container;

    expect(container.textContent).toContain("O que vamos resolver?");
    clickByText(container, "Iniciar um empréstimo");
    await settle();

    typeInto(
      container.querySelector<HTMLInputElement>(".library-search-field input")!,
      "Ana"
    );
    await settle(420);
    clickByText(container, "Ana Souza");
    await settle(30);

    expect(container.textContent).toContain("Tudo certo para emprestar");

    typeInto(
      container.querySelector<HTMLInputElement>(".library-search-field input")!,
      "casmurro"
    );
    await settle(30);
    clickByText(container, "Dom Casmurro");
    await settle(30);
    expect(container.textContent).toContain("Separei o exemplar 2024/010");

    clickByText(container, "Definir prazo");
    clickByText(container, "Revisar empréstimo");
    expect(container.textContent).toContain(formatDateBR(addDaysISO(14)));

    clickByText(container, "Confirmar empréstimo");
    await settle(30);

    expect(container.textContent).toContain("Empréstimo registrado");
    expect(container.textContent).toContain("EMP-0050");
    expect(rendered.onReload).toHaveBeenCalled();
  });

  it("explica o atraso, oferece devolução na própria tela e retoma o empréstimo", async () => {
    const rendered = renderDesk();
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Iniciar um empréstimo");
    await settle();
    typeInto(
      container.querySelector<HTMLInputElement>(".library-search-field input")!,
      "Carlos"
    );
    await settle(420);
    clickByText(container, "Carlos Lima");
    await settle(30);

    expect(container.textContent).toContain("2 empréstimos em atraso");
    expect(container.textContent).toContain("Como resolver");

    clickByText(container, "Registrar devolução agora");
    await settle();
    expect(container.textContent).toContain("EMP-0041");

    clickByText(container, "EMP-0041");
    await settle();
    clickByText(container, "Confirmar devolução");
    await settle(30);

    expect(container.textContent).toContain("Atraso regularizado");
    expect(container.textContent).toContain("Qual é o livro?");
  });

  it("abre a jornada já com o leitor da ficha de atendimento", async () => {
    const rendered = renderDesk({
      request: { id: 1, type: "emprestimo", readerId: 1 },
    });
    root = rendered.root;
    container = rendered.container;
    await settle(50);

    expect(container.textContent).toContain("Encontrei Ana Souza");
    expect(container.textContent).toContain("Qual é o livro?");
  });
});


describe("jornada de reserva no balcão", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container = null;
  });

  it("identifica o leitor, encontra obra indisponível e grava a reserva", async () => {
    const registrarReserva = vi.fn(async () => undefined);
    const rendered = renderDesk({
      copies: [
        {
          id: 11,
          livro_id: 1,
          codigo: "DC-001",
          codigo_tombo: "2024/010",
          situacao: "EMPRESTADO",
          ativo: true,
        },
      ],
      service: { ...service, registrarReserva },
    });
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Reservar um livro");
    await settle();
    typeInto(
      container.querySelector<HTMLInputElement>(".library-search-field input")!,
      "Ana"
    );
    await settle(420);
    clickByText(container, "Ana Souza");
    await settle(30);
    typeInto(
      container.querySelector<HTMLInputElement>(".library-search-field input")!,
      "casmurro"
    );
    await settle(30);
    clickByText(container, "Dom Casmurro");
    await settle(30);

    expect(container.textContent).toContain("Aguardando devolução");
    clickByText(container, "Confirmar reserva");
    await settle(30);

    expect(registrarReserva).toHaveBeenCalledWith(1, 1);
    expect(container.textContent).toContain("RESERVA REGISTRADA");
    expect(rendered.onReload).toHaveBeenCalled();
  });

  it("registra a retirada da reserva vinculando o exemplar ao empréstimo", async () => {
    const retirarReserva = vi.fn(async () => ({
      exemplar_id: 11,
      emprestimo: { id: 51, codigo: "EMP-0051", prazo_devolucao: "2026-12-24", itens: 1 },
    }));
    const rendered = renderDesk({
      request: { id: 8, type: "retirada_reserva", reservationId: 7 },
      reservations: [{ id: 7, livro_id: 1, leitor_id: 1, status: "AGUARDANDO_RETIRADA" }],
      service: { ...service, retirarReserva },
    });
    root = rendered.root;
    container = rendered.container;

    expect(container.textContent).toContain("Dom Casmurro");
    clickByText(container, "Confirmar retirada");
    await settle(30);

    expect(retirarReserva).toHaveBeenCalledWith(7, 11, 14);
    expect(container.textContent).toContain("RETIRADA REGISTRADA");
  });

  it("abre o atendimento do leitor já identificado pela ficha 360°", async () => {
    const rendered = renderDesk({
      request: { id: 9, type: "leitor", readerId: 1 },
    });
    root = rendered.root;
    container = rendered.container;

    await settle(30);

    expect(container.textContent).toContain("Atendimento do leitor");
    expect(container.textContent).toContain("Ana Souza");
    expect(container.textContent).toContain("ATENDIMENTO CONFERIDO");
  });
});
