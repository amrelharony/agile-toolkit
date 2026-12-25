/**
 * The person's own day `days` from `now`, "YYYY-MM-DD". toISOString() gives the
 * day in London: between midnight and 2 am in Cairo the examples were dated
 * yesterday, and on an evening in New York tomorrow.
 */
export function localDayFrom(now: Date, days = 0): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
