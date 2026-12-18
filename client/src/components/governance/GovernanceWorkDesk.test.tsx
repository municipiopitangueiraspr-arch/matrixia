// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGovernanceJourney } from "@/lib/governanceJourneys";
import { GovernanceWorkDesk } from "./GovernanceWorkDesk";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const counts = {
  pendingInvites: 0,
  usersWithoutEffectiveAccess: 0,
  assignmentsToReview: 0,
  inactiveUsers: 2,
  taskGrantAssignments: 0,
  effectiveAccesses: 0,
  units: 0,
  modules: 0,
  notices: 0,
  auditEvents: 0,
};

describe("GovernanceWorkDesk lifecycle journey", () => {
  let root: Root | null = null;
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
  });

  it("inicia a jornada de estado sem sair da Mesa", () => {
    const onStartJourney = vi.fn();
    const onNavigate = vi.fn();
    act(() => root?.render(<GovernanceWorkDesk counts={counts} activeJourney={null} onStartJourney={onStartJourney} onNavigate={onNavigate} />));
    const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("Revisar estado"));
    expect(button).toBeDefined();
    act(() => button?.click());
    expect(onStartJourney).toHaveBeenCalledWith(expect.objectContaining({ type: "manage-user-state", status: "active" }));
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("retoma uma jornada conduzida pela Mesa", () => {
    const onStartJourney = vi.fn();
    const onNavigate = vi.fn();
    const journey = createGovernanceJourney("manage-user-state");
    act(() => root?.render(<GovernanceWorkDesk counts={counts} activeJourney={journey} onStartJourney={onStartJourney} onNavigate={onNavigate} />));
    const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("Retomar"));
    expect(button).toBeDefined();
    act(() => button?.click());
    expect(onNavigate).toHaveBeenCalledWith("mesa");
  });
});
