// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateCycleTimePrompts } from "@/lib/ai-prompts/cycle-time";
import { generateKanbanPrompts } from "@/lib/ai-prompts/kanban";
import { generateOncallRosterPrompts } from "@/lib/ai-prompts/oncall-roster";
import { newestFirst } from "@/lib/ai-prompts/prompt-utils";
import { addDays } from "@/lib/impediments/model";
import { rotaLoad } from "@/lib/oncall/load";

/**
 * Prompts that can't carry every row carry the current ones. New rows sit at
 * the end of what the pages pass, so a cut from the front sent the oldest and
 * dropped the shift on call, the expedite in progress and the last cards done.
 */

const START = "2026-01-05";
/** The first column of the data rows, in order (the header and the rule are skipped). */
const firstColumn = (prompt: string) =>
  prompt
    .split("\n")
    .filter((l) => l.startsWith("| "))
    .map((l) => l.split(" | ")[0].slice(2));

describe("newestFirst", () => {
  it("puts the latest first, and the one added later first on a tie", () => {
    const at = (x: { at?: string }) => x.at;
    const rows = [
      { id: "a", at: "2026-01-02T10:00:00.000Z" },
      { id: "b" },
      { id: "c", at: "2026-01-03" },
      { id: "d", at: "2026-01-02T10:00:00.000Z" },
      { id: "e", at: "not a date" },
    ];
    expect(newestFirst(rows, at).map((r) => r.id)).toEqual(["c", "d", "a", "e", "b"]);
    expect(rows[0].id).toBe("a");
  });
});

describe("Cycle Time prompts", () => {
  const prompts = (n: number) =>
    generateCycleTimePrompts({
      period: null,
      // As the page passes them: oldest finish first.
      items: Array.from({ length: n }, (_, i) => ({
        name: `Item ${i}.`,
        startDate: addDays(START, i),
        endDate: addDays(START, i + 2),
        cycleTimeDays: 3,
      })),
      stats: { mean: 3, median: 3, p85: 3, p95: 3, stdDev: 0 },
    });

  it("list the 20 latest finishes of 30, and say so", () => {
    for (const { prompt } of prompts(30)) {
      const rows = firstColumn(prompt).filter((c) => c.startsWith("Item "));
      expect(rows).toHaveLength(20);
      expect(rows[0]).toBe("Item 29.");
      expect(rows[19]).toBe("Item 10.");
      expect(prompt).toContain("(Showing the latest 20 of 30 items)");
    }
  });

  it("add no note when every item is listed", () => {
    for (const { prompt } of prompts(20)) expect(prompt).not.toContain("(Showing");
  });
});

describe("Kanban prompts", () => {
  const card = (title: string, column: string, over: object = {}) => ({
    title,
    column,
    class: "standard",
    createdAt: START,
    ...over,
  });
  const prompts = (cards: ReturnType<typeof card>[]) =>
    generateKanbanPrompts({
      cards,
      wipLimits: { doing: 3 },
      cycleAvg: null,
      cycleP85: null,
      windowDays: 90,
      throughputLast7: 0,
    });

  it("list the cards in flight, then the backlog, then the latest done", () => {
    const all = prompts([
      ...Array.from({ length: 22 }, (_, i) =>
        card(`Done ${i}.`, "done", { completedAt: `${addDays(START, i)}T09:00:00.000Z` })
      ),
      card("Waiting", "backlog"),
      ...Array.from({ length: 6 }, (_, i) => card(`Urgent ${i}.`, "doing", { class: "expedite" })),
    ]);
    expect(all.map((p) => p.id)).toEqual(["kanban-flow", "kanban-cos"]);
    for (const { prompt } of all) {
      const rows = firstColumn(prompt.slice(prompt.indexOf("## Cards"))).slice(2);
      expect(rows).toHaveLength(20);
      expect(rows.slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `Urgent ${i}.`));
      expect(rows[6]).toBe("Waiting");
      expect(rows[7]).toBe("Done 21.");
      expect(prompt).toContain("(Showing 20 of 29 cards: ");
    }
  });

  it("add no note when every card is listed", () => {
    for (const { prompt } of prompts([card("One", "doing")])) expect(prompt).not.toContain("(Show");
  });
});

describe("On-Call Roster prompts", () => {
  const TODAY = addDays(START, 7 * 25 + 3);
  const prompt = (n: number) => {
    const rota = Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      person: `Shift ${i}.`,
      startDate: addDays(START, 7 * i),
      endDate: addDays(START, 7 * i + 6),
    }));
    const pages = rota.slice(0, 26).map((s) => ({ shiftId: s.id, ts: `${s.startDate}T10:00:00` }));
    const load = rotaLoad(rota, pages, TODAY);
    return generateOncallRosterPrompts({
      // Added out of date order, as the page keeps them.
      shifts: rota
        .map((s) => ({
          ...s,
          pageCount: load.byShift[s.id].pages,
          started: load.byShift[s.id].started,
        }))
        .reverse(),
      today: TODAY,
      people: [],
      team: load.team,
      weekly: load.weekly,
      totalPagesThisMonth: 1,
      topPagedPerson: "Ana",
    })[0].prompt;
  };
  const shifts = (p: string) => firstColumn(p).filter((c) => c.startsWith("Shift "));

  it("list the shift on call now and the latest before it", () => {
    const p = prompt(26);
    expect(shifts(p)).toHaveLength(20);
    expect(shifts(p)[0]).toBe("Shift 6.");
    expect(shifts(p)[19]).toBe("Shift 25.");
    expect(p).toContain("(Showing 20 of 26 shifts: the latest ones and the next few)");
  });

  it("keep room for the paged shifts on a roster planned months ahead", () => {
    const rows = shifts(prompt(60));
    expect(rows).toHaveLength(20);
    expect(rows[0]).toBe("Shift 11.");
    // The one on call now, then the next five.
    expect(rows[14]).toBe("Shift 25.");
    expect(rows[19]).toBe("Shift 30.");
  });

  it("list every shift of a short roster, by start date, with no note", () => {
    const p = prompt(3);
    expect(shifts(p)).toEqual(["Shift 0.", "Shift 1.", "Shift 2."]);
    expect(p).not.toContain("(Showing");
  });
});
