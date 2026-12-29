import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import type { HistoryEvent } from "@/lib/history/types";
import { todayLocalISO } from "@/lib/utils/formatters";

function dayKey(iso: string): string {
  // A single stored event can have a malformed `occurredAt` (corruption,
  // manual storage edit, future schema migration that drops a field).
  // Guard with isFinite first and bucket bad entries under "unknown" so
  // they remain visible but grouped together. The day is the reader's own,
  // as dayLabel names it: grouped by the UTC day, "Today" could show twice.
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "unknown";
  return todayLocalISO(d);
}

/** "Today", "Yesterday" or "Dec 24", on the reader's own clock. */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  // Mirror dayKey's invalid-date defence so a malformed timestamp
  // surfaces as "Unknown date" rather than literal "Invalid Date".
  if (!Number.isFinite(d.getTime())) return "Unknown date";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, today)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

/** Events by the reader's own days, the days and their events in the order they came. */
export function byDay(events: readonly HistoryEvent[]): [day: string, events: HistoryEvent[]][] {
  const days = new Map<string, HistoryEvent[]>();
  for (const event of events) {
    const day = dayKey(event.occurredAt);
    const had = days.get(day);
    if (had) had.push(event);
    else days.set(day, [event]);
  }
  return Array.from(days.entries());
}

/** Where a day starts in a list of events: its calendar leaf, its name, how much happened. */
export function DayHeading({ at, count, id }: { at: string; count: number; id: string }) {
  return (
    <div className="flex items-center gap-3">
      <CalendarLeaf date={new Date(at)} />
      <div className="min-w-0">
        <h2 id={id} className="text-sm font-semibold text-text">
          {dayLabel(at)}
        </h2>
        <p className="text-xs text-sub">
          {count} {count === 1 ? "event" : "events"}
        </p>
      </div>
    </div>
  );
}
