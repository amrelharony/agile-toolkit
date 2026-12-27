/**
 * A p-value with its relation: "p = 0.03", or "p < 0.01" for one that would
 * round to 0. "p = 0.00" says a chance of nothing at all, which no test gives.
 */
export function pText(p: number, digits = 2): string {
  const least = 10 ** -digits;
  return p < least / 2 ? `p < ${least.toFixed(digits)}` : `p = ${p.toFixed(digits)}`;
}
