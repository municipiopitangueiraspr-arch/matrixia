// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GovernanceWorkDesk } from "./GovernanceWorkDesk";
import type { GovernanceJourneyCounts } from "@/lib/governanceJourneys";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const counts: GovernanceJourneyCounts = {
  pendingInvites: 2,
  usersWithoutEffectiveAccess: 1,
  assignmentsToReview: 3,
  inactiveUsers: 0,
  taskGrantAssignments: 4,
  effectiveAccesses: 12,
  units: 5,
  modules: 3,
  notices: 2,
  auditEvents: 18,
};

function renderDesk(loadState: React.ComponentProps<typeof GovernanceWorkDesk>["loadState"], loadError?: string) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(
    <GovernanceWorkDesk
      counts={counts}
      activeJourney={null}
      loadState={loadState}
      loadError={loadError}
      onStartJourney={vi.fn()}
      onNavigate={vi.fn()}
    />,
  ));
  return { container, root };
}

describe("Mesa de Trabalho de Governança", () => {
  let roots: Root[] = [];

  beforeEach(() => {
    document.body.innerHTML = "";
    roots = [];
  });

  afterEach(() => {
    act(() => roots.forEach((root) => root.unmount()));
  });

  it("não apresenta contagens nem ativa ações durante o carregamento", () => {
    const rendered = renderDesk("loading");
    roots.push(rendered.root);
    expect(rendered.container.textContent).toContain("Carregando prioridades e fontes server-side");
    expect(rendered.container.textContent).not.toContain("2 pendentes");
    expect([...rendered.container.querySelectorAll<HTMLButtonElement>("button")].some((button) => button.disabled)).toBe(true);
  });

  it("diferencia erro de carregamento de ausência de pendências e não converte erro em zero", () => {
    const rendered = renderDesk("error", "Falha da consulta autorizada");
    roots.push(rendered.root);
    expect(rendered.container.textContent).toContain("Não foi possível carregar as prioridades");
    expect(rendered.container.textContent).toContain("Falha da consulta autorizada");
    expect(rendered.container.textContent).not.toContain("Nenhuma pendência");
    expect(rendered.container.textContent).not.toContain("2 pendentes");
  });

  it("mantém o estado de fonte indisponível explícito", () => {
    const rendered = renderDesk("unavailable");
    roots.push(rendered.root);
    expect(rendered.container.textContent).toContain("A fonte dos indicadores ainda não está disponível");
    expect(rendered.container.textContent).toContain("As pendências não serão apresentadas como zero");
  });

  it("exibe a contagem server-side quando a carga está pronta", () => {
    const rendered = renderDesk("ready");
    roots.push(rendered.root);
    expect(rendered.container.textContent).toContain("2 pendentes");
    expect(rendered.container.textContent).toContain("4 itens para revisar");
    expect(rendered.container.textContent).not.toContain("Indicadores indisponíveis");
  });
});
