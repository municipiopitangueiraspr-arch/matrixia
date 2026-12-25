// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DemandFlow, reasonOptionsFor, type DemandFlowDeps } from "./DemandFlow";
import type { Service } from "@/lib/healthDemands";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const odonto: Service = {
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
};
const vacina: Service = {
  id: "svc-vacina",
  code: "VACINA",
  revision: 1,
  label: "Vacinação",
  description: "Atualização vacinal",
  active: true,
  team_id: null,
  recipient_role: null,
  priority: 0,
  has_destination: false,
  acceptance_mode: "AVALIACAO",
};

let el: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let createCalls: Array<{ op: string; person: string | null; service: string; reason: string }>;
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
    listServices: async () => [odonto, vacina],
    create: async (op, person, service, reason) => {
      createCalls.push({ op, person, service: service.id, reason });
      return { id: "demand-123", status: "ENVIADA", version: 1 };
    },
    searchPeople: async (query) =>
      query.toLocaleLowerCase("pt-BR").includes("maria")
        ? [{ id: "p-maria", label: "Maria Sintética", context: "Microárea 1" }]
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

async function render(props: Partial<React.ComponentProps<typeof DemandFlow>> = {}) {
  await act(async () =>
    root.render(
      <DemandFlow
        userId="user-1"
        municipalityId="mun-1"
        initialPerson={{ id: "p-joao", label: "João Sintético" }}
        onClose={() => {}}
        deps={deps}
        {...props}
      />,
    ),
  );
  await tick();
}

it("F1.2/F1.3: pergunta o atendimento, o motivo e confirma uma única vez com retorno verificável", async () => {
  await render();
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
  await click("Odontologia");
  await tick();
  expect(el.textContent).toContain("Qual é o motivo?");
  await click("Dor ou desconforto na boca");
  await tick();
  expect(el.textContent).toContain("Confira e confirme");
  expect(el.textContent).toContain("Setor responsável definido no catálogo");
  // duplo toque não duplica a operação
  await act(async () => {
    button("Confirmar e encaminhar").click();
    button("Confirmar e encaminhar").click();
  });
  await tick();
  expect(createCalls).toHaveLength(1);
  expect(createCalls[0]).toMatchObject({ person: "p-joao", service: "svc-odonto", reason: "Dor ou desconforto na boca" });
  expect(el.textContent).toContain("Solicitação encaminhada");
  expect(el.textContent).toContain("demand-123");
  expect(el.textContent).toContain("Voltar à visita");
});

it("F1.1: sem pessoa conhecida, busca autorizada na microárea e escolhe o resultado", async () => {
  await render({ initialPerson: null });
  expect(el.textContent).toContain("Para quem vamos solicitar?");
  const input = el.querySelector("input")!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set!;
  await act(async () => {
    setter.call(input, "Maria");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Localizar");
  await tick();
  await click("Maria Sintética");
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
});

it("F1.1: família com várias pessoas exige escolha antes do atendimento", async () => {
  await render({
    initialPerson: null,
    origin: "familia",
    familyCandidates: [
      { id: "p-a", label: "Ana Sintética" },
      { id: "p-b", label: "Beto Sintético" },
    ],
  });
  expect(el.textContent).toContain("Esta família tem várias pessoas");
  await click("Beto Sintético");
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
});

it("F1.2: destino sem equipe vai para a triagem administrativa, sem inventar disponibilidade", async () => {
  await render();
  await click("Vacinação");
  expect(el.textContent).toContain("Triagem administrativa da Secretaria de Saúde");
});

it("F1.3: trocar o serviço invalida o motivo anterior e voltar preserva as escolhas", async () => {
  await render();
  await click("Odontologia");
  await tick();
  await click("Dor ou desconforto na boca");
  await tick();
  await click("Editar atendimento");
  await click("Vacinação");
  await tick();
  // motivo odontológico não pode permanecer como prévia válida
  expect(el.textContent).not.toContain("Dor ou desconforto na boca");
  // a ativação do novo serviço já avançou para o motivo
  expect(el.textContent).toContain("Qual é o motivo?");
});

it("F1.2: catálogo vazio orienta configuração autorizada sem embutir serviço fictício", async () => {
  deps = { ...deps, listServices: async () => [] };
  await render();
  expect(el.textContent).toContain("Nenhum serviço ativo no catálogo");
  expect(el.textContent).toContain("Nenhuma disponibilidade foi inventada");
});

it("motivos pertinentes por serviço + alternativa livre sempre presente", () => {
  expect(reasonOptionsFor(odonto)).toContain("Dor ou desconforto na boca");
  expect(reasonOptionsFor(vacina)).toContain("Atualização do calendário vacinal");
  expect(reasonOptionsFor(null)).toEqual([]);
});

function setTextarea(el: HTMLDivElement, index: number, value: string) {
  const areas = el.querySelectorAll("textarea");
  const target = areas[index];
  if (!target) throw new Error("textarea não encontrada");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set!;
  return act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("F1.3: motivo livre exige texto e o ajuste manual prevalece sobre a opção", async () => {
  await render();
  await click("Odontologia");
  await tick();
  await click("Outro motivo");
  await tick();
  expect((button("Continuar") as HTMLButtonElement).disabled).toBe(true);
  await setTextarea(el, 0, "Necessidade relatada na visita");
  await tick();
  expect((button("Continuar") as HTMLButtonElement).disabled).toBe(false);
  await click("Dor ou desconforto na boca");
  await tick();
  // o texto ajustado continua valendo até ser limpo
  expect(el.textContent).toContain("Confira e confirme");
  await act(async () => button("Confirmar e encaminhar").click());
  await tick();
  expect(createCalls[0]?.reason).toBe("Necessidade relatada na visita");
});

it("F1.3: editar pela prévia retorna à etapa e voltar preserva as escolhas", async () => {
  const onClose = vi.fn();
  await render({ onClose });
  await click("Odontologia");
  await tick();
  await click("Dor ou desconforto na boca");
  await tick();
  expect(el.textContent).toContain("Confira e confirme");
  await click("Editar motivo");
  expect(el.textContent).toContain("Qual é o motivo?");
  await act(async () => button("Voltar").click());
  expect(el.textContent).toContain("Que atendimento vamos solicitar?");
  expect(el.textContent).toContain("Odontologia");
  await act(async () => button("Sair sem enviar").click());
  expect(onClose).toHaveBeenCalled();
});

it("F1.1: pessoa conhecida pula a busca e a prévia não oferece editar pessoa", async () => {
  await render();
  expect(el.textContent).not.toContain("Para quem vamos solicitar?");
  expect(el.textContent).not.toContain("Editar pessoa");
  expect(el.textContent).toContain("João Sintético");
});
