"use client";

/**
 * Which step a feelings round asks, picked on the wheel it is named after: the
 * hub for the six core feelings, or one feeling's wedge for its finer words.
 * What people will answer with is painted: all six wedges, or the chosen one
 * and the six places on the rim behind it, which the list beside it names.
 * Under 640 px, where a wedge has no room for its word, the same radios are a
 * grid of cards.
 *
 * One radio group with `ToggleGroup`'s keys: one tab stop, and the arrow keys
 * move and pick, clockwise.
 */

import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import { choiceArt } from "@/components/collab/vote-room/answer-art";
import { ChoicePicture, ChosenTick } from "@/components/ink/choice-picture";
import { nib } from "@/lib/ink/draft";
import { FORMAT_ART } from "@/lib/ink/drawings/options/quick-vote";
import { ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { PIGMENT_VAR, type InkDrawing, type InkTone } from "@/lib/ink/types";
import { FEELINGS } from "@/lib/quick-vote/presets";
import { cn } from "@/lib/utils";

/** The wheel in pixels: its box, and how far out the hub, the wedges and the rim reach. */
const SIZE = 308;
const MID = SIZE / 2;
const HUB = 43;
const WEDGE = 130;
const RIM = 149;
/** Finer words to a wedge, a place each on the rim. */
const FINER = 6;

const at = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [MID + Math.cos(a) * r, MID + Math.sin(a) * r];
};
const point = (r: number, deg: number) => at(r, deg).map(r1).join(" ");

/** The piece of the wheel between two angles and two radii. */
const piece = (from: number, to: number, near: number, far: number) =>
  `M${point(near, from)}L${point(far, from)}A${far} ${far} 0 0 1 ${point(far, to)}` +
  `L${point(near, to)}A${near} ${near} 0 0 0 ${point(near, from)}Z`;

/** The same piece as a clip, so a tap counts for the wedge it lands in. */
const pieceClip = (from: number, to: number) => {
  const steps = Array.from({ length: 7 }, (_, i) => from + ((to - from) * i) / 6);
  const corners = [...steps.map((a) => at(RIM + 2, a)), ...steps.reverse().map((a) => at(HUB, a))];
  return `polygon(${corners.map(([x, y]) => `${r1(x)}px ${r1(y)}px`).join(",")})`;
};

/** The paint of each core feeling: its face's. */
const PAINT: readonly InkTone[] = ["warning", "moss", "accent2", "plum", "danger", "wood"];
/** The colour a step's answers are written on: each core feeling's own, or the chosen one's. */
export function feelingNote(core: string | null, answer: number): CSSProperties {
  const i = core === null ? answer : FEELINGS.findIndex((f) => f.core === core);
  const tone = PAINT[i];
  return tone ? ({ "--note": PIGMENT_VAR[tone] } as CSSProperties) : {};
}

const FACES = choiceArt({
  id: "qv:feelings",
  options: FEELINGS.map((f) => ({ text: f.core })),
});

interface Step {
  /** The core feeling, or "" for the step that asks for one. */
  value: string;
  label: string;
  art: InkDrawing;
  /** Its piece of the wheel: what a tap hits, its outline, and where its words go. */
  clip: string;
  outline: string;
  x: number;
  y: number;
}

const HUB_STEP: Step = {
  value: "",
  label: "1. Core feelings",
  art: FORMAT_ART.feelings,
  clip: `circle(${HUB}px at ${MID}px ${MID}px)`,
  outline: ring(MID, MID, HUB, HUB, -2.2, 0.06),
  x: MID,
  y: MID,
};

const WEDGES = FEELINGS.map((f, i) => {
  const mid = -90 + (i * 360) / FEELINGS.length;
  const half = 180 / FEELINGS.length;
  // Level with the hub, a word stands a little further out.
  const [x, y] = at(i === 1 || i === FEELINGS.length - 1 ? 95 : 88, mid);
  return {
    value: f.core,
    label: `2. ${f.core}`,
    art: FACES?.[i] ?? FORMAT_ART.feelings,
    clip: pieceClip(mid - half, mid + half),
    outline: piece(mid - half, mid + half, HUB, RIM),
    x,
    y,
    fill: `ink-fill-${PAINT[i]}`,
    wedge: piece(mid - half, mid + half, HUB, WEDGE),
    rim: piece(mid - half, mid + half, WEDGE, RIM),
  };
});

const STEPS: readonly Step[] = [HUB_STEP, ...WEDGES];

/** The wheel's own lines: hub, wedges and rim, with a tick between the finer places. */
const LINES = (() => {
  let d =
    ring(MID, MID, HUB, HUB, -2.2, 0.06) +
    ring(MID, MID, WEDGE, WEDGE, -1.4, 0.03) +
    ring(MID, MID, RIM, RIM, 0.6, 0.03);
  const wedges = FEELINGS.length;
  for (let i = 0; i < wedges * FINER; i++) {
    const deg = -90 - 180 / wedges + (i * 360) / (wedges * FINER);
    d += `M${point(i % FINER === 0 ? HUB : WEDGE, deg)}L${point(RIM, deg)}`;
  }
  return nib(d, 1.9, 4);
})();
const HEAVY = new Map(STEPS.map((s, i) => [s.value, nib(s.outline, 3.8, i + 6)]));

export function FeelingsWheel({
  label,
  value,
  onValueChange,
}: {
  /** Names the group. */
  label: string;
  /** The core feeling whose finer words the round asks for, or "" for the core feelings. */
  value: string;
  onValueChange: (value: string) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = Math.max(
    0,
    STEPS.findIndex((s) => s.value === value)
  );

  const onKeyDown = (e: KeyboardEvent, from: number) => {
    const forward = e.key === "ArrowRight" || e.key === "ArrowDown";
    if (!forward && e.key !== "ArrowLeft" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const to = (from + (forward ? 1 : -1) + STEPS.length) % STEPS.length;
    refs.current[to]?.focus();
    onValueChange(STEPS[to].value);
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative grid break-inside-avoid grid-cols-3 gap-1.5 sm:block sm:h-[308px] sm:w-[308px] sm:shrink-0"
    >
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="pointer-events-none absolute inset-0 hidden h-full w-full overflow-visible sm:block"
        aria-hidden="true"
        focusable="false"
      >
        {WEDGES.map((w, i) => (
          <g key={w.value}>
            {(chosen === 0 || chosen === i + 1) && (
              <path className={cn("ink-tint", w.fill)} d={w.wedge} />
            )}
            {chosen === i + 1 && <path className={cn("ink-paint", w.fill)} d={w.rim} />}
          </g>
        ))}
        <path className="ink-fill-ink" d={LINES} />
        <path className="ink-fill-ink" d={HEAVY.get(STEPS[chosen].value)} />
      </svg>
      {STEPS.map((s, i) => {
        const checked = i === chosen;
        const hub = i === 0;
        return (
          <button
            key={s.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(s.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            style={{ "--piece": s.clip } as CSSProperties}
            className={cn(
              "group relative flex min-h-11 min-w-0 items-center justify-center rounded-md border px-0.5 py-2 text-center text-[13px] font-medium text-text transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              checked ? "border-accent bg-accent/15" : "border-border bg-card",
              hub && "col-span-3",
              // From 640 px, the whole box cut down to its own piece of the wheel.
              "sm:absolute sm:inset-0 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:ring-0 sm:[clip-path:var(--piece)] sm:hover:bg-accent/10 sm:focus-visible:ring-0"
            )}
          >
            {/* The ring of a focused wedge: its inner half shows, the clip takes the rest. */}
            <svg
              viewBox={`0 0 ${SIZE} ${SIZE}`}
              className="pointer-events-none absolute inset-0 hidden h-full w-full sm:group-focus-visible:block"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d={s.outline}
                className="fill-none stroke-accent"
                strokeWidth={hub ? 9 : 10}
                strokeLinejoin="round"
              />
            </svg>
            <span
              style={{ "--x": `${r1(s.x)}px`, "--y": `${r1(s.y)}px` } as CSSProperties}
              className={cn(
                "relative flex items-center sm:absolute sm:left-[var(--x)] sm:top-[var(--y)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:flex-col sm:gap-0.5 sm:leading-4",
                // On paper a word stands without its face, at the wide end of its wedge.
                hub ? "gap-3 sm:w-[4.5rem]" : "flex-col gap-1 print:pt-6"
              )}
            >
              <ChoicePicture
                drawing={s.art}
                chosen={checked}
                className={cn("h-10 w-10", hub && "sm:hidden")}
              />
              {hub && checked && <ChosenTick className="hidden sm:block" />}
              <span>{s.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
