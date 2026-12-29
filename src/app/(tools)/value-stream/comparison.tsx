"use client";

/**
 * The two maps' lines of time over each other, on one scale: how much shorter the
 * future one is, and in which stage the time goes. The table under it says every
 * number in words, so the picture is hidden from assistive tech.
 */

import { useMemo, type CSSProperties } from "react";
import type { ValueStreamStage } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { STATE_LABEL, type StateComparison } from "@/lib/value-stream/summary";
import { comparisonRows } from "./chart-text";
import { TimeLineArt, timeLine, type TimeLine } from "./stream-art";

const LINE = { up: 3, down: 29, ground: 38 };

const pct = (share: number) => `${Math.round(share * 1e4) / 100}%`;

/** Whether a stage's stretch is wide enough for its name, on the narrowest page that shows names. */
const roomFor = (name: string, share: number) => (name.length + 3) * 6.8 <= share * 720;

/** From the end of the longer line back to the end of the shorter one, or on to it. */
function Difference({
  from,
  to,
  text,
  better,
}: {
  from: number;
  to: number;
  text: string;
  better: boolean | null;
}) {
  const box: CSSProperties = { left: pct(Math.min(from, to)), width: pct(Math.abs(to - from)) };
  const tone = better ? "text-success" : "text-warning";
  return (
    <div className={cn("absolute top-0 flex h-[38px] items-center px-1.5", tone)} style={box}>
      <svg
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        className="absolute inset-x-1.5 top-[24px] h-2.5 w-[calc(100%-0.75rem)] overflow-visible"
        focusable="false"
      >
        <path
          d="M0 5C30 4.4 68 5.6 100 5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeDasharray="5 5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        className={cn(
          "absolute top-[25px] h-2.5 w-2.5 rotate-45 border-current",
          to < from ? "left-1.5 border-b-2 border-l-2" : "right-1.5 border-r-2 border-t-2"
        )}
      />
      {/* The longer line ends at the card's edge: a wide word grows away from it. */}
      <span className="absolute right-0 top-0 min-w-full whitespace-nowrap text-center text-xs font-semibold">
        {text}
      </span>
    </div>
  );
}

function Row({
  label,
  total,
  time,
  children,
}: {
  label: string;
  total: string;
  time: TimeLine;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-sub">
        {label}: <span className="font-data text-text">{total}</span>
      </p>
      <div className="relative">
        <TimeLineArt time={time} height={LINE.ground} className="h-[38px] w-full" />
        {children}
        <div className="relative mt-1 h-4 text-xs text-sub">
          {time.stages.map(
            (s, i) =>
              s.share >= 0.04 && (
                <span
                  key={s.id}
                  className="absolute inset-y-0 overflow-hidden text-ellipsis whitespace-nowrap border-l border-rule pl-1"
                  style={{ left: pct(s.from), width: pct(s.share) }}
                >
                  {i + 1}
                  {roomFor(s.name, s.share) && <span className="hidden md:inline"> {s.name}</span>}
                </span>
              )
          )}
        </div>
      </div>
    </div>
  );
}

export function Comparison({
  current,
  future,
  comparison,
}: {
  current: readonly ValueStreamStage[];
  future: readonly ValueStreamStage[];
  comparison: StateComparison;
}) {
  const span = Math.max(comparison.current.totalLead, comparison.future.totalLead);
  const now = useMemo(() => timeLine(current, span, LINE), [current, span]);
  const then = useMemo(() => timeLine(future, span, LINE), [future, span]);
  if (span <= 0) return null;
  const lead = comparisonRows(comparison)[0];
  const change = lead.better !== null && (
    <Difference from={now.end} to={then.end} text={lead.change} better={lead.better} />
  );
  return (
    <div className="mb-5 space-y-4" aria-hidden="true" data-comparison="">
      <Row label={STATE_LABEL.current} total={lead.current} time={now}>
        {then.end > now.end && change}
      </Row>
      <Row label={STATE_LABEL.future} total={lead.future} time={then}>
        {then.end < now.end && change}
      </Row>
    </div>
  );
}
