/**
 * How a pair round is drawn: as Kano's two questions per item, as a grid
 * (Quick Vote's 2×2 and XY plot) or as a grid over a picture (Quick Vote's
 * pin on a picture).
 *
 * The layout rides the sheet id, Quick Vote's convention, so the protocol,
 * the signing and `VOTE_ROUND_KINDS` don't change:
 *  - `qv:xy`: the grid, with the first question across and the second up;
 *  - `qv:pin:<picture>`: the grid over a picture (`<picture>` names one of
 *    Quick Vote's drawings, or `own` for a picture only the host's screen
 *    shows);
 *  - any other id: Kano's two questions per item. Kano's sheet ids never
 *    start with `qv:`.
 *
 * How a grid round's counts read (spots, averages, sentences, Markdown) is
 * Quick Vote's own: `lib/quick-vote/grid.ts`.
 *
 * Pure and server-safe, with no imports.
 */

export type PairLayout =
  | { kind: "questions" }
  | { kind: "grid" }
  | { kind: "picture"; backdrop: string };

/** Quick Vote's 2×2 and XY plot. */
export const PAIR_GRID_SHEET_ID = "qv:xy";
/** Quick Vote's pin on a picture: `qv:pin:<picture>`. */
export const PAIR_PICTURE_PREFIX = "qv:pin:";

/** The picture id for a picture only the host's screen shows (never sent). */
export const OWN_PICTURE = "own";

/** A picture id: what is left of a sheet id (64 at most) after the prefix. */
const PICTURE_RE = /^[A-Za-z0-9:_-]{1,57}$/;

/** How a pair sheet with this id is drawn. */
export function pairLayoutOf(sheet: { id: string }): PairLayout {
  const id = typeof sheet?.id === "string" ? sheet.id : "";
  if (id === PAIR_GRID_SHEET_ID) return { kind: "grid" };
  if (id.startsWith(PAIR_PICTURE_PREFIX)) {
    const backdrop = id.slice(PAIR_PICTURE_PREFIX.length);
    if (PICTURE_RE.test(backdrop)) return { kind: "picture", backdrop };
  }
  return { kind: "questions" };
}

/** Whether the layout is drawn as a grid (with or without a picture). */
export function isGridLayout(
  layout: PairLayout
): layout is Exclude<PairLayout, { kind: "questions" }> {
  return layout.kind !== "questions";
}
