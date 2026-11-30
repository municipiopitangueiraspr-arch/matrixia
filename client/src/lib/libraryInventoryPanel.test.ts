import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), nextState: 0 }));

vi.mock("@/lib/supabase", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    useState: (initial: unknown) => {
      const index = mocks.nextState++;
      return [index === 0 ? 7 : initial, vi.fn()];
    },
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: vi.fn(),
  };
});

import { InventoryPanel } from "@/components/LibraryManagementModule";

type Element = { type?: unknown; props?: { children?: unknown; [key: string]: any } };
function findElement(node: unknown, predicate: (element: Element) => boolean): Element | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return;
  }
  if (!node || typeof node !== "object") return;
  const element = node as Element;
  if (predicate(element)) return element;
  return findElement(element.props?.children, predicate);
}

const setup = () => {
  const props = {
    inventories: [{ id: 7, nome: "Conferência sintética", status: "EM_EXECUCAO" }],
    inventoryItems: [{ id: 11, inventario_id: 7, exemplar_id: 42, lido_em: null }],
    copies: [{ id: 42, codigo: "EX-042", livro_id: 9 }],
    bookTitle: () => "Livro de teste",
    search: "",
    setSearch: vi.fn(),
    setNotice: vi.fn(),
    setConfirm: vi.fn(),
    load: vi.fn().mockResolvedValue(undefined),
  };
  const tree = InventoryPanel(props);
  const formElement = findElement(tree, (node) => node.type === "form");
  const reset = vi.fn();
  const event = {
    preventDefault: vi.fn(),
    currentTarget: { reset, values: { codigo: " EX-042 ", observacao: " Conferido no balcão " } },
  };
  return { props, tree, reset, event, onSubmit: formElement!.props!.onSubmit };
};

beforeEach(() => {
  mocks.nextState = 0;
  mocks.rpc.mockReset();
  vi.stubGlobal("React", React);
  vi.stubGlobal("FormData", class {
    constructor(private form: { values: Record<string, string> }) {}
    get(name: string) { return this.form.values[name] ?? null; }
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("leitura de inventário com serviços simulados", () => {
  it("captura o formulário antes de await e atualiza sem desmontar a conferência", async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    const { props, event, reset, onSubmit } = setup();
    const pending = onSubmit(event);
    // React limpa currentTarget ao terminar o listener síncrono.
    (event as { currentTarget: unknown }).currentTarget = null;
    await pending;
    expect(mocks.rpc).toHaveBeenCalledWith("bib_registrar_leitura_inventario", {
      p_inventario_id: 7, p_codigo: "EX-042", p_observacao: "Conferido no balcão",
    });
    expect(reset).toHaveBeenCalledOnce();
    expect(props.load).toHaveBeenCalledWith({ background: true });
    expect(props.setNotice).toHaveBeenCalledWith({ kind: "ok", text: "Exemplar EX-042 conferido." });
  });

  it("bloqueia dois envios simultâneos da mesma leitura", async () => {
    let complete!: (value: { error: null }) => void;
    mocks.rpc.mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    const { event, onSubmit } = setup();
    const first = onSubmit(event);
    const second = onSubmit(event);
    expect(mocks.rpc).toHaveBeenCalledOnce();
    complete({ error: null });
    await Promise.all([first, second]);
  });

  it("mantém o formulário e não atualiza a tela quando a leitura retorna erro", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "Exemplar não encontrado." } });
    const { props, event, reset, onSubmit } = setup();
    await onSubmit(event);
    expect(reset).not.toHaveBeenCalled();
    expect(props.load).not.toHaveBeenCalled();
    expect(props.setNotice).toHaveBeenCalledWith({ kind: "error", text: "Exemplar não encontrado." });
  });

  it("trata falha de conexão sem perder os dados do formulário", async () => {
    mocks.rpc.mockRejectedValue(new Error("Falha na conexão."));
    const { props, event, reset, onSubmit } = setup();
    await onSubmit(event);
    expect(reset).not.toHaveBeenCalled();
    expect(props.setNotice).toHaveBeenCalledWith({ kind: "error", text: "Falha na conexão." });
  });

  it("ignora código vazio sem solicitar gravação", async () => {
    const { event, onSubmit } = setup();
    event.currentTarget.values.codigo = "  ";
    await onSubmit(event);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("expõe progresso acessível e mantém o retorno à lista sem cancelar", () => {
    const { props, tree } = setup();
    const progress = findElement(tree, (node) => node.props?.role === "progressbar");
    expect(progress?.props).toMatchObject({ "aria-valuenow": 0, "aria-valuemin": 0, "aria-valuemax": 100 });
    const back = findElement(tree, (node) => node.type === "button" && Array.isArray(node.props?.children)
      && node.props!.children.some((child: unknown) => child === " Voltar à lista de inventários"));
    expect(back).toBeDefined();
    back!.props!.onClick();
    expect(props.setSearch).toHaveBeenCalledWith("");
    expect(props.setConfirm).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
