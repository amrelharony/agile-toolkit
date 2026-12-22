import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { InterruptItem, Sprint } from "@/lib/stores/workspace-types";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { interruptBufferStatus } from "@/lib/sprints/interrupts";
import { registry } from "@/lib/actions/registry";
import { sprintRisk, type SprintRiskFacts } from "@/lib/sprints/risk";
import { interruptBufferSteps } from "@/lib/tools/next-steps-phase42";
import "@/lib/actions/tools/interrupt-buffer";
import "@/lib/actions/tools/sprint";

/**
 * Audit V3 T125: at exactly 6 of 6 points the gauge said Used up, but the
 * Emergency Procedure waited for the 7th point. The buffer is spent at its
 * last point: the procedure shows then, on the page and for the agent,
 * while the gauge keeps "over" for more than the buffer.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/interrupt-buffer",
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn(), toolRunId: "t" }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { InterruptBufferClient } from "@/app/(tools)/interrupt-buffer/interrupt-buffer-client";
import { useInterruptBufferPrefs } from "@/app/(tools)/interrupt-buffer/store";

// 30 planned points with a 20% buffer: 6 points.
const SPRINT: Sprint = {
  id: "s1",
  name: "Sprint 14",
  startDate: "2026-11-02",
  endDate: "2026-11-13",
  pointsPlanned: 30,
  status: "active",
  interruptBuffer: { pct: 20 },
};
const items = (sizes: number[]): InterruptItem[] =>
  sizes.map((size, i) => ({
    id: `i${i}`,
    sprintId: "s1",
    title: `Bug ${i}`,
    kind: "bug",
    size,
    emergency: false,
    loggedAt: "2026-11-04T09:00:00.000Z",
  }));

beforeEach(() => {
  localStorage.clear();
  resetSelectedSprint();
  useInterruptBufferPrefs.setState({ emergencies: {} });
});

describe("Interrupt Buffer: used up to the last point", () => {
  it("is spent at 6 of 6, not over; neither at 5", () => {
    expect(interruptBufferStatus(SPRINT, items([5]))).toMatchObject({ spent: false, over: false });
    expect(interruptBufferStatus(SPRINT, items([5, 1]))).toMatchObject({
      state: "watch",
      leftPoints: 0,
      spent: true,
      over: false,
    });
    expect(interruptBufferStatus(SPRINT, items([5, 1, 1]))).toMatchObject({
      state: "over",
      spent: true,
      over: true,
    });
    // A 0-point buffer with nothing logged isn't spent.
    expect(interruptBufferStatus({ ...SPRINT, interruptBuffer: { points: 0 } }, []).spent).toBe(
      false
    );
  });

  it("shows the Emergency Procedure at 6 of 6, on the page and for the agent", async () => {
    useWorkspaceStore.setState({ sprints: [SPRINT], interruptItems: items([5, 1]) });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <InterruptBufferClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    expect(
      await screen.findByText("Used up", { selector: '[data-field="buffer-state"]' })
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Emergency Procedure" })).toBeInTheDocument();

    const state = (await registry
      .get("tool.interrupt_buffer.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      emergencyProcedure: { id: string }[] | null;
    };
    expect(state.emergencyProcedure?.[0].id).toBe("stop");
  });
});

describe("Interrupt Buffer: used up, in the cockpit and the next steps", () => {
  const facts = (interrupts: SprintRiskFacts["interrupts"]): SprintRiskFacts => ({
    sprint: { name: "Sprint 14", status: "active" },
    burn: {
      phase: "running",
      todayDay: 4,
      lengthDays: 10,
      source: "stories",
      done: 12,
      remaining: 18,
      scopeNow: 30,
      initialScope: 30,
      scopeAdded: 0,
      scopeRemoved: 0,
      unpointedOpen: 0,
    },
    status: { gap: 0, projectedFinishDay: 9.5, willFinishOnTime: true, cantTell: false },
    blockedStories: 0,
    impediments: { open: 0, severe: 0, critical: 0, escalated: 0, overdue: 0 },
    interrupts,
  });

  it("puts the goal at risk with the Emergency Procedure at 6 of 6, and only watches at 5", () => {
    const spent = sprintRisk(facts(interruptBufferStatus(SPRINT, items([5, 1]))));
    expect(spent.reasons[0]).toMatchObject({
      id: "interrupts",
      level: "at_risk",
      tryThis: "Run the Emergency Procedure: stop, tell the Product Owner and re-plan the sprint.",
    });
    const nearly = sprintRisk(facts(interruptBufferStatus(SPRINT, items([5]))));
    expect(nearly.reasons[0]).toMatchObject({ id: "interrupts", level: "watch" });
    expect(nearly.reasons[0].tryThis).toMatch(/^Hold new requests/);
  });

  it("sends the team to re-plan with the Product Owner at 6 of 6", () => {
    const steps = interruptBufferSteps({ sprints: [SPRINT], items: items([5, 1]) });
    expect(steps[0]).toMatchObject({
      id: "interrupt-buffer-over",
      label: "Re-plan with the Product Owner in the cockpit",
    });
    expect(interruptBufferSteps({ sprints: [SPRINT], items: items([5]) })).toEqual([]);
  });

  it("says the same in the agent's sprint risk", async () => {
    useWorkspaceStore.setState({
      sprints: [SPRINT],
      sprintSeries: [],
      stories: [],
      impediments: [],
      interruptItems: items([5, 1]),
      ceremonyCadences: [],
    });
    const r = (await registry
      .get("tool.sprint.risk")!
      .handler({ today: "2026-11-05" }, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      reasons: { id: string; level: string; tryThis: string }[];
      facts: { interrupts: { state: string; spent: boolean } | null };
    };
    expect(r.reasons.find((x) => x.id === "interrupts")).toMatchObject({ level: "at_risk" });
    expect(r.facts.interrupts).toMatchObject({ state: "watch", spent: true });
  });
});
