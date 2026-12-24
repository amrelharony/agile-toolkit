/**
 * tool.release_planner.throughput_forecast: the page's "count items"
 * forecast for Amr, from typed weeks or a board's finished work.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { KANBAN_BOARD_ID, type Story } from "@/lib/stores/workspace-types";
import type { ForecastRecord } from "@/lib/sprints/forecast-record";
import { throughputForecast } from "@/lib/sprints/throughput-forecast";
import "@/lib/actions/tools/release-planner";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

type Result = ReturnType<typeof throughputForecast> & {
  source: string;
  start: string;
  weeks: { label: string; value: number }[];
};
const run = async (params: Record<string, unknown>) =>
  (await registry
    .get("tool.release_planner.throughput_forecast")!
    .handler(params, ctx())) as Result;

const doneStory = (id: string, day: string): Story => ({
  id,
  title: id,
  status: "done",
  startedAt: `${day}T09:00:00.000Z`,
  doneAt: `${day}T12:00:00.000Z`,
});

beforeEach(() => {
  useWorkspaceStore.setState({ stories: [], kanbanBoards: [] });
});

describe("tool.release_planner.throughput_forecast", () => {
  it("is a read action with a server handler", () => {
    const action = registry.get("tool.release_planner.throughput_forecast");
    expect(action?.category).toBe("read");
    expect(typeof action?.mcpHandler).toBe("function");
  });

  it("forecasts typed weeks the way the page does", async () => {
    const params = {
      weeklyThroughput: [4, 6, 3, 5, 0, 7, 4, 5],
      items: 30,
      startDate: "2026-11-16",
      targetDate: "2027-01-11",
      features: [
        { name: "Saved cards", items: 10 },
        { name: "Refunds", items: 20 },
      ],
    };
    const r = await run(params);
    expect(r.source).toBe("typed");
    expect(r.weeks[0]).toEqual({ label: "Week 1", value: 4 });
    const page = throughputForecast({
      samples: params.weeklyThroughput,
      items: 30,
      start: "2026-11-16",
      target: "2027-01-11",
      features: params.features,
    });
    expect(r.when).toEqual(page.when);
    expect(r.howMany).toEqual(page.howMany);
    expect(r.cutLine).toEqual(page.cutLine);
    expect(r.cutLine?.rows.map((x) => x.cumulative)).toEqual([10, 30]);
  });

  it("gives the same items one P85 date and one commitment (CALC-02)", async () => {
    // 16 items in the 20 weeks to the target: an 85.35% chance, on the commit line.
    const r = await run({
      weeklyThroughput: [0, 1, 1, 1, 1, 1, 1],
      items: 16,
      startDate: "2026-01-05",
      targetDate: "2026-05-25",
      features: [{ name: "Release", items: 16 }],
    });
    const row = r.cutLine!.rows[0];
    expect(row.weeks).toEqual(r.when!.weeks);
    expect(row.p85Date).toBe(r.when!.dates.p85);
    expect(row.inByTarget).toBe(r.howMany!.p85 >= 16);
    expect(r.cutLine!.above).toBe(r.howMany!.p85 >= 16 ? 1 : 0);
    // The chance is rounded down, so "0.85 or more" makes the same call.
    expect(r.when!.chance! >= 0.85).toBe(row.inByTarget);
  });

  it("reads the Sprint board's complete weeks when nothing is typed", async () => {
    useWorkspaceStore.setState({
      stories: [
        doneStory("a", "2026-10-13"),
        doneStory("b", "2026-10-28"),
        doneStory("c", "2026-11-04"),
        doneStory("d", "2026-11-11"), // this week: not yet
        doneStory("example-x", "2026-11-04"),
      ],
    });
    const r = await run({ today: "2026-11-12", items: 5 });
    expect(r.source).toBe("sprint");
    expect(r.weeks.map((w) => w.value)).toEqual([1, 0, 1, 1]);
    expect(r.enough).toBe(true);
    expect(r.when?.items).toBe(5);
  });

  it("falls back to the Flow board, and says when history is short", async () => {
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          cards: [
            {
              id: "k1",
              title: "Card",
              column: "done",
              class: "standard",
              createdAt: "2026-11-02T09:00:00.000Z",
              startedAt: "2026-11-03T09:00:00.000Z",
              completedAt: "2026-11-04T09:00:00.000Z",
              columnSince: "2026-11-04T09:00:00.000Z",
            },
          ],
        } as never,
      ],
    });
    const r = await run({ today: "2026-11-12", items: 5 });
    expect(r.source).toBe("flow");
    expect(r.weeks).toEqual([{ label: "2026-W45", value: 1 }]);
    expect(r).toMatchObject({ enough: false, notEnough: "few-weeks", when: null });
  });

  it("refuses an impossible feature", async () => {
    const action = registry.get("tool.release_planner.throughput_forecast")!;
    expect(action.paramsSchema.safeParse({ features: [{ name: "X", items: 0 }] }).success).toBe(
      false
    );
    expect(action.paramsSchema.safeParse({ weeks: 10 }).success).toBe(false);
  });

  it("returns how past forecasts held up, from the same weeks as the page", async () => {
    const r = (await run({
      weeklyThroughput: [9, 8, 10, 7, 9, 8, 6, 7, 5, 6, 4, 5, 4, 3, 4, 3],
      items: 40,
    })) as Result & { trackRecord: ForecastRecord };
    expect(r.trackRecord).toMatchObject({ ahead: 2, met85: 1, verdict: "too-hopeful" });
    expect(r.trackRecord.checks).toHaveLength(6);
  });
});

describe("a target past the forecast's reach", () => {
  // Audit V3 CALC-07: the page says the runs stop short of it; so do the actions.
  it("marks the item count capped at 520 weeks", async () => {
    const r = await run({
      weeklyThroughput: [4, 4, 4, 4],
      startDate: "2026-11-16",
      targetDate: "2038-12-13",
    });
    expect(r.howMany).toMatchObject({ weeks: 630, cappedAt: 520, p85: 2080 });
  });

  it("marks the sprint forecast's deliverable capped at 500 sprints", async () => {
    const r = (await registry.get("tool.release_planner.forecast")!.handler(
      {
        backlogPoints: 50,
        velocities: [10, 10, 10, 10],
        startDate: "2027-01-04",
        sprintLengthDays: 14,
        targetDate: "2047-01-04",
        iterations: 100,
      },
      ctx()
    )) as { target: { sprints: number; deliverable: Record<string, number> } };
    // The 522nd sprint's last working day is the target itself, a Friday.
    expect(r.target.sprints).toBe(522);
    expect(r.target.deliverable).toEqual({ p50: 5000, p85: 5000, cappedAt: 500 });
  });

  it("says what cappedAt means where the target date is asked for", () => {
    const describedTarget = (id: string) => {
      const schema = registry.get(id)!.paramsSchema as unknown as {
        shape: { targetDate: { description?: string } };
      };
      return schema.shape.targetDate.description ?? "";
    };
    expect(describedTarget("tool.release_planner.forecast")).toContain(
      "deliverable.cappedAt is set past 500 sprints: the answers cover only that many"
    );
    expect(describedTarget("tool.release_planner.throughput_forecast")).toContain(
      "howMany.cappedAt is set past 520 weeks: the counts cover only that many"
    );
  });
});
