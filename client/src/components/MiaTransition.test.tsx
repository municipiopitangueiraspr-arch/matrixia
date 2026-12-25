// @vitest-environment jsdom
import React, { useContext } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LoginTransition, NoticeReady } from "../mia/LoginTransition";

let container: HTMLDivElement,
  root: ReturnType<typeof createRoot>,
  start: number;
const done = vi.fn();
function Poster() {
  const ready = useContext(NoticeReady);
  return <button onClick={ready}>Cartaz</button>;
}
function show(authenticated: boolean, started: number | null = start) {
  act(() =>
    root.render(
      <LoginTransition
        started={started}
        authenticated={authenticated}
        done={done}
      >
        <Poster />
      </LoginTransition>
    )
  );
}
function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  done.mockReset();
  start = performance.now();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("monta o hall sem liberar interação e conta 2400 ms desde o envio", () => {
  show(false);
  tick(1100);
  show(true);
  expect(container.querySelector("button")?.closest("[inert]")).toBeTruthy();
  act(() => container.querySelector("button")!.click());
  tick(1299);
  expect(done).not.toHaveBeenCalled();
  tick(1);
  expect(done).toHaveBeenCalledTimes(1);
});
it("limita a espera dos cartazes a três segundos totais", () => {
  show(true);
  tick(2999);
  expect(done).not.toHaveBeenCalled();
  tick(1);
  expect(done).toHaveBeenCalledTimes(1);
});
it("não libera acesso pelo relógio e evita outra espera ao autenticar tarde", () => {
  show(false);
  tick(5000);
  expect(done).not.toHaveBeenCalled();
  show(true);
  tick(1);
  expect(done).toHaveBeenCalledTimes(1);
});
it("interrompe a animação em caso de erro e não interfere em sessões restauradas", () => {
  show(false);
  tick(60);
  show(false, null);
  expect(container.querySelector("[role=status]")).toBeNull();
  show(true, null);
  tick(4500);
  expect(container.querySelector("[inert]")).toBeNull();
  expect(done).not.toHaveBeenCalled();
});
