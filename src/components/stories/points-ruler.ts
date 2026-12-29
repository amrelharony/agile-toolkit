/**
 * The stretch of a ruler that holds `low` to `high` points, ruled in whole
 * steps of 1, 2 or 5 (times ten), at most eight of them, so its ends are round
 * numbers and no mark falls outside.
 */
export function rulerFor(low: number, high: number): { from: number; to: number; step: number } {
  const [a, b] = [Math.min(low, high), Math.max(low, high)];
  const span = b - a || Math.max(1, b);
  let step = 1;
  // 0.1 is the finest a deck's decimals are read at.
  for (let e = -1; e < 7; e++) {
    const found = [1, 2, 5].map((n) => tidy(n * 10 ** e)).find((s) => count(a, b, s) <= 8);
    if (found !== undefined && found * 8 >= span) {
      step = found;
      break;
    }
  }
  const from = tidy(Math.floor(tidy(a / step)) * step);
  const to = tidy(Math.ceil(tidy(b / step)) * step);
  return { from, to: to > from ? to : tidy(from + step), step };
}

const tidy = (n: number) => Number(n.toFixed(10));
const count = (a: number, b: number, step: number) =>
  Math.ceil(tidy(b / step)) - Math.floor(tidy(a / step));
