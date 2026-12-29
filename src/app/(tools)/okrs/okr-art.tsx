"use client";

/**
 * How an objective and its key results are drawn: progress against the quarter, a key
 * result between its baseline and its target, and confidence as a traffic light. The
 * numbers and the words beside them say the same.
 */

import { useMemo } from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";
import { Meter } from "@/components/ink/meter";
import { Ruler } from "@/components/ink/ruler";
import { TrafficLight, type Lamp } from "@/components/ink/traffic-light";
import { Progress } from "@/components/ui/progress";
import { useBoxWidth } from "@/hooks/use-box-width";
import { quarterPace, type ConfidenceBand } from "@/lib/okrs/progress";
import type { KeyResult } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { measureLine } from "./measure-line";

export const BAND_LAMP: Record<ConfidenceBand, Lamp> = {
  "off-track": "red",
  "at-risk": "amber",
  "on-track": "green",
};

/** A knot's paint on the check-ins' thread, by the band its confidence read in. */
export const BAND_PAINT: Record<ConfidenceBand, string> = {
  "off-track": "var(--pigment-danger)",
  "at-risk": "var(--pigment-warning)",
  "on-track": "var(--pigment-success)",
};

/** An objective's progress, with a flag at how much of its quarter is gone. */
export function QuarterMeter({
  label,
  pct,
  quarter,
  today,
}: {
  label: string;
  pct: number;
  quarter: string;
  today: string;
}) {
  const pace = quarterPace(quarter, today);
  const gone = pace?.phase === "during" ? pace.elapsedShare * 100 : undefined;
  return (
    <ProgressPrimitive.Root
      value={pct}
      aria-label={label}
      className="min-w-[120px] flex-1"
      data-quarter-gone={gone === undefined ? undefined : Math.round(gone)}
    >
      <Meter value={pct} flag={gone} flagColor="var(--accent2)" places={4} />
      {gone !== undefined && (
        <span className="relative block h-4 text-xs text-sub" aria-hidden="true">
          <span
            className="absolute left-0 top-0"
            style={{ left: `${gone}%`, transform: `translateX(-${gone}%)` }}
          >
            today
          </span>
        </span>
      )}
    </ProgressPrimitive.Root>
  );
}

/** A key result on its own scale: where it started, where it is, and the flag it goes to. */
export function MeasureRuler({ kr, pct, label }: { kr: KeyResult; pct: number; label: string }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const line = useMemo(() => measureLine(kr, width), [kr, width]);
  if (!line) return <Progress value={pct} aria-label={label} />;
  // Green once it is there, red where it went back past its start.
  const color = line.now >= 1 ? "var(--success)" : line.now < 0 ? "var(--danger)" : undefined;
  return (
    <ProgressPrimitive.Root ref={box} value={pct} aria-label={label}>
      <Ruler
        min={line.min}
        max={line.max}
        ticks={line.min === 0 && line.max === 1 ? 4 : 0}
        marks={[
          { kind: "range", from: 0, to: line.now, color },
          { kind: "before", at: 0 },
          { kind: "flag", at: 1, color: "var(--success)" },
          { kind: "now", at: line.now, color },
        ]}
      />
      <span className="relative mx-2 mt-1 block h-4" aria-hidden="true">
        {line.labels.map((l) => (
          <span
            key={l.kind}
            className={cn(
              "absolute top-0 whitespace-nowrap font-data text-xs",
              l.kind === "now" ? "font-semibold text-text" : "text-sub"
            )}
            style={{ left: `${l.at * 100}%`, transform: `translateX(-${l.at * 100}%)` }}
          >
            {l.text}
          </span>
        ))}
      </span>
    </ProgressPrimitive.Root>
  );
}

const BANDS: { lamp: Lamp; range: string; name: string; span: string }[] = [
  { lamp: "red", range: "0–3", name: "Off track", span: "@xl:col-span-4" },
  { lamp: "amber", range: "4–6", name: "At risk", span: "@xl:col-span-3" },
  { lamp: "green", range: "7–10", name: "On track", span: "@xl:col-span-4" },
];

/**
 * The confidence scale's bands: a bracket under each one's buttons, with its lamp. Where
 * the buttons wrap, the bands stand in a row under them with their numbers.
 */
export function ConfidenceBands() {
  return (
    <span
      className="mb-1.5 grid max-w-xl grid-cols-[auto_auto_auto] gap-x-2 @xl:grid-cols-11 @xl:gap-x-0"
      aria-hidden="true"
    >
      {BANDS.map((b) => (
        <span key={b.lamp} className={cn("block min-w-0 px-0.5", b.span)}>
          <span className="hidden h-1.5 rounded-b-md border-x-[1.5px] border-b-[1.5px] border-text @xl:block" />
          <span className="mt-1 flex items-center gap-1.5 @xl:justify-center">
            <TrafficLight lit={b.lamp} className="h-8" />
            <span className="min-w-0 leading-tight">
              <span className="block font-data text-text @xl:hidden">{b.range}</span>
              {b.name}
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}
