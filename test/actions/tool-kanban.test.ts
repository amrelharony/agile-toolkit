/**
 * tool.kanban.* coverage.
 *
 *   1. list_state (read) + add_card / move_card (write, mcpHandler, no confirm)
 *   2. list_state: per-column counts, WIP breaches, avg cycle time
 *   3. add_card creates the board + defaults; move_card stamps started/completed
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { KanbanBoard } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow";
import { todayIso } from "@/lib/sprints/series";

import "@/lib/actions/tools/kanban";

const KB_ID = "kanban:current";
/** The day `n` days ago: the cycle time reads the last 90 days. */
const day = (n: number) => addDays(todayIso(), -n) as string;

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

function board(partial: Partial<KanbanBoard> = {}): KanbanBoard {
  return {
    id: KB_ID,
    cards: [],
    wipLimits: { backlog: 0, ready: 5, in_progress: 2, review: 2, done: 0 },
    ...partial,
  };
}

describe("tool.kanban — registration", () => {
  it("list_state read; add_card/move_card write + mcpHandler + no confirm", () => {
    expect(registry.get("tool.kanban.list_state")?.category).toBe("read");
    for (const id of ["tool.kanban.add_card", "tool.kanban.move_card"]) {
      expect(registry.get(id)?.category).toBe("write");
      expect(registry.get(id)?.mcpHandler).toBeTypeOf("function");
      expect(registry.get(id)?.requiresConfirmation).toBe(false);
    }
  });
});

describe("tool.kanban.list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ kanbanBoards: [] }));

  it("reports exists:false with no board", async () => {
    const r = (await registry.get("tool.kanban.list_state")!.handler({}, ctx())) as {
      exists: boolean;
      totalCards: number;
    };
    expect(r.exists).toBe(false);
    expect(r.totalCards).toBe(0);
  });

  it("counts by column, flags WIP breaches, and averages cycle time", async () => {
    useWorkspaceStore.getState().upsertKanbanBoard(
      board({
        cards: [
          {
            id: "a",
            title: "A",
            column: "in_progress",
            class: "standard",
            createdAt: "2026-01-01",
          },
          {
            id: "b",
            title: "B",
            column: "in_progress",
            class: "standard",
            createdAt: "2026-01-01",
          },
          {
            id: "c",
            title: "C",
            column: "in_progress",
            class: "standard",
            createdAt: "2026-01-01",
          },
          {
            id: "d",
            title: "D",
            column: "done",
            class: "standard",
            createdAt: day(8),
            startedAt: day(8),
            completedAt: day(4),
          },
          // Finished before the window: still a card in Done, but not in the average.
          {
            id: "e",
            title: "E",
            column: "done",
            class: "standard",
            createdAt: day(160),
            startedAt: day(160),
            completedAt: day(100),
          },
        ],
      })
    );
    const r = (await registry.get("tool.kanban.list_state")!.handler({}, ctx())) as {
      totalCards: number;
      byColumn: Record<string, number>;
      wipBreaches: { column: string; count: number; limit: number }[];
      avgCycleTimeDays: number | null;
      cycleTimeSample: number;
      cycleTimeWindowDays: number;
    };
    expect(r.totalCards).toBe(5);
    expect(r.byColumn.in_progress).toBe(3);
    // in_progress limit 2, count 3 → breach
    expect(r.wipBreaches.find((w) => w.column === "in_progress")).toMatchObject({
      count: 3,
      limit: 2,
    });
    expect(r.avgCycleTimeDays).toBe(5); // 8 days ago → 4 days ago, both days counted
    expect(r.cycleTimeSample).toBe(1);
    expect(r.cycleTimeWindowDays).toBe(90);
  });
});

describe("tool.kanban add_card / move_card", () => {
  beforeEach(() => useWorkspaceStore.setState({ kanbanBoards: [] }));

  it("add_card creates the board with defaults", async () => {
    const r = (await registry.get("tool.kanban.add_card")!.handler({ title: "New" }, ctx())) as {
      added: boolean;
    };
    expect(r.added).toBe(true);
    const stored = (useWorkspaceStore.getState().kanbanBoards ?? []).find((b) => b.id === KB_ID);
    expect(stored?.cards).toHaveLength(1);
    expect(stored?.cards[0].column).toBe("backlog");
    expect(stored?.cards[0].class).toBe("standard");
  });

  it("move_card stamps startedAt (in_progress) then completedAt (done)", async () => {
    useWorkspaceStore.getState().upsertKanbanBoard(
      board({
        cards: [
          { id: "x", title: "X", column: "backlog", class: "standard", createdAt: "2026-01-01" },
        ],
      })
    );
    const move = registry.get("tool.kanban.move_card")!;
    await move.handler({ cardId: "x", column: "in_progress" }, ctx());
    let card = (useWorkspaceStore.getState().kanbanBoards ?? [])[0].cards[0];
    expect(card.column).toBe("in_progress");
    expect(card.startedAt).toBeTruthy();
    expect(card.completedAt).toBeUndefined();

    await move.handler({ cardId: "x", column: "done" }, ctx());
    card = (useWorkspaceStore.getState().kanbanBoards ?? [])[0].cards[0];
    expect(card.column).toBe("done");
    expect(card.completedAt).toBeTruthy();
    // Each move is recorded, as the page records it, for the flow charts.
    expect(card.history).toEqual([
      { column: "in_progress", from: "backlog", at: card.startedAt },
      { column: "done", from: "in_progress", at: card.completedAt },
    ]);
  });

  it("move_card returns {updated:false} for an unknown card", async () => {
    useWorkspaceStore.getState().upsertKanbanBoard(board());
    const r = (await registry
      .get("tool.kanban.move_card")!
      .handler({ cardId: "nope", column: "done" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(false);
  });
});
