/**
 * The runbook scorer's pictures of its own numbers: what each answer looks
 * like, step by step, and where a hygiene score lies among its four bands.
 * All of it decorative: the same numbers and words stand beside each.
 */

import { Gauge, type GaugeBand } from "@/components/ink/gauge";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import {
  BELL_IN_WEB,
  BELL_RINGS,
  COMPLETE_ART,
  FRESH_ART,
  NOT_SCORED,
} from "@/lib/ink/drawings/options/runbook-scorer";
import type { InkDrawing } from "@/lib/ink/types";
import type { ScoreValue } from "@/lib/stores/workspace-types";

/** Where hygieneTone changes its colour. The lowest score there is, 1 / 1 / not tested, is 1. */
const HYGIENE_BANDS: readonly GaugeBand[] = [
  { to: 2, color: "var(--danger)" },
  { to: 3, color: "var(--warning)" },
  { to: 4, color: "var(--accent)" },
  { to: 5, color: "var(--success)" },
];

export function HygieneGauge({ value, className }: { value: number | null; className?: string }) {
  return <Gauge value={value} min={1} max={5} bands={HYGIENE_BANDS} className={className} />;
}

export const freshArt = (level: ScoreValue | undefined): InkDrawing =>
  level === undefined ? NOT_SCORED : FRESH_ART[level];
export const completeArt = (level: ScoreValue | undefined): InkDrawing =>
  level === undefined ? NOT_SCORED : COMPLETE_ART[level];
export const testedArt = (tested: boolean | undefined): InkDrawing =>
  tested === undefined ? NOT_SCORED : tested ? BELL_RINGS : BELL_IN_WEB;

const LEVELS = [1, 2, 3, 4, 5] as const;
const KEY: { name: string; of: { word: string | number; art: InkDrawing }[] }[] = [
  { name: "Freshness", of: LEVELS.map((n) => ({ word: n, art: FRESH_ART[n] })) },
  { name: "Completeness", of: LEVELS.map((n) => ({ word: n, art: COMPLETE_ART[n] })) },
  {
    name: "Tested recently",
    of: [
      { word: "Yes", art: BELL_RINGS },
      { word: "No", art: BELL_IN_WEB },
    ],
  },
];

/** The three questions with a picture of every answer: once, over the runbooks that are scored on them. */
export function ScoreKey() {
  return (
    <div className="ink-slot mb-4 flex flex-wrap gap-x-10 gap-y-3" aria-hidden="true">
      {KEY.map(({ name, of }) => (
        <div key={name} className="min-w-0">
          <p className="mb-1 text-xs text-sub">{name}</p>
          <div className="flex">
            {of.map(({ word, art }) => (
              <span
                key={word}
                className="flex w-14 min-w-0 flex-col items-center gap-0.5 border-b border-border pb-1 text-xs text-sub"
              >
                <InkArt drawing={art} still rich className="h-10 w-10 sm:h-11 sm:w-11" />
                <span className="font-data">{word}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A score from 1 to 5 beside its digit in the table; a dashed track until there is one. */
export function ScoreTrack({ value, fill }: { value: number | undefined; fill: string }) {
  return value === undefined ? (
    <span
      className="inline-block h-2.5 w-14 print:w-7 rounded-full border border-dashed border-border"
      aria-hidden="true"
      data-track="empty"
    />
  ) : (
    <Meter value={value} max={5} fill={fill} places={5} small className="w-14 print:w-7" />
  );
}
