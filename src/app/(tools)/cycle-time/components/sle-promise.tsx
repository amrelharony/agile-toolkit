import { turnOf } from "@/components/ink/heading-icon";
import { Tally } from "@/components/ink/tally";
import { nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";

/** One card for every 5%. */
const CARDS = 20;

/** How many of the twenty cards a share fills. */
export const promisedCards = (pct: number): number =>
  Math.max(0, Math.min(CARDS, Math.round((pct / 100) * CARDS)));

const FACE = disc(40, 46, 30);
const RIM = nib(ring(40, 46, 30, 30, -2.2, 0.2), 3, 4);
const CROWN = "M34 5.4L46 5.2M40 6L40 15M64.4 18.6L68 22.4";
const HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  .map((h) => {
    const a = (h / 12) * 2 * Math.PI;
    return dot(40 + Math.sin(a) * 25, 46 - Math.cos(a) * 25);
  })
  .join("");

/**
 * The service level expectation as a promise on a card: the sentence, the share
 * of twenty cards it is kept for, and the days on a clock. The sentence is the
 * promise; the rest only shows it.
 */
export function SlePromise({ pct, days, label }: { pct: number; days: number; label: string }) {
  return (
    <div
      className="taped flex flex-col items-center gap-x-6 gap-y-4 rounded-xl border border-border bg-surface p-5 sm:flex-row sm:justify-between"
      style={turnOf("sle", 5)}
    >
      <div className="min-w-0 text-center sm:text-left">
        <p className="mb-1 text-sm text-sub">Service level expectation</p>
        <p className="text-2xl font-data font-bold text-text">
          <span className="text-accent">{pct}%</span> of items finish within{" "}
          <span className="text-accent-green">{label}</span>
        </p>
        <Tally
          shape="slip"
          count={promisedCards(pct)}
          of={CARDS}
          tone="success"
          className="mt-3 inline-grid grid-cols-10 gap-0.5 sm:gap-1"
          itemClassName="h-5 w-5 sm:h-6 sm:w-6"
        />
      </div>
      <span className="relative block h-28 w-[6.25rem] shrink-0" aria-hidden="true">
        <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full" focusable="false">
          <path className="ink-shade" d={FACE} transform="translate(2.4 2.6)" />
          <path className="ink-paint ink-fill-paper" d={FACE} />
          <path className="ink-tint ink-fill-success" d={FACE} />
          <path className="ink-rule ink-tone-sub" d={HOURS} strokeWidth={2.4} />
          <path className="ink-fill-ink" d={RIM} />
          <path className="ink-rule ink-tone-ink" d={CROWN} strokeWidth={4.4} />
        </svg>
        <span className="absolute inset-x-0 top-[57%] -translate-y-1/2 whitespace-pre-line text-center font-data text-xs leading-tight text-text first-line:text-2xl first-line:font-bold">
          {`${days}\n${days === 1 ? "day" : "days"}`}
        </span>
      </span>
    </div>
  );
}
