import { CardBack } from "@/components/ink/play-card";
import { draftBox, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { PEN_DIGITS } from "./digits";

const CARD = draftBox(2, 2, 60, 86, { seed: 5, r: 8 });
const CARD_LINE = nib(CARD, 2.4, 3);
const LINES = nib("M14 58L50 57.4M14 66.4L46 66M14 74.8L40 74.6", 2, 6);
const SEAL = disc(32, 45, 21);
const SEAL_LINE = nib(ring(32, 45, 21, 21, -2, 0.2), 2.2, 4);
const MASK =
  "M15 40.6Q23.6 35.4 32 39.6Q40.4 35.4 49 40.6Q50.4 52 41.6 53.4Q35.6 53.6 32 48Q28.4 53.6 22.4 53.4Q13.6 52 15 40.6Z";
const MASK_LINE = nib(MASK, 2.2, 7);
const EYES =
  "M20.6 45.4Q24 41.6 28 45.6Q24.2 48.4 20.6 45.4ZM36 45.6Q40 41.6 43.4 45.4Q39.8 48.4 36 45.6Z";
const EYE_LINES = nib(EYES, 1.7, 2);

/**
 * One of a teller's three statements, as a card on the table: face up with its
 * number, or turned over with a mask on it once it is shown to be the lie. While
 * the lie is hidden all three lie face up, so nothing gives it away. Decorative.
 */
export function StatementCard({
  number,
  lie,
  className,
}: {
  number: 1 | 2 | 3;
  /** It is the lie, and the lie is being shown. */
  lie: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 90"
      className={cn("pointer-events-none h-[3.75rem] w-auto shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-card={lie ? "lie" : number}
    >
      <path className="ink-paint ink-fill-paper" d={CARD} />
      {lie ? (
        <>
          <svg x={2} y={2} width={60} height={86}>
            <CardBack />
          </svg>
          <path className="ink-paint ink-fill-paper" d={SEAL} />
          <path className="ink-fill-ink" d={SEAL_LINE} />
          <path className="ink-paint ink-fill-plum" d={MASK} />
          <path className="ink-fill-ink" d={MASK_LINE} />
          <path className="ink-paint ink-fill-paper" d={EYES} />
          <path className="ink-fill-ink" d={EYE_LINES} />
        </>
      ) : (
        <>
          <path
            className="ink-fill-ink"
            d={PEN_DIGITS[number - 1]}
            transform="translate(-10 -40) scale(1.75)"
          />
          <path className="ink-fill-sub" d={LINES} />
        </>
      )}
      <path className="ink-fill-ink" d={CARD_LINE} />
    </svg>
  );
}
