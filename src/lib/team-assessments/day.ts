/**
 * Days as Team Assessments' P3.1b parts word and move them: British style,
 * read in UTC so a stored day (YYYY-MM-DD) never shifts with the time zone.
 * Pure, no imports.
 */

/** "3 Nov 2026"; the day as given when it isn't one. */
export function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** `day` moved by `n` days (YYYY-MM-DD); the day as given when it isn't one. */
export function shiftDay(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(t.getTime())) return day;
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
