/**
 * Splitting a time-box into timed parts. Pure and server-safe. Moved here
 * from the Ceremony Timer's `agenda.ts` (which re-exports it) so any tool
 * that times a run of parts shares one copy.
 */

/**
 * `totalSeconds` split by `weights` into whole seconds that add up exactly.
 *
 * The parts are whole minutes when the total allows it (each part at least
 * one), else half minutes, else seconds; the rounding goes to the largest
 * remainders (ties to the heavier weight, then the earlier part), so a
 * 60-minute retro reads 7 / 20 / 13 / 13 / 7 rather than drifting to 61.
 * Weights that aren't positive numbers count as equal shares.
 */
export function splitSeconds(totalSeconds: number, weights: readonly number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const total = Number.isFinite(totalSeconds) ? Math.max(0, Math.round(totalSeconds)) : 0;
  const clean = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  const w = sum > 0 ? clean : clean.map(() => 1);
  const wSum = sum > 0 ? sum : n;

  const unit = [60, 30, 1].find((u) => total % u === 0 && total / u >= n) ?? 1;
  const units = Math.round(total / unit);
  const raw = w.map((x) => (x / wSum) * units);
  const parts = raw.map(Math.floor);
  let left = units - parts.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, rem: r - Math.floor(r), weight: w[i] }))
    .sort((a, b) => b.rem - a.rem || b.weight - a.weight || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) parts[order[k].i] += 1;

  // A light segment can round to nothing: give it a unit from the largest.
  if (units >= n) {
    for (let i = 0; i < n; i++) {
      if (parts[i] > 0) continue;
      const donor = parts.indexOf(Math.max(...parts));
      parts[donor] -= 1;
      parts[i] += 1;
    }
  }
  return parts.map((p) => p * unit);
}
