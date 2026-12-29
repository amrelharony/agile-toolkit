/**
 * The points forecast as a pile of story cards: as high as the points this
 * capacity suggests, against a line at the team's velocity and a flag at what
 * is committed. With no velocity yet it is the capacity against a normal
 * sprint. Decorative: the sentence under it says each number.
 */

import { useMemo } from "react";
import { Nib } from "@/components/ink/diagram";
import { PoleFlag } from "@/components/ink/ruler";
import { draftBox } from "@/lib/ink/draft";
import { mulberry32, r1 } from "@/lib/ink/rng";
import type { PointsForecast } from "@/lib/sprints/capacity";
import { cn } from "@/lib/utils";
import { fmt } from "./model";
import { placeLabels } from "./side-labels";

export const PILE = { height: 192, top: 26, ground: 182, left: 14, right: 112 } as const;
const WORDS = 160;
/** Where a mark's line turns towards its word. */
const SIDE = PILE.right + 18;
/** A card's thickness, about: the pile's height is exact and shared out over its cards. */
const CARD = 9.5;

export interface PileMark {
  kind: "pile" | "usual" | "committed";
  /** The number, when it is set large, and the words after it. */
  figure?: string;
  text: string;
  y: number;
}

/** What stands on the pile's scale, from the ground up to the most of them. */
export function pileMarks(
  forecast: PointsForecast,
  velocity: number | null,
  committed: number | null
): PileMark[] {
  const { ratio, points, normal } = forecast;
  if (ratio === null) return [];
  const inPoints = points !== null && velocity !== null;
  const marks: (Omit<PileMark, "y"> & { value: number })[] = inPoints
    ? [
        {
          kind: "pile",
          figure: String(points),
          text: points === 1 ? "point" : "points",
          value: points,
        },
        { kind: "usual", text: `Velocity ${fmt(velocity)}`, value: velocity },
      ]
    : [
        { kind: "pile", figure: `${Math.round(ratio * 100)}%`, text: "", value: ratio },
        {
          kind: "usual",
          text: normal?.from === "past" ? "Past sprints" : "A normal sprint",
          value: 1,
        },
      ];
  if (inPoints && committed !== null) {
    marks.push({ kind: "committed", text: `Committed ${fmt(committed)}`, value: committed });
  }
  const most = Math.max(...marks.map((m) => m.value));
  return marks.map(({ value, ...m }) => ({
    ...m,
    y: PILE.ground - (most > 0 ? Math.max(0, value) / most : 0) * (PILE.ground - PILE.top),
  }));
}

/** The cards of a pile that reaches `y`, bottom up, each lying a little off the last. */
function cardsUpTo(y: number): string[] {
  const height = PILE.ground - y;
  const n = Math.max(1, Math.round(height / CARD));
  if (height <= 0) return [];
  const rand = mulberry32(17);
  return Array.from({ length: n }, (_, i) => {
    const off = (rand() - 0.5) * 9;
    return draftBox(
      PILE.left + 5 + off,
      PILE.ground - ((i + 1) * height) / n,
      PILE.right - PILE.left - 10,
      height / n,
      { seed: i + 2, r: 2.2, bow: 0.4 }
    );
  });
}

const EMPTY = draftBox(PILE.left + 5, 76, PILE.right - PILE.left - 10, PILE.ground - 76, {
  seed: 4,
  r: 4,
});
const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };
const HEIGHT = { pile: 32, usual: 18, committed: 22 } as const;

export function PointsPile({
  forecast,
  velocity,
  committed,
}: {
  forecast: PointsForecast;
  velocity: number | null;
  committed: number | null;
}) {
  const art = useMemo(() => {
    const marks = pileMarks(forecast, velocity, committed).sort((a, b) => a.y - b.y);
    const at = placeLabels(
      marks.map((m) => ({ at: m.y, height: HEIGHT[m.kind] })),
      4,
      PILE.height
    );
    const pile = marks.find((m) => m.kind === "pile");
    return {
      marks: marks.map((m, i) => ({ ...m, word: at[i] })),
      top: pile?.y ?? PILE.ground,
      cards: pile ? cardsUpTo(pile.y) : [],
    };
  }, [forecast, velocity, committed]);
  return (
    <div
      className="relative mb-4 w-full max-w-xs"
      style={{ height: PILE.height }}
      aria-hidden="true"
      data-points-pile=""
    >
      <svg
        viewBox={`0 0 ${WORDS} ${PILE.height}`}
        width={WORDS}
        height={PILE.height}
        className="pointer-events-none absolute left-0 top-0"
        focusable="false"
      >
        {art.cards.map((d, i) => (
          <g key={i}>
            <path className="ink-paint ink-fill-paper" d={d} />
            {i % 2 === 0 && <path className="ink-paint" d={d} style={TOOL_PAINT} />}
            <Nib d={d} width={1.8} seed={i + 1} />
          </g>
        ))}
        {art.marks.length === 0 && (
          <path
            className="ink-rule ink-tone-sub"
            d={EMPTY}
            strokeWidth={1.4}
            strokeDasharray="3.4 3.6"
          />
        )}
        <Nib d={`M2 ${PILE.ground + 0.6}Q64 ${PILE.ground + 1.6} 126 ${PILE.ground}`} seed={8} />
        {art.marks.map((m) => {
          const y = r1(m.y);
          // Off the pile's side, or right across where the pile doesn't reach.
          const from =
            m.kind === "pile"
              ? PILE.right + 5
              : m.kind === "usual" || m.y < art.top
                ? 2
                : PILE.right - 12;
          return (
            <g key={m.kind}>
              <path
                className="ink-rule ink-tone-ink"
                d={`M${from} ${y}L${SIDE} ${y}`}
                strokeWidth={m.kind === "usual" ? 1.8 : 1.4}
                strokeDasharray={m.kind === "usual" ? "5 4" : undefined}
              />
              <path
                className="ink-rule ink-tone-ink"
                d={`M${SIDE} ${y}L${WORDS - 16} ${r1(m.word)}L${WORDS - 5} ${r1(m.word)}`}
                strokeWidth={1.4}
              />
            </g>
          );
        })}
      </svg>
      {art.marks.map((m) => (
        <span
          key={m.kind}
          className={cn(
            "absolute flex -translate-y-1/2 whitespace-nowrap text-sm leading-none text-text",
            m.figure ? "items-baseline gap-1.5" : "items-center gap-1"
          )}
          style={{ left: WORDS, top: m.word }}
          data-pile-mark={m.kind}
        >
          {m.kind === "committed" && <PoleFlag className="h-5 w-3" />}
          {m.figure && (
            <span className="font-data text-xl font-bold leading-none text-accent sm:text-2xl">
              {m.figure}
            </span>
          )}
          {m.text}
        </span>
      ))}
    </div>
  );
}
