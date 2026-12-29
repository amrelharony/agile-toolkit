import { useMemo } from "react";
import { draftArrow, draftBox, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import {
  formatPoints,
  type ThreePointInput,
  type ThreePointResult,
} from "@/lib/estimation/three-point";
import { cn } from "@/lib/utils";
import { AnswerCard } from "./guide-art";

/** A phone shows the picture at this size, so its text stays 12 px. */
const W = 248;
const H = 134;
/** Where 0 points and the worst case stand; the flags hang outside them. */
export const FROM = 38;
export const TO = W - 38;
const GROUND = 96;
const PEAK = 58;

/** Where `n` points stand on a ruler from nothing to the worst case. */
export const placeOf = (n: number, worst: number) =>
  worst > 0 ? FROM + (n / worst) * (TO - FROM) : FROM;

/**
 * How high the hill of a three-point estimate stands at `n`, 0 to 1. It is the
 * PERT curve behind the sum: its top is at the likely case, and it balances at
 * the expected size.
 */
export function hillAt({ optimistic: a, likely: m, pessimistic: b }: ThreePointInput, n: number) {
  if (n < a || n > b) return 0;
  if (a === b) return 1;
  const p = (4 * (m - a)) / (b - a);
  const rise = m === a ? 1 : ((n - a) / (m - a)) ** p;
  const fall = m === b ? 1 : ((b - n) / (b - m)) ** (4 - p);
  return rise * fall;
}

/** The hill's outline between two sizes, from left to right. */
function outline(v: ThreePointInput, from: number, to: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const n = from + ((to - from) * i) / steps;
    return `${r1(placeOf(n, v.pessimistic))} ${r1(GROUND - hillAt(v, n) * PEAK)}`;
  }).join("L");
}

/** The ruler's marks: 1, 2 or 5 points apart, or ten times that, at most a dozen. */
export function rulerMarks(worst: number): number[] {
  if (worst <= 0) return [0];
  const rough = worst / 12;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * ten).find((s) => s >= rough - 1e-9)!;
  return Array.from({ length: Math.floor(worst / step + 1e-9) + 1 }, (_, i) => i * step);
}

const PLANK = draftBox(12, GROUND, W - 24, 8, { seed: 6, r: 2, bow: 0.4 });
const PLANK_INK = nib(PLANK, 1.8, 6);
const wedge = (x: number) =>
  `M${r1(x)} ${GROUND + 9}L${r1(x + 9)} ${GROUND + 21.6}L${r1(x - 9.4)} ${GROUND + 22}Z`;
const ARROW = (() => {
  const { shaft, head } = draftArrow(2, 9, 23, 9, { seed: 5, bow: 0.6, head: 8 });
  return nib(shaft, 2.2, 5) + nib(head, 2.2, 6);
})();

/** What the picture shows before there are three numbers to draw. */
const PATTERN: ThreePointInput = { optimistic: 2, likely: 5, pessimistic: 10 };
const PATTERN_HILL = `M${outline(PATTERN, 2, 10, 40)}`;

/** A flag with its number, on a pole from `foot` up; dashed while there is none. The cloth flies to one side. */
function Flag({
  x,
  foot,
  tall,
  side,
  label,
  paint,
}: {
  x: number;
  foot: number;
  tall: number;
  side: 1 | -1;
  label?: string;
  paint: InkTone;
}) {
  const wide = 7 + (label?.length ?? 1.6) * 7.2;
  const top = foot - tall;
  const s = (k: number) => r1(x + side * wide * k);
  const cloth = `M${r1(x)} ${top}Q${s(0.3)} ${r1(top - 1.6)} ${s(0.55)} ${r1(top + 0.4)}T${s(1)} ${top}L${s(0.97)} ${top + 16.6}Q${s(0.72)} ${r1(top + 17.6)} ${s(0.5)} ${top + 16.4}T${r1(x)} ${top + 16.8}Z`;
  if (label === undefined) {
    return (
      <path
        className="ink-rule ink-tone-sub"
        d={`M${r1(x)} ${foot}V${top}${cloth}`}
        strokeWidth={1.6}
        strokeDasharray="3.5 3.5"
      />
    );
  }
  return (
    <g>
      <path className="ink-rule ink-tone-ink" d={`M${r1(x)} ${foot}V${top}`} strokeWidth={2} />
      <path className="ink-paint ink-fill-paper" d={cloth} />
      <path className={`ink-tint ink-fill-${paint}`} d={cloth} style={{ opacity: 0.4 }} />
      <path className="ink-rule ink-tone-ink" d={cloth} strokeWidth={1.6} />
      <text x={s(0.5)} y={top + 12.6} textAnchor="middle" className="ink-word font-data">
        {label}
      </text>
    </g>
  );
}

/**
 * The three cases as a hill on a ruler that starts at nothing: a narrow hill is a
 * safe bet, a wide one a risk. Flags stand at the best, the likely and the worst
 * case, the painted slice is the likely range, and the wedge under the ruler, where
 * the hill balances, is the expected size, with the card it comes to. Decorative:
 * the sentence beside it says all of it.
 */
export function ThreePointPicture({
  values,
  result,
  card,
  className,
}: {
  /** Null until the three cases make a sum. */
  values: ThreePointInput | null;
  result: ThreePointResult | null;
  /** The card it comes to; null when none fits, or before there is one. */
  card: string | null;
  className?: string;
}) {
  const { optimistic, likely, pessimistic } = values ?? {};
  const drawn = useMemo(() => {
    if (optimistic === undefined || likely === undefined || pessimistic === undefined) return null;
    const v = { optimistic, likely, pessimistic };
    const at = (n: number) => placeOf(n, pessimistic);
    const spread = (pessimistic - optimistic) / 6;
    const expected = (optimistic + 4 * likely + pessimistic) / 6;
    const [low, high] = [expected - spread, expected + spread];
    const edge = (n: number) => `M${r1(at(n))} ${GROUND}V${r1(GROUND - hillAt(v, n) * PEAK)}`;
    return {
      hill: `M${r1(at(optimistic))} ${GROUND}L${outline(v, optimistic, pessimistic, 56)}L${r1(at(pessimistic))} ${GROUND}`,
      slice: `M${r1(at(low))} ${GROUND}L${outline(v, low, high, 24)}L${r1(at(high))} ${GROUND}Z`,
      edges: spread > 0 ? edge(low) + edge(high) : "",
      marks: rulerMarks(pessimistic)
        .map((n) => `M${r1(at(n))} ${GROUND + 0.8}v4.4`)
        .join(""),
      at,
    };
  }, [optimistic, likely, pessimistic]);
  const wedgeAt = drawn && result ? drawn.at(result.expected) : placeOf(5.33, 10);

  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)} aria-hidden="true">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-[248px] min-w-0 overflow-visible @[26rem]:w-[310px]"
        focusable="false"
        data-hill={drawn ? "drawn" : "pattern"}
      >
        {drawn ? (
          <>
            <path className="ink-tint ink-fill-accent" d={drawn.hill} />
            <path className="ink-paint ink-fill-accent" d={drawn.slice} />
            <path className="ink-rule ink-tone-ink" d={drawn.edges} strokeWidth={1.3} />
            <path className="ink-rule ink-tone-accent" d={drawn.hill} strokeWidth={2.4} />
          </>
        ) : (
          <>
            <path
              className="ink-rule ink-tone-sub"
              d={PATTERN_HILL}
              strokeWidth={1.8}
              strokeDasharray="4.5 4.5"
            />
            <Flag x={placeOf(2, 10)} foot={GROUND} tall={36} side={-1} paint="success" />
            <Flag x={placeOf(10, 10)} foot={GROUND} tall={36} side={1} paint="danger" />
            <Flag x={placeOf(5, 10)} foot={GROUND - PEAK} tall={30} side={1} paint="accent" />
          </>
        )}
        <path className="ink-paint ink-fill-paper" d={PLANK} />
        <path className="ink-paint ink-fill-wood" d={PLANK} />
        <path className="ink-fill-ink" d={PLANK_INK} />
        <path className="ink-paint ink-fill-paper" d={wedge(wedgeAt)} />
        {drawn && <path className="ink-paint ink-fill-accent3" d={wedge(wedgeAt)} />}
        <path className="ink-rule ink-tone-ink" d={wedge(wedgeAt)} strokeWidth={1.8} />
        {drawn && result && values && (
          <>
            <path className="ink-rule ink-tone-ink" d={drawn.marks} strokeWidth={1.2} />
            <Flag
              x={drawn.at(values.optimistic)}
              foot={GROUND}
              tall={36}
              side={-1}
              label={formatPoints(values.optimistic)}
              paint="success"
            />
            <Flag
              x={drawn.at(values.pessimistic)}
              foot={GROUND}
              tall={36}
              side={1}
              label={formatPoints(values.pessimistic)}
              paint="danger"
            />
            <Flag
              x={drawn.at(values.likely)}
              foot={GROUND - PEAK}
              tall={30}
              side={1}
              label={formatPoints(values.likely)}
              paint="accent"
            />
            <text
              x={r1(wedgeAt)}
              y={H - 2.6}
              textAnchor="middle"
              className="ink-word font-data"
              data-expected=""
            >
              {formatPoints(result.expected)}
            </text>
          </>
        )}
      </svg>
      <svg viewBox="0 0 26 18" className="h-[18px] w-[26px] shrink-0" focusable="false">
        <path className={drawn && card !== null ? "ink-fill-ink" : "ink-fill-sub"} d={ARROW} />
      </svg>
      <AnswerCard value={card} />
    </div>
  );
}
