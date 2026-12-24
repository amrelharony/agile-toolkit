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
import type { KanbanBoard, StandupEntry } from "@/lib/stores/workspace-types";
import { buildKanbanCard } from "@/lib/handoffs/targets/kanban";
import { cycleTimeDays } from "@/lib/kanban/flow";
import { localDay } from "@/lib/sprints/series";

import "@/lib/actions/tools/async-standup";
import "@/lib/actions/tools/kanban";
import "@/lib/actions/tools/standup";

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
});
