/**
 * What a recurring meeting takes, and what the team made of it, drawn: heads, clocks
 * and a calendar multiplied into a tube of hours; the five ratings as steps; and the
 * week as paper strips, one per meeting. Decorative: every number stands beside it in words.
 */

import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { MiniDial } from "@/components/ink/mini-dial";
import { Tally } from "@/components/ink/tally";
import {
  AUDIT_QUESTIONS,
  LOW_RATING,
  RATING_MAX,
  hoursText,
  ratingOf,
  weeklyHours,
  type ResetPlan,
} from "@/lib/meeting-audit/model";
import { draftBox } from "@/lib/ink/draft";
import { QUESTION_ART, RHYTHM_ART } from "@/lib/ink/drawings/options/meeting-audit";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import type { MeetingAudit, MeetingVerdict } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** More heads or clocks than these are a "+n" after them. */
const HEADS = 12;
const CLOCKS = 4;

/** The clocks a meeting fills, a full one for each hour: 90 minutes is one and a half. */
export function clocksOf(minutes: number): { faces: number[]; more: number } {
  const all = Math.ceil(Math.max(0, minutes) / 60);
  const faces = Array.from({ length: Math.min(all, CLOCKS) }, (_, i) =>
    Math.min(1, (minutes - i * 60) / 60)
  );
  return { faces, more: all - faces.length };
}

function Sign({ equals }: { equals?: boolean }) {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0" focusable="false">
      <path
        className="ink-rule ink-tone-sub"
        d={equals ? "M1.6 4.2L10.4 4M1.6 8.4L10.4 8.2" : "M2.4 2.4L9.8 9.8M9.6 2.2L2.2 9.6"}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </svg>
  );
}

const More = ({ n }: { n: number }) =>
  n > 0 ? <span className="text-xs font-medium text-sub">+{n}</span> : null;

/** People × time × how often = hours a week, against the costliest meeting's. */
export function CostPicture({ audit: a, costliest }: { audit: MeetingAudit; costliest: number }) {
  const { faces, more } = clocksOf(a.minutes);
  return (
    <div
      className="flex flex-wrap items-center gap-x-2.5 gap-y-2 pt-0.5 print:hidden"
      aria-hidden="true"
      data-cost=""
    >
      <span className="inline-flex items-center gap-1">
        <Tally shape="head" count={a.attendees} limit={HEADS} more={false} />
        <More n={a.attendees - HEADS} />
      </span>
      <Sign />
      <span className="inline-flex items-center gap-0.5">
        {faces.map((share, i) => (
          <MiniDial key={i} left={share} color="var(--pigment-accent2)" />
        ))}
        <More n={more} />
      </span>
      <Sign />
      <InkArt drawing={RHYTHM_ART[a.cadence]} still rich className="h-9 w-9 shrink-0" />
      {/* The tubes stand under each other from card to card, to compare them. */}
      <span className="flex w-full shrink-0 items-center gap-2.5 @2xl:ml-auto @2xl:w-56 @4xl:w-80">
        <Sign equals />
        <Meter value={weeklyHours(a)} max={costliest} className="flex-1" />
      </span>
    </div>
  );
}

const STEPS = Array.from({ length: RATING_MAX }, (_, i) =>
  draftBox(1 + i * 8, 1.2, 6.6, 7.6, { seed: i + 2, r: 1.2 })
);

/** The five ratings, each under its question's picture; a low one in the warning's paint. */
export function RatingSteps({ audit }: { audit: Pick<MeetingAudit, "ratings"> }) {
  return (
    <span className="inline-flex shrink-0 gap-3 print:hidden" aria-hidden="true">
      {AUDIT_QUESTIONS.map((q) => {
        const rating = ratingOf(audit, q.id) ?? 0;
        return (
          <span
            key={q.id}
            className="flex flex-col items-center gap-1"
            data-rating={`${q.id}:${rating}`}
          >
            <InkArt
              drawing={QUESTION_ART[q.id]}
              still
              className={cn("h-7 w-7", rating === 0 && "opacity-50")}
            />
            <svg viewBox="0 0 42 10" className="h-2.5 w-[2.625rem]" focusable="false">
              {STEPS.map((d, i) => (
                <g key={d}>
                  {i < rating && (
                    <path
                      d={d}
                      // Its own fill, not a wash: high contrast takes washes away.
                      fill={rating <= LOW_RATING ? PIGMENT_VAR.warning : PIGMENT_VAR.success}
                    />
                  )}
                  <path
                    className={cn("ink-rule", i < rating ? "ink-tone-ink" : "ink-tone-sub")}
                    d={d}
                    strokeWidth={i < rating ? 1.3 : 0.9}
                  />
                </g>
              ))}
            </svg>
          </span>
        );
      })}
    </span>
  );
}

/* ---- The ritual reset plan ---- */

export const VERDICT_PAINT: Record<MeetingVerdict, InkTone> = {
  keep: "success",
  change: "warning",
  drop: "danger",
};

/** One meeting as a paper strip as long as its hours, in its verdict's paint. */
export function HoursStrip({
  audit,
  of,
  gone,
  className,
}: {
  audit: MeetingAudit;
  /** The hours a full row holds. */
  of: number;
  /** Dropped: its place stays, empty. */
  gone?: boolean;
  className?: string;
}) {
  const paint = audit.verdict ? VERDICT_PAINT[audit.verdict] : "paper";
  return (
    <span
      className={cn(
        // A strip is never thinner than its outline: in a full week the long ones give way.
        "block",
        gone ? "rounded-sm border-[1.5px] border-dashed border-sub" : "ink-note",
        className
      )}
      style={
        {
          width: `${of > 0 ? (weeklyHours(audit) / of) * 100 : 0}%`,
          "--note": PIGMENT_VAR[paint],
        } as CSSProperties
      }
      data-strip={audit.id}
      data-gone={gone ? "" : undefined}
    />
  );
}

/** The week's meetings laid end to end, as they are and with the dropped ones taken out. */
export function WeekStrips({ plan }: { plan: ResetPlan }) {
  const week = [...plan.keep, ...plan.change, ...plan.undecided, ...plan.drop].filter(
    (a) => weeklyHours(a) > 0
  );
  if (week.length === 0) return null;
  const rows = [
    { label: "Now", hours: plan.hoursNow, after: false },
    ...(plan.hoursFreed > 0
      ? [{ label: "After the drops", hours: plan.hoursAfter, after: true }]
      : []),
  ];
  return (
    <div className="space-y-2" aria-hidden="true">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1 flex justify-between gap-3 text-xs text-sub">
            <span>{r.label}</span>
            <span className="font-data">{hoursText(r.hours)} h</span>
          </div>
          <div className="flex h-7">
            {week.map((a) => (
              <HoursStrip
                key={a.id}
                audit={a}
                of={plan.hoursNow}
                gone={r.after && a.verdict === "drop"}
                className="h-full"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
