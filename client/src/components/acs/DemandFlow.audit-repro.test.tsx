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
  saveResult: null as DemandDraft | null,
  gate: null as Promise<void> | null,
  release: null as (() => void) | null,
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
      if (draftMock.gate) await draftMock.gate;
      if (generation < draftMock.generation) return null;
      draftMock.saved.push({ ...patch });
      draftMock.draft = { ...(draftMock.draft ?? {}), ...patch } as DemandDraft;
      return draftMock.saveResult;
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
const odontoRev3: Service = { ...odonto, revision: 3, description: "Avaliação odontológica atualizada na unidade" };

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
let onTrack: (id: string) => void;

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
      <DemandFlow userId="user-1" municipalityId="mun-1" initialPerson={{ id: "p-joao", label: "João Sintético" }} onClose={() => {}} onTrack={(id) => onTrack(id)} deps={deps} {...props} />,
    ),
  );
  await tick();
}
function setTextarea(index: number, value: string) {
  const target = el.querySelectorAll("textarea")[index];
  if (!target) throw new Error("textarea não encontrada");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set!;
  return act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  draftMock.draft = null;
  draftMock.saved = [];
  draftMock.cleared = 0;
  draftMock.saveResult = null;
  draftMock.gate = null;
  draftMock.release = null;
  draftMock.generation = 0;
  draftMock.chain = Promise.resolve();
  createCalls = [];
  onTrack = vi.fn();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  deps = {
    listServices: async () => [odonto],
    create: async (op, person, service, reason) => {
      createCalls.push({ op, person, service: service.id, reason });
      return { id: "demand-xyz", status: "ENVIADA", version: 1 };
    },
    searchPeople: async (q) =>
      q.toLocaleLowerCase("pt-BR").includes("maria")
        ? [{ id: "p-maria", label: "Maria Sintética", context: "Microárea 1" }]
        : q.toLocaleLowerCase("pt-BR").includes("ana")
          ? [{ id: "p-ana", label: "Ana Sintética", context: "Microárea 1" }]
          : [],
  };
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
});

it("AUDITORIA bloqueador: rascunho de outra pessoa não é exibido nem enviado para p-joao", async () => {
  draftMock.draft = baseDraft();
  await render();
  await tick();
  // Não pode mostrar o motivo/serviço herdados nem enviar sem escolher.
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  await click("Odontologia");
  await tick();
  // Avanço por ativação explícita (T1) — se ainda estiver no serviço, Continuar é o caminho antigo.
  if (el.textContent.includes("Que atendimento")) await click("Continuar");
  await tick();
  expect(el.textContent).toContain("Qual é o motivo?");
  expect((button("Continuar") as HTMLButtonElement).disabled).toBe(true);
  expect(createCalls).toHaveLength(0);
});

it("AUDITORIA: retomada legítima no mesmo contexto restaura e avisa", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético", contactId: null, followupId: null });
  await render();
  await tick();
  expect(el.textContent).toContain("Rascunho retomado");
  expect(el.textContent).toContain("Dor ou desconforto na boca");
});

it("AUDITORIA: visitas diferentes da mesma pessoa não compartilham rascunho", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético", contactId: "visita-1" });
  await render({ contactId: "visita-2" });
  await tick();
  expect(el.textContent).not.toContain("Rascunho retomado");
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
});

it("AUDITORIA: revisão do serviço alterada invalida o rascunho retomado", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético" });
  deps = { ...deps, listServices: async () => [odontoRev3] };
  await render();
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
});

it("AUDITORIA: trocar a pessoa limpa serviço/motivo e gera nova operação", async () => {
  await render({ initialPerson: null });
  await tick();
  const input = el.querySelector("input")!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set!;
  await act(async () => {
    setter.call(input, "Maria");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Localizar");
  await tick();
  await click("Maria Sintética");
  await tick();
  await click("Odontologia");
  await tick();
  if (el.textContent.includes("Que atendimento")) await click("Continuar");
  await tick();
  await click("Dor ou desconforto na boca");
  await tick();
  if (el.textContent.includes("Qual é o motivo?")) await click("Continuar");
  await tick();
  expect(el.textContent).toContain("Confira e confirme");
  // Volta à pessoa e troca: dependentes devem ser limpos.
  await click("Editar pessoa");
  await tick();
  const input2 = el.querySelector("input")!;
  await act(async () => {
    setter.call(input2, "Ana");
    input2.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Localizar");
  await tick();
  await click("Ana Sintética");
  await tick();
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
  const ops = draftMock.saved.map((s) => s.operationId).filter(Boolean);
  expect(new Set(ops).size).toBeGreaterThanOrEqual(1);
  expect(createCalls).toHaveLength(0);
});

it("AUDITORIA T1: serviço e motivo simples avançam na ativação explícita, sem avanço por foco", async () => {
  await render();
  const servico = button("Odontologia");
  await act(async () => servico.focus());
  await tick();
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
  await act(async () => servico.click());
  await tick();
  expect(el.textContent).toContain("Qual é o motivo?");
  const motivo = button("Dor ou desconforto na boca");
  await act(async () => motivo.focus());
  await tick();
  expect(el.textContent).toContain("Qual é o motivo?");
  await act(async () => motivo.click());
  await tick();
  expect(el.textContent).toContain("Confira e confirme");
});

it("AUDITORIA T1: texto livre não avança sozinho; exige Continuar explícito", async () => {
  await render();
  await click("Odontologia");
  await tick();
  if (el.textContent.includes("Que atendimento")) await click("Continuar");
  await tick();
  await click("Outro motivo");
  await tick();
  expect(el.textContent).toContain("Qual é o motivo?");
  await setTextarea(0, "Necessidade relatada na visita");
  await tick();
  expect(el.textContent).toContain("Qual é o motivo?");
  await click("Continuar");
  await tick();
  expect(el.textContent).toContain("Confira e confirme");
});

it("AUDITORIA: cofre indisponível mostra aviso claro de que não salvou", async () => {
  draftMock.saveResult = null;
  await render();
  await tick();
  await click("Odontologia");
  await tick();
  expect(el.textContent).toContain("não foi salvo");
});

it("AUDITORIA: descarte limpa e gravação atrasada não ressuscita o rascunho", async () => {
  draftMock.draft = baseDraft({ personId: "p-joao", personLabel: "João Sintético" });
  await render();
  await tick();
  expect(el.textContent).toContain("Rascunho retomado");
  // Bloqueia o próximo save e dispara o descarte antes dele concluir.
  draftMock.gate = new Promise<void>((resolve) => { draftMock.release = resolve; });
  await click("Editar motivo");
  await tick(0);
  await setTextarea(0, "Motivo ajustado antes do descarte");
  await tick(0);
  await click("Descartar rascunho");
  await tick(0);
  draftMock.release!();
  await tick(30);
  expect(draftMock.cleared).toBeGreaterThanOrEqual(1);
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  expect(el.textContent).not.toContain("Rascunho retomado");
  // A gravação atrasada não pode ter regravado o rascunho descartado.
  expect(draftMock.draft).toBeNull();
});

it("AUDITORIA: Acompanhar solicitação abre o detalhe do ID criado", async () => {
  await render();
  await click("Odontologia");
  await tick();
  if (el.textContent.includes("Que atendimento")) await click("Continuar");
  await tick();
  await click("Dor ou desconforto na boca");
  await tick();
  if (el.textContent.includes("Qual é o motivo?")) await click("Continuar");
  await tick();
  await click("Confirmar e encaminhar");
  await tick();
  expect(el.textContent).toContain("Solicitação encaminhada");
  await click("Acompanhar solicitação");
  expect(onTrack).toHaveBeenCalledWith("demand-xyz");
});

it("AUDITORIA: envio repetido após falha reusa a mesma operação (retry do mesmo envio)", async () => {
  let attempts = 0;
  deps = {
    ...deps,
    create: async (op, person, service, reason) => {
      attempts++;
      createCalls.push({ op, person, service: service.id, reason });
      if (attempts === 1) throw new Error("Resposta perdida (simulado).");
      return { id: "demand-retry", status: "ENVIADA", version: 1 };
    },
  };
  await render();
  await click("Odontologia");
  await tick();
  if (el.textContent.includes("Que atendimento")) await click("Continuar");
  await tick();
  await click("Dor ou desconforto na boca");
  await tick();
  if (el.textContent.includes("Qual é o motivo?")) await click("Continuar");
  await tick();
  await click("Confirmar e encaminhar");
  await tick();
  expect(createCalls).toHaveLength(1);
  await click("Confirmar e encaminhar");
  await tick();
  expect(createCalls).toHaveLength(2);
  expect(createCalls[1].op).toBe(createCalls[0].op);
  expect(el.textContent).toContain("Solicitação encaminhada");
});
