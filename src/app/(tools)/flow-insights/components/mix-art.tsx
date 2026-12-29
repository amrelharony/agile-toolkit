/**
 * The drawn side of the work mix: each kind's mark, a period's bar, a kind's
 * share against its target, and the four shares adding up. All decorative: the
 * sentence, the list or the live line beside each says the same numbers.
 */

import { useId } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import type { MixPeriod, TargetGap } from "@/lib/flow/distribution";
import { DEBT, DEFECT, FEATURE, RISK, UNSORTED } from "@/lib/ink/drawings/options/flow-insights";
import type { InkDrawing } from "@/lib/ink/types";
import { WORK_TYPES, type WorkType } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { SEGMENT_SWATCH, segmentsOf, type SegmentKey } from "../model";

const KIND_ART: Record<SegmentKey, InkDrawing> = {
  feature: FEATURE,
  defect: DEFECT,
  debt: DEBT,
  risk: RISK,
  unsorted: UNSORTED,
};

export function KindMark({ kind, className }: { kind: SegmentKey; className?: string }) {
  return (
    <InkArt drawing={KIND_ART[kind]} still rich className={cn("h-7 w-7 shrink-0", className)} />
  );
}

/** Pen strokes for a guess, in a strip of their own so the part's colour stays plain. */
export function GuessStrip({ className, width }: { className?: string; width?: string }) {
  const id = `guess${useId().replace(/[^\w-]/g, "")}`;
  return (
    <span
      className={cn(
        "block h-[7px] overflow-hidden rounded-b-[3px] border-x-[1.5px] border-b-[1.5px] border-text",
        className
      )}
      style={{ width }}
    >
      <svg className="block h-full w-full" focusable="false">
        <pattern id={id} width="5" height="7" patternUnits="userSpaceOnUse">
          <path
            className="ink-rule ink-tone-ink"
            d="M-6 8.4L1 -1.4M-1 8.4L6 -1.4M4 8.4L11 -1.4"
            strokeWidth={1.2}
          />
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </span>
  );
}

/** Under this share of the bar, a count has no room inside its part. */
const ROOM_FOR_COUNT = 7;

/** One period's finished work, a part per kind, with a striped strip under what is a guess. */
export function MixBar({ period }: { period: MixPeriod }) {
  const parts = segmentsOf(period);
  return (
    <div aria-hidden="true" data-mix-bar="">
      <div className="meter h-6 gap-0.5">
        {parts.map((s) => (
          <span
            key={s.key}
            className={cn(
              "flex h-full min-w-0 items-center justify-center rounded-[3px] font-data text-xs font-semibold leading-none text-card",
              SEGMENT_SWATCH[s.key]
            )}
            style={{ width: `${s.pct}%` }}
          >
            {s.pct >= ROOM_FOR_COUNT ? s.count : null}
          </span>
        ))}
      </div>
      {/* The same parts again, set in as far as the tube's edge and padding. */}
      <div className="flex h-[9px] gap-0.5 px-[3.5px] pt-0.5">
        {parts.map((s) => (
          <span key={s.key} className="flex min-w-0 justify-end" style={{ width: `${s.pct}%` }}>
            {s.guessed > 0 && <GuessStrip width={`${(s.guessed / s.count) * 100}%`} />}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Points off the target from which the page speaks of a gap. */
export const GAP_SHOWN = 5;

/** A kind's share of the sorted work in a tube, its target as a flag, and the gap under it. */
export function GapMeter({ gap }: { gap: TargetGap }) {
  const share = gap.delivered ?? 0;
  const wide = gap.gap !== null && Math.abs(gap.gap) >= GAP_SHOWN;
  const from = Math.min(share, gap.target);
  return (
    <div className="mt-1" aria-hidden="true" data-gap={wide ? gap.gap : undefined}>
      <Meter
        value={share}
        fill={SEGMENT_SWATCH[gap.type]}
        flag={gap.target}
        flagColor={wide ? "var(--warning)" : "var(--success)"}
      />
      <div className="relative mt-0.5 h-2">
        {wide && (
          <span
            className="absolute inset-y-0 rounded-b-[3px] border-x-[1.5px] border-b-2 border-text"
            style={{ left: `${from}%`, width: `${Math.abs(share - gap.target)}%` }}
          />
        )}
      </div>
    </div>
  );
}

/** The most the tube shows with the line at 100 still in its place. */
const TUBE = 120;

/** The four typed shares end to end: a blank or bad one counts for nothing. */
export function targetParts(draft: Record<WorkType, string>): {
  parts: { type: WorkType; width: number }[];
  /** Where 100 is, in per cent of the tube. */
  line: number;
} {
  const values = WORK_TYPES.map((type) => ({
    type,
    value: Math.max(0, Number(draft[type]) || 0),
  }));
  const sum = values.reduce((n, v) => n + v.value, 0);
  const scale = Math.max(TUBE, sum);
  return {
    parts: values.map((v) => ({ type: v.type, width: (v.value / scale) * 100 })),
    line: (100 / scale) * 100,
  };
}

/** How far the four numbers are from 100: dashed paper up to the line, and paint past it. */
export function TargetTube({ draft }: { draft: Record<WorkType, string> }) {
  const { parts, line } = targetParts(draft);
  return (
    <div className="relative h-9" aria-hidden="true" data-target-tube="">
      <span
        className="absolute left-0 top-3 h-5 rounded-l-[5px] border-[1.5px] border-r-0 border-dashed border-sub"
        style={{ width: `${line}%` }}
      />
      <span className="absolute inset-x-0 top-3 flex h-5 py-[3px]">
        {parts
          .filter((p) => p.width > 0)
          .map((p) => (
            <span
              key={p.type}
              className={cn(
                "h-full flex-none border-r-2 border-card first:rounded-l-[3px] last:border-r-0",
                SEGMENT_SWATCH[p.type]
              )}
              style={{ width: `${p.width}%` }}
            />
          ))}
      </span>
      <span
        className="absolute bottom-0 top-0 w-[3px] -translate-x-1/2 rounded-full bg-text"
        style={{ left: `${line}%` }}
      />
      <span
        className="absolute top-0 pl-1.5 font-data text-xs font-semibold leading-none text-text"
        style={{ left: `${line}%` }}
      >
        100
      </span>
    </div>
  );
}
