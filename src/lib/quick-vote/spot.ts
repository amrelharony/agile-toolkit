/**
 * One spot on a Quick Vote grid round (the 2×2 and XY plot, and pin on a
 * picture), and its accessible name: the little the vote kit's count
 * entry (`facilitator-pair.tsx`) needs, which every page that hosts a vote
 * room loads. The rest of the grid reading is `grid.ts`, which re-exports
 * these.
 *
 * Pure and server-safe, with no imports.
 */

/** One spot on the grid: answer indexes, across and up (0 = lowest). */
export interface GridSpot {
  across: number;
  up: number;
}

/** How a grid round is drawn: a 2×2 or XY plot, or a grid on a picture. */
export type GridLayout = "grid" | "picture";

/**
 * A picture's spot as people count it on the screen: columns from the left,
 * rows from the top (the highest answer up is row 1).
 */
export function pictureSpot(spot: GridSpot, points: number): { column: number; row: number } {
  return { column: spot.across + 1, row: points - spot.up };
}

/**
 * A cell's accessible name, unique on its item's grid: "Across: High, up:
 * Low" on a grid, "Column 4 of 5, row 2 of 5" on a picture (whose answers
 * are only numbers, never shown as words).
 */
export function spotName(layout: GridLayout, answers: readonly string[], spot: GridSpot): string {
  const points = answers.length;
  if (layout === "picture") {
    const { column, row } = pictureSpot(spot, points);
    return `Column ${column} of ${points}, row ${row} of ${points}`;
  }
  return `Across: ${answers[spot.across] ?? ""}, up: ${answers[spot.up] ?? ""}`;
}
