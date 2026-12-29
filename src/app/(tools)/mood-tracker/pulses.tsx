"use client";

import { Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { fmt } from "@/lib/charts/chart-text";
import type { MoodPulse } from "@/lib/stores/workspace-types";
import {
  MOOD_MIN_PEOPLE,
  MOOD_SCORES,
  pulseAverage,
  pulseTotal,
  type MoodScore,
} from "@/lib/team/mood";
import { cn } from "@/lib/utils";
import { CoatFace } from "./coat-face";
import { FACES } from "./faces";
import { shortDay } from "./verdict";

/** The pulses as the list shows them: newest day first, then the one saved last. */
export function pulseOrder(pulses: readonly MoodPulse[]): MoodPulse[] {
  return [...pulses].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  );
}

/** The most answers that are shown as a face each. */
export const FACES_MAX = 12;

/** One score per answer, lowest first; empty when there are too many to show one by one. */
export function answerFaces(counts: MoodPulse["counts"]): MoodScore[] {
  const each = MOOD_SCORES.flatMap((s) =>
    Array.from({ length: Math.min(counts[s] || 0, FACES_MAX + 1) }, () => s)
  );
  return each.length > FACES_MAX ? [] : each;
}

/** A pulse's answers: a face for each, or past twelve their shares of a tube and how many each. */
function Answers({ counts, n }: { counts: MoodPulse["counts"]; n: number }) {
  const faces = answerFaces(counts);
  if (faces.length > 0) {
    return (
      <span className="flex flex-wrap gap-0.5" aria-hidden="true">
        {faces.map((s, i) => (
          <CoatFace key={i} score={s} />
        ))}
      </span>
    );
  }
  const given = MOOD_SCORES.filter((s) => (counts[s] ?? 0) > 0);
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-hidden="true">
      <span className="meter w-28">
        {given.map((s) => (
          <span
            key={s}
            className={cn("meter-fill", FACES[s - 1].bg)}
            style={{ width: `${(counts[s] / n) * 100}%` }}
          />
        ))}
      </span>
      <span className="flex flex-wrap gap-x-2 font-data text-xs text-sub">
        {given.map((s) => (
          <span key={s} className="flex items-center gap-1">
            <CoatFace score={s} className="h-5 w-5" />
            {counts[s]}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * The team's anonymous pulses, newest first: how many answered, the mean
 * face, the answers as faces, and Delete with Undo. Counts only, as saved,
 * and neither the mean nor the faces from fewer than three answers.
 * Each Delete is marked `data-focus-key` ("delete-pulse:<id>") so the page
 * can put focus back after one.
 */
export function PulseList({
  pulses,
  readOnly,
  onRemove,
}: {
  pulses: readonly MoodPulse[];
  readOnly: boolean;
  onRemove: (p: MoodPulse) => void;
}) {
  const sorted = pulseOrder(pulses);
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {sorted.map((p) => {
        const n = pulseTotal(p);
        const avg = pulseAverage(p);
        const what = `${shortDay(p.date)}: ${n} ${n === 1 ? "answer" : "answers"}`;
        return (
          <li
            key={p.id}
            // On a phone, one under the other, with Delete beside them.
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 text-sm sm:flex sm:flex-wrap sm:gap-3"
          >
            <span className="min-w-[6rem] text-text">{shortDay(p.date)}</span>
            <span className="text-xs text-sub sm:min-w-[15rem]">
              {n} {n === 1 ? "answer" : "answers"} ·{" "}
              {avg === null ? `needs ${MOOD_MIN_PEOPLE} for an average` : `average ${fmt(avg)}`}
              {p.source === "room" ? " · live round" : " · counted by hand"}
            </span>
            {avg !== null && (
              <>
                <Answers counts={p.counts} n={n} />
                <span className="sr-only">
                  {MOOD_SCORES.map((s) => `${p.counts[s] ?? 0} ${FACES[s - 1].label}`).join(", ")}
                </span>
              </>
            )}
            <span
              data-focus-key={`delete-pulse:${p.id}`}
              className="col-start-2 row-span-3 row-start-1 sm:ml-auto"
            >
              <IconButton
                label={`Delete the pulse of ${what}`}
                icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                disabled={readOnly}
                onClick={() => onRemove(p)}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
