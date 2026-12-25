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
function show(
  authenticated: boolean,
  started: number | null = start,
  destination: "pending" | "hall" | "screen" = "hall"
) {
  act(() =>
    root.render(
      <LoginTransition
        started={started}
        destination={destination}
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
it("espera permissões e cartazes lentos mesmo depois de três segundos", () => {
  show(false);
  tick(4000);
  show(true, start, "pending");
  tick(4500);
  expect(done).not.toHaveBeenCalled();
  show(true);
  tick(7500);
  expect(done).not.toHaveBeenCalled();
  expect(container.querySelector(".mia-wait")).toBeTruthy();
  act(() => container.querySelector("button")!.click());
  tick(1);
  expect(done).toHaveBeenCalledTimes(1);
});
it("permite destinos sem hall assim que montam, sem outra espera", () => {
  show(false);
  tick(5000);
  show(true, start, "screen");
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

import { prepareHall } from "../mia/prepareHall";
it("aguarda a decodificação de todas as imagens e tolera cartaz indisponível", async () => {
  const a = new Image(),
    b = new Image(),
    broken = new Image();
  for (const img of [a, b, broken])
    Object.defineProperty(img, "complete", { value: false });
  for (const img of [a, b])
    Object.defineProperty(img, "naturalWidth", { value: 800 });
  let release!: () => void;
  b.decode = () =>
    new Promise<void>(resolve => {
      release = resolve;
    });
  const finished = vi.fn();
  const pending = prepareHall(
    [a, b, broken],
    new AbortController().signal
  ).then(finished);
  a.dispatchEvent(new Event("load"));
  b.dispatchEvent(new Event("load"));
  broken.dispatchEvent(new Event("error"));
  await Promise.resolve();
  expect(finished).not.toHaveBeenCalled();
  release();
  await pending;
  expect(finished).toHaveBeenCalledOnce();
});
it("conclui se não houver imagens e cancela espera ao desmontar", async () => {
  const ctrl = new AbortController();
  await prepareHall([], ctrl.signal);
  const img = new Image();
  Object.defineProperty(img, "complete", { value: false });
  const pending = prepareHall([img], ctrl.signal);
  ctrl.abort();
  await pending;
});

it("imagem em cache decodifica antes de ficar pronta", async () => {
  const img = new Image();
  Object.defineProperty(img, "complete", {value:true});
  Object.defineProperty(img, "naturalWidth", {value:800});
  let release!: () => void;
  img.decode = () => new Promise(resolve => { release = resolve; });
  const settled = vi.fn();
  const pending = prepareHall([img], new AbortController().signal).then(settled);
  await Promise.resolve();
  expect(settled).not.toHaveBeenCalled();
  release();
  await pending;
  expect(settled).toHaveBeenCalledWith([]);
});
it("timeout de decodificação ou download devolve as mídias indisponíveis", async () => {
  const cached = new Image(), stalled = new Image();
  Object.defineProperty(cached, "complete", {value:true});
  Object.defineProperty(cached, "naturalWidth", {value:800});
  cached.decode = () => new Promise(()=>{});
  Object.defineProperty(stalled,"complete",{value:false});
  const pending = prepareHall([cached,stalled],new AbortController().signal,1000);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await pending).toEqual([cached,stalled]);
});
it("cancelamento também encerra decode pendente e não tem efeito tardio", async () => {
  const img = new Image(), controller=new AbortController();
  Object.defineProperty(img,"complete",{value:true});
  Object.defineProperty(img,"naturalWidth",{value:800});
  img.decode=()=>new Promise(()=>{});
  const pending=prepareHall([img],controller.signal);
  controller.abort();
  expect(await pending).toEqual([]);
});
