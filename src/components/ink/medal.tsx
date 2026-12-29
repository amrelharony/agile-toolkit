import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

const RIBBONS = ["M9.6 3.4L19.8 3L25.6 18.4L15.4 19.6Z", "M30.6 3L20.4 3.2L14.8 18.6L24.8 19.6Z"];
const RIM = nib(ring(20, 30.4, 13, 13, -2.2, 0.3), 2.6, 4);
const INSIDE = nib(ring(20, 30.4, 9.6, 9.6, -0.9, 0.2), 1.2, 6);
const FACE = disc(20, 30.4, 13);

/** The three places: the metal, and its number as pen strokes. */
const PLACES: Record<1 | 2 | 3, { metal: InkTone; strong: number; digit: string }> = {
  1: { metal: "warning", strong: 0.85, digit: "M17.4 27.2L20.8 25L20.8 35.8" },
  2: {
    metal: "sub",
    strong: 0.3,
    digit: "M16.6 27.8Q17.4 24.8 20.4 25Q24 25.6 22.8 29Q21.4 31.8 16.8 35.4L23.8 35.2",
  },
  3: {
    metal: "wood",
    strong: 0.75,
    digit: "M16.8 26.2Q20 24 22.6 25.8Q24 28.8 19.8 29.8Q24.6 30.2 23.6 33.4Q21.4 36.4 16.6 34.4",
  },
};

/** A medal on its ribbon for the first three places. Decorative: the place is written beside it. */
export function Medal({ place, className }: { place: 1 | 2 | 3; className?: string }) {
  const { metal, strong, digit } = PLACES[place];
  return (
    <svg
      viewBox="0 0 40 46"
      className={cn("pointer-events-none h-8 w-7 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-medal={place}
    >
      {RIBBONS.map((d, i) => (
        <g key={d}>
          <path className="ink-paint ink-fill-paper" d={d} />
          <path className={`ink-paint ink-fill-${i ? "danger" : "accent2"}`} d={d} />
          <path className="ink-fill-ink" d={nib(d, 2, i + 2)} />
        </g>
      ))}
      <path className="ink-shade" d={FACE} transform="translate(1.6 1.8)" />
      <path className="ink-paint ink-fill-paper" d={FACE} />
      <path className={`ink-paint ink-fill-${metal}`} d={FACE} style={{ opacity: strong }} />
      <path className="ink-fill-ink" d={RIM} />
      <path className="ink-fill-ink" d={INSIDE} />
      <path className="ink-fill-ink" d={nib(digit, 2.6, 9)} />
    </svg>
  );
}
