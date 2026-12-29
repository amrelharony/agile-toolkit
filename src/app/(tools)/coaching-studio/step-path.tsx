"use client";

/**
 * A model's steps as stops along a road, in their order: a stop stands tall and
 * painted once its step holds a line, a small outline until then (high contrast
 * has no paint, so the size says it too). Decorative: each step's card under it
 * says its name and how many lines it holds.
 */

import { Fragment, useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { useBoxWidth } from "@/hooks/use-box-width";
import type { CoachFormat } from "@/lib/coaching/models";
import { stepItems } from "@/lib/coaching/model";
import { draftCurve, type Point } from "@/lib/ink/draft";
import { stepArt } from "@/lib/ink/drawings/options/coaching-studio";
import type { InkDrawing } from "@/lib/ink/types";
import { outlined } from "@/lib/ink/unpainted";
import type { CoachModel, CoachingSession } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const ART = 44;
/** Where the road runs, and how far it swings to either side. */
const ROAD = ART + 5;
const SWING = 4;
/** Half the road's width: its round ends stay in line with the cards. */
const EDGE = 6;
/** Narrower than this from stop to stop, and the names take turns on two lines. */
const ONE_LINE = 74;
/** A letter of a name, at its widest on the average. */
const LETTER = 6.5;

const lines = new Map<InkDrawing, InkDrawing>();
/** A stop with no paint in it, made once. */
function inLine(drawing: InkDrawing): InkDrawing {
  const made = lines.get(drawing) ?? outlined(drawing);
  lines.set(drawing, made);
  return made;
}

/** Each stop's place on a road `wide` px across: the same way from one to the next. */
export function stopsAlong(count: number, wide: number): Point[] {
  const gap = wide / Math.max(1, count);
  return Array.from({ length: count }, (_, i) => [
    gap * (i + 0.5),
    ROAD + (i % 2 ? -SWING : SWING),
  ]);
}

/** Whether the names need two lines: on one, the longest would run into its neighbour. */
export function namesTakeTurns(names: readonly string[], wide: number): boolean {
  const longest = Math.max(0, ...names.map((n) => n.length)) * LETTER;
  return wide / Math.max(1, names.length) < Math.max(ONE_LINE, longest);
}

/** The same steps in small, in one line: the one the talk is on is painted and lifted. */
export function StepTrail({ format, current }: { format: CoachFormat; current: string }) {
  const model = format.id as CoachModel;
  return (
    <span className="ink-slot flex items-end" aria-hidden="true" data-step-trail={current}>
      {format.sections.map((s, i) => (
        <Fragment key={s.id}>
          {i > 0 && <span className="mb-2.5 w-2 border-t-2 border-sub sm:w-3" />}
          <InkArt
            drawing={s.id === current ? stepArt(model, s.id) : inLine(stepArt(model, s.id))}
            still
            className={cn("shrink-0", s.id === current ? "h-9 w-9" : "h-6 w-6")}
          />
        </Fragment>
      ))}
    </span>
  );
}

export function StepPath({ session, format }: { session: CoachingSession; format: CoachFormat }) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const wide = room || 560;
  const steps = format.sections;
  const { stops, road } = useMemo(() => {
    const at = stopsAlong(steps.length, wide);
    return { stops: at, road: draftCurve([[EDGE, ROAD - 2], ...at, [wide - EDGE, ROAD + 1]]) };
  }, [steps, wide]);
  const twoLines = namesTakeTurns(
    steps.map((s) => s.label),
    wide
  );
  return (
    <div
      ref={ref}
      className="relative mx-auto w-full max-w-2xl"
      style={{ height: ROAD + 30 + (twoLines ? 16 : 0) }}
      aria-hidden="true"
      data-step-path=""
    >
      <svg
        viewBox={`0 0 ${wide} ${ROAD + 14}`}
        // On paper the box is another width than the measured one: the road keeps under its stops.
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 w-full overflow-visible"
        style={{ height: ROAD + 14 }}
        focusable="false"
      >
        <path className="ink-rule ink-tone-ink" d={road} strokeWidth={12} />
        <path
          d={road}
          fill="none"
          strokeLinecap="round"
          strokeWidth={8.5}
          // High contrast draws in lines only, the road too.
          className="[stroke:color-mix(in_srgb,var(--tool-pigment,var(--pigment-accent))_45%,var(--card))] [.hc_&]:[stroke:var(--card)]"
        />
        <path className="ink-rule ink-tone-ink" d={road} strokeWidth={1.6} strokeDasharray="6 7" />
      </svg>
      {steps.map((s, i) => {
        const [x, y] = stops[i];
        const held = stepItems(session, s.id).length > 0;
        return (
          <span
            key={s.id}
            className="absolute flex flex-col items-center"
            style={{ left: `${(x / wide) * 100}%`, top: y - ART + 1, translate: "-50% 0" }}
            data-stop={held ? "held" : "empty"}
          >
            <span className="flex h-11 w-11 items-end justify-center">
              <InkArt
                drawing={held ? stepArt(session.model, s.id) : inLine(stepArt(session.model, s.id))}
                still
                rich
                prints
                className={held ? "h-11 w-11" : "h-8 w-8"}
              />
            </span>
            <span
              className={cn(
                "absolute whitespace-nowrap text-xs leading-4",
                held ? "font-medium text-text" : "text-sub"
              )}
              style={{ top: ART + ROAD - y + 10 + (twoLines && i % 2 ? 16 : 0) }}
            >
              {s.label}
            </span>
          </span>
        );
      })}
    </div>
  );
}
