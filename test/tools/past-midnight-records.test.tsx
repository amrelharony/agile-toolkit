/**
 * What a page left open past midnight writes and says: the day a risk was
 * closed, a stakeholder was contacted, a training pair was done or a
 * decision was carried out is the day it is done on, not the day the page
 * was opened; the real today is accepted; and "due tomorrow" turns into
 * "due today" without a reload (hooks/use-today).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    dismiss: () => {},
    error: () => {},
    success: () => {},
    info: () => {},
  }),
}));
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
// Charts and whatever else a page loads late: no form is in them.
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { CostOfDelayClient } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";
import { DecisionLogClient } from "@/app/(tools)/decision-log/decision-log-client";
import { DesignSprintClient } from "@/app/(tools)/design-sprint/design-sprint-client";
import { newDesignSprintPlan } from "@/lib/design-sprint/plan";
import { HypothesisTrackerClient } from "@/app/(tools)/hypothesis-tracker/hypothesis-tracker-client";
import { ImpedimentsClient } from "@/app/(tools)/impediments/impediments-client";
import { MoodTrackerClient } from "@/app/(tools)/mood-tracker/mood-tracker-client";
import { OneOnOneClient } from "@/app/(tools)/one-on-one/one-on-one-client";
import { STORAGE_KEY as ONE_ON_ONE_KEY } from "@/app/(tools)/one-on-one/model";
import { ProductMetricsClient } from "@/app/(tools)/product-metrics/product-metrics-client";
import { ReleasePlannerClient } from "@/app/(tools)/release-planner/release-planner-client";
import { RiskRegisterClient } from "@/app/(tools)/risk-register/risk-register-client";
import { ScrumOfScrumsClient } from "@/app/(tools)/scrum-of-scrums/scrum-of-scrums-client";
import { SkillsMatrixClient } from "@/app/(tools)/skills-matrix/skills-matrix-client";
import { StakeholderMapClient } from "@/app/(tools)/stakeholder-map/stakeholder-map-client";
import { STORAGE_KEY as STAKEHOLDER_KEY } from "@/app/(tools)/stakeholder-map/model";

const start = useWorkspaceStore.getState();
const ws = () => useWorkspaceStore.getState();
const seed = (patch: Record<string, unknown>) => useWorkspaceStore.setState(patch);

async function open(Tool: ComponentType) {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <Tool />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await act(async () => {});
}

/** The tab slept through the night: no timer ran, then somebody opens it again. */
function nextMorning() {
  vi.setSystemTime(new Date(2027, 0, 1, 9, 2));
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
const NEXT_DAY = "2027-01-01";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 31, 22, 0));
  localStorage.clear();
  useWorkspaceStore.setState(start, true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a page left open past midnight", () => {
  it("risk register: a risk is closed on the day it is closed", async () => {
    seed({
      risks: [
        {
          id: "a",
          title: "Alpha",
          probability: 3,
          impact: 3,
          status: "open",
          raisedAt: "2026-12-01",
        },
      ],
    });
    await open(RiskRegisterClient);
    nextMorning();
    fireEvent.change(screen.getByRole("combobox", { name: "Status of Alpha" }), {
      target: { value: "closed" },
    });
    expect(ws().risks?.[0].resolvedAt).toBe(NEXT_DAY);
    // And the box takes the real today.
    const day = screen.getByLabelText("Closed on, Alpha");
    expect(day).toHaveAttribute("max", NEXT_DAY);
    fireEvent.change(day, { target: { value: "2026-12-30" } });
    fireEvent.change(day, { target: { value: NEXT_DAY } });
    expect(ws().risks?.[0].resolvedAt).toBe(NEXT_DAY);
    expect(screen.queryByText("Pick today or an earlier day.")).toBeNull();
  });

  it("stakeholder map: tomorrow's touch is today's, and contacting them settles it", async () => {
    localStorage.setItem(
      STAKEHOLDER_KEY,
      JSON.stringify([{ id: "p", name: "Priya", interest: 5, authority: 5, nextTouchAt: NEXT_DAY }])
    );
    await open(StakeholderMapClient);
    expect(screen.getAllByText("Next touch in 1 day").length).toBeGreaterThan(0);
    nextMorning();
    expect(screen.queryByText("Next touch in 1 day")).toBeNull();
    expect(screen.getAllByText("Next touch today").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Contacted Priya today" }));
    const [row] = JSON.parse(localStorage.getItem(STAKEHOLDER_KEY) ?? "[]");
    expect(row.lastContactAt).toBe(NEXT_DAY);
    expect(row.nextTouchAt).toBeUndefined();
  });

  it("release planner: a plan with no start date starts on the new day", async () => {
    await open(ReleasePlannerClient);
    expect(screen.getByLabelText(/^Start/)).toHaveValue("2026-12-31");
    nextMorning();
    expect(screen.getByLabelText(/^Start/)).toHaveValue(NEXT_DAY);
  });

  it("skills matrix: a training pair is done on the day it is done", async () => {
    seed({
      teamMembers: [{ id: "bo", name: "Bo" }],
      skillsMatrices: [
        {
          id: "skillsMatrix:current",
          members: [],
          skills: [{ id: "k8s", name: "Kubernetes" }],
          grid: { k8s: { bo: 1 } },
          version: 2,
          training: [{ id: "t", skillId: "k8s", learnerId: "bo", toLevel: 2, createdAt: "" }],
        },
      ],
    });
    await open(SkillsMatrixClient);
    nextMorning();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(ws().skillsMatrices?.[0].training?.[0].doneAt).toBe(NEXT_DAY);
  });

  it("1:1s: an action due yesterday is overdue, and Done is today", async () => {
    localStorage.setItem(
      ONE_ON_ONE_KEY,
      JSON.stringify([
        {
          id: "m1",
          manager: "Mia",
          report: "Raj",
          date: "2026-12-20",
          agenda: [{ id: "a", text: "Flaky CI", status: "action_required", dueDate: "2026-12-31" }],
        },
      ])
    );
    await open(OneOnOneClient);
    const overdue = () =>
      screen.getByText("Action items overdue", { selector: "span.line-clamp-2" }).parentElement!
        .parentElement!.textContent;
    expect(overdue()).toBe("Action items overdue0");
    nextMorning();
    expect(overdue()).toBe("Action items overdue1");
    fireEvent.click(screen.getByRole("button", { name: "Open 1:1 from 2026-12-20" }));
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Status of Flaky CI" })).getByRole("radio", {
        name: "Done",
      })
    );
    expect(JSON.parse(localStorage.getItem(ONE_ON_ONE_KEY) ?? "[]")[0].agenda[0].doneAt).toBe(
      NEXT_DAY
    );
  });

  it("DACI: a decision is carried out on the day it is", async () => {
    seed({
      decisions: [
        {
          id: "DACI-0001",
          template: "daci",
          title: "Pick the vendor",
          status: "accepted",
          context: "",
          decision: "We will use Acme",
          consequences: "",
          date: "2026-12-20",
          decidedAt: "2026-12-21",
        },
      ],
    });
    await open(() => <DecisionLogClient template="daci" />);
    nextMorning();
    fireEvent.click(screen.getByRole("button", { name: /Pick the vendor/ }));
    fireEvent.click(screen.getByRole("button", { name: "Mark carried out" }));
    expect(ws().decisions?.[0].implementedAt).toBe(NEXT_DAY);
  });

  it("hypotheses: a result is dated the day it is recorded", async () => {
    seed({
      hypothesisTrackers: [
        {
          id: "hypothesisTracker:current",
          hypotheses: [
            {
              id: "h",
              believe: "short forms convert",
              willDo: "shorten one",
              toLearn: "whether it helps",
              successMetric: "more sign-ups",
              status: "running",
              raisedAt: "2026-12-20",
            },
          ],
        },
      ],
    });
    await open(HypothesisTrackerClient);
    nextMorning();
    fireEvent.change(screen.getByLabelText(/^Status/), { target: { value: "validated" } });
    expect(ws().hypothesisTrackers?.[0].hypotheses[0]).toMatchObject({
      status: "validated",
      resolvedAt: NEXT_DAY,
    });
  });

  it("design sprint: the second morning is Day 2", async () => {
    // Thursday 31 December, then Friday 1 January.
    const plan = newDesignSprintPlan({ name: "Onboarding", startDate: "2026-12-31" }, {});
    seed({ designSprints: [{ id: "designSprint:current", sprint: plan }] });
    await open(DesignSprintClient);
    expect(screen.getByText("Day 1 of 5 · Map")).toBeInTheDocument();
    nextMorning();
    expect(screen.getByText("Day 2 of 5 · Sketch")).toBeInTheDocument();
    expect(screen.getByText("Day 2 · Sketch")).toBeInTheDocument();
  });

  it("design sprint: a task half written in the evening is still there", async () => {
    const plan = newDesignSprintPlan({ name: "Onboarding", startDate: "2026-12-31" }, {});
    seed({ designSprints: [{ id: "designSprint:current", sprint: plan }] });
    await open(DesignSprintClient);
    const box = screen.getByRole("textbox", { name: "New task" });
    fireEvent.change(box, { target: { value: "Call the bank" } });
    nextMorning();
    // Today is Day 2, but the day it was written on stays open.
    expect(screen.getByText("Day 2 of 5 · Sketch")).toBeInTheDocument();
    expect(screen.getByText("Day 1 · Map")).toBeInTheDocument();
    expect(box).toBeInTheDocument();
    expect(box).toHaveValue("Call the bank");
  });

  it("mood tracker: a note not saved yet moves on with the day, a picked day starts clean", async () => {
    seed({ teamMembers: [{ id: "ana", name: "Ana" }] });
    await open(MoodTrackerClient);
    const note = () => screen.getByLabelText("Note for Ana");
    fireEvent.change(note(), { target: { value: "Long day" } });
    nextMorning();
    expect(screen.getByLabelText("Check-ins for")).toHaveValue(NEXT_DAY);
    expect(note()).toHaveValue("Long day");
    fireEvent.click(screen.getByRole("button", { name: "Good" }));
    expect(ws().moodEntries).toMatchObject([{ memberId: "ana", date: NEXT_DAY, note: "Long day" }]);

    // Another day by hand shows that day's note, and today's comes back.
    const day = screen.getByLabelText("Check-ins for");
    fireEvent.change(day, { target: { value: "2026-12-31" } });
    fireEvent.blur(day);
    expect(note()).toHaveValue("");
    fireEvent.change(note(), { target: { value: "For the 31st" } });
    fireEvent.change(day, { target: { value: NEXT_DAY } });
    fireEvent.blur(day);
    expect(note()).toHaveValue("Long day");
  });

  it("cost of delay: the verdict says an item that had to start yesterday is late", async () => {
    seed({
      prioritizations: [
        {
          id: "w",
          title: "Wallet",
          framework: "cost-of-delay",
          status: "scored",
          fields: {
            perWeekUsd: 1000,
            durationWeeks: 1,
            urgency: "fixed_date",
            fixedDate: "2027-01-07",
          },
          updatedAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    });
    await open(CostOfDelayClient);
    expect(screen.getByText(/^“Wallet” must start by/)).toBeInTheDocument();
    nextMorning();
    expect(screen.getByText(/^“Wallet” is late/)).toBeInTheDocument();
  });

  it("scrum of scrums: a date typed by hand stays, until another meeting is started", async () => {
    await open(ScrumOfScrumsClient);
    const entryDay = screen.getByLabelText(/^Meeting date/);
    fireEvent.change(entryDay, { target: { value: "2026-12-28" } });
    nextMorning();
    expect(entryDay).toHaveValue("2026-12-28");
    fireEvent.click(screen.getByRole("button", { name: "Start a meeting" }));
    expect(entryDay).toHaveValue(NEXT_DAY);
  });

  it("impediments: one logged in the morning was raised that day", async () => {
    await open(ImpedimentsClient);
    nextMorning();
    fireEvent.click(screen.getAllByRole("button", { name: /^Log impediment/ })[0]);
    fireEvent.change(screen.getByLabelText(/^Title|^Impediment|^What/), {
      target: { value: "VPN down" },
    });
    fireEvent.click(screen.getAllByRole("radio", { name: /High/ })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Log impediment|^Add/ }).at(-1)!);
    expect(ws().impediments?.[0]).toMatchObject({ title: "VPN down", raisedAt: NEXT_DAY });
  });

  it("product metrics: a reading for the real today is taken", async () => {
    seed({
      productMetrics: [
        {
          id: "metric_a",
          name: "Weekly teams",
          role: "north-star",
          direction: "increase",
          readings: [{ date: "2026-12-31", value: 10 }],
          createdAt: "2026-12-01T09:00:00.000Z",
          updatedAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    });
    await open(ProductMetricsClient);
    // Open since the evening, still empty.
    fireEvent.click(screen.getByRole("button", { name: "Reading for “Weekly teams”" }));
    nextMorning();
    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the reading" }));
    expect(ws().productMetrics?.[0].readings.map((r) => [r.date, r.value])).toEqual([
      ["2026-12-31", 10],
      [NEXT_DAY, 12],
    ]);
  });
});
