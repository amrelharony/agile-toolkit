"use client";

import { useMemo } from "react";
import { PersonBadge } from "@/components/ink/person-badge";
import { useBoxWidth } from "@/hooks/use-box-width";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** A badge, and the room it takes on the line. */
const BADGE = 28;
/** Half a badge at either end, so a 1 and a 4 stand inside the box. */
const PAD = BADGE / 2 + 2;
/** Badges on top of each other before the rest are a number. */
const LANES = 3;
const SCORES = [1, 2, 3, 4];

const PIVOT = "M7 1.4L12.6 11L1.4 11.2Z";
const PIVOT_LINE = nib(PIVOT, 1.8, 3);

/** The panel's mean: the point the scores balance on. */
export function PivotMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 14 13"
      className={cn("pointer-events-none h-3 w-3.5 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-info" d={PIVOT} />
      <path className="ink-fill-ink" d={PIVOT_LINE} />
    </svg>
  );
}

export interface PlacedScore {
  name: string;
  /** The badge's middle, in px from the left. */
  x: number;
  /** 0 stands on the line, 1 on top of that one. */
  lane: number;
}

/** Where every interviewer stands from 1 to 4, equal scores on top of each other. */
export function placeScores(
  scores: readonly { interviewer: string; mean: number }[],
  width: number
): { placed: PlacedScore[]; more: { x: number; count: number }[]; at: (score: number) => number } {
  const at = (score: number) =>
    PAD + ((Math.min(4, Math.max(1, score)) - 1) / 3) * Math.max(0, width - 2 * PAD);
  const placed: PlacedScore[] = [];
  const more: { x: number; count: number }[] = [];
  for (const s of [...scores].sort((a, b) => a.mean - b.mean)) {
    const x = at(s.mean);
    const taken = new Set(placed.filter((p) => Math.abs(p.x - x) < BADGE).map((p) => p.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    if (lane < LANES) {
      placed.push({ name: s.interviewer, x, lane });
      continue;
    }
    const near = more.find((m) => Math.abs(m.x - x) < BADGE);
    if (near) near.count++;
    else more.push({ x, count: 1 });
  }
  return { placed, more, at };
}

/**
 * One competency's scores on a line from 1 to 4: a badge for each interviewer at
 * their mean, the stretch between the lowest and the highest, and under it the
 * point the panel's mean falls on. Nobody's colour is a verdict. Decorative: the
 * numbers are in the list beside it.
 */
export function PanelScale({
  scores,
  panel,
}: {
  scores: readonly { interviewer: string; mean: number }[];
  panel: number;
}) {
  const [ref, measured] = useBoxWidth<HTMLDivElement>();
  const width = measured || 320;
  const { placed, more, at } = useMemo(() => placeScores(scores, width), [scores, width]);
  const lanes = Math.max(0, ...placed.map((p) => p.lane)) + 1;
  const line = lanes * BADGE + (more.length > 0 ? 18 : 0) + 6;
  const means = scores.map((s) => s.mean);
  const from = at(Math.min(...means));
  const to = at(Math.max(...means));

  return (
    <div
      ref={ref}
      className="pointer-events-none relative w-full max-w-md"
      style={{ height: line + 32 }}
      aria-hidden="true"
      data-panel-scale=""
    >
      <svg
        viewBox={`0 0 ${width} ${line + 32}`}
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        {to > from && (
          <path
            className="ink-paint ink-fill-info"
            d={`M${from} ${line - 3.6}L${to} ${line - 4}L${to} ${line + 3.8}L${from} ${line + 3.6}Z`}
            opacity={0.7}
            data-spread={`${Math.round(from)}-${Math.round(to)}`}
          />
        )}
        <path
          className="ink-rule ink-tone-ink"
          d={`M${at(1)} ${line}L${at(4)} ${line}`}
          strokeWidth={2}
        />
        {SCORES.map((s) => (
          <g key={s}>
            <path
              className="ink-rule ink-tone-ink"
              d={`M${at(s)} ${line - 4}V${line + 4}`}
              strokeWidth={1.8}
            />
            <text className="ink-word-sub" x={at(s)} y={line + 28} textAnchor="middle">
              {s}
            </text>
          </g>
        ))}
        {to > from && (
          <path
            className="ink-rule ink-tone-ink"
            d={`M${from} ${line - 5}V${line + 5}M${to} ${line - 5}V${line + 5}M${from} ${line}H${to}`}
            strokeWidth={3}
          />
        )}
        {more.map((m) => (
          <text key={m.x} className="ink-word" x={m.x} y={13} textAnchor="middle">
            +{m.count}
          </text>
        ))}
      </svg>
      {placed.map((p, i) => (
        <span
          key={`${p.name}-${i}`}
          className="absolute"
          style={{
            left: `${((p.x - BADGE / 2) / width) * 100}%`,
            top: line - 5 - (p.lane + 1) * BADGE,
          }}
        >
          <PersonBadge name={p.name} className="h-7 w-7" />
        </span>
      ))}
      <span
        className="absolute flex"
        style={{ left: `${((at(panel) - 7) / width) * 100}%`, top: line + 3 }}
      >
        <PivotMark />
      </span>
    </div>
  );
}
