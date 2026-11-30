/**
 * Retro's Celebration Grid (lib/retro/celebration-grid and its format
 * entry): the format just before the Emotional Seismograph, with no credit
 * in what a board stores; which boards are grids; each cell's cards, votes
 * and top cards, one per group, without actions; the experiments line; the
 * Markdown with the practice's credit; and hand-offs by tone landing in
 * fitting cells, never in "Mistake that hurt".
 */

import { describe, expect, it } from "vitest";
import { RETRO_COLUMN_PALETTE, retroFormats } from "@/lib/constants/retro-formats";
import {
  CELEBRATION_GRID_FORMAT_ID,
  GRID_BEHAVIOURS,
  GRID_CELL_KEYS,
  GRID_OUTCOMES,
  GRID_TOP_CARDS,
  GRID_TOP_LABEL,
  GRID_ZONES,
  celebrationGridCreditLine,
  celebrationGridMarkdown,
  experimentShare,
  experimentShareLine,
  gridCell,
  gridCellKey,
  gridCells,
  isCelebrationGrid,
} from "@/lib/retro/celebration-grid";
import { CELEBRATION_GRID_CREDIT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import { CUSTOM_COLUMNS_MAX } from "@/lib/retro/custom-format";
import { MAX_COLUMNS } from "@/app/(tools)/retro/room/protocol";
import { blankRetroBoard } from "@/lib/retro/board";
import { toMarkdown } from "@/app/(tools)/retro/markdown";
import { buildRetroCard, retroColumnFor } from "@/lib/handoffs/targets/retro-board";
import type { HandoffSource } from "@/lib/handoffs/types";
import type { RetroCard } from "@/lib/stores/workspace-types";

const GRID = retroFormats.find((f) => f.id === CELEBRATION_GRID_FORMAT_ID)!;

let n = 0;
function card(over: Partial<RetroCard> = {}): RetroCard {
  n += 1;
  return {
    id: `c${n}`,
    columnKey: "experiment-worked",
    text: `Card ${n}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  };
}

const board = (cards: RetroCard[]) => ({ ...blankRetroBoard(GRID), cards });

/** Words that belong to the practice's owner, never to a stored board. */
const OWNER = /management\s*3\.0|management30|©/i;

describe("the format", () => {
  it("sits just before the Emotional Seismograph, and nothing else moves", () => {
    const ids = retroFormats.map((f) => f.id);
    expect(ids[0]).toBe("start-stop-continue");
    expect(ids[ids.length - 1]).toBe("seismograph");
    expect(ids[ids.length - 2]).toBe(CELEBRATION_GRID_FORMAT_ID);
    expect(ids).toEqual([
      "start-stop-continue",
      "4ls",
      "sailboat",
      "mad-sad-glad",
      "daki",
      "starfish",
      "lean-coffee",
      "timeline",
      "celebration-grid",
      "seismograph",
    ]);
  });

  it("has the six cells as columns, in the palette's colours", () => {
    expect(GRID.name).toBe(PRACTICE_NAMES.grid);
    expect(GRID.columns.map((c) => [c.key, c.label, c.icon])).toEqual([
      ["mistake-failed", "Mistake that hurt", "⚠"],
      ["mistake-worked", "Mistake that turned out fine", "🍀"],
      ["experiment-failed", "Experiment that failed", "🧪"],
      ["experiment-worked", "Experiment that worked", "💡"],
      ["practice-failed", "Practice that let us down", "🔧"],
      ["practice-worked", "Practice that worked", "✓"],
    ]);
    expect(GRID.columns.map((c) => c.key)).toEqual(GRID_CELL_KEYS);
    expect([...GRID.columns.map((c) => c.color)].sort()).toEqual([...RETRO_COLUMN_PALETTE].sort());
    expect(GRID.columns.length).toBeLessThanOrEqual(CUSTOM_COLUMNS_MAX);
    expect(GRID.columns.length).toBeLessThanOrEqual(MAX_COLUMNS);
    for (const b of GRID_BEHAVIOURS) {
      for (const o of GRID_OUTCOMES) expect(GRID_CELL_KEYS).toContain(gridCellKey(b, o));
    }
  });

  it("names no practice owner in anything a board stores", () => {
    expect(GRID.description).toBe(
      "Sort what happened into mistakes, experiments and everyday practices, and by whether each worked. Celebrate what you learned, not only what went well."
    );
    expect(GRID.description.length).toBeLessThanOrEqual(150);
    expect(JSON.stringify(blankRetroBoard(GRID))).not.toMatch(OWNER);
    expect(GRID).not.toHaveProperty("credit");
  });

  it("has our own note for every learning zone", () => {
    expect(Object.keys(GRID_ZONES).sort()).toEqual([...GRID_CELL_KEYS].sort());
    expect(GRID_ZONES["experiment-failed"]).toBe(
      "We learned what doesn't work, cheaply: celebrate that."
    );
    for (const note of Object.values(GRID_ZONES)) expect(note).not.toMatch(OWNER);
  });
});

describe("isCelebrationGrid", () => {
  it("is the format with all six cells", () => {
    expect(isCelebrationGrid(board([]))).toBe(true);
    expect(isCelebrationGrid({ format: GRID })).toBe(true);
  });

  it("is no other format, a grid missing a cell, or a malformed board", () => {
    for (const f of retroFormats.filter((x) => x.id !== CELEBRATION_GRID_FORMAT_ID)) {
      expect(isCelebrationGrid({ format: f })).toBe(false);
    }
    expect(isCelebrationGrid({ format: { ...GRID, columns: GRID.columns.slice(1) } })).toBe(false);
    expect(isCelebrationGrid({ format: { ...GRID, id: "custom-grid" } })).toBe(false);
    expect(isCelebrationGrid(null)).toBe(false);
    expect(isCelebrationGrid(undefined)).toBe(false);
    expect(isCelebrationGrid({ format: null })).toBe(false);
    expect(
      isCelebrationGrid({
        format: { id: CELEBRATION_GRID_FORMAT_ID, columns: null as unknown as [] },
      })
    ).toBe(false);
  });
});

describe("gridCells", () => {
  it("counts each cell's cards and votes, top cards most votes first, then board order", () => {
    const cells = gridCells(
      board([
        card({ columnKey: "experiment-worked", text: "Pairing on tests", votes: 1 }),
        card({ columnKey: "experiment-worked", text: "Mob on the release", votes: 3 }),
        card({ columnKey: "experiment-worked", text: "Async standup", votes: 1 }),
        card({ columnKey: "experiment-worked", text: "Quiet hours", votes: 0 }),
        card({ columnKey: "mistake-failed", text: "Friday deploy" }),
      ])
    );
    expect(cells.map((c) => c.key)).toEqual(GRID_CELL_KEYS);
    const worked = gridCell(cells, "experiment", "worked")!;
    expect(worked.count).toBe(4);
    expect(worked.votes).toBe(5);
    expect(worked.top).toHaveLength(GRID_TOP_CARDS);
    expect(worked.top.map((t) => [t.text, t.votes])).toEqual([
      ["Mob on the release", 3],
      ["Pairing on tests", 1],
      ["Async standup", 1],
    ]);
    expect(worked.label).toBe("Experiment that worked");
    expect(gridCell(cells, "mistake", "failed")!.count).toBe(1);
    expect(gridCell(cells, "practice", "worked")!.count).toBe(0);
    expect(gridCell(cells, "practice", "worked")!.top).toEqual([]);
  });

  it("counts a group once, in its top card's cell, with its cards' votes", () => {
    const top = card({ columnKey: "practice-failed", text: "Flaky CI", votes: 2 });
    const cells = gridCells(
      board([
        top,
        card({ columnKey: "practice-failed", text: "CI again", votes: 1, groupedWith: top.id }),
        card({ columnKey: "practice-failed", text: "Red builds", votes: 1, groupedWith: top.id }),
      ])
    );
    const failed = gridCell(cells, "practice", "failed")!;
    expect(failed.count).toBe(1);
    expect(failed.votes).toBe(4);
    expect(failed.top).toEqual([{ id: top.id, text: "Flaky CI", votes: 4 }]);
  });

  it("leaves out action items and carried-over actions, and counts cards sent from other tools", () => {
    const action = card({ columnKey: "practice-failed", text: "Fix CI", isActionItem: true });
    const cells = gridCells(
      board([
        action,
        card({ columnKey: "practice-failed", text: "Carried", carriedFrom: "old" }),
        card({ columnKey: "practice-failed", text: "   " }),
        // Grouped under an action: the group's first card that lands stands for it.
        card({ columnKey: "mistake-worked", text: "Got lucky", votes: 2, groupedWith: action.id }),
        card({ columnKey: "unknown", text: "Elsewhere" }),
      ])
    );
    expect(gridCell(cells, "practice", "failed")!.top.map((t) => t.text)).toEqual([]);
    expect(gridCell(cells, "mistake", "worked")!.top).toEqual([
      expect.objectContaining({ text: "Got lucky", votes: 2 }),
    ]);
    expect(experimentShare(cells)).toEqual({ experiments: 0, total: 1 });
    // A sent card that isn't grouped under an action lands where its tone put it.
    const sent = gridCells(
      board([
        card({
          columnKey: "practice-failed",
          text: "Blocked on the API",
          sourceRef: { tool: "impediments", id: "imp_1" },
        }),
      ])
    );
    expect(gridCell(sent, "practice", "failed")!.count).toBe(1);
  });

  it("survives a grouping loop and a card grouped under one that is gone", () => {
    const a = card({ id: "a", columnKey: "experiment-failed", groupedWith: "b" });
    const b = card({ id: "b", columnKey: "experiment-failed", groupedWith: "a" });
    const orphan = card({ columnKey: "experiment-failed", groupedWith: "gone" });
    const cells = gridCells(board([a, b, orphan]));
    // Nothing hangs, and every card lands once: none drops off, none twice.
    const failed = gridCell(cells, "experiment", "failed")!;
    expect(failed.count).toBe(3);
    expect(failed.top.map((t) => t.id).sort()).toEqual(["a", "b", orphan.id].sort());
  });

  it("names a cell by the board's own label, and the built-in one when it has none", () => {
    const format = {
      ...GRID,
      columns: GRID.columns.map((c) =>
        c.key === "mistake-failed"
          ? { ...c, label: "Ouch" }
          : c.key === "practice-worked"
            ? { ...c, label: " " }
            : c
      ),
    };
    const cells = gridCells({ format, cards: [] });
    expect(gridCell(cells, "mistake", "failed")!.label).toBe("Ouch");
    expect(gridCell(cells, "practice", "worked")!.label).toBe("Practice that worked");
  });
});

describe("the experiments line", () => {
  it("says how many cards are experiments, in the singular after 1", () => {
    expect(experimentShareLine(2, 9)).toBe(
      "2 of 9 cards are experiments, where most learning happens."
    );
    expect(experimentShareLine(1, 4)).toBe(
      "1 of 4 cards is an experiment, where most learning happens."
    );
    expect(experimentShareLine(1, 1)).toBe(
      "1 of 1 card is an experiment, where most learning happens."
    );
    expect(experimentShareLine(0, 3)).toBe(
      "0 of 3 cards are experiments, where most learning happens."
    );
  });

  it("counts both experiment cells", () => {
    const cells = gridCells(
      board([
        card({ columnKey: "experiment-worked" }),
        card({ columnKey: "experiment-failed" }),
        card({ columnKey: "practice-worked" }),
      ])
    );
    expect(experimentShare(cells)).toEqual({ experiments: 2, total: 3 });
  });
});

describe("the Markdown", () => {
  it("is a table of the cells with the zones, the experiments line, then the credit", () => {
    const lines = celebrationGridMarkdown(
      gridCells(
        board([
          card({ columnKey: "experiment-failed", text: "Tried | pipes", votes: 1 }),
          card({ columnKey: "practice-worked", text: "Code review" }),
        ])
      )
    );
    expect(lines.slice(0, 5)).toEqual([
      "",
      "## Celebration Grid",
      "",
      "| Cell | Cards | Votes | Top cards | What it tells you |",
      "| --- | ---: | ---: | --- | --- |",
    ]);
    expect(lines).toContain(
      "| Experiment that failed | 1 | 1 | Tried \\| pipes (1 vote) | We learned what doesn't work, cheaply: celebrate that. |"
    );
    expect(lines).toContain(
      "| Mistake that hurt | 0 | 0 | — | A known trap: what would stop it next time? |"
    );
    expect(lines).toContain("1 of 2 cards is an experiment, where most learning happens.");
    expect(lines[lines.length - 1]).toBe(celebrationGridCreditLine());
    expect(celebrationGridCreditLine()).toBe(
      `${CELEBRATION_GRID_CREDIT.text} · ${CELEBRATION_GRID_CREDIT.url}`
    );
  });

  it("calls a cell's cards its top cards, not its most voted, before anyone votes", () => {
    expect(GRID_TOP_LABEL).toBe("Top cards");
    const md = toMarkdown(
      board([
        card({ columnKey: "experiment-worked", text: "Pairing on tests" }),
        card({ columnKey: "experiment-worked", text: "Quiet hours" }),
      ]),
      new Date("2026-11-30T10:00:00Z")
    );
    expect(md).toContain("| Cell | Cards | Votes | Top cards | What it tells you |");
    // No vote counts before there are votes.
    expect(md).toContain("| Experiment that worked | 2 | 0 | Pairing on tests; Quiet hours |");
    // Nothing in the export says "Most votes" while nobody has voted.
    expect(md).not.toContain("Most votes");
  });

  it("names only the Celebration Grid in its credit", () => {
    const credit = celebrationGridCreditLine();
    expect(credit).toMatch(/^Celebration Grid is a Management 3\.0 practice/);
    for (const other of [
      PRACTICE_NAMES.delegation,
      PRACTICE_NAMES.motivators,
      PRACTICE_NAMES.merit,
    ]) {
      expect(credit).not.toContain(other);
    }
  });

  it("leaves out the experiments line on an empty grid", () => {
    const lines = celebrationGridMarkdown(gridCells(board([])));
    expect(lines.some((l) => l.includes("where most learning happens"))).toBe(false);
    expect(lines[lines.length - 1]).toBe(celebrationGridCreditLine());
  });

  it("joins the board's export after the columns and before the action items", () => {
    const md = toMarkdown(
      board([
        card({ columnKey: "experiment-worked", text: "Mob on the release", votes: 2 }),
        card({ columnKey: "practice-failed", text: "Fix CI", isActionItem: true, assignee: "Sam" }),
      ]),
      new Date("2026-11-30T10:00:00Z")
    );
    const grid = md.indexOf("## Celebration Grid");
    expect(grid).toBeGreaterThan(md.indexOf("## Practice that worked"));
    expect(grid).toBeLessThan(md.indexOf("## Action items"));
    expect(md).toContain("| Experiment that worked | 1 | 2 | Mob on the release (2 votes) |");
    expect(md).toContain(celebrationGridCreditLine());
  });

  it("credits the grid on an empty board's export, and never on another format's", () => {
    const empty = toMarkdown(board([]), new Date("2026-11-30T10:00:00Z"));
    expect(empty).toContain("No cards on the board yet.");
    expect(empty.trimEnd().endsWith(celebrationGridCreditLine())).toBe(true);
    const other = toMarkdown(
      { format: retroFormats[0], cards: [card({ columnKey: "start" })] },
      new Date("2026-11-30T10:00:00Z")
    );
    expect(other).not.toContain("## Celebration Grid");
    expect(other).not.toMatch(OWNER);
    expect(toMarkdown({ format: retroFormats[0], cards: [] }, new Date())).not.toMatch(OWNER);
  });
});

describe("hand-offs on a grid", () => {
  const src = (tone?: HandoffSource["tone"]): HandoffSource => ({
    title: "Something to raise",
    sourceRef: { tool: "impediments", id: "imp_1" },
    ...(tone ? { tone } : {}),
  });

  it("put a concern in the practice that let us down, an appreciation in the one that worked, a question in the failed experiment", () => {
    expect(retroColumnFor(GRID, "concern")).toBe("practice-failed");
    expect(retroColumnFor(GRID, "appreciation")).toBe("practice-worked");
    expect(retroColumnFor(GRID, "question")).toBe("experiment-failed");
    expect(retroColumnFor(GRID)).toBe("practice-failed");
    expect(buildRetroCard(src("question"), GRID, false, "x").columnKey).toBe("experiment-failed");
    expect(buildRetroCard(src(), GRID, true, "y").columnKey).toBe("practice-failed");
  });

  it("never land in Mistake that hurt", () => {
    for (const tone of ["concern", "appreciation", "question"] as const) {
      expect(retroColumnFor(GRID, tone)).not.toBe("mistake-failed");
    }
  });

  it("leave every other format's columns as they were", () => {
    const col = (id: string, tone: HandoffSource["tone"]) =>
      retroColumnFor(
        retroFormats.find((f) => f.id === id),
        tone
      );
    expect(col("start-stop-continue", "concern")).toBe("stop");
    expect(col("seismograph", "question")).toBe("steady");
    expect(col("mad-sad-glad", "appreciation")).toBe("glad");
    expect(col("4ls", "question")).toBe("learned");
  });
});
