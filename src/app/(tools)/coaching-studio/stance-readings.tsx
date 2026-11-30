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
import { misreadShare } from "@/lib/coaching/stances";
import type { StanceReading } from "@/lib/stores/workspace-types";
import { unitAfter } from "@/lib/utils/unit-after";

/** A reading's name in the list and on its Delete ("your reading of 3 Dec 2026"). */
export const readingName = (r: StanceReading): string =>
  `${r.source === "self" ? "your reading" : "the team's round"} of ${dayLabel(r.date) || "an unknown day"}`;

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
