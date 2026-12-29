/** "2,350 points", "1 point". */
export function pointsText(n: number): string {
  return `${n.toLocaleString("en-GB")} ${n === 1 ? "point" : "points"}`;
}
