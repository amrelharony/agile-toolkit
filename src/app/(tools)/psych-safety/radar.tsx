"use client";

import { RingedCount } from "@/components/collab/vote-room/marks";
import { InkArt } from "@/components/ink/ink-art";
import { draftArrow, draftWeb, nib } from "@/lib/ink/draft";
import { STATEMENT_ART } from "@/lib/ink/drawings/options/psych-safety";
import {
  PSYCH_SAFETY_QUESTIONS,
  questionLabel,
  type QuestionResult,
} from "@/lib/psych-safety/instrument";
import { cn } from "@/lib/utils";

interface Point {
  x: number;
  y: number;
}

/** The figure's box, with room round the web for a picture and a label at each corner. */
const W = 340;
const H = 357;
const CX = W / 2;
const CY = 186;
const RADIUS = 118;
const N = PSYCH_SAFETY_QUESTIONS.length;

const angleOf = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / N;
const from = (i: number, r: number): Point => ({
  x: CX + Math.cos(angleOf(i)) * r,
  y: CY + Math.sin(angleOf(i)) * r,
});

/** Where a 1–5 score sits on axis `i` (1 at the centre, 5 at the rim). */
export function radarPoint(i: number, score: number): Point {
  return from(i, RADIUS * Math.max(0, Math.min(1, (score - 1) / 4)));
}

const WEB = draftWeb(CX, CY, RADIUS, N, [0.25, 0.5, 0.75, 1]);

/**
 * Each corner's picture and label, clear of the rim whichever way it points. The top
 * one stands on its foot over the rim, which is nearer to it the narrower the figure.
 */
const LABELS = PSYCH_SAFETY_QUESTIONS.map((_, i) => {
  if (i === 0) return from(0, RADIUS + 8);
  const a = angleOf(i);
  return from(i, RADIUS + 9 + Math.abs(Math.cos(a)) * 20 + Math.abs(Math.sin(a)) * 26);
});
const place = ({ x, y }: Point) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` });

const polygon = (scores: number[]) =>
  scores
    .map((s, i) => radarPoint(i, s))
    .map((p) => `${p.x},${p.y}`)
    .join(" ");

/** A fall as an arrow down its spoke, its tip on the rim of the round's dot; null when too short to draw. */
function fallArrow(i: number, before: number, now: number): string | null {
  const [a, b] = [radarPoint(i, before), radarPoint(i, now)];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 14) return null;
  const k = (length - 7) / length;
  const { shaft, head } = draftArrow(a.x, a.y, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, {
    seed: i + 2,
    head: 8,
    bow: 0.6,
  });
  return `${nib(shaft, 3, i + 2)} ${nib(head, 2.8, i + 3)}`;
}

/**
 * The seven statements' scores as a radar, theme colours only: the round
 * shown (solid) over the round it is compared with (dashed), what each
 * statement is about at its corner, the lowest one ringed, and an arrow down
 * the spoke of each that fell enough to talk about. Drawn only when every
 * statement shows; ChartFigure gives it a summary and a table.
 */
export function PsychSafetyRadar({
  cur,
  prev,
  lowest = null,
  dropped = [],
}: {
  cur: readonly QuestionResult[];
  prev?: readonly QuestionResult[] | null;
  /** The statement with the lowest score. */
  lowest?: string | null;
  /** The statements that fell by more than the page flags. */
  dropped?: readonly string[];
}) {
  const curScores = cur.map((q) => q.adjusted ?? 1);
  const prevScores =
    prev && prev.every((q) => q.adjusted !== null) ? prev.map((q) => q.adjusted as number) : null;
  return (
    <div className="relative mx-auto w-full max-w-[340px]" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" focusable="false">
        {/* The web is ruled by hand; the scores on it are plotted exactly. */}
        <path className="ink-rule" d={WEB.web} stroke="var(--rule)" strokeWidth={1.25} />
        <path className="ink-rule" d={WEB.rim} stroke="var(--border)" strokeWidth={1.25} />
        {prevScores && (
          <polygon
            points={polygon(prevScores)}
            fill="none"
            stroke="var(--sub)"
            strokeDasharray="4 3"
            strokeWidth={1.5}
          />
        )}
        <polygon
          points={polygon(curScores)}
          fill="var(--accent)"
          fillOpacity={0.18}
          stroke="var(--accent)"
          strokeWidth={2}
        />
        {prevScores?.map((score, i) => {
          const p = radarPoint(i, score);
          return (
            <circle
              key={cur[i].id}
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill="var(--card)"
              stroke="var(--sub)"
              strokeWidth={1.75}
            />
          );
        })}
        {prevScores &&
          cur.map((q, i) => {
            const arrow = dropped.includes(q.id) ? fallArrow(i, prevScores[i], curScores[i]) : null;
            return arrow && <path key={q.id} d={arrow} fill="var(--danger)" data-fell={q.id} />;
          })}
        {curScores.map((score, i) => {
          const p = radarPoint(i, score);
          return (
            <circle
              key={cur[i].id}
              cx={p.x}
              cy={p.y}
              r={5}
              fill="var(--accent)"
              stroke="var(--card)"
              strokeWidth={2}
            />
          );
        })}
      </svg>
      {/* The two ends of the scale, on the first spoke. */}
      {[
        { at: { x: CX - 25, y: CY - RADIUS }, end: 5 },
        { at: { x: CX, y: CY + 13 }, end: 1 },
      ].map(({ at, end }) => (
        <span
          key={end}
          className="absolute -translate-x-1/2 -translate-y-1/2 font-data text-xs text-sub"
          style={place(at)}
        >
          {end}
        </span>
      ))}
      {cur.map((q, i) => (
        <span
          key={q.id}
          className={cn(
            "absolute flex -translate-x-1/2 flex-col items-center text-xs",
            i === 0 ? "-translate-y-full" : "-translate-y-1/2"
          )}
          style={place(LABELS[i])}
        >
          <InkArt drawing={STATEMENT_ART[q.id]} still className="ink-slot h-9 w-9" />
          <RingedCount ringed={q.id === lowest} className="my-0 -mb-1 h-5">
            {questionLabel(q.id)}
          </RingedCount>
        </span>
      ))}
    </div>
  );
}

/** What the two kinds of line and dot are, for the radar and the scores under it. */
export function RoundsKey({ compared }: { compared: boolean }) {
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-sub"
      aria-hidden="true"
    >
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 28 12" className="h-3 w-7" focusable="false">
          <path d="M1 6H27" stroke="var(--accent)" strokeWidth={2} />
          <circle cx={14} cy={6} r={4.5} fill="var(--accent)" />
        </svg>
        This round
      </span>
      {compared && (
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 28 12" className="h-3 w-7" focusable="false">
            <path d="M1 6H27" stroke="var(--sub)" strokeWidth={1.5} strokeDasharray="4 3" />
            <circle
              cx={14}
              cy={6}
              r={3.5}
              fill="var(--card)"
              stroke="var(--sub)"
              strokeWidth={1.75}
            />
          </svg>
          Compared round
        </span>
      )}
    </div>
  );
}
