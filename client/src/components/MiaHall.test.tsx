// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
import Home from "../pages/Home";
import { DialogProvider } from "../contexts/DialogContext";
const fake = vi.hoisted(() => ({
  rpc: vi.fn(),
  signIn: vi.fn(),
  listen: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: fake.listen,
      signInWithPassword: fake.signIn,
    },
    rpc: fake.rpc,
    storage: {
      from: () => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
      }),
    },
  },
}));
it("mantém a MIA durante o acesso, os módulos e o último cartaz do hall real", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "performance",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  let notify: any, modules: any, notices: any;
  fake.listen.mockImplementation(cb => {
    notify = cb;
    return { data: { subscription: { unsubscribe() {} } } };
  });
  fake.signIn.mockImplementation(async () => {
    notify("SIGNED_IN", {
      user: { id: "teste", email: "teste@example.invalid" },
    });
    return { error: null };
  });
  fake.rpc.mockImplementation(async name => {
    if (name === "municipal_governance_first_access_status")
      return { data: { status: "LIBERADO" } };
    if (name === "municipal_governance_get_my_context")
      return new Promise(r => {
        modules = r;
      });
    if (name === "municipal_governance_list_active_internal_notices")
      return new Promise(r => {
        notices = r;
      });
    return { data: false };
  });
  const wait = () => expect(el.querySelector(".mia-wait")).toBeTruthy();
  try {
    await act(async () =>
      root.render(
        <DialogProvider>
          <Home />
        </DialogProvider>
      )
    );
    await act(async () => {
      el.querySelector("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true })
      );
    });
    act(() => vi.advanceTimersByTime(4100));
    wait();
    await act(async () =>
      modules({
        data: { status: "ready", is_administrator: true, assignments: [] },
      })
    );
    act(() => vi.advanceTimersByTime(3500));
    wait();
    await act(async () =>
      notices({
        data: [1, 2].map(n => ({
          id: String(n),
          title: "Cartaz " + n,
          image_path: "/cartaz" + n,
        })),
      })
    );
    const imgs = el.querySelectorAll(".institutional-carousel img");
    expect(imgs.length).toBe(2);
    await act(async () => {
      imgs[0].dispatchEvent(new Event("load"));
    });
    act(() => vi.advanceTimersByTime(5300));
    wait();
    await act(async () => {
      imgs[1].dispatchEvent(new Event("load"));
    });
    act(() => vi.advanceTimersByTime(50));
    act(() => vi.advanceTimersByTime(2));
    expect(el.querySelector(".mia-wait")).toBeNull();
    expect(el.querySelector(".institutional-carousel h1")?.textContent).toBe(
      "Cartaz 1"
    );
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
