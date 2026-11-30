/**
 * Reading a score on an instrument's scale: its range, reverse scoring, and
 * the band a score falls in. Pure, type imports only, so scoring (and the
 * next-step modules and the AI summary that read scores) loads neither the
 * vote room's protocol nor the sectioned kit; `instrument.ts` re-exports
 * all of it beside the checks that need them.
 */

import type {
  AssessmentBand,
  AssessmentDimension,
  AssessmentInstrument,
  AssessmentItem,
} from "./types";

/** A scale's lowest and highest point values. */
export function scaleRange(scale: { points: readonly { value: number }[] }): {
  min: number;
  max: number;
} {
  const values = scale.points.map((p) => p.value);
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** An answer (or a mean of answers) as a score: a reversed item counts min + max − the value. */
export function adjustedValue(
  inst: Pick<AssessmentInstrument, "scale">,
  item: Pick<AssessmentItem, "reversed">,
  value: number
): number {
  if (!item.reversed) return value;
  const { min, max } = scaleRange(inst.scale);
  return min + max - value;
}

/** The three bands every dimension without its own gets, in our own words. */
export function defaultBands(scale: { points: readonly { value: number }[] }): AssessmentBand[] {
  const { min, max } = scaleRange(scale);
  const third = (max - min) / 3;
  const a = min + third;
  const b = min + 2 * third;
  return [
    {
      min,
      max: a,
      label: "Needs attention",
      meaning: "Most answers lean to the low end. Worth talking about soon.",
    },
    {
      min: a,
      max: b,
      label: "Mixed",
      meaning: "Answers sit in the middle or pull both ways. Ask what lies behind them.",
    },
    {
      min: b,
      max,
      label: "Strong",
      meaning: "Most answers lean to the high end. Keep doing what works.",
    },
  ];
}

/**
 * The band `score` falls in: [min, max) for each band, the last one closed
 * at its max. Null for no score, or one outside every band.
 */
export function bandOf(
  bands: readonly AssessmentBand[],
  score: number | null | undefined
): AssessmentBand | null {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  const last = bands.length - 1;
  for (let i = 0; i <= last; i++) {
    const b = bands[i];
    if (score >= b.min && (score < b.max || (i === last && score <= b.max))) return b;
  }
  return null;
}

/** A dimension's bands: its own, else the instrument's, else the default three. */
export function bandsFor(
  inst: Pick<AssessmentInstrument, "bands" | "scale">,
  dimension?: Pick<AssessmentDimension, "bands"> | null
): readonly AssessmentBand[] {
  return dimension?.bands ?? inst.bands ?? defaultBands(inst.scale);
}
