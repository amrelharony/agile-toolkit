import { draftBox, nib } from "@/lib/ink/draft";
import { dot, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

/**
 * What is drawn on a playing card (DNA-SPEC §9, "Inside a tool"): a wash that
 * stands higher the bigger the card's number, a shirt that grows with its size,
 * a mug, a loop. The value itself stays the caller's own text over it, so these
 * are all decorative and a card is still found, and read out, by its number.
 */

const W = 64;
const H = 90;

const SHIRT_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

/** What a card's value is pictured as. */
export type CardPicture = "level" | "shirt" | "mug" | "loop" | "wonder" | "plain";

export function cardPicture(value: string): CardPicture {
  const v = value.trim();
  if (/^(?:☕\uFE0F?|break|coffee)$/i.test(v)) return "mug";
  if (v === "∞") return "loop";
  if (v === "?") return "wonder";
  if (SHIRT_SIZES.includes(v.toUpperCase())) return "shirt";
  return cardLevel(v) === null ? "plain" : "level";
}

/** How full a number's card is, 0 to 1, on the curve estimates grow by; null for words. */
export function cardLevel(value: string): number | null {
  const v = value.trim();
  if (v === "½") return 0.1;
  if (!/^\d+(?:[.,]\d+)?$/.test(v)) return null;
  const n = Number(v.replace(",", "."));
  return Math.min(1, Math.log2(n + 1) / Math.log2(101));
}

/** Where a value stands on its card, in the middle: from the top, and in from each side. */
const VALUE = { from: 26, to: 64, side: 11 };

/** The top of the wash: a slow wave, the same for every card of that height. */
function wave(y: number): string {
  return `M-2 ${r1(y + 2)}Q${r1(W * 0.2)} ${r1(y - 4)} ${r1(W * 0.46)} ${r1(y + 0.5)}T${W + 2} ${r1(y - 1.5)}`;
}

const MUG = {
  cup: "M17.6 40.4L19.4 59.6Q20 64.8 25.4 65L38.8 64.8Q43.6 64.4 44.2 59.4L45.8 40.2Z",
  coffee: "M18.2 45.4L45.2 45.2L44.2 59.4Q43.6 64.4 38.8 64.8L25.4 65Q20 64.8 19.4 59.6Z",
  handle: "M45.2 45Q53.4 43.6 53 51Q52.4 57.6 44.6 57.2",
  steam:
    "M26.4 33.6Q23.6 29.6 26.8 26.4Q29.8 23 27.4 19.4M37 33.4Q34.4 29.8 37.4 26.4Q40.2 23.2 38 19.8",
};
const LOOP =
  "M32 45Q24.4 35.4 17.6 38.4Q10.8 42 13.8 49.4Q17.6 56.2 25 51.4Q29 48.4 32 45Q35.4 41 39.4 38.4Q46.8 34.4 50.4 41Q52.8 48.4 46.2 51.8Q39.4 54 32 45Z";
const SHIRT =
  "M-8.4 -17.4Q0 -11.6 8.4 -17.6L21.6 -11.4L17.2 -0.6L12.8 -2.8L13.4 17.2L-13.4 17.4L-13 -2.8L-17.4 -0.4L-21.6 -11.2Z";
const CLOUD =
  "M15.4 54.4Q8.4 52.6 9.6 45.4Q9.2 38 16.4 36.6Q18.6 27.4 28 27.8Q36.6 24 42.4 31.2Q52.4 31.6 53.4 40.4Q57.6 48.6 50.4 53.2Q46.6 60 38 57.6Q31 62.6 24.6 58.2Q18.2 59.4 15.4 54.4Z";

function shirtScale(value: string): number {
  const at = SHIRT_SIZES.indexOf(value.trim().toUpperCase());
  return Math.round((0.86 + (at / (SHIRT_SIZES.length - 1)) * 0.46) * 100) / 100;
}

interface CardArtProps {
  value: string;
  /** The card that is played: painted in the accent, whatever the tool's colour. */
  selected?: boolean;
  /** A height of its own, 0 to 1, for a card that isn't a number. */
  level?: number;
  className?: string;
}

/** The picture on a card's face, filling the card behind its value. */
export function CardArt({ value, selected = false, level, className }: CardArtProps) {
  const picture = cardPicture(value);
  const full = level ?? cardLevel(value);
  const paint = selected ? "var(--pigment-accent)" : "var(--tool-pigment, var(--pigment-accent2))";
  const top = full === null ? H : H - 9 - full * (H * 0.66);
  const struck = top > VALUE.from && top < VALUE.to;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full rounded-[inherit]",
        className
      )}
      aria-hidden="true"
      focusable="false"
    >
      {picture === "level" && (
        <>
          <path
            className="ink-tint"
            d={`${wave(top)}V${H}H-2Z`}
            style={{ fill: paint, opacity: 0.3 }}
          />
          {/* At the height of the value the line is only at the card's sides: it
              would strike the number out. */}
          <path
            // The waterline belongs to the wash, which high contrast leaves out.
            className="ink-rule [.hc_&]:hidden"
            d={wave(top)}
            style={{ stroke: paint }}
            strokeWidth={1.6}
            {...(struck
              ? {
                  pathLength: W,
                  strokeDasharray: `${VALUE.side} ${W - 2 * VALUE.side} ${VALUE.side}`,
                }
              : {})}
          />
        </>
      )}
      {picture === "shirt" && (
        <g transform={`translate(32 45) scale(${shirtScale(value)})`}>
          <path className="ink-tint" d={SHIRT} style={{ fill: paint, opacity: 0.34 }} />
          <path className="ink-rule ink-tone-ink" d={SHIRT} strokeWidth={2} opacity={0.75} />
        </g>
      )}
      {picture === "wonder" && (
        <>
          <path className="ink-tint" d={CLOUD} style={{ fill: paint, opacity: 0.3 }} />
          <path className="ink-rule ink-tone-ink" d={CLOUD} strokeWidth={1.8} opacity={0.7} />
          <path
            className="ink-rule ink-tone-ink"
            d={`${ring(19, 66, 3.2)}${ring(13.4, 74, 1.8)}`}
            strokeWidth={1.7}
            opacity={0.7}
          />
        </>
      )}
      {picture === "mug" && (
        <>
          <path className="ink-paint ink-fill-paper" d={MUG.cup} />
          <path className="ink-paint ink-fill-wood" d={MUG.coffee} />
          <path className="ink-fill-ink" d={nib(MUG.cup, 2.6, 3)} />
          <path className="ink-fill-ink" d={nib(MUG.handle, 2.6, 4)} />
          <path className="ink-fill-sub" d={nib(MUG.steam, 2, 5)} />
        </>
      )}
      {picture === "loop" && (
        <>
          <path className="ink-tint" d={LOOP} style={{ fill: paint, opacity: 0.3 }} />
          <path className="ink-fill-ink" d={nib(LOOP, 3.4, 6)} />
        </>
      )}
    </svg>
  );
}

/** A card of the deck beside a line of text: its value is on it, as text. */
export function MiniCard({ value, className }: { value: string; className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex h-10 w-[1.8rem] shrink-0 items-center justify-center overflow-hidden rounded-[0.3rem] border-[1.5px] border-text/70 bg-card font-data text-xs font-bold leading-none text-text",
        className
      )}
    >
      <CardArt value={value} />
      <span className={drawnOnly(value) ? "sr-only" : "relative"}>{value}</span>
    </span>
  );
}

/** Whether the drawing says the value by itself, so its text is only for a screen reader. */
export function drawnOnly(value: string): boolean {
  const picture = cardPicture(value);
  return picture === "mug" || picture === "loop";
}

const LATTICE = (() => {
  let d = "";
  for (let s = 12; s < W + H; s += 12) {
    // Both ways across the inner frame, clipped to it by the SVG below.
    d += `M${r1(s - H)} 0L${r1(s)} ${H}M${r1(W - s + H)} 0L${r1(W - s)} ${H}`;
  }
  return d;
})();
const FRAME = draftBox(6, 6, W - 12, H - 12, { seed: 4, r: 5 });
const MEDAL = nib(ring(32, 45, 13, 13, -2.2, 0.3), 2.4, 2);
/** A sprint's own mark: a loop that comes round to its arrow. */
const SPRINT = `${nib("M37.8 40.6A7.2 7.2 0 1 0 39.2 46.6", 2.6, 3)}${nib("M38.6 34.8L38.4 41.4L32 41.2", 2.4, 4)}`;

/** A card's back: a ruled lattice with the sprint's loop on it. */
export function CardBack({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full rounded-[inherit]",
        className
      )}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-accent2" d={FRAME} />
      <svg x={6} y={6} width={W - 12} height={H - 12} viewBox={`6 6 ${W - 12} ${H - 12}`}>
        <path className="ink-rule ink-tone-paper" d={LATTICE} strokeWidth={1.5} opacity={0.75} />
      </svg>
      <path className="ink-rule ink-tone-accent2" d={FRAME} strokeWidth={1.8} />
      <circle cx={32} cy={45} r={13} fill="var(--card)" />
      <path className="ink-fill-accent2" d={MEDAL} />
      <path className="ink-fill-accent2" d={SPRINT} />
      <path
        className="ink-rule ink-tone-accent2"
        d={`${dot(12, 12)}${dot(52, 12)}${dot(12, 78)}${dot(52, 78)}`}
        strokeWidth={3}
      />
    </svg>
  );
}
