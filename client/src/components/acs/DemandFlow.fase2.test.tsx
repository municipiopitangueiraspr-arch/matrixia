// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DemandFlow, destinationText, reasonOptionsFor, type DemandFlowDeps } from "./DemandFlow";
import type { Service } from "@/lib/healthDemands";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const assistencial: Service = {
  id: "svc-odonto",
  code: "ODONTO",
  revision: 2,
  label: "Odontologia",
  description: "Avaliação odontológica na unidade",
  active: true,
  team_id: "team-1",
  recipient_role: "HEALTH_PROFESSIONAL",
  priority: 1,
  has_destination: true,
  acceptance_mode: "AVALIACAO",
  nature: "ASSISTENCIAL",
  reasons: [{ label: "Dor de dente relatada" }, { label: "Avaliação solicitada pela equipe" }],
  required_fields: [{ field: "reason", label: "Motivo da solicitação" }],
  origin_codes: ["ACS"],
  sla_business_days: 5,
};
const administrativa: Service = {
  id: "svc-interno",
  code: "INTERNO_TESTE",
  revision: 1,
  label: "Demanda interna de teste",
  description: "Solicitação administrativa interna",
  active: true,
  team_id: null,
  recipient_role: null,
  priority: 0,
  has_destination: false,
  destination_ready: true,
  acceptance_mode: "AVALIACAO",
  nature: "ADMINISTRATIVA",
  instructions: "Descreva somente a necessidade administrativa.",
  reasons: [{ label: "Apoio administrativo à unidade" }],
  required_fields: [{ field: "reason", label: "Motivo da solicitação" }],
  origin_codes: ["PROFISSIONAL"],
};

let el: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let createCalls: Array<{ person: string | null; service: string; reason: string }>;
let deps: DemandFlowDeps;

function button(text: string): HTMLButtonElement {
  const found = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.trim().startsWith(text));
  if (!found) throw new Error(`botão não encontrado: ${text} | ${el.textContent}`);
  return found as HTMLButtonElement;
}
async function click(text: string) {
  await act(async () => button(text).click());
}
async function tick() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
}

beforeEach(() => {
  createCalls = [];
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  deps = {
    listServices: async () => [assistencial, administrativa],
    create: async (_op, person, service, reason) => {
      createCalls.push({ person, service: service.id, reason });
      return { id: "demand-f2", status: "ENVIADA", version: 1, awaiting_route: service.team_id == null };
    },
    searchPeople: async () => [],
  };
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
});

it("F2.1/F2.4: motivos vêm da regra versionada do catálogo", () => {
  expect(reasonOptionsFor(assistencial)).toEqual(["Dor de dente relatada", "Avaliação solicitada pela equipe"]);
  expect(reasonOptionsFor(administrativa)).toEqual(["Apoio administrativo à unidade"]);
});

it("F2.3: sem destino pronto, a jornada não confirma entrega inexistente", () => {
  expect(destinationText({ ...administrativa, destination_ready: false })).toContain("nenhum encaminhamento é confirmado");
  expect(destinationText(administrativa)).toContain("Triagem administrativa");
});

it("F2.4: serviço administrativo é criado sem cidadão e sem etapa de pessoa", async () => {
  await act(async () =>
    root.render(
      <DemandFlow userId="user-1" municipalityId="mun-1" initialPerson={null} onClose={() => {}} deps={deps} />,
    ),
  );
  await tick();
  // Sem pessoa conhecida a jornada começa na busca (Fase 1); o caminho
  // administrativo aparece ao avançar para “Atendimento” pela prévia.
  expect(el.textContent).toContain("Para quem vamos solicitar?");
  await click("Editar atendimento");
  await tick();
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
  await click("Demanda interna de teste");
  await tick();
  expect(el.textContent).toContain("Descreva somente a necessidade administrativa.");
  await click("Apoio administrativo à unidade");
  await tick();
  expect(el.textContent).toContain("Confira e confirme");
  expect(el.textContent).toContain("Administrativa interna");
  expect(el.textContent).toContain("Não se aplica (demanda administrativa interna)");
  await click("Confirmar e encaminhar");
  await tick();
  expect(createCalls).toEqual([{ person: null, service: "svc-interno", reason: "Apoio administrativo à unidade" }]);
  expect(el.textContent).toContain("Protocolo demand-f2");
});

it("F2.4: assistencial continua exigindo a pessoa autorizada", async () => {
  await act(async () =>
    root.render(
      <DemandFlow userId="user-1" municipalityId="mun-1" initialPerson={null} onClose={() => {}} deps={deps} />,
    ),
  );
  await tick();
  // Sem pessoa escolhida, a jornada fica na busca e nunca envia com person null.
  expect(el.textContent).toContain("Para quem vamos solicitar?");
  expect(createCalls).toHaveLength(0);
});

it("F2.4: mudança de revisão durante o preenchimento é revalidada antes do envio", async () => {
  let calls = 0;
  deps = {
    ...deps,
    listServices: async () => {
      calls++;
      return calls === 1 ? [assistencial] : [{ ...assistencial, revision: 3 }];
    },
  };
  await act(async () =>
    root.render(
      <DemandFlow
        userId="user-1"
        municipalityId="mun-1"
        initialPerson={{ id: "p-joao", label: "João Sintético" }}
        onClose={() => {}}
        deps={deps}
      />,
    ),
  );
  await tick();
  await click("Odontologia");
  await tick();
  await click("Dor de dente relatada");
  await tick();
  await click("Confirmar e encaminhar");
  await tick();
  expect(createCalls).toHaveLength(0);
  expect(el.textContent).toContain("mudou ou ficou indisponível");
});
