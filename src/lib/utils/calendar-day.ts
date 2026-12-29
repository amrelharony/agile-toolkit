/** Validate a date-only user input without interpreting it in the browser's time zone. */
export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== "string" || value.startsWith("0000-") || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const instant = new Date(value + "T00:00:00Z");
  return Number.isFinite(+instant) && instant.toISOString().slice(0, 10) === value;
}
