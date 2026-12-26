// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemandEntry, DemandRunner } from "./HealthDemandPanel";

const supabaseMock = vi.hoisted(() => {
  type Session = { user: { id: string } };
  const listeners: Array<(event: string, session: Session | null) => void> = [];
  return {
    getUser: vi.fn(),
    rpc: vi.fn(),
    listeners,
    onAuthStateChange: vi.fn((callback: (event: string, session: Session | null) => void) => {
      listeners.push(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              const index = listeners.indexOf(callback);
              if (index >= 0) listeners.splice(index, 1);
            },
          },
        },
      };
    }),
    emit(event: string, session: Session | null) {
      for (const callback of [...listeners]) callback(event, session);
    },
  };
});

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: supabaseMock.getUser,
      onAuthStateChange: supabaseMock.onAuthStateChange,
    },
    rpc: supabaseMock.rpc,
  },
}));

vi.mock("./AcsGovernanceContext", () => ({
  useAcsGovernance: () => () => true,
}));

vi.mock("./DemandFlow", async () => {
  const ReactModule = await import("react");
  return {
    DemandFlow: (props: { userId: string; municipalityId: string | null }) =>
      ReactModule.createElement(
        "div",
        { "data-testid": "demand-flow" },
        `${props.userId}:${props.municipalityId}`,
      ),
  };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Wrapper = "DemandRunner" | "DemandEntry";
type ContextResponse = { data: { municipality_id: string } | null; error: { message: string } | null };

let el: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function button(text: string): HTMLButtonElement {
  const found = Array.from(el.querySelectorAll("button")).find((item) => item.textContent?.trim().startsWith(text));
  if (!found) throw new Error(`botão não encontrado: ${text} | ${el.textContent}`);
  return found as HTMLButtonElement;
}

async function click(text: string) {
  await act(async () => button(text).click());
}

async function tick(ms = 10) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function mount(wrapper: Wrapper) {
  await act(async () => {
    if (wrapper === "DemandRunner") {
      root.render(<DemandRunner person="p-1" name="Pessoa sintética" onClose={() => {}} />);
    } else {
      root.render(<DemandEntry person="p-1" name="Pessoa sintética" />);
    }
  });
  if (wrapper === "DemandEntry") await click("Solicitar atendimento");
  await tick();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  supabaseMock.listeners.length = 0;
  supabaseMock.getUser.mockReset();
  supabaseMock.rpc.mockReset();
  supabaseMock.onAuthStateChange.mockClear();
  supabaseMock.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  supabaseMock.rpc.mockResolvedValue({ data: { municipality_id: "mun-1" }, error: null });
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
});

for (const wrapper of ["DemandRunner", "DemandEntry"] as const) {
  describe(`${wrapper} / ${wrapper === "DemandEntry" ? "DemandEntryFlow" : "entrada direta"}`, () => {
    it("não monta a jornada antes da RPC de contexto municipal terminar", async () => {
      const pending = deferred<ContextResponse>();
      supabaseMock.rpc.mockReturnValueOnce(pending.promise);

      await mount(wrapper);
      expect(el.textContent).toContain("Confirmando seu acesso e contexto municipal");
      expect(el.querySelector('[data-testid="demand-flow"]')).toBeNull();

      await act(async () => pending.resolve({ data: { municipality_id: "mun-1" }, error: null }));
      await tick();
      expect(el.querySelector('[data-testid="demand-flow"]')?.textContent).toBe("user-1:mun-1");
    });

    it("mantém a jornada bloqueada e mostra erro quando a RPC de contexto falha", async () => {
      supabaseMock.rpc.mockResolvedValueOnce({ data: null, error: { message: "contexto indisponível" } });

      await mount(wrapper);
      expect(el.querySelector('[role="alert"]')?.textContent).toContain("Não foi possível confirmar seu contexto municipal");
      expect(el.querySelector('[data-testid="demand-flow"]')).toBeNull();
    });

    it("invalida a resposta antiga ao trocar sessão e município durante a RPC", async () => {
      const oldContext = deferred<ContextResponse>();
      supabaseMock.rpc.mockReturnValueOnce(oldContext.promise).mockResolvedValue({
        data: { municipality_id: "mun-2" },
        error: null,
      });

      await mount(wrapper);
      expect(el.querySelector('[data-testid="demand-flow"]')).toBeNull();
      supabaseMock.getUser.mockResolvedValueOnce({ data: { user: { id: "user-2" } }, error: null });

      await act(async () => supabaseMock.emit("SIGNED_IN", { user: { id: "user-2" } }));
      // A troca limpa o contexto anterior na hora; o novo contexto só monta
      // depois da RPC. O setTimeout(0) da troca pode disparar antes desta
      // asserção em máquinas rápidas, então o invariante verificável é:
      // nunca aparece o município antigo e o fluxo final é o novo.
      expect(el.querySelector('[data-testid="demand-flow"]')?.textContent ?? "").not.toContain("mun-1");
      await tick();
      expect(el.querySelector('[data-testid="demand-flow"]')?.textContent).toBe("user-2:mun-2");

      await act(async () => oldContext.resolve({ data: { municipality_id: "mun-1" }, error: null }));
      await tick();
      expect(el.querySelector('[data-testid="demand-flow"]')?.textContent).toBe("user-2:mun-2");
    });

    it("descarta uma RPC pendente após logout e não reabre o contexto anterior", async () => {
      const pending = deferred<ContextResponse>();
      supabaseMock.rpc.mockReturnValueOnce(pending.promise);

      await mount(wrapper);
      await act(async () => supabaseMock.emit("SIGNED_OUT", null));
      expect(el.querySelector('[role="alert"]')?.textContent).toContain("Sua sessão não está ativa");

      await act(async () => pending.resolve({ data: { municipality_id: "mun-1" }, error: null }));
      await tick();
      expect(el.querySelector('[data-testid="demand-flow"]')).toBeNull();
      expect(el.querySelector('[role="alert"]')?.textContent).toContain("Sua sessão não está ativa");
    });
  });
}
