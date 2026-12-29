import type { ReactNode } from "react";
import { draftBox, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";

/** The coin-flip kanban board's drawn parts: tape, the pile of new cards, empty places, the clip. */

const TAPE = "M1 14L0 78L3 84L1 92L98 88L100 60L97 46L99 10L60 12Z";

/** A column's name, written on a strip of tape. */
export function TapedName({ children }: { children: ReactNode }) {
  return (
    <span className="relative isolate inline-block px-2.5 py-0.5">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full -rotate-1"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="ink-tint"
          d={TAPE}
          style={{ opacity: 0.45, fill: "var(--tool-pigment, var(--pigment-accent))" }}
        />
      </svg>
      {children}
    </span>
  );
}

/** Cards in the pile for so many left: one for every ten, none only when none are left. */
export const pileLayers = (left: number): number => Math.min(8, Math.ceil(Math.max(0, left) / 10));

const CARD = draftBox(3, 26, 42, 28, { seed: 4, r: 3 });
const CARD_LINE = nib(CARD, 1.8, 3);
const STRAY = [0, 0.8, -0.6, 0.5, -0.8, 0.6, -0.3, 0.4];

/** The cards nobody has started yet, a pile that goes down as the round goes on. */
export function NewCards({ left }: { left: number }) {
  const layers = pileLayers(left);
  return (
    <svg
      viewBox="0 0 48 58"
      className="pointer-events-none h-14 w-12 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-layers={layers}
    >
      {layers === 0 && (
        <path className="ink-rule ink-tone-sub" d={CARD} strokeWidth={1.5} strokeDasharray="4 4" />
      )}
      {Array.from({ length: layers }, (_, i) => (
        <g key={i} transform={`translate(${STRAY[i]} ${r1(-i * 3)})`}>
          <path className="ink-paint ink-fill-paper" d={CARD} />
          <path className="ink-fill-ink" d={CARD_LINE} />
        </g>
      ))}
    </svg>
  );
}

/** A place on a column that still has room under its limit, as big as the card it waits for. */
export function EmptyPlace() {
  return (
    <li
      className="min-h-9 w-9 rounded border-2 border-dashed border-sub/70 pointer-coarse:min-h-11 pointer-coarse:w-11"
      aria-hidden="true"
      data-place=""
    />
  );
}

const CLIP = "M3.4 7.4Q3 1.6 8 1.6Q13 1.6 12.6 7.4L12.4 15.6L3.6 15.8Z";
const CLIP_LINE = nib(CLIP, 1.7, 3);

/** The red clip on a blocked card, beside the word. */
export function BlockedClip() {
  return (
    <svg
      viewBox="0 0 16 18"
      className="pointer-events-none absolute -top-2 right-1.5 h-4 w-3.5"
      aria-hidden="true"
      focusable="false"
      data-clip=""
    >
      <path className="ink-paint ink-fill-paper" d={CLIP} />
      <path className="ink-paint ink-fill-danger" d={CLIP} style={{ opacity: 0.85 }} />
      <path className="ink-fill-ink" d={CLIP_LINE} />
      <path className="ink-rule ink-tone-ink" d="M5.6 6.6Q8 4.6 10.4 6.6" strokeWidth={1.3} />
    </svg>
  );
}
