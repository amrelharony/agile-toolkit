/**
 * A card's due date is a day, not a moment: kept as midnight UTC
 * ("2026-12-24T00:00:00.000Z") and read back by its first ten characters,
 * so it says the same day in every time zone.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The day in `due` ("2026-12-24"), or null when it holds none. */
export function dueDay(due: string | undefined): string | null {
  const day = due?.slice(0, 10) ?? "";
  return DAY.test(day) && !Number.isNaN(Date.parse(day)) ? day : null;
}

/** `day` ("2026-12-24") as a card keeps it. */
export function dueFromDay(day: string): string | undefined {
  return dueDay(day) ? `${day.slice(0, 10)}T00:00:00.000Z` : undefined;
}

/** The day `add` days from `now`, by the reader's own calendar. */
export function dayFromNow(add: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** "Dec 24", in the reader's language, with the year when it isn't this one. */
export function dueLabel(due: string | undefined, now: Date = new Date()): string | null {
  const day = dueDay(due);
  if (!day) return null;
  const otherYear = Number(day.slice(0, 4)) !== now.getFullYear();
  return new Date(`${day}T00:00:00.000Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(otherYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** Whether `card` is late: its day has passed and it isn't done. */
export function isOverdue(
  card: { due?: string; status?: string },
  now: Date = new Date()
): boolean {
  const day = dueDay(card.due);
  return day !== null && card.status !== "done" && day < dayFromNow(0, now);
}
