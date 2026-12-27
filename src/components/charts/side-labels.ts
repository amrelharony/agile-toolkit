/** The height of a 12 px label's row, in px. */
export const SIDE_LABEL_ROW = 14;

/** The highest a label's middle may sit: half its line under the chart's top edge. */
const TOP_EDGE = 8;

/**
 * Where the labels beside a plot's level lines go, given each line's y from
 * the lowest line up: at its line, or lifted clear of the label under it, so
 * two lines at one value (or close) don't print over each other. A stack that
 * would pass the chart's top edge (three lines at its highest value) comes
 * down to it, in the same order.
 */
export function liftSideLabels(ys: readonly number[]): number[] {
  const out: number[] = [];
  for (const y of ys) {
    out.push(out.length === 0 ? y : Math.min(y, out[out.length - 1] - SIDE_LABEL_ROW));
  }
  let highest = TOP_EDGE;
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.max(out[i], highest);
    highest += SIDE_LABEL_ROW;
  }
  return out;
}
