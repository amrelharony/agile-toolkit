/**
 * The Celebration Grid retros the kit's grid tab shows: Retro boards in the
 * Celebration Grid format, current or archived, the current board first
 * (it is the newest), then the archived ones newest first. Each with its
 * cells (lib/retro/celebration-grid) and how many cards landed in them.
 * A row that doesn't read as a board is left out.
 *
 * Pure: no store, no React. It reads Retro's own module, never its page.
 */

import {
  experimentShare,
  gridCells,
  isCelebrationGrid,
  type GridBoard,
  type GridCell,
} from "@/lib/retro/celebration-grid";

export interface GridRetro {
  id: string;
  /** When it was archived; absent on the current board. */
  archivedAt?: string;
  board: GridBoard;
  cells: GridCell[];
  /** Cards in the grid's cells, one per group. */
  cards: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The grid retros among the stored Retro boards, newest first. */
export function gridHistory(raw: unknown): GridRetro[] {
  if (!Array.isArray(raw)) return [];
  const out: GridRetro[] = [];
  for (const b of raw) {
    if (!isRecord(b) || typeof b.id !== "string" || !Array.isArray(b.cards)) continue;
    const board = b as unknown as GridBoard & { id: string; archivedAt?: unknown };
    if (!isCelebrationGrid(board)) continue;
    const cells = gridCells(board);
    out.push({
      id: board.id,
      ...(typeof board.archivedAt === "string" ? { archivedAt: board.archivedAt } : {}),
      board,
      cells,
      cards: experimentShare(cells).total,
    });
  }
  return out.sort((a, b) => {
    if (!a.archivedAt) return b.archivedAt ? -1 : 0;
    if (!b.archivedAt) return 1;
    return b.archivedAt.localeCompare(a.archivedAt);
  });
}
