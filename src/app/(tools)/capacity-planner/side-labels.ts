/** A word beside a mark: where the mark is, and the room the word takes, in px. */
export interface SideLabel {
  at: number;
  height: number;
}

/**
 * Where the words beside a column of marks go, top to bottom: level with their
 * mark, and moved only as far as it takes to keep them apart and inside `lo`
 * to `hi`. A thin line leads from each mark to its word.
 */
export function placeLabels(labels: readonly SideLabel[], lo: number, hi: number): number[] {
  const apart = (i: number) => (labels[i].height + labels[i + 1].height) / 2;
  const y = labels.map((l) => l.at);
  for (let i = 0; i < y.length; i++) {
    y[i] = Math.max(y[i], i === 0 ? lo + labels[0].height / 2 : y[i - 1] + apart(i - 1));
  }
  for (let i = y.length - 1; i >= 0; i--) {
    y[i] = Math.min(y[i], i === y.length - 1 ? hi - labels[i].height / 2 : y[i + 1] - apart(i));
  }
  return y;
}
