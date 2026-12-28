import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YORK_EVENING, CAIRO_NEW_YEAR, inZone } from "../utils/in-zone";

/**
 * "Today" in Amr's tools is the person's own day in the app, as the pages
 * have it: after midnight in Cairo it is still yesterday in UTC, and on an
 * evening in New York already tomorrow. Over MCP there is no such day, so
 * the server keeps to UTC.
 */

// The MCP path talks to the server store: an in-memory row per kind + id.
const rows = vi.hoisted(() => new Map<string, { id: string }>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Impediment,
  KanbanBoard,
  Reteaming,
  SosEntry,
  StandupEntry,
} from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow/days";
import { buildKanbanCard } from "@/lib/handoffs/targets/kanban";
import { cycleTimeDays } from "@/lib/kanban/flow";
import { localDay } from "@/lib/sprints/series";

import "@/lib/actions/tools/async-standup";
import "@/lib/actions/tools/devex-survey";
import "@/lib/actions/tools/impediments";
import "@/lib/actions/tools/kanban";
import "@/lib/actions/tools/post-mortem";
import "@/lib/actions/tools/reteaming";
import "@/lib/actions/tools/scrum-of-scrums";
import "@/lib/actions/tools/slo-builder";
import "@/lib/actions/tools/standup";
import "@/lib/actions/tools/threat-model";
import "@/lib/actions/tools/token-cost-tracker";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const ws = () => useWorkspaceStore.getState();

async function run<T = Record<string, unknown>>(id: string, params: object): Promise<T> {
  const action = registry.get(id)!;
  return (await action.handler(action.paramsSchema.parse(params), ctx)) as T;
}
async function runMcp<T = Record<string, unknown>>(id: string, params: object): Promise<T> {
  const action = registry.get(id)!;
  return (await action.mcpHandler!(action.paramsSchema.parse(params), ctx)) as T;
}

/** Runs `body` with the clock at `at` in `zone`. */
async function at(zone: string, iso: string, body: () => Promise<void>): Promise<void> {
  await inZone(zone, async () => {
    vi.useFakeTimers({ now: new Date(iso), toFake: ["Date"] });
    try {
      await body();
    } finally {
      vi.useRealTimers();
    }
  });
}

/** [zone, the moment, the person's day then, the day before, the UTC day]. */
const MOMENTS: [string, string, string, string, string][] = [
  ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01", "2026-12-31", "2026-12-31"],
  ["America/New_York", NEW_YORK_EVENING, "2026-12-24", "2026-12-23", "2026-12-25"],
];

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({
    standupEntries: [],
    asyncUpdates: [],
    teamMembers: [],
    kanbanBoards: [],
    impediments: [],
    sosEntries: [],
    devexSurveys: [],
    threatModels: [],
    postMortemLogs: [],
    tokenSpend: [],
    reteamings: [],
    sloBuilders: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(MOMENTS)("Amr's today in %s at %s", (zone, moment, today, yesterday, utcDay) => {
  const entry = (date: string): StandupEntry => ({
    id: `e-${date}`,
    member: "Bo",
    date,
    yesterday: "",
    today: "The earlier update",
    blockers: "",
    timestamp: 1,
  });
  const update = { member: "Bo", yesterday: "", today: "The new update" };

  it.each(["tool.standup", "tool.async_standup"])(
    "%s posts to the person's day and leaves the day before alone",
    async (tool) => {
      await at(zone, moment, async () => {
        ws().upsertStandupEntry(entry(yesterday));
        expect(await run(`${tool}.post`, update)).toMatchObject({ posted: true, replaced: false });
        const kept = (ws().standupEntries ?? []).map((e) => [e.date, e.today]).sort();
        expect(kept).toEqual([
          [yesterday, "The earlier update"],
          [today, "The new update"],
        ]);
        // And reads back the day it posted to.
        const state = await run(`${tool}.list_state`, {});
        expect(state).toMatchObject({ todaysCount: 1 });
        expect(state.today ?? state.date).toBe(today);
      });
    }
  );

  it("tool.async_standup.digest covers the person's day", async () => {
    await at(zone, moment, async () => {
      ws().upsertStandupEntry(entry(today));
      expect(await run("tool.async_standup.digest", {})).toMatchObject({
        date: today,
        updateCount: 1,
      });
    });
  });

  it("standups over MCP stay on the server's UTC day", async () => {
    await at(zone, moment, async () => {
      for (const tool of ["tool.standup", "tool.async_standup"]) {
        rows.clear();
        await runMcp(`${tool}.post`, update);
        expect(Array.from(rows.values())).toMatchObject([{ date: utcDay }]);
        expect(await runMcp(`${tool}.list_state`, {})).toMatchObject({ todaysCount: 1 });
      }
      expect(await runMcp("tool.async_standup.digest", {})).toMatchObject({ date: utcDay });
    });
  });

  it("a Flow board card started and finished within the hour took 1 day", async () => {
    await at(zone, moment, async () => {
      const { id } = await run<{ id: string }>("tool.kanban.add_card", {
        title: "Fix the login page",
        column: "in_progress",
      });
      await run("tool.kanban.move_card", { cardId: id, column: "done" });
      const [card] = (ws().kanbanBoards ?? [])[0].cards;
      expect([card.createdAt, card.startedAt, card.completedAt].map(localDay)).toEqual([
        today,
        today,
        today,
      ]);
      expect(cycleTimeDays(card)).toBe(1);
      // The same card over MCP: the full time holds for any reader's clock.
      await runMcp("tool.kanban.add_card", { title: "Over MCP", column: "in_progress" });
      const [board] = Array.from(rows.values()) as KanbanBoard[];
      expect(localDay(board.cards[0].startedAt)).toBe(today);
    });
  });

  it("a card sent to the Kanban backlog is there since the person's today", async () => {
    await at(zone, moment, async () => {
      const card = buildKanbanCard({
        title: "From a retro",
        sourceRef: { tool: "retro", id: "c" },
      });
      expect(localDay(card.createdAt)).toBe(today);
      expect(localDay(card.columnSince)).toBe(today);
    });
  });

  it("an impediment is resolved, aged and overdue by the person's day", async () => {
    const impediment = (id: string, over: Partial<Impediment> = {}): Impediment => ({
      id,
      title: "No test environment",
      severity: "high",
      raisedAt: yesterday,
      dueDate: yesterday,
      ...over,
    });
    await at(zone, moment, async () => {
      ws().upsertImpediment(impediment("imp_1"));
      expect(await run("tool.impediments.list_state", {})).toMatchObject({
        today,
        overdue: 1,
        impediments: [{ daysOverdue: 1 }],
      });
      await run("tool.impediments.set_status", { id: "imp_1", status: "resolved" });
      expect((ws().impediments ?? [])[0].resolvedAt).toBe(today);

      rows.set("workspace:impediment/imp_1", impediment("imp_1"));
      expect(await runMcp("tool.impediments.list_state", {})).toMatchObject({ today: utcDay });
      await runMcp("tool.impediments.set_status", { id: "imp_1", status: "resolved" });
      expect(rows.get("workspace:impediment/imp_1")).toMatchObject({ resolvedAt: utcDay });
    });
  });

  it("a Scrum of Scrums blocker goes stale and is resolved by the person's day", async () => {
    const blocker = (id: string, day: string): SosEntry => ({
      id,
      meetingDate: day,
      team: "Payments",
      kind: "blocker",
      text: "Waiting for the contract",
      status: "open",
      loggedAt: moment,
    });
    await at(zone, moment, async () => {
      ws().upsertSosEntry(blocker("three", addDays(today, -3) as string));
      ws().upsertSosEntry(blocker("two", addDays(today, -2) as string));
      const { staleBlockers } = await run<{ staleBlockers: SosEntry[] }>(
        "tool.scrum_of_scrums.list_state",
        {}
      );
      expect(staleBlockers.map((e) => e.id)).toEqual(["three"]);
      await run("tool.scrum_of_scrums.mark_resolved", { id: "three" });
      expect((ws().sosEntries ?? []).find((e) => e.id === "three")?.resolvedAt).toBe(today);

      rows.set("workspace:sosEntry/three", blocker("three", yesterday));
      await runMcp("tool.scrum_of_scrums.mark_resolved", { id: "three" });
      expect(rows.get("workspace:sosEntry/three")).toMatchObject({ resolvedAt: utcDay });
    });
  });

  it("a DevEx response and a token spend with no day are dated the person's day", async () => {
    const answers = { flowState: 4, feedbackLoops: 3, cognitiveLoad: 2 };
    const spend = {
      feature: "Search",
      model: "Lime",
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 120,
    };
    await at(zone, moment, async () => {
      await run("tool.devex_survey.record_response", answers);
      expect((ws().devexSurveys ?? [])[0].responses).toMatchObject([{ date: today }]);
      await run("tool.token_cost_tracker.record_spend", spend);
      expect(ws().tokenSpend).toMatchObject([{ date: today }]);

      await runMcp("tool.devex_survey.record_response", answers);
      expect(Array.from(rows.values())).toMatchObject([{ responses: [{ date: utcDay }] }]);
      rows.clear();
      await runMcp("tool.token_cost_tracker.record_spend", spend);
      expect(Array.from(rows.values())).toMatchObject([{ date: utcDay }]);
    });
  });

  it("a threat is raised and mitigated on the person's day", async () => {
    const threat = { service: "auth", category: "spoofing", severity: 3 };
    await at(zone, moment, async () => {
      const { id } = await run<{ id: string }>("tool.threat_model.add_threat", threat);
      await run("tool.threat_model.set_status", { threatId: id, status: "mitigated" });
      expect((ws().threatModels ?? [])[0].threats).toMatchObject([
        { raisedAt: today, mitigatedAt: today },
      ]);

      const mcp = await runMcp<{ id: string }>("tool.threat_model.add_threat", threat);
      await runMcp("tool.threat_model.set_status", { threatId: mcp.id, status: "mitigated" });
      expect(Array.from(rows.values())).toMatchObject([
        { threats: [{ raisedAt: utcDay, mitigatedAt: utcDay }] },
      ]);
    });
  });

  it("a post-mortem is dated, and its actions overdue, by the person's day", async () => {
    await at(zone, moment, async () => {
      const { id } = await run<{ id: string }>("tool.post_mortem.add_postmortem", {
        title: "Checkout down",
      });
      expect((ws().postMortemLogs ?? [])[0].postmortems).toMatchObject([{ incidentDate: today }]);
      const due = (dueDate: string) =>
        run("tool.post_mortem.add_action", { postmortemId: id, text: "Add an alert", dueDate });
      await due(yesterday);
      await due(today);
      expect(await run("tool.post_mortem.list_state", {})).toMatchObject({ overdueActions: 1 });

      await runMcp("tool.post_mortem.add_postmortem", { title: "Checkout down" });
      expect(Array.from(rows.values())).toMatchObject([
        { postmortems: [{ incidentDate: utcDay }] },
      ]);
    });
  });

  // What the pages' own forms refuse: an incident, an update or a fix that hasn't happened yet.
  const slo = {
    id: "sloBuilder:current",
    slos: [{ id: "s", name: "API", sliDescription: "2xx", target: 0.99, windowDays: 30 }],
    burns: [],
  };
  const imp: Impediment = {
    id: "imp_1",
    title: "CI is slow",
    severity: "high",
    raisedAt: "2026-12-01",
  };
  const DATED: [id: string, params: (day: string) => object, refused: object, done: object][] = [
    [
      "tool.slo_builder.record_burn",
      (date) => ({ sloId: "s", errorMinutes: 5, date }),
      { added: false, reason: "future_date" },
      { added: true },
    ],
    [
      "tool.post_mortem.add_postmortem",
      (incidentDate) => ({ title: "Checkout down", incidentDate }),
      { added: false, reason: "future_date" },
      { added: true },
    ],
    [
      "tool.standup.post",
      (date) => ({ ...update, date }),
      { posted: false, reason: "future_date" },
      { posted: true },
    ],
    [
      "tool.async_standup.post",
      (date) => ({ ...update, date }),
      { posted: false, reason: "future_date" },
      { posted: true },
    ],
    [
      "tool.impediments.set_status",
      (date) => ({ id: "imp_1", status: "resolved", date }),
      { updated: false, reason: "future_date" },
      { updated: true, status: "resolved" },
    ],
  ];

  it.each(DATED)("%s refuses a day still to come", async (id, params, refused, done) => {
    await at(zone, moment, async () => {
      useWorkspaceStore.setState({ sloBuilders: [slo], impediments: [imp] });
      const before = JSON.stringify(ws());
      expect(await run(id, params(addDays(today, 1) as string))).toEqual(refused);
      expect(JSON.stringify(ws())).toBe(before);
      expect(await run(id, params(today))).toMatchObject(done);

      // The server's day may be a day behind the person's, so the next one is taken.
      rows.set("workspace:sloBuilder/sloBuilder:current", slo);
      rows.set("workspace:impediment/imp_1", imp);
      const stored = JSON.stringify(Array.from(rows.entries()));
      expect(await runMcp(id, params(addDays(utcDay, 2) as string))).toEqual(refused);
      expect(JSON.stringify(Array.from(rows.entries()))).toBe(stored);
      expect(await runMcp(id, params(addDays(utcDay, 1) as string))).toMatchObject(done);
    });
    // The agent is told before it tries.
    expect(registry.get(id)!.description).toContain("never in the future");
    expect(registry.get(id)!.description).toContain("future_date");
  });

  it("a team change's check-in is due on the person's day", async () => {
    const change = (id: string, checkInOn: string): Reteaming => ({
      id,
      title: "Ana joins Checkout",
      pattern: "one-by-one",
      status: "done",
      date: "2026-11-20",
      checkInOn,
      teams: ["Checkout"],
      people: [],
      checklist: [],
      createdAt: moment,
      updatedAt: moment,
    });
    await at(zone, moment, async () => {
      useWorkspaceStore.setState({
        reteamings: [change("now", today), change("later", addDays(today, 1) as string)],
      });
      const { reteamings } = await run<{ reteamings: { id: string; checkInDue: boolean }[] }>(
        "tool.reteaming.list_state",
        {}
      );
      expect(Object.fromEntries(reteamings.map((r) => [r.id, r.checkInDue]))).toEqual({
        now: true,
        later: false,
      });
    });
  });
});
