/**
 * Coverage for the 5 cross-tool "intent" compose-actions (Phase 2).
 *
 * These compose multiple workspace tools into one agent-callable action.
 * Previously the intents were registered + wired into the action registry but
 * had no behavioral tests. We exercise the client `handler` path (reads/writes
 * the workspace store); the `mcpHandler` (Supabase) path is verified to exist.
 *
 * The registry is a process-wide singleton; side-effect-import each intent
 * module once, exactly as production loads them.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, Story, Risk, Impediment, Okr } from "@/lib/stores/workspace-types";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

import "@/lib/actions/intents/plan-sprint";
import "@/lib/actions/intents/start-retro";
import "@/lib/actions/intents/create-okr-for-sprint";
import "@/lib/actions/intents/log-impediment-from-retro-card";
import "@/lib/actions/intents/summarize-workspace";

const INTENT_IDS = [
  "intent.plan_sprint",
  "intent.start_retro_for_sprint",
  "intent.create_okr_for_sprint",
  "intent.log_impediment_from_retro_card",
  "intent.summarize_workspace",
] as const;

function ctx() {
  return { userId: "test-user", source: "agent" as const, squadProfileIds: [] as string[] };
}

const sprint = (p: Partial<Sprint> & Pick<Sprint, "id" | "name">): Sprint =>
  ({
    status: "active",
    startDate: "2026-04-15",
    endDate: "2026-04-29",
    pointsPlanned: 40,
    ...p,
  }) as unknown as Sprint;

const story = (p: Partial<Story> & Pick<Story, "id" | "title">): Story =>
  ({ status: "backlog", ...p }) as unknown as Story;

const risk = (p: Partial<Risk> & Pick<Risk, "id" | "title">): Risk =>
  ({ status: "open", probability: 3, impact: 3, ...p }) as unknown as Risk;

const impediment = (p: Partial<Impediment> & Pick<Impediment, "id" | "title">): Impediment =>
  ({
    severity: "medium",
    raisedAt: "2026-04-20T00:00:00.000Z",
    source: "manual",
    ...p,
  }) as Impediment;

function reset() {
  useWorkspaceStore.setState({
    teamMembers: [],
    sprints: [],
    stories: [],
    impediments: [],
    risks: [],
    okrs: [],
    decisions: [],
    techDebt: [],
    whiteboards: [],
    whiteboardObjects: [],
  });
}

describe("intents — registration", () => {
  it("registers all 5 cross-tool intents under toolId=intent", () => {
    for (const id of INTENT_IDS) {
      const a = registry.get(id);
      expect(a, `missing intent: ${id}`).toBeDefined();
      expect(a!.toolId).toBe("intent");
    }
  });
  it("every intent exposes both a client handler and a server mcpHandler", () => {
    for (const id of INTENT_IDS) {
      expect(registry.get(id)!.handler).toBeTypeOf("function");
      expect(registry.get(id)!.mcpHandler).toBeTypeOf("function");
    }
  });
  it("summarize_workspace is a read; the write intents are category=intent", () => {
    expect(registry.get("intent.summarize_workspace")!.category).toBe("read");
    expect(registry.get("intent.plan_sprint")!.category).toBe("intent");
  });
});

describe("intent.plan_sprint", () => {
  beforeEach(reset);

  it("greedily selects highest-priority backlog stories that fit the capacity", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint({ id: "sp1", name: "Sprint 1" })],
      stories: [
        story({ id: "a", title: "A", points: 5, priorityScore: 90 }),
        story({ id: "b", title: "B", points: 8, priorityScore: 80 }),
        story({ id: "c", title: "C", points: 3, priorityScore: 70 }),
        story({ id: "d", title: "D", points: 13, priorityScore: 60 }),
        story({ id: "done", title: "Done", points: 2, priorityScore: 99, status: "done" }),
      ],
    });
    const res = (await registry
      .get("intent.plan_sprint")!
      .handler({ sprintId: "sp1", capacityPoints: 10 }, ctx())) as {
      selected: { id: string }[];
      totalPointsSelected: number;
      committed: boolean;
    };
    // a(5)+c(3)=8 fit; b(8) skipped (only 5 left when reached); d(13) too big;
    // the non-backlog "done" story is never considered.
    expect(res.selected.map((s) => s.id)).toEqual(["a", "c"]);
    expect(res.totalPointsSelected).toBe(8);
    expect(res.committed).toBe(false);
    // Read-only by default — the stories aren't assigned yet.
    expect(
      useWorkspaceStore.getState().stories.find((s) => s.id === "a")!.sprintId
    ).toBeUndefined();
  });

  it("commit=true assigns the selected stories to the sprint (status todo)", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint({ id: "sp1", name: "Sprint 1" })],
      stories: [story({ id: "a", title: "A", points: 5, priorityScore: 90 })],
    });
    await registry
      .get("intent.plan_sprint")!
      .handler({ sprintId: "sp1", capacityPoints: 10, commit: true }, ctx());
    const a = useWorkspaceStore.getState().stories.find((s) => s.id === "a")!;
    expect(a.sprintId).toBe("sp1");
    expect(a.status).toBe("todo");
  });

  describe("beside what the sprint already holds", () => {
    type Plan = {
      selected: { id: string }[];
      alreadyPlanned: number;
      keptForInterrupts: number;
      pointsLeft: number;
    };
    const plan = (capacityPoints: number, commit = false) =>
      registry
        .get("intent.plan_sprint")!
        .handler({ sprintId: "sp1", capacityPoints, commit }, ctx()) as Promise<Plan>;
    const seed = (planned: number[], over: Partial<Sprint> = {}) =>
      useWorkspaceStore.setState({
        sprints: [sprint({ id: "sp1", name: "Sprint 1", status: "active", ...over })],
        stories: [
          ...planned.map((points, i) =>
            story({
              id: `p${i}`,
              title: `P${i}`,
              points,
              sprintId: "sp1",
              status: i < 2 ? "done" : "in_progress",
            })
          ),
          ...[8, 8, 8, 5].map((points, i) =>
            story({ id: `b${i}`, title: `B${i}`, points, priorityScore: 90 - i })
          ),
        ],
      });

    it("plans only the points left: a sprint of 30 that held 20 was given 29 more", async () => {
      seed([8, 8, 4]);
      const r = await plan(30);
      expect(r.selected.map((s) => s.id)).toEqual(["b0"]);
      expect(r).toMatchObject({ alreadyPlanned: 20, keptForInterrupts: 0, pointsLeft: 10 });
    });

    it("keeps the interrupt buffer free, as the page's Fill does", async () => {
      seed([], { interruptBuffer: { pct: 20 } });
      const r = await plan(30);
      // 30 with a fifth of the planned points on top leaves room for 25.
      expect(r).toMatchObject({ alreadyPlanned: 0, keptForInterrupts: 5, pointsLeft: 25 });
      expect(r.selected.map((s) => s.id)).toEqual(["b0", "b1", "b2"]);
    });

    it("takes the buffer off once when the capacity is the velocity, as the page does", async () => {
      // Three sprints of 24, each with 6 points of interrupts beside its
      // stories: the velocity is 24 because of those. The page fills 24; the
      // agent took the 6 off again and planned 18.
      seed([], { interruptBuffer: { points: 6 } });
      const past = [1, 2, 3].map((n) =>
        sprint({
          id: `d${n}`,
          name: `Done ${n}`,
          startDate: `2025-1${n - 1}-01`,
          endDate: `2025-1${n - 1}-12`,
          pointsPlanned: 24,
          pointsCompleted: 24,
          status: "completed",
        })
      );
      useWorkspaceStore.setState((s) => ({
        sprints: [...s.sprints, ...past],
        interruptItems: past.map((p) => ({
          id: `i-${p.id}`,
          sprintId: p.id,
          title: "Outage",
          kind: "production",
          size: 6,
          emergency: false,
          loggedAt: "2025-10-02T09:00:00.000Z",
        })) as never,
      }));
      const run = (fromVelocity?: boolean) =>
        registry.get("intent.plan_sprint")!.handler(
          {
            sprintId: "sp1",
            capacityPoints: 24,
            ...(fromVelocity === undefined ? {} : { fromVelocity }),
          },
          ctx()
        ) as Promise<Plan & { hint?: string }>;
      expect(await run(true)).toMatchObject({ keptForInterrupts: 6, pointsLeft: 24 });
      const typed = await run(false);
      expect(typed).toMatchObject({ keptForInterrupts: 6, pointsLeft: 18 });
      expect(typed.hint).toBeUndefined();
      // Not said either way: the smaller plan, and what would change it.
      const unsaid = await run();
      expect(unsaid.pointsLeft).toBe(18);
      expect(unsaid.hint).toMatch(
        /^Recent sprints handled 6 points of interrupts .*fromVelocity=true/
      );
      useWorkspaceStore.setState({ interruptItems: [] });
    });

    it("picks nothing for a full sprint, and says why", async () => {
      seed([13, 13, 8]);
      expect(await plan(30)).toMatchObject({ selected: [], alreadyPlanned: 34, pointsLeft: 0 });
    });

    it("refuses a sprint that is over, whether or not it would write", async () => {
      seed([], { status: "completed" });
      await expect(plan(30, true)).rejects.toThrow(
        "Sprint 1 is completed, so no stories can be planned into it."
      );
      expect(useWorkspaceStore.getState().stories.every((s) => !s.sprintId)).toBe(true);
      seed([], { status: "cancelled" });
      await expect(plan(30)).rejects.toThrow("Sprint 1 is cancelled");
    });
  });

  it("throws for an unknown sprint", async () => {
    await expect(
      registry.get("intent.plan_sprint")!.handler({ sprintId: "nope", capacityPoints: 10 }, ctx())
    ).rejects.toThrow(/not found/i);
  });
});

describe("intent.start_retro_for_sprint", () => {
  beforeEach(reset);

  it("creates a board seeded with Start/Stop/Continue frames", async () => {
    useWorkspaceStore.setState({ sprints: [sprint({ id: "sp1", name: "Sprint 1" })] });
    const res = (await registry
      .get("intent.start_retro_for_sprint")!
      .handler({ sprintId: "sp1" }, ctx())) as { boardId: string; framesAdded: number };
    expect(res.framesAdded).toBe(3);
    expect(res.boardId).toMatch(/^wb_/);
    const s = useWorkspaceStore.getState();
    expect(s.whiteboards!.some((b) => b.id === res.boardId)).toBe(true);
    const frames = s.whiteboardObjects!.filter((o) => o.boardId === res.boardId);
    expect(frames.map((f) => (f as { label?: string }).label)).toEqual([
      "Start",
      "Stop",
      "Continue",
    ]);
  });
});

describe("intent.create_okr_for_sprint", () => {
  beforeEach(reset);

  it("derives the quarter from the sprint startDate and creates KRs from 0 to 1", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint({ id: "sp1", name: "Sprint 1", startDate: "2026-04-15" })],
    });
    const res = (await registry
      .get("intent.create_okr_for_sprint")!
      .handler(
        { sprintId: "sp1", objective: "Ship v2", keyResults: ["Adopt", "Retain"] },
        ctx()
      )) as { okrId: string; quarter: string; keyResultIds: string[] };
    // The OKR page's quarter form ("2026 Q2"), which its picker and filter read.
    expect(res.quarter).toBe("2026 Q2");
    expect(res.keyResultIds).toHaveLength(2);
    const okr = useWorkspaceStore.getState().okrs.find((o: Okr) => o.id === res.okrId)!;
    expect(okr.objective).toBe("Ship v2");
    expect(okr.quarter).toBe("2026 Q2");
    // Counted from a baseline of 0, as every new key result is since Phase 8.
    expect(
      okr.keyResults.every(
        (k) => k.target === 1 && k.current === 0 && k.baseline === 0 && k.direction === "increase"
      )
    ).toBe(true);
  });

  it("puts an early-January sprint in Q1 of its own year", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint({ id: "sp1", name: "Sprint 1", startDate: "2027-01-01" })],
    });
    const res = (await registry
      .get("intent.create_okr_for_sprint")!
      .handler({ sprintId: "sp1", objective: "New year", keyResults: ["One"] }, ctx())) as {
      quarter: string;
    };
    expect(res.quarter).toBe("2027 Q1");
  });
});

describe("intent.log_impediment_from_retro_card", () => {
  beforeEach(reset);

  it("creates an impediment defaulting severity=medium, source=retro", async () => {
    const res = (await registry
      .get("intent.log_impediment_from_retro_card")!
      .handler({ text: "Flaky CI blocks merges" }, ctx())) as { impedimentId: string };
    const imp = useWorkspaceStore.getState().impediments.find((i) => i.id === res.impedimentId)!;
    expect(imp.title).toBe("Flaky CI blocks merges");
    expect(imp.severity).toBe("medium");
    expect(imp.source).toBe("retro");
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01"],
    ["America/New_York", NEW_YORK_EVENING, "2026-12-24"],
  ])("is raised on today's date in %s", (zone, now, day) =>
    inZone(zone, async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
      try {
        await registry
          .get("intent.log_impediment_from_retro_card")!
          .handler({ text: "Flaky CI blocks merges" }, ctx());
        expect(useWorkspaceStore.getState().impediments[0].raisedAt).toBe(day);
      } finally {
        vi.useRealTimers();
      }
    })
  );

  it("honors an explicit severity", async () => {
    const res = (await registry
      .get("intent.log_impediment_from_retro_card")!
      .handler({ text: "Prod outage", severity: "critical" }, ctx())) as { impedimentId: string };
    const imp = useWorkspaceStore.getState().impediments.find((i) => i.id === res.impedimentId)!;
    expect(imp.severity).toBe("critical");
  });
});

describe("intent.summarize_workspace", () => {
  beforeEach(() => {
    reset();
    useWorkspaceStore.setState({ sprintSeries: [] });
  });

  const running = async () =>
    (
      (await registry.get("intent.summarize_workspace")!.handler({}, ctx())) as {
        activeSprint: Record<string, unknown> | null;
      }
    ).activeSprint;

  it("reads the points done from the stories, and the sprint that started last", async () => {
    useWorkspaceStore.setState({
      sprints: [
        sprint({
          id: "s11",
          name: "Sprint 11",
          status: "active",
          startDate: "2026-11-23",
          endDate: "2026-12-04",
          pointsPlanned: 30,
        }),
        sprint({
          id: "s12",
          name: "Sprint 12",
          status: "active",
          startDate: "2026-12-07",
          endDate: "2026-12-18",
          pointsPlanned: 30,
        }),
      ],
      stories: [
        story({ id: "a", title: "A", points: 8, sprintId: "s12", status: "done" }),
        story({ id: "b", title: "B", points: 8, sprintId: "s12", status: "done" }),
        story({ id: "c", title: "C", points: 4, sprintId: "s12", status: "in_progress" }),
      ],
    });
    // It said "Sprint 11, 30 planned, 0 completed".
    expect(await running()).toMatchObject({
      id: "s12",
      pointsPlanned: 30,
      pointsInSprint: 20,
      pointsCompleted: 16,
    });
  });

  it("falls back to the daily log, and says null rather than 0 when nothing tells", async () => {
    const one = sprint({ id: "s1", name: "Sprint 1", status: "active", pointsPlanned: 30 });
    useWorkspaceStore.setState({ sprints: [one] });
    expect(await running()).toMatchObject({ pointsInSprint: null, pointsCompleted: null });
    useWorkspaceStore.setState({
      sprintSeries: [
        {
          id: "s1",
          days: [
            { day: 0, remaining: 30 },
            { day: 3, remaining: 18 },
          ],
        } as never,
      ],
    });
    expect(await running()).toMatchObject({ pointsInSprint: null, pointsCompleted: 12 });
    useWorkspaceStore.setState({ sprints: [] });
    expect(await running()).toBeNull();
  });

  it("puts no example blocker among the team's top three", async () => {
    useWorkspaceStore.setState({
      impediments: [
        impediment({ id: "example-i", title: "Example", severity: "critical" }),
        impediment({ id: "i1", title: "Mine" }),
      ],
    });
    const res = (await registry.get("intent.summarize_workspace")!.handler({}, ctx())) as {
      topActiveImpediments: { id: string }[];
      counts: { impediments: number };
    };
    expect(res.topActiveImpediments.map((i) => i.id)).toEqual(["i1"]);
    // The counts stay what each page lists.
    expect(res.counts.impediments).toBe(2);
  });

  it("rolls up counts, the active sprint, and the top risks/impediments", async () => {
    useWorkspaceStore.setState({
      sprints: [
        sprint({ id: "sp1", name: "Past", status: "completed" }),
        sprint({ id: "sp2", name: "Now", status: "active" }),
      ],
      stories: [story({ id: "s1", title: "S1" }), story({ id: "s2", title: "S2" })],
      risks: [
        risk({ id: "r1", title: "Low", probability: 1, impact: 1 }),
        risk({ id: "r2", title: "High", probability: 5, impact: 5 }),
        risk({ id: "r3", title: "Closed", probability: 5, impact: 5, status: "closed" }),
      ],
      impediments: [
        impediment({ id: "i1", title: "Med" }),
        impediment({ id: "i2", title: "Crit", severity: "critical" }),
        impediment({ id: "i3", title: "Resolved", resolvedAt: "2026-04-21T00:00:00.000Z" }),
      ],
    });
    const res = (await registry.get("intent.summarize_workspace")!.handler({}, ctx())) as {
      counts: Record<string, number>;
      activeSprint: { id: string } | null;
      topOpenRisks: { id: string }[];
      topActiveImpediments: { id: string }[];
    };
    expect(res.counts.sprints).toBe(2);
    expect(res.counts.stories).toBe(2);
    expect(res.activeSprint?.id).toBe("sp2");
    // r3 is closed → excluded; r2 (score 25) ranks above r1 (score 1).
    expect(res.topOpenRisks.map((r) => r.id)).toEqual(["r2", "r1"]);
    // i3 is resolved → excluded; critical i2 ranks above medium i1.
    expect(res.topActiveImpediments.map((i) => i.id)).toEqual(["i2", "i1"]);
  });
});
