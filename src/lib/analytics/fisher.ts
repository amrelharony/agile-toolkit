/**
 * Fisher's exact test for two shares counted on few cases: `a` of `n`
 * against `b` of `m` (actions done in one stretch against another). It
 * works from the counts themselves, so it holds where a normal
 * approximation needs dozens of cases.
 *
 * The two-sided mid-P value: the chance of a split less likely than the one
 * seen when both shares are really the same, with splits exactly as likely
 * counted half. Mid-P keeps the plain test from being too strict on small
 * counts, where it rarely reaches the level it claims.
 *
 * Pure: plain numbers in, a number out. NaN for counts that aren't whole or
 * don't fit (more done than there were).
 */
export function fisherMidP(a: number, n: number, b: number, m: number): number {
  const whole = [a, n, b, m].every((x) => Number.isInteger(x) && x >= 0);
  if (!whole || a > n || b > m) return NaN;
  const total = n + m;
  const k = a + b;
  // ln(x!) up to the total, so nothing overflows.
  const lf = new Array<number>(total + 1).fill(0);
  for (let i = 1; i <= total; i++) lf[i] = lf[i - 1] + Math.log(i);
  const choose = (of: number, pick: number) => lf[of] - lf[pick] - lf[of - pick];
  const chance = (x: number) => Math.exp(choose(n, x) + choose(m, k - x) - choose(total, k));
  const seen = chance(a);
  let p = 0;
  for (let x = Math.max(0, k - m); x <= Math.min(n, k); x++) {
    const c = chance(x);
    if (Math.abs(c - seen) <= 1e-9 * seen) p += c / 2;
    else if (c < seen) p += c;
  }
  return Math.min(1, p);
}
