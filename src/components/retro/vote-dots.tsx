import type { CSSProperties } from "react";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * Votes as the dots people stick on a card: the retro's cards and the
 * premortem's causes. Decorative: the number is written beside them.
 */

const STUCK: CSSProperties = { opacity: 0.75 };
const STICKER_PAINT: CSSProperties = {
  ...STUCK,
  fill: "var(--tool-pigment, var(--pigment-accent))",
};

/** Dots a card shows; past that the number on its button says the rest. */
export const VOTE_DOTS = 8;
/** The most one row has: a cause's, on a slip as wide as a phone. */
export const ROW_DOTS = 20;
const STEP = 13;
const ASKEW = [0, 0.7, -0.5, 0.4, -0.7, 0.6, -0.2, 0.5];

/** Each dot of a row, stuck on a little askew. */
const DOTS = Array.from({ length: ROW_DOTS }, (_, i) => {
  const y = 7 + ASKEW[i % ASKEW.length];
  return {
    disc: disc(7 + i * STEP, y, 5),
    rim: nib(ring(7 + i * STEP, y, 5.2, 5.1, -2.2 + i * 0.6, 0.3), 1.5, i + 2),
  };
});
const joined = (part: "disc" | "rim", from: number, to: number) =>
  DOTS.slice(from, to)
    .map((dot) => dot[part])
    .join("");

const whole = (n: number, most: number) => Math.max(0, Math.min(most, Math.floor(n) || 0));

/**
 * A card's votes as sticky dots across its lower edge, one a vote up to `most`.
 * While people vote, `mine` of them are the voter's own, in the tool's paint.
 */
export function VoteDots({
  votes,
  mine,
  most = VOTE_DOTS,
  tone,
  large = false,
  className,
}: {
  votes: number;
  mine?: number;
  /** Up to `ROW_DOTS`. */
  most?: number;
  /** Their paint, on a card that is the tool's own colour. */
  tone?: InkTone;
  /** For a screen read across a room. */
  large?: boolean;
  /** Where on the card, when not at the right of its lower edge. */
  className?: string;
}) {
  const n = whole(votes, Math.min(most, ROW_DOTS));
  if (n === 0) return null;
  const own = mine === undefined ? n : whole(mine, n);
  return (
    <svg
      viewBox={`0 0 ${n * STEP + 1} 14`}
      style={{ width: (n * STEP + 1) * (large ? 2 : 1) }}
      className={cn(
        "pointer-events-none absolute right-3",
        large ? "-bottom-3.5 h-7" : "-bottom-[0.4375rem] h-3.5",
        className
      )}
      aria-hidden="true"
      focusable="false"
      data-vote-dots={`${own}/${n}`}
    >
      <path className="ink-paint ink-fill-paper" d={joined("disc", 0, n)} />
      {own > 0 && (
        <>
          <path
            className={cn("ink-paint", tone && `ink-fill-${tone}`)}
            d={joined("disc", 0, own)}
            style={tone ? STUCK : STICKER_PAINT}
          />
          {/* High contrast has no paint: there the voter's own are solid. */}
          {mine !== undefined && (
            <path className="hidden ink-fill-ink [.hc_&]:inline" d={joined("disc", 0, own)} />
          )}
          <path className="ink-fill-ink" d={joined("rim", 0, own)} />
        </>
      )}
      {own < n && <path className="ink-fill-sub" d={joined("rim", own, n)} />}
    </svg>
  );
}

const STICKER = { disc: disc(8, 8, 5.8), rim: nib(ring(8, 8, 6, 5.9, -2.2, 0.3), 1.8, 3) };

/** One dot from the sheet of stickers, on the button that sticks it. */
export function VoteDot({ painted, className }: { painted: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("h-4 w-4 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      {painted && <path className="ink-paint" d={STICKER.disc} style={STICKER_PAINT} />}
      <path className="fill-current" d={STICKER.rim} />
    </svg>
  );
}

/**
 * Someone's votes as their strip of stickers: the ones still on it, then a dotted
 * place for each they have stuck on a card. The number is written beside it.
 */
export function VoteStrip({
  left,
  of,
  className,
}: {
  left: number;
  of: number;
  className?: string;
}) {
  const places = whole(of, 20);
  const there = whole(left, places);
  return (
    <span
      className={cn("pointer-events-none inline-flex flex-wrap items-center gap-0.5", className)}
      aria-hidden="true"
      data-votes-left={`${there}/${places}`}
    >
      {Array.from({ length: places }, (_, i) =>
        i < there ? (
          <VoteDot key={i} painted className="text-text" />
        ) : (
          <svg key={i} viewBox="0 0 16 16" className="h-4 w-4 shrink-0" focusable="false">
            <path
              className="ink-rule ink-tone-sub"
              d={STICKER.disc}
              strokeWidth={1.3}
              strokeDasharray="2.1 2.4"
            />
          </svg>
        )
      )}
    </span>
  );
}
