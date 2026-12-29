import { memo } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { bucketSpan, numberPlace } from "@/components/collab/vote-room/number-line";
import { draftArrow, draftLine } from "@/lib/ink/draft";
import { gridMeans } from "@/lib/quick-vote/grid";
import {
  gridLayoutOf,
  resultKind,
  type SavedResult,
  type StoredChoiceResult,
  type StoredNumberResult,
  type StoredPairResult,
  type StoredRankResult,
  type StoredScaleResult,
} from "@/lib/quick-vote/results";
import { numberBucketRange, numberSheetOf } from "@/lib/realtime/vote-room/number";
import { cn } from "@/lib/utils";

/** A bar of the strip: where it starts, how wide and how high it is, all 0 to 1. */
interface StripBar {
  at: number;
  width: number;
  height: number;
  /** Somebody blocked: the bar a mean or a leader would hide. */
  block?: boolean;
}

/** What a saved round comes to in one small picture. Places and heights are 0 to 1. */
export type Strip =
  /** Its totals in the order of the answers, with a flag where the real answer lies. */
  | { kind: "bars"; bars: StripBar[]; flag: number | null }
  /** A 2×2 or XY plot: each item where the room put it on average. */
  | { kind: "plane"; spots: { across: number; up: number }[] }
  /** A pin on a picture: the taps on its first question, row by row from the top. */
  | { kind: "cells"; side: number; shares: number[] };

/** Gradients of agreement's steps; the last is "I block this". */
const CONSENT_STEPS = 8;

/** `block`: the place of the answer that stops a proposal, or -1 for a format without one. */
function evenBars(counts: readonly number[], block = -1): Strip {
  const top = Math.max(1, ...counts);
  const width = 1 / counts.length;
  return {
    kind: "bars",
    bars: counts.map((n, i) => ({
      at: i * width,
      width,
      height: n / top,
      ...(i === block ? { block: true } : {}),
    })),
    flag: null,
  };
}

/** The strip of a saved round, or null when its totals are kept back. */
export function stripOf(saved: SavedResult): Strip | null {
  switch (resultKind(saved.result)) {
    case "scale": {
      const r = saved.result as StoredScaleResult;
      const counts = r.questions[0]?.distribution;
      if (!counts) return null;
      const fist = saved.presetId === "fist-of-five";
      return evenBars(counts, fist ? r.scale.points.findIndex((p) => p.value === 0) : -1);
    }
    case "choice": {
      const totals = (saved.result as StoredChoiceResult).options.map((o) => o.total);
      const consent = saved.presetId === "consent" && totals.length === CONSENT_STEPS;
      return evenBars(totals, consent ? CONSENT_STEPS - 1 : -1);
    }
    case "rank":
      // Best first, as the totals list them.
      return evenBars(
        (saved.result as StoredRankResult).options.map((o) => o.points).sort((a, b) => b - a)
      );
    case "number": {
      const r = saved.result as StoredNumberResult;
      if (!r.spread) return null;
      const sheet = numberSheetOf(r);
      const top = Math.max(1, ...r.spread.histogram);
      const bars = r.spread.histogram.flatMap((n, k) => {
        const range = numberBucketRange(k, sheet);
        if (!range) return [];
        const [from, to] = bucketSpan(range, sheet);
        return [{ at: from, width: to - from, height: n / top }];
      });
      const flag = saved.realAnswer === undefined ? null : numberPlace(saved.realAnswer, sheet);
      return { kind: "bars", bars, flag };
    }
    case "pair": {
      const r = saved.result as StoredPairResult;
      const side = r.answers.length;
      if (gridLayoutOf(r) === "picture") {
        const joint = r.items.find((x) => x.joint !== null && x.responses > 0)?.joint;
        if (!joint) return null;
        const top = Math.max(1, ...joint);
        const shares = Array.from({ length: side * side }, (_, i) => {
          const up = side - 1 - Math.floor(i / side);
          return (joint[(i % side) * side + up] ?? 0) / top;
        });
        return { kind: "cells", side, shares };
      }
      const spots = r.items.flatMap((x) => {
        const mean = x.joint ? gridMeans(x.joint, side) : null;
        return mean ? [{ across: mean.across / (side - 1), up: mean.up / (side - 1) }] : [];
      });
      return spots.length > 0 ? { kind: "plane", spots } : null;
    }
  }
}

/** Whether a saved round has a block in it: the summary says how many. */
export function isBlocked(saved: SavedResult): boolean {
  const strip = stripOf(saved);
  return strip?.kind === "bars" && strip.bars.some((b) => b.block && b.height > 0);
}

const pct = (share: number) => `${share * 100}%`;

const BASE = draftLine(0, 5, 100, 5, { seed: 3, bow: 1 });
const ACROSS = draftArrow(4, 40, 42, 40, { seed: 4, head: 5 });
const UP = draftArrow(4, 40, 4, 3, { seed: 6, head: 5 });
const MIDDLES = `${draftLine(23, 6, 23, 39, { seed: 8 })}${draftLine(5, 21.5, 40, 21.5, { seed: 9 })}`;

/**
 * A saved round's totals as one small picture beside its sentence, so a list of
 * rounds can be read without opening them. The sentence says what it shows.
 */
export const ResultStrip = memo(function ResultStrip({ saved }: { saved: SavedResult }) {
  const strip = stripOf(saved);
  if (!strip) return null;
  return (
    <div
      className="pointer-events-none flex h-11 w-[5.5rem] shrink-0 [print-color-adjust:exact] sm:justify-center"
      aria-hidden="true"
      data-result-strip={strip.kind}
    >
      {strip.kind === "bars" && (
        <div className="relative w-full">
          <div
            className={cn(
              "absolute inset-x-0.5 bottom-[5px]",
              strip.flag === null ? "top-0.5" : "top-3"
            )}
          >
            {strip.bars.map((b, i) => (
              <span
                key={i}
                className={cn(
                  "absolute bottom-0 rounded-t-[2px]",
                  b.block ? "bg-danger" : "bg-accent"
                )}
                style={{
                  left: `calc(${pct(b.at)} + 1px)`,
                  width: `calc(${pct(b.width)} - 2px)`,
                  height: pct(b.height),
                }}
              />
            ))}
          </div>
          <svg
            viewBox="0 0 100 10"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-0 h-2.5 w-full overflow-visible"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-ink"
              d={BASE}
              strokeWidth={1.75}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {strip.flag !== null && (
            <span className="absolute inset-x-0.5 bottom-[5px] top-0">
              <span
                className="absolute inset-y-0 w-1 border-x border-card bg-text"
                style={{ left: `calc(${pct(strip.flag)} - 2px)` }}
              >
                <PoleFlag color="var(--warning)" className="absolute -left-[1.5px] -top-px" />
              </span>
            </span>
          )}
        </div>
      )}
      {strip.kind === "plane" && (
        <svg viewBox="0 0 44 44" className="h-11 w-11" focusable="false">
          <path className="ink-rule ink-tone-sub" d={MIDDLES} strokeWidth={1} />
          <path
            className="ink-rule ink-tone-ink"
            d={`${ACROSS.shaft}${ACROSS.head}${UP.shaft}${UP.head}`}
            strokeWidth={1.75}
          />
          {strip.spots.map((s, i) => (
            <circle
              key={i}
              className="fill-accent stroke-card"
              cx={8 + s.across * 30}
              cy={36.5 - s.up * 30}
              r={3.4}
              strokeWidth={1.2}
            />
          ))}
        </svg>
      )}
      {strip.kind === "cells" && (
        <span
          className="grid h-11 w-11 gap-px rounded-[3px] border-[1.5px] border-text p-px"
          style={{ gridTemplateColumns: `repeat(${strip.side}, minmax(0, 1fr))` }}
        >
          {strip.shares.map((share, i) => (
            <span key={i} className="relative bg-surface-deep">
              {share > 0 && (
                <span className="absolute inset-0 bg-accent" style={{ opacity: share }} />
              )}
            </span>
          ))}
        </span>
      )}
    </div>
  );
});
