import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { NOTE_BACK, NOTE_INK, inkMix } from "../lib/object-ink";

/**
 * What a tool lays down, shown before it does: a note's paper, a pen's ink
 * and how wide it draws (DNA-SPEC §9). The colours are the people's own, as
 * stored. All decorative: the button round each has its name and says when
 * it's the one in use.
 */

/** What's written on a colour: dark on a light one, light on a dark one. */
export function onColor(c: string): string {
  const m = /^#([0-9a-f]{6})/i.exec(c);
  if (!m) return "text-text";
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? "text-black" : "text-white";
}

const TICK = nib("M4.6 12.6Q8 14.8 10.2 18.8Q13.6 10.2 19.6 5.4", 3.8, 5);

/** The tick on the colour in use. */
export function SwatchTick({ color, className }: { color: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("shrink-0 fill-current", onColor(color), className)}
      aria-hidden="true"
      focusable="false"
      data-swatch-check=""
    >
      <path d={TICK} />
    </svg>
  );
}

/** The line round a dab of `color`, so that one near the ground's own colour still has an edge. */
export const inkEdge = (color: string) => inkMix("var(--text)", color, 0.45);

/** How a drop of ink dries: no two alike. */
const BLOTS = [
  "rounded-[58%_42%_55%_45%/47%_60%_40%_53%]",
  "rounded-[45%_55%_42%_58%/57%_44%_56%_43%]",
  "rounded-[53%_47%_60%_40%/42%_56%_44%_58%]",
] as const;
export const blotShape = (i: number): string => BLOTS[i % BLOTS.length];
/** A note no bigger than such a blot: its turned corner is a round one. */
export const NOTE_DOT = "rounded-[2px_3px_2px_45%]";
/** No colour: the paper, struck through. */
export const NO_COLOR_BG =
  "linear-gradient(to top left, transparent 43%, var(--danger) 43% 57%, transparent 57%) var(--card)";

/** A colour to draw with, as a blot of its ink: ringed and ticked when it's the one in use. */
export function InkBlot({
  color,
  on,
  i = 0,
  tick = "h-3.5 w-3.5",
  className,
}: {
  color: string;
  on: boolean;
  /** Its place in the row: the next one dries another way. */
  i?: number;
  tick?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center border-[1.5px]",
        blotShape(i),
        // The ring is a shadow, gone in high contrast; the tick stays.
        on && "ring-2 ring-accent ring-offset-1 ring-offset-surface",
        className
      )}
      style={{ background: color, borderColor: inkEdge(color) }}
    >
      {on && <SwatchTick color={color} className={tick} />}
    </span>
  );
}

const NOTE = "M5 5.2Q14 4.5 23.2 5Q23.7 14 23.2 23Q16.4 23.4 10.4 23.1L5.1 18Q4.7 11 5 5.2Z";
const NOTE_FOLD = "M5.1 18Q8 17.6 10.1 18.1Q10.7 20.6 10.4 23.1Z";
/** What a note's words are written in (objects/sticky-object). */
const NOTE_WORDS = "#0b0f17";

/** A colour a note comes in, as that note: lifted off the bar, ringed and ticked when it's the one in use. */
export function NoteSwatch({
  color,
  on,
  className,
}: {
  color: string;
  on: boolean;
  className?: string;
}) {
  const ink = inkMix(NOTE_WORDS, color, NOTE_INK);
  return (
    <svg
      viewBox="0 0 28 28"
      className={cn("h-7 w-7 shrink-0 overflow-visible", className)}
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-note-swatch=""
    >
      <path
        d={NOTE}
        transform={on ? "translate(3 3.4)" : "translate(1.4 1.6)"}
        style={{ fill: "var(--ink-shade)", opacity: "calc(var(--ink-shade-opacity) + 0.12)" }}
      />
      <g transform={on ? "translate(-0.6 -1) rotate(-4 14 14)" : undefined}>
        {on && (
          <>
            <path d={NOTE} fill="none" strokeWidth={6.6} style={{ stroke: "var(--accent)" }} />
            <path d={NOTE} fill="none" strokeWidth={3.2} style={{ stroke: "var(--surface)" }} />
          </>
        )}
        <path d={NOTE} strokeWidth={1.4} style={{ fill: color, stroke: ink }} />
        <path
          d={NOTE_FOLD}
          strokeWidth={1.2}
          style={{ fill: inkMix(ink, color, NOTE_BACK), stroke: ink }}
        />
        {on && (
          <path
            d={TICK}
            transform="translate(5.4 3.6) scale(0.75)"
            className={cn("fill-current", onColor(color))}
          />
        )}
      </g>
    </svg>
  );
}

/** A pad's px for one of the board's. */
const PAD_SCALE = 1 / 13;

/** A size of note, as a pad of them in its own proportions, `color` its paper. */
export function PadSample({ w, h, color }: { w: number; h: number; color: string }) {
  const [x, y] = [Math.round(w * PAD_SCALE), Math.round(h * PAD_SCALE)];
  const top = `M.8 1L${x} .8L${x + 0.2} ${y}L4.4 ${y + 0.2}L.8 ${y - 3.4}Z`;
  return (
    <svg
      viewBox={`0 0 ${x + 3} ${y + 3}`}
      width={x + 3}
      height={y + 3}
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={top} stroke="none" style={{ fill: color, opacity: 0.85 }} />
      <path d={`${top}M.8 ${y - 3.4}L4 ${y - 3.2}L4.4 ${y + 0.2}`} />
      <path d={`M${x + 2} 3L${x + 2.2} ${y + 2}L7 ${y + 2.2}`} />
    </svg>
  );
}

const WAVE = "M2.6 12.4Q8.4 5.2 14.6 10T27.6 7.8";
const waves = new Map<number, string>();

/** A width of the Pen's, as it draws: one stroke in its ink, full under the hand and fine at its ends. */
export function StrokeSample({ color, width }: { color: string; width: number }) {
  let d = waves.get(width);
  if (d === undefined) waves.set(width, (d = nib(WAVE, width * 1.12, 7)));
  return (
    <svg
      viewBox="0 0 30 20"
      className="h-5 w-[1.875rem] shrink-0 overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-stroke-sample={width}
    >
      <path
        d={d}
        strokeWidth={1.2}
        strokeLinejoin="round"
        style={{ fill: color, stroke: inkEdge(color), paintOrder: "stroke" }}
      />
    </svg>
  );
}

const WORDS = "M3 5.4L26.6 5.1M3.2 10.4L24 10.1M3.1 15.3L17 15";

/** A width of the Highlighter's: its band, `band` px of it, laid over lines of writing. */
export function BandSample({ color, band }: { color: string; band: number }) {
  return (
    <svg
      viewBox="0 0 30 20"
      className="h-5 w-[1.875rem] shrink-0"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-band-sample={band}
    >
      <path d={WORDS} strokeWidth={1.4} strokeLinecap="round" style={{ stroke: "var(--sub)" }} />
      <path d="M1 10.5L29 9.9" strokeWidth={band} style={{ stroke: color }} opacity={0.55} />
    </svg>
  );
}
