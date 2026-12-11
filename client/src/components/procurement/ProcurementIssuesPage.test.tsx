// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData, PedidoOcorrencia } from "@/lib/atas";
import { ProcurementIssuesPage } from "./ProcurementIssuesPage";

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));

vi.mock("@/lib/supabase", () => ({
  supabase: { from: fromMock },
}));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type QueryRecord = {
  table: string;
  calls: Array<[string, ...unknown[]]>;
  selected: string;
  options: Record<string, unknown>;
};

const queryLog: QueryRecord[] = [];
const issue: PedidoOcorrencia = {
  id: 301,
  municipio_id: "municipio-1",
  pedido_id: 700,
  entrega_id: null,
  tipo: "DIVERGENCIA_ENTREGA",
  severidade: "CRITICA",
  descricao: "Quantidade recebida diverge do pedido",
  resolvida: false,
  status: "ABERTA",
  responsavel_id: null,
  prazo: null,
  bloqueante: true,
  instrucao: "Conferir nota fiscal",
  resolucao: null,
  registrada_por: 1,
  resolvida_por: null,
  resolvida_em: null,
  created_at: "2026-12-10T12:00:00Z",
  updated_at: "2026-12-10T12:00:00Z",
};

const data = {
  atas: [],
  fornecedores: [],
  orgaos: [],
  itens: [],
  pedidos: [],
  itensPedidos: [],
  atasOrgaos: [],
  historico: [],
  unidades: [],
  reservas: [],
  entregas: [],
  entregasItens: [],
  eventos: [],
  ocorrencias: [],
  consumos: [],
  documentos: [],
  importacoes: [],
  estornos: [],
} as unknown as AtasWorkspaceData;

function responseFor(record: QueryRecord) {
  const head = record.options.head === true;
  const isCritical = record.calls.some(
    ([method, column, value]) =>
      method === "eq" && column === "severidade" && value === "CRITICA"
  );
  if (record.table === "pedidos_ocorrencias") {
    if (head) return { data: null, count: isCritical ? 3 : 12, error: null };
    return { data: [issue], count: 51, error: null };
  }
  if (record.table === "pedidos") {
    if (head) return { data: null, count: 7, error: null };
    return {
      data: [
        {
          id: 700,
          numero_pedido: "PED-700",
          status: "APROVADO",
          status_aprovacao: "APROVADO",
          estado_fluxo: "EM_ANALISE",
        },
      ],
      count: null,
      error: null,
    };
  }
  return { data: [], count: 0, error: null };
}

function createQuery(table: string) {
  const record: QueryRecord = {
    table,
    calls: [],
    selected: "",
    options: {},
  };
  queryLog.push(record);
  const builder: Record<string, any> = {};
  const methods = ["select", "order", "range", "eq", "or", "in"];
  for (const method of methods) {
    builder[method] = (...args: unknown[]) => {
      record.calls.push([method, ...args]);
      if (method === "select") {
        record.selected = String(args[0] || "");
        record.options = (args[1] || {}) as Record<string, unknown>;
      }
      return builder;
    };
  }
  builder.then = (
    resolve: (value: unknown) => unknown,
    reject: (reason: unknown) => unknown
  ) => Promise.resolve(responseFor(record)).then(resolve, reject);
  return builder;
}

async function settle(ms = 10) {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
}

describe("ProcurementIssuesPage com consulta paginada", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    queryLog.length = 0;
    fromMock.mockReset();
    fromMock.mockImplementation((table: string) => createQuery(table));
    document.body.innerHTML = "";
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container = null;
  });

  function render() {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ProcurementIssuesPage
          data={data}
          busy={false}
          onRefresh={vi.fn()}
          onFeedback={vi.fn()}
          onStartJourney={vi.fn()}
        />
      );
    });
    return container;
  }

  it("usa contagens completas e busca só a página filtrada no servidor", async () => {
    const rendered = render();
    await settle();

    expect(rendered.textContent).toContain("12");
    expect(rendered.textContent).toContain("3");
    expect(rendered.textContent).toContain("7");
    expect(rendered.textContent).toContain(
      "51 ocorrência(s) no recorte filtrado"
    );
    expect(rendered.textContent).toContain("Mostrando 1–25 de 51 ocorrências");
    expect(rendered.textContent).toContain("PED-700");
    expect(rendered.textContent).toContain("Em análise");

    const pageQuery = queryLog.find(
      record =>
        record.table === "pedidos_ocorrencias" && record.options.head !== true
    );
    expect(pageQuery?.calls).toContainEqual(["range", 0, 24]);
    expect(pageQuery?.calls).toContainEqual(["eq", "resolvida", false]);
    expect(queryLog.some(record => record.options.count === "exact")).toBe(
      true
    );
  });

  it("envia severidade e busca debounced ao servidor", async () => {
    const rendered = render();
    await settle();

    const severitySelect = rendered.querySelector<HTMLSelectElement>(
      'select[aria-label="Filtrar severidade"]'
    );
    expect(severitySelect).not.toBeNull();
    await act(async () => {
      if (!severitySelect) return;
      severitySelect.value = "CRITICA";
      severitySelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();

    const searchInput = rendered.querySelector<HTMLInputElement>(
      'input[aria-label="Buscar tipo ou descrição da pendência"]'
    );
    expect(searchInput).not.toBeNull();
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set;
    await act(async () => {
      if (!searchInput) return;
      valueSetter?.call(searchInput, "divergencia");
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(350);

    const pageQueries = queryLog.filter(
      record =>
        record.table === "pedidos_ocorrencias" && record.options.head !== true
    );
    const latest = pageQueries.at(-1);
    expect(latest?.calls).toContainEqual(["eq", "severidade", "CRITICA"]);
    expect(latest?.calls).toContainEqual([
      "or",
      expect.stringContaining("%divergencia%"),
    ]);
  });

  it("avança de página sem buscar a lista completa no cliente", async () => {
    const rendered = render();
    await settle();
    const next = rendered.querySelector<HTMLButtonElement>(
      'button[aria-label="Próxima página"]'
    );
    expect(next).not.toBeNull();

    await act(async () => {
      next?.click();
    });
    await settle();

    const ranges = queryLog
      .filter(
        record =>
          record.table === "pedidos_ocorrencias" && record.options.head !== true
      )
      .flatMap(record => record.calls.filter(([method]) => method === "range"));
    expect(ranges).toContainEqual(["range", 25, 49]);
    expect(rendered.textContent).toContain("Página 2 de 3");
  });
});
