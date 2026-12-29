"use client";

/**
 * The readings, newest first: yours with the share the stances easy to
 * slip into took and your note, the team's with how many answered. Each
 * has Delete (the page's Undo brings it back); focus moves to the next
 * reading's Delete, or to the list's heading once none is left.
 */

import { forwardRef, useId } from "react";
import { Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { dayLabel } from "@/lib/coaching/model";
import { STANCES, misreadShare } from "@/lib/coaching/stances";
import type { StanceReading } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { unitAfter } from "@/lib/utils/unit-after";

/** A reading's name in the list and on its Delete ("your reading of 3 Dec 2026"). */
export const readingName = (r: StanceReading): string =>
  `${r.source === "self" ? "your reading" : "the team's round"} of ${dayLabel(r.date) || "an unknown day"}`;

/**
 * A reading as a band, a piece for each stance as long as its share: the ones
 * easy to slip into stand last, a step apart and in another paint. Decorative:
 * the row and the figure over it say the shares.
 */
function PointsStrip({ reading }: { reading: StanceReading }) {
  const bands = [false, true].flatMap((misread) => {
    const taken = STANCES.flatMap((s) => {
      const points = s.misread === misread ? (reading.points[s.id] ?? 0) : 0;
      return points > 0 ? [{ id: s.id, points }] : [];
    });
    return taken.length > 0
      ? [{ misread, taken, points: taken.reduce((sum, s) => sum + s.points, 0) }]
      : [];
  });
  if (bands.length === 0) return null;
  return (
    <span className="mt-1.5 flex h-3 w-full max-w-sm gap-1" aria-hidden="true" data-strip="">
      {bands.map((b) => (
        <span
          key={String(b.misread)}
          className="flex h-full min-w-0 overflow-hidden rounded-sm border-[1.5px] border-text"
          style={{ flexGrow: b.points, flexBasis: 0 }}
        >
          {b.taken.map((s, i) => (
            <span
              key={s.id}
              className={cn("h-full", i > 0 && "border-l-[1.5px] border-text")}
              style={{
                flexGrow: s.points,
                flexBasis: 0,
                backgroundColor: `color-mix(in srgb, ${b.misread ? "var(--pigment-warning)" : "var(--tool-pigment, var(--pigment-accent))"} 65%, var(--card))`,
              }}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

/** Names for the readings' Delete buttons, numbered where two would read the same. */
export function deleteLabels(readings: readonly StanceReading[]): Map<string, string> {
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  const totals = new Map<string, number>();
  for (const r of readings) totals.set(readingName(r), (totals.get(readingName(r)) ?? 0) + 1);
  for (const r of readings) {
    const name = readingName(r);
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    out.set(r.id, `Delete ${name}${(totals.get(name) ?? 0) > 1 ? ` (${n})` : ""}`);
  }
  return out;
}

export const StanceReadings = forwardRef<
  HTMLHeadingElement,
  {
    /** Newest first. */
    readings: readonly StanceReading[];
    onDelete: (r: StanceReading) => void;
    /** Each Delete button by reading id, for focus after a delete. */
    buttonRef: (id: string, el: HTMLButtonElement | null) => void;
  }
>(function StanceReadings({ readings, onDelete, buttonRef }, headingRef) {
  const labels = deleteLabels(readings);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Readings
      </h3>
      {readings.length === 0 ? (
        <p className="text-sm text-sub">No reading yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {readings.map((r) => (
            <li
              key={r.id}
              className="flex min-w-0 items-start justify-between gap-2 rounded-md border border-border bg-surface p-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm text-text">
                  <span className="font-medium">{dayLabel(r.date)}</span>
                  {" · "}
                  {r.source === "self" ? "Your reading" : "Team round"}
                  {" · "}
                  <span className="text-sub">
                    {r.source === "self"
                      ? `easy to slip into ${misreadShare(r)}%`
                      : `${r.answers ?? 0} ${unitAfter(r.answers ?? 0, "people")} answered`}
                  </span>
                </p>
                <PointsStrip reading={r} />
                {r.note && <p className="mt-0.5 break-words text-xs text-sub">{r.note}</p>}
              </div>
              <IconButton
                ref={(el) => buttonRef(r.id, el)}
                label={labels.get(r.id) ?? "Delete the reading"}
                icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => onDelete(r)}
                className="shrink-0 text-sub hover:text-danger"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
