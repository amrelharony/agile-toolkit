import type { CSSProperties } from "react";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";

/**
 * What a board of cells is drawn with: the paint and ruled line of a lane's
 * head, the tray's wooden rim, a card's paper. Every column and tray can be any
 * width, so these stretch. All decorative.
 */

/** Paints that tell lanes apart and mean no state: no green, amber or red. */
const LANE_PAINTS: readonly InkTone[] = [
  "accent2",
  "wood",
  "plum",
  "moss",
  "accent3",
  "accent",
  "info",
];

/** The paint of the team or room at a place: it wears the same one all over its page. */
export function lanePaint(index: number): InkTone {
  return LANE_PAINTS[Math.max(0, index) % LANE_PAINTS.length];
}

/**
 * A card's paper for `ink-note`: in a thin coat of `tone`, plain without one. Thinner than
 * the note's own, so small red words still read on it in the dark.
 */
export function notePaper(tone: InkTone | undefined): CSSProperties {
  const note = tone ? `color-mix(in srgb, ${PIGMENT_VAR[tone]} 75%, var(--card))` : "var(--card)";
  return { "--note": note } as CSSProperties;
}

const COATS = [
  "M0 0H100V94Q74 99 50 95Q24 91 0 96Z",
  "M0 0H100V96Q70 92 46 96Q22 100 0 94Z",
  "M0 0H100V93Q80 97 55 97Q20 95 0 98Z",
] as const;
const RULES = [
  "M0 3.4C26 1.8 70 4.6 100 2.6",
  "M0 2.6C34 4.4 62 1.8 100 3.4",
  "M0 3C22 4.2 74 2 100 3.8",
] as const;

/** Behind a lane's name: its coat of paint, if it has one, and the line ruled under it. */
export function LaneHeadArt({ tone, seed = 0 }: { tone?: InkTone; seed?: number }) {
  return (
    <span
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-t-[8px]"
      aria-hidden="true"
    >
      {tone && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          focusable="false"
        >
          <path
            className={`ink-tint ink-fill-${tone}`}
            d={COATS[seed % COATS.length]}
            style={{ opacity: 0.32 }}
          />
        </svg>
      )}
      <svg
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-1.5 w-full"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d={RULES[seed % RULES.length]}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

/**
 * The rim of the tray cards wait in, seen from above: a coat of wood, and the
 * joint at each corner. It lies in the tray's own padding (`p-2`).
 */
export function TrayRim() {
  return (
    <span className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        <path className="ink-tint ink-fill-wood" d="M0 0H100V100H0Z" style={{ opacity: 0.45 }} />
      </svg>
      <span className="absolute left-0.5 top-0.5 h-px w-2.5 origin-top-left rotate-45 bg-text" />
      <span className="absolute right-0.5 top-0.5 h-px w-2.5 origin-top-right -rotate-45 bg-text" />
      <span className="absolute bottom-0.5 left-0.5 h-px w-2.5 origin-bottom-left -rotate-45 bg-text" />
      <span className="absolute bottom-0.5 right-0.5 h-px w-2.5 origin-bottom-right rotate-45 bg-text" />
    </span>
  );
}
