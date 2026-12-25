// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DemandFlow, type DemandFlowDeps } from "./DemandFlow";
import type { Service } from "@/lib/healthDemands";
import type { DemandDraft } from "@/lib/demandDraft";

const draftMock = vi.hoisted(() => ({
  draft: null as DemandDraft | null,
  saved: [] as Array<Record<string, unknown>>,
  cleared: 0,
  generation: 0,
  chain: Promise.resolve() as Promise<unknown>,
}));

vi.mock("@/lib/demandDraft", () => ({
  readDemandDraft: () => draftMock.draft,
  draftMatchesContext: (draft: DemandDraft, ctx: { userId: string; municipalityId: string | null; personId: string | null; contactId: string | null; followupId: string | null }) =>
    draft.userId === ctx.userId &&
    (draft.municipalityId ?? null) === (ctx.municipalityId ?? null) &&
    !!ctx.personId &&
    draft.personId === ctx.personId &&
    (draft.contactId ?? null) === (ctx.contactId ?? null) &&
    (draft.followupId ?? null) === (ctx.followupId ?? null),
  saveDemandDraft: async (_userId: string, _mun: string | null, patch: Partial<DemandDraft>) => {
    const generation = ++draftMock.generation;
    const apply = async () => {
      if (generation < draftMock.generation) return null;
      draftMock.saved.push({ ...patch });
      draftMock.draft = { ...(draftMock.draft ?? {}), ...patch } as DemandDraft;
      return draftMock.draft;
    };
    const run = draftMock.chain.then(apply, apply);
    draftMock.chain = run.catch(() => undefined);
    return run;
  },
  clearDemandDraft: async () => {
    draftMock.generation++;
    draftMock.cleared++;
    draftMock.draft = null;
  },
  newDemandOperation: () => "nova-op-mock",
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const odonto: Service = {
  id: "svc-odonto", code: "ODONTO", revision: 2, label: "Odontologia",
  description: "Avaliação odontológica na unidade", active: true, team_id: "team-1",
  recipient_role: "HEALTH_PROFESSIONAL", priority: 1, has_destination: true, acceptance_mode: "AVALIACAO",
};

const baseDraft = (patch: Partial<DemandDraft> = {}): DemandDraft => ({
  operationId: "operacao-antiga",
  userId: "user-1",
  municipalityId: "mun-1",
  personId: "outra-pessoa",
  personLabel: "Outra Pessoa",
  serviceId: "svc-odonto",
  serviceRevision: 2,
  reasonOption: "Dor ou desconforto na boca",
  reasonText: "",
  contactId: null,
  followupId: null,
  step: 2,
  generation: 1,
  updatedAt: 1,
  ...patch,
});

let el: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let createCalls: Array<{ op: string; person: string | null; service: string; reason: string }>;
let deps: DemandFlowDeps;

function button(text: string): HTMLButtonElement {
  const found = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.trim().startsWith(text));
  if (!found) throw new Error(`botão não encontrado: ${text} | ${el.textContent}`);
  return found as HTMLButtonElement;
}
async function click(text: string) { await act(async () => button(text).click()); }
async function tick(ms = 10) { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); }
async function render(props: Partial<React.ComponentProps<typeof DemandFlow>> = {}) {
  await act(async () =>
    root.render(
      <DemandFlow userId="user-1" municipalityId="mun-1" initialPerson={{ id: "p-joao", label: "João Sintético" }} onClose={() => {}} deps={deps} {...props} />,
    ),
  );
  await tick();
}
function setInput(value: string) {
  const input = el.querySelector("input");
  if (!input) throw new Error(`campo de busca não encontrado | ${el.textContent}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set!;
  return act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  draftMock.draft = null;
  draftMock.saved = [];
  draftMock.cleared = 0;
  draftMock.generation = 0;
  draftMock.chain = Promise.resolve();
  createCalls = [];
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  deps = {
    listServices: async () => [odonto],
    create: async (op, person, service, reason) => {
      createCalls.push({ op, person, service: service.id, reason });
      return { id: "demand-r2", status: "ENVIADA", version: 1 };
    },
    searchPeople: async (q) => {
      const t = q.toLocaleLowerCase("pt-BR");
      if (t.includes("outra")) return [{ id: "outra-pessoa", label: "Outra Pessoa", context: "Microárea 1" }];
      if (t.includes("maria")) return [{ id: "p-maria", label: "Maria Sintética", context: "Microárea 1" }];
      return [];
    },
  };
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
});

// ---- Cenário 1 do auditor: município chega depois da montagem ----
it("R2-1: município tardio retoma o rascunho legítimo ao chegar", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético" });
  await render({ municipalityId: null });
  await render({ municipalityId: "mun-1" });
  await tick();
  expect(el.textContent).toContain("Rascunho retomado");
  expect(el.textContent).toContain("Dor ou desconforto na boca");
});

it("R2-1: antes do contexto chegar, nada é lido nem gravado", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético" });
  await render({ municipalityId: null });
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).not.toContain("Rascunho retomado");
  expect(draftMock.saved).toHaveLength(0);
  expect(draftMock.draft?.personId).toBe("p-joao");
});

it("R2-1: troca de município no meio limpa a tela sem sobrescrever o rascunho anterior", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético" });
  await render();
  await tick();
  expect(el.textContent).toContain("Rascunho retomado");
  await render({ municipalityId: "mun-2" });
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).not.toContain("Rascunho retomado");
  // O rascunho de mun-1 continua preservado (não foi sobrescrito pela troca).
  expect(draftMock.draft?.municipalityId).toBe("mun-1");
  expect(draftMock.draft?.personId).toBe("p-joao");
});

// ---- Cenário 2 do auditor: busca manual sem seleção prévia ----
it("R2-2: busca manual não exibe pessoa nem motivo do rascunho sem seleção atual", async () => {
  draftMock.draft = baseDraft();
  deps = { ...deps, searchPeople: async () => [] };
  await render({ initialPerson: null });
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).not.toContain("Outra Pessoa");
  expect(createCalls).toHaveLength(0);
});

it("R2-2: busca manual com acesso válido restaura só após selecionar a mesma pessoa", async () => {
  draftMock.draft = baseDraft();
  await render({ initialPerson: null });
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  await setInput("Outra");
  await click("Localizar");
  await tick();
  await click("Outra Pessoa");
  await tick();
  expect(el.textContent).toContain("Rascunho retomado");
  expect(el.textContent).toContain("Dor ou desconforto na boca");
});

it("R2-2: busca manual com seleção de outra pessoa não restaura o rascunho", async () => {
  draftMock.draft = baseDraft();
  await render({ initialPerson: null });
  await tick();
  await setInput("Maria");
  await click("Localizar");
  await tick();
  await click("Maria Sintética");
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
});

it("R2-2: busca manual revogada (erro do servidor) não exibe conteúdo do rascunho", async () => {
  draftMock.draft = baseDraft();
  deps = { ...deps, searchPeople: async () => { throw new Error("sem autorização"); } };
  await render({ initialPerson: null });
  await tick();
  await setInput("Outra");
  await click("Localizar");
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).not.toContain("Outra Pessoa");
  expect(el.textContent).toContain("Localização indisponível");
});

it("R2-2: sem rede, busca manual não exibe conteúdo do rascunho", async () => {
  draftMock.draft = baseDraft();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
  await render({ initialPerson: null });
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).not.toContain("Outra Pessoa");
});
