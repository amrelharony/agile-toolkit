import { InkArt } from "@/components/ink/ink-art";
import { draftBox, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { InkDrawing, InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** Each deck's box in its own paint; a team's own deck comes in plain board. */
const PAINT: Record<string, InkTone | undefined> = {
  retro: "info",
  coaching: "moss",
  stories: "danger",
  splitting: "wood",
  yay: "accent3",
  "check-in": "accent",
  "check-out": "accent2",
};

const FULL_DECK = 80;

/** How deep the box is, in its own units: a slim one for a few cards, a full one for eighty. */
export function boxDepth(cards: number): number {
  const share = Math.max(0, Math.min(1, cards / FULL_DECK));
  return Math.round((4 + share * 12) * 10) / 10;
}

const W = 46;
const X = 4;
const TOP = 24;
const FOOT = 86;

const FRONT = draftBox(X, TOP, W, FOOT - TOP, { seed: 5, r: 2, bow: 0.8 });
const FRONT_LINE = nib(FRONT, 2.8, 3);

/**
 * A deck in its tuck box, with what it's about on the front. The box is as deep as the
 * deck has cards, and it is open, its cards standing out, when it's the one on the table.
 */
export function TuckBox({
  deckId,
  cards,
  art,
  open,
  className,
  emblem = "h-9 w-9",
}: {
  deckId: string;
  cards: number;
  art: InkDrawing;
  open: boolean;
  className?: string;
  /** The drawing's size on the front. */
  emblem?: string;
}) {
  const d = boxDepth(cards);
  const rise = d * 0.62;
  const x2 = X + W;
  const side = `M${x2} ${TOP}L${r1(x2 + d)} ${r1(TOP - rise)}L${r1(x2 + d)} ${r1(FOOT - rise)}L${x2} ${FOOT}Z`;
  const lid = `M${X} ${TOP}L${r1(X + d)} ${r1(TOP - rise)}L${r1(x2 + d)} ${r1(TOP - rise)}L${x2} ${TOP}Z`;
  // Open, the lid stands up behind the cards.
  const flap = `M${r1(X + d)} ${r1(TOP - rise)}L${r1(X + d + 3)} ${r1(TOP - rise - 11)}Q${r1(X + d + 4)} ${r1(TOP - rise - 14)} ${r1(X + d + 8)} ${r1(TOP - rise - 14)}L${r1(x2 + d - 8)} ${r1(TOP - rise - 14)}Q${r1(x2 + d - 4)} ${r1(TOP - rise - 14)} ${r1(x2 + d - 3)} ${r1(TOP - rise - 11)}L${r1(x2 + d)} ${r1(TOP - rise)}Z`;
  const tone = PAINT[deckId];
  const paint = tone ? `ink-fill-${tone}` : "ink-fill-warning";
  return (
    <span
      className={cn(
        "pointer-events-none relative inline-block h-[4.5rem] w-[3.6rem] shrink-0",
        className
      )}
      aria-hidden="true"
      data-tuck-box={open ? "open" : "shut"}
    >
      <svg
        viewBox="0 0 70 90"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        {open && (
          <>
            <path className="ink-fill-paper" d={flap} />
            <path className={cn("ink-paint", paint)} d={flap} />
            <path className="ink-rule ink-tone-ink" strokeWidth={2} d={flap} />
            <path
              className="ink-fill-paper"
              d={`M${X + 6} ${TOP + 4}L${X + 7} 9.6Q${X + 7} 6.6 ${X + 10} 6.6L${x2 - 5} 6.2Q${x2 - 2} 6.2 ${x2 - 2} 9.4L${x2 - 1.6} ${TOP + 4}Z`}
            />
            <path
              className="ink-rule ink-tone-ink"
              strokeWidth={2}
              d={`M${X + 6.6} ${TOP}L${X + 7} 9.6Q${X + 7} 6.6 ${X + 10} 6.6L${x2 - 5} 6.2Q${x2 - 2} 6.2 ${x2 - 2} 9.4L${x2 - 1.8} ${TOP}`}
            />
          </>
        )}
        {!open && (
          <>
            <path className="ink-fill-paper" d={lid} />
            <path className={cn("ink-tint", paint)} d={lid} />
            <path className="ink-rule ink-tone-ink" strokeWidth={2} d={lid} />
          </>
        )}
        <path className="ink-fill-paper" d={side} />
        <path className={cn("ink-paint", paint)} d={side} />
        <path className="ink-shade" d={side} />
        <path className="ink-rule ink-tone-ink" strokeWidth={2} d={side} />
        <path className="ink-fill-paper" d={FRONT} />
        <path className={cn("ink-paint", paint)} d={FRONT} style={{ opacity: 0.38 }} />
        <path className="ink-fill-ink" d={FRONT_LINE} />
        {!open && (
          <path className="ink-rule ink-tone-ink" strokeWidth={2} d="M20 24.4Q27 32 34 24.4" />
        )}
      </svg>
      <InkArt
        drawing={art}
        still
        prints
        className={cn(
          "absolute left-[38.6%] top-[62.5%] -translate-x-1/2 -translate-y-1/2",
          emblem
        )}
      />
    </span>
  );
}
