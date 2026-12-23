/**
 * One answer to "what will the next sprint finish?" and "what is our
 * velocity?", whichever page, card, suggestion, agent or prompt gives it.
 * The Velocity page took the team's holidays out of the next sprint (9
 * points) while the card on Home, the one above Velocity's own chart and
 * the number offered in the points field all said 31.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/velocity";
import { buildWorkspaceContext } from "@/lib/ai-prompts/cross-tool-context";
import { workspaceInsights } from "@/lib/analytics/insights";
import { bootstrapPredictions } from "@/lib/predictions/bootstrap";
import { lookupPredictor } from "@/lib/predictions/registry";
import { cadenceOf } from "@/lib/sprints/cadence";
import { velocity } from "@/lib/sprints/metrics";
import { forecastNextSprint } from "@/lib/sprints/next-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID, type Sprint, type Workspace } from "@/lib/stores/workspace-types";

const day = (n: number) =>
  new Date(Date.UTC(2026, 11, 21) + n * 86_400_000).toISOString().slice(0, 10);
/** Finished two-week sprints, the last one ending on Sunday 20 December. */
const finished = (points: number[]): Sprint[] =>
  points.map((p, i) => {
    const start = (i - points.length) * 14;
    return {
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: day(start),
      endDate: day(start + 13),
      pointsPlanned: 30,
      pointsCompleted: p,
      status: "completed",
    } as Sprint;
  });
const HOLIDAYS = [
  "2026-12-24",
  "2026-12-25",
  "2026-12-28",
  "2026-12-29",
  "2026-12-30",
  "2026-12-31",
  "2027-01-01",
];
const workspace = (sprints: Sprint[], holidays: string[] = []) =>
  ({
    teamMembers: [],
    sprints,
    stories: [],
    impediments: [],
    risks: [],
    okrs: [],
    decisions: [],
    techDebt: [],
    ceremonyCadences: [{ id: CEREMONY_CADENCE_ID, sprintLengthDays: 14, holidays }],
  }) as unknown as Workspace;

/** The next sprint's points from everything that gives them without a sprint picked. */
async function everyAnswer(w: Workspace) {
  useWorkspaceStore.setState({
    sprints: w.sprints,
    ceremonyCadences: w.ceremonyCadences,
    capacityPlans: [],
  });
  const card = workspaceInsights(w).find((i) => i.id === "forecast-velocity");
  const suggest = (tool: string, field: string) =>
    lookupPredictor<number>(tool, field)?.({ workspace: w, history: [] } as never).value;
  const agent = (await registry
    .get("tool.velocity.compute")!
    .handler({} as never, {} as never)) as { forecastNext: { yHat: number } | null };
  return {
    page: Math.round(forecastNextSprint(w.sprints, cadenceOf(w))!.points),
    card: Number(/: (\d+) pts$/.exec(card?.title ?? "")?.[1]),
    velocityField: suggest("velocity", "nextSprintPlan"),
    capacityField: suggest("capacity-planner", "pointsCommitted"),
    agent: Math.round(agent.forecastNext!.yHat),
  };
}

beforeAll(() => bootstrapPredictions());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 20, 12));
});
afterEach(() => {
  vi.useRealTimers();
  useWorkspaceStore.setState({ sprints: [], ceremonyCadences: [], capacityPlans: [] });
});

describe("the next sprint", () => {
  it("is one number everywhere, with the team's holidays taken out", async () => {
    // 21 December to 3 January has three working days left.
    const out = await everyAnswer(workspace(finished([28, 32, 30, 30]), HOLIDAYS));
    expect(out).toEqual({ page: 9, card: 9, velocityField: 9, capacityField: 9, agent: 9 });
  });

  it("is the plain average, as before, when nothing about it differs", async () => {
    const out = await everyAnswer(workspace(finished([28, 32, 30, 30])));
    expect(out).toEqual({ page: 31, card: 31, velocityField: 31, capacityField: 31, agent: 31 });
  });

  it("says in the card why it is lower", () => {
    const w = workspace(finished([28, 32, 30, 30]), HOLIDAYS);
    expect(workspaceInsights(w).find((i) => i.id === "forecast-velocity")!.body).toMatch(
      /^3\.07 points a working day over sprints of 10 working days, times the next one's 3\./
    );
  });
});

describe("the velocity an AI prompt quotes", () => {
  it("is the one every page shows, not a mean over every sprint", () => {
    const sprints = finished([10, 10, 10, 10, 10, 10, 30, 30, 30, 30, 30, 30]);
    const context = buildWorkspaceContext(workspace(sprints));
    expect(velocity(sprints).average).toBe(30);
    // Before: "Avg velocity: 20 pts (last 12 sprints)".
    expect(context).toContain("- Velocity: 30 pts (average of the last 3 finished sprints)");
    expect(context).not.toMatch(/20 pts/);
  });

  it("counts the sprints it has, and says nothing without one", () => {
    expect(buildWorkspaceContext(workspace(finished([12, 20])))).toContain(
      "- Velocity: 16 pts (average of the last 2 finished sprints)"
    );
    expect(buildWorkspaceContext(workspace(finished([12])))).toContain(
      "- Velocity: 12 pts (average of the last finished sprint)"
    );
    const none = [{ ...finished([12])[0], pointsCompleted: undefined }] as Sprint[];
    expect(buildWorkspaceContext(workspace(none))).not.toContain("Velocity");
  });
});
