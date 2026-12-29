"use client";

/**
 * The Picker's wheel, drawn in the comic's ink: a prize wheel on its post, with
 * watercolour slices sized by weight, a peg in the rim at every edge between
 * two names, and a flapper at the top that hangs over the name. It only draws: the
 * caller says how far it is turned (`rotation`) and whether that turn
 * animates (`spinning`, about 2.5 s, easing out). Under reduced motion the
 * caller passes the landing rotation with `spinning` false, so it lands at
 * once and stays still.
 *
 * Shared by the tool page and the live room's phones (the show renderer), so
 * it holds no tool state. The names are drawn for sighted people only; the
 * wheel is one image with a plain label, and callers announce the result.
 */

import { memo } from "react";
import { draftBox, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { TONE_VAR, type InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { SPIN_MS, labelChars, polar, sliceLabel, slicePath, wheelSlices } from "@/lib/picker/wheel";

/** Washes the slices cycle through: theme tokens, never colours. */
const TONES = ["accent", "wood", "moss", "plum", "info", "warning"] as const;

/** The wash of a slice, for what repeats it beside the wheel. */
export const sliceTone = (index: number, count?: number): InkTone =>
  index > 0 && index === (count ?? 0) - 1 && index % TONES.length === 0
    ? TONES[1]
    : TONES[index % TONES.length];

const VIEW = 200;
const C = VIEW / 2;
/** Where the slices end and the rim begins, the rim's outer edge, and the pegs between. */
const R = 86;
const RIM = 96;
const PEGS = 91.2;
/** The room for a name, along its slice: clear of the hub, and of the flapper's tip. */
const NAME_FROM = 15;
const NAME_TO = 80;

/** How large a name is written, and how far out its middle is, so that all of it fits its slice. */
export function nameFit(text: string, size: number): { size: number; r: number } {
  // A bold letter of the display face is about 0.62 of its size wide.
  const wide = Math.max(1, Array.from(text).length) * 0.62;
  const fits = Math.min(size, (NAME_TO - NAME_FROM) / wide);
  return { size: fits, r: Math.min(R * 0.62, NAME_TO - (wide * fits) / 2) };
}

/* The stand and the flapper, on the whole picture: the wheel's own square starts 8 units down. */
const STAND_BOX = "0 0 200 240";
const POST = "M91 236L92.4 7Q92.8 1.6 100 1.4Q107.2 1.6 107.6 7L109 236Z";
const FOOT = draftBox(52, 224, 96, 13, { seed: 4, r: 4 });
const BRACES = "M94 212L68 225.4L94 225.4ZM106 212L132 225.4L106 225.4Z";
const FLAPPER = "M92.4 8.6Q100 3.8 107.6 8.6L105.2 18.4Q102.8 24 100 27.4Q97.2 24 94.8 18.4Z";
const NAIL = disc(100, 11.6, 2.5);
const STAND_LINES = [nib(POST, 3, 2), nib(BRACES, 2.4, 5), nib(FOOT, 3, 7)];
const FLAPPER_LINE = nib(FLAPPER, 2.6, 3);
const NAIL_LINE = nib(ring(100, 11.6, 2.5, 2.5, -2.2, 0.3), 1.6, 6);

const RIM_SHAPE = `${disc(C, C, RIM)}${disc(C, C, R)}`;
const RIM_LINES = [
  nib(ring(C, C, RIM, RIM, -2.2, 0.06), 3.4, 4),
  nib(ring(C, C, R, R, -1, 0.06), 2, 9),
];
const HUB = disc(C, C, 12);
const HUB_LINES = [
  nib(ring(C, C, 12, 12, -2.2, 0.3), 2.8, 5),
  nib(ring(C, C, 5.4, 5.4, -1.4, 0.3), 1.8, 8),
];

export interface PickerWheelProps {
  names: readonly string[];
  weights: readonly number[];
  /** Indexes drawn greyed: already had their turn this round. */
  out?: readonly number[];
  /** Degrees, clockwise. */
  rotation: number;
  /** Animate the turn to `rotation`. */
  spinning: boolean;
  /** The slice it landed on, outlined once the wheel stops. */
  winner?: number | null;
  /** Spoken name for the whole wheel. */
  label: string;
  className?: string;
}

function PickerWheelImpl({
  names,
  weights,
  out = [],
  rotation,
  spinning,
  winner = null,
  label,
  className,
}: PickerWheelProps) {
  const slices = wheelSlices(names.map((_, i) => weights[i] ?? 1));
  const outSet = new Set(out);
  const chars = labelChars(names.length);
  const fontSize = names.length <= 6 ? 11 : names.length <= 12 ? 9.5 : names.length <= 20 ? 8 : 7;

  const peg = names.length <= 24 ? 2.7 : 1.9;

  return (
    <div
      role="img"
      aria-label={label}
      // The disc is a square box: turned, its corners reach past the wheel and
      // would make a phone's page wider than its screen. They hold no drawing.
      className={cn("relative mx-auto aspect-[5/6] w-full max-w-xs overflow-x-clip", className)}
    >
      <svg
        viewBox={STAND_BOX}
        className="ink-art ink-still absolute inset-0 h-full w-full"
        data-paper="lines"
        aria-hidden="true"
      >
        {[POST, BRACES, FOOT].map((d, i) => (
          <g key={i}>
            <path className="ink-paint ink-fill-paper" d={d} />
            <path className="ink-paint ink-fill-wood" d={d} />
            <path className="ink-fill-ink" d={STAND_LINES[i]} />
          </g>
        ))}
      </svg>
      <div
        className="absolute inset-x-0 top-[3.3333%] aspect-square"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning
            ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.62, 0.16, 1)`
            : "none",
        }}
        data-testid="picker-wheel-disc"
        data-rotation={Math.round(rotation * 100) / 100}
      >
        <svg
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          className="ink-art ink-still h-full w-full"
          data-paper="lines"
          aria-hidden="true"
        >
          <circle cx={C} cy={C} r={RIM} className="fill-card" />
          {slices.map((s, i) => {
            const isOut = outSet.has(i);
            const tone = isOut ? "sub" : sliceTone(i, names.length);
            const won = !spinning && winner === i;
            return (
              <path
                key={`fill-${i}`}
                d={slicePath(C, C, R, s)}
                className={cn("ink-fill", `ink-fill-${tone}`)}
                // The text tones, thin: names are written over the slices, and
                // the winner must be the strongest one. As a drawing's paint
                // (a pigment, much stronger) neither would hold.
                style={{ fill: TONE_VAR[tone], opacity: won ? 0.42 : isOut ? 0.12 : 0.24 }}
              />
            );
          })}
          {slices.map((s, i) => (
            <path
              key={`line-${i}`}
              d={slicePath(C, C, R, s)}
              className="ink-line ink-tone-ink"
              pathLength={1}
              fill="none"
              strokeWidth={!spinning && winner === i ? 3.2 : 1.6}
            />
          ))}
          <path className="ink-paint" d={RIM_SHAPE} fillRule="evenodd" style={RIM_PAINT} />
          {RIM_LINES.map((d) => (
            <path key={d} className="ink-fill-ink" d={d} />
          ))}
          {/* A peg at each edge between two names: what the flapper clicks over. */}
          {slices.map((s, i) => {
            const [x, y] = polar(C, C, PEGS, s.start);
            return (
              <circle
                key={`peg-${i}`}
                cx={x}
                cy={y}
                r={peg}
                className="fill-card stroke-text"
                strokeWidth={1.4}
                data-peg=""
              />
            );
          })}
          {slices.map((s, i) => {
            const text = sliceLabel(names[i], chars);
            const fit = nameFit(text, fontSize);
            const [x, y] = polar(C, C, fit.r, s.mid);
            // A name on the left half of the wheel where it comes to rest
            // turns half a turn more, so it reads upright, not upside down.
            const at = (((s.mid + rotation) % 360) + 360) % 360;
            const turn = at > 180 ? s.mid + 90 : s.mid - 90;
            return (
              <text
                key={`label-${i}`}
                x={x}
                y={y}
                transform={`rotate(${turn} ${x} ${y})`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fit.size}
                className={cn(
                  "font-display",
                  outSet.has(i) ? "fill-sub" : "fill-text",
                  !spinning && winner === i && "font-bold"
                )}
              >
                {text}
              </text>
            );
          })}
          <path className="ink-paint ink-fill-paper" d={HUB} />
          <path className="ink-paint ink-fill-warning" d={HUB} />
          {HUB_LINES.map((d) => (
            <path key={d} className="ink-fill-ink" d={d} />
          ))}
        </svg>
      </div>
      {/* The flapper stays put on its nail while the disc turns under it. */}
      <svg
        viewBox={STAND_BOX}
        className="ink-art ink-still pointer-events-none absolute inset-0 h-full w-full"
        data-paper="lines"
        aria-hidden="true"
      >
        <path className="ink-paint ink-fill-paper" d={FLAPPER} />
        <path className="ink-paint ink-fill-danger" d={FLAPPER} />
        <path className="ink-fill-ink" d={FLAPPER_LINE} />
        <path className="ink-paint ink-fill-paper" d={NAIL} />
        <path className="ink-fill-ink" d={NAIL_LINE} />
      </svg>
    </div>
  );
}

const RIM_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

export const PickerWheel = memo(PickerWheelImpl);

/** Spoken name for a wheel: "Wheel with 8 names". */
export function wheelLabel(count: number): string {
  return `Wheel with ${count} ${count === 1 ? "name" : "names"}`;
}
