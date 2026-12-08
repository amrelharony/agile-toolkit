// @vitest-environment node
/**
 * lib/management-kit/grid.ts — the Celebration Grid retros the kit's grid
 * tab shows: only boards in the grid's format, the current board first,
 * then the archived ones newest first, each with its cells and card count;
 * rows that don't read as boards are left out.
 */

import { describe, expect, it } from "vitest";
import { retroFormats } from "@/lib/constants/retro-formats";
import { gridHistory } from "@/lib/management-kit/grid";
import { CELEBRATION_GRID_FORMAT_ID } from "@/lib/retro/celebration-grid";

const GRID = retroFormats.find((f) => f.id === CELEBRATION_GRID_FORMAT_ID)!;
const OTHER = retroFormats.find((f) => f.id !== CELEBRATION_GRID_FORMAT_ID)!;

const board = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  format: GRID,
  phase: "write",
  cards: [
    { id: `${id}-1`, columnKey: "experiment-worked", text: "Pairing on tests", votes: 2 },
    { id: `${id}-2`, columnKey: "mistake-failed", text: "Late deploy", votes: 0 },
  ],
  userVotes: 0,
  timerSeconds: 0,
  timerRunning: false,
  discussingIndex: 0,
  ...over,
});

describe("gridHistory", () => {
  it("lists grid retros only, the current one first, then the newest archived", () => {
    const raw = [
      board("retro:2026-10-01T00:00:00.000Z", { archivedAt: "2026-10-01T00:00:00.000Z" }),
      board("retro:other", { format: OTHER }),
      board("retro:2026-11-01T00:00:00.000Z", { archivedAt: "2026-11-01T00:00:00.000Z" }),
      board("retro:current"),
      null,
      { id: "broken" },
    ];
    const grids = gridHistory(raw);
    expect(grids.map((g) => g.id)).toEqual([
      "retro:current",
      "retro:2026-11-01T00:00:00.000Z",
      "retro:2026-10-01T00:00:00.000Z",
    ]);
    expect(grids[0].archivedAt).toBeUndefined();
    expect(grids[0].cards).toBe(2);
    expect(grids[0].cells.find((c) => c.key === "experiment-worked")?.count).toBe(1);
  });

  it("is empty for anything that isn't a list", () => {
    expect(gridHistory(undefined)).toEqual([]);
    expect(gridHistory({})).toEqual([]);
  });
});
