import type { CSSProperties, ReactNode } from "react";
import { CardArt, drawnOnly } from "@/components/ink/play-card";
import { estimateCards } from "@/lib/estimation/consensus";
import { cn } from "@/lib/utils";

/**
 * How a group sized one story: the sizes in order, a dot per person standing on
 * the size they chose, and a pen bracket from the lowest to the highest. Drawn
 * by Planning Poker (cards) and Relative Sizing (buckets). Decorative: the
 * verdict beside it says the same in words.
 */

/** The most cards a line shows side by side: they still fit a phone. */
const LINE_MAX = 11;
/** Dots people can count; more than this in one place is a bar. */
const DOTS_MAX = 10;
const STACK_PX = 54;

const PAINT: CSSProperties = {
  backgroundColor:
    "color-mix(in srgb, var(--tool-pigment, var(--pigment-accent)) 62%, var(--card))",
};
const OUTLIER: CSSProperties = {
  backgroundColor: "color-mix(in srgb, var(--pigment-danger) 70%, var(--card))",
};

export interface VoteLineLayout {
  /** The cards shown, in the deck's order, with how many played each; `gap` when some were left out just before it. */
  cards: { value: string; count: number; gap?: boolean }[];
  /** Cards that aren't a size ("?", ∞), only the ones somebody played. */
  others: { value: string; count: number }[];
  /** Places of the lowest and the highest card played, among `cards`; null for none. */
  low: number | null;
  high: number | null;
  /** Whether the deck goes on before the first card shown, and after the last. */
  before: boolean;
  after: boolean;
}

/**
 * Which part of a deck to show: all of it, or on a long deck the cards round the
 * votes. Votes too far apart for that stand side by side, with gaps between.
 */
export function voteLineLayout(
  deck: readonly string[],
  votes: readonly string[],
  max = LINE_MAX
): VoteLineLayout {
  const all = estimateCards(deck);
  const counts = new Map<string, number>();
  for (const v of votes) counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1);
  const places = all.flatMap((c, i) => (counts.has(c.trim()) ? [i] : []));
  const low = places.length ? places[0] : null;
  const high = places.length ? places[places.length - 1] : null;
  let shown = all.map((_, i) => i);
  if (all.length > max) {
    if (low === null || high === null) shown = shown.slice(0, max);
    else if (high - low < max) {
      const from = low - Math.floor((max - (high - low + 1)) / 2);
      const start = Math.max(0, Math.min(from, all.length - max));
      shown = shown.slice(start, start + max);
    } else shown = places;
  }
  return {
    cards: shown.map((place, i) => ({
      value: all[place],
      count: counts.get(all[place].trim()) ?? 0,
      ...(i > 0 && place !== shown[i - 1] + 1 ? { gap: true } : {}),
    })),
    others: Array.from(counts)
      .filter(([v]) => !all.some((c) => c.trim() === v))
      .map(([value, count]) => ({ value, count })),
    low: low === null ? null : shown.indexOf(low),
    high: high === null ? null : shown.indexOf(high),
    before: shown.length > 0 && shown[0] > 0,
    after: shown.length > 0 && shown[shown.length - 1] < all.length - 1,
  };
}

/** The people who chose one size, a dot each, or a bar to the same scale as its neighbours. */
export function VoteStack({
  count,
  most,
  outlier = false,
}: {
  count: number;
  /** The largest count beside it: it sets dots or bars, and the bars' scale. */
  most: number;
  /** The lowest or the highest of a spread: the ones to hear from. */
  outlier?: boolean;
}) {
  const paint = outlier ? OUTLIER : PAINT;
  if (most > DOTS_MAX) {
    return (
      <span
        aria-hidden="true"
        className="flex w-full items-end justify-center"
        style={{ height: STACK_PX }}
        data-stack={count}
      >
        {count > 0 && (
          <span
            className="w-3 rounded-t-[3px] border-[1.5px] border-text"
            style={{ ...paint, height: `${Math.max(8, (count / most) * 100)}%` }}
          />
        )}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      // Over five, two side by side: ten people still stand no higher than five.
      className={cn(
        "flex flex-wrap-reverse content-start justify-center gap-0.5",
        most > 5 ? "w-[1.375rem]" : "w-2.5"
      )}
      data-stack={count}
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="h-2.5 w-2.5 rounded-full border-[1.5px] border-text"
          style={paint}
        />
      ))}
    </span>
  );
}

/** How high the piles of a row stand, the largest being `most`: the room to keep for them. */
export function stackHeight(most: number): number {
  if (most > DOTS_MAX) return STACK_PX;
  return (most > 5 ? Math.ceil(most / 2) : most) * 12;
}

/** A pen bracket under places `from` to `to` of a row of `grid` columns. */
export function SpanBracket({ from, to, row }: { from: number; to: number; row?: number }) {
  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      className="pointer-events-none h-2.5 w-full overflow-visible"
      style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: row }}
      aria-hidden="true"
      focusable="false"
      data-span={`${from}-${to}`}
    >
      <path
        className="ink-rule ink-tone-ink"
        d="M3 1.2Q2.4 7.4 4.4 7.8Q48 9.2 95.6 7.6Q97.6 7.2 97 1"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function VoteLine({
  deck,
  votes,
  spread = false,
  className,
}: {
  /** The whole deck, in its order. */
  deck: readonly string[];
  /** The cards played. */
  votes: readonly string[];
  /** The votes are far apart: the lowest and highest are the ones to hear from. */
  spread?: boolean;
  className?: string;
}) {
  const { cards, others, low, high, before, after } = voteLineLayout(deck, votes);
  if (cards.length === 0) return null;
  const all = [...cards, ...others];
  const most = Math.max(...all.map((c) => c.count));
  // A word needs a wide card, and a line has room for a few of those: more stay blank.
  const isWord = (value: string) => !drawnOnly(value) && value.trim().length > 3;
  const lettered = all.filter((c) => isWord(c.value)).length <= 6;

  const columns: string[] = [];
  const parts: ReactNode[] = [];
  const onward = () => {
    columns.push(EDGE);
    parts.push(<Onward key={`on-${columns.length}`} at={columns.length} />);
  };
  const place = ({ value, count }: { value: string; count: number }, outlier: boolean) => {
    const word = isWord(value);
    columns.push(word && lettered ? WORD_COLUMN : COLUMN);
    parts.push(
      <span
        key={`card-${columns.length}`}
        className="flex min-w-0 flex-col items-center justify-end gap-[3px]"
        style={{ gridColumn: columns.length, gridRow: 1 }}
      >
        <VoteStack count={count} most={most} outlier={outlier} />
        <span
          className={cn(
            "relative flex h-9 w-full items-center justify-center overflow-hidden rounded-[0.3rem] border-[1.5px] font-data text-xs leading-none",
            word && lettered ? "max-w-[4.6rem] px-1" : "max-w-[1.65rem]",
            count > 0
              ? "border-text bg-card font-bold text-text"
              : "border-border bg-transparent text-sub"
          )}
        >
          {count > 0 && <CardArt value={value} />}
          {!(word && !lettered) && !(count > 0 && drawnOnly(value)) && (
            <span className="relative min-w-0 truncate">{value}</span>
          )}
        </span>
      </span>
    );
    return columns.length;
  };

  if (before) onward();
  const at = cards.map((c, i) => {
    if (c.gap) onward();
    return place(c, spread && c.count > 0 && (i === low || i === high));
  });
  if (after) onward();
  if (others.length > 0) {
    if (!after) columns.push(EDGE);
    others.forEach((c) => place(c, false));
  }
  return (
    <div
      aria-hidden="true"
      data-vote-line=""
      className={cn("grid items-end gap-x-[3px] gap-y-1", className)}
      style={{ gridTemplateColumns: columns.join(" ") }}
    >
      {parts}
      {low !== null && high !== null && high > low && (
        <SpanBracket from={at[low] - 1} to={at[high] - 1} row={2} />
      )}
    </div>
  );
}

const COLUMN = "minmax(0,2.25rem)";
const WORD_COLUMN = "minmax(0,5rem)";
/** One narrow column: room for "the deck goes on", or a space before "?". */
const EDGE = "0.875rem";

/** Cards of the deck that aren't shown. */
function Onward({ at }: { at: number }) {
  return (
    <span className="flex h-9 items-center" style={{ gridColumn: at, gridRow: 1 }}>
      <span className="w-full border-t-2 border-dotted border-sub" />
    </span>
  );
}

const PLACES = 60;

/**
 * One earlier round in a line of text: where its lowest and highest card lay on
 * the whole deck, so rounds under each other show the votes closing in.
 */
export function SpanLine({
  deck,
  votes,
  className,
}: {
  deck: readonly string[];
  votes: readonly string[];
  className?: string;
}) {
  const { low, high } = voteLineLayout(deck, votes, Infinity);
  const cards = estimateCards(deck).length;
  const x = (i: number) => 4 + (cards > 1 ? (i / (cards - 1)) * (PLACES - 8) : (PLACES - 8) / 2);
  return (
    <svg
      viewBox={`0 0 ${PLACES} 12`}
      className={cn("inline-block h-3 w-[3.75rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-span={low === null || high === null ? "" : `${low}-${high}`}
    >
      <path
        className="ink-rule ink-tone-sub"
        d={`M2 9.2Q28 8.4 ${PLACES - 2} 9`}
        strokeWidth={1.2}
      />
      {low !== null && high !== null && (
        <>
          {high > low && (
            <path
              className="ink-rule ink-tone-ink"
              d={`M${x(low)} 6V3H${x(high)}V6`}
              strokeWidth={1.6}
            />
          )}
          {Array.from(new Set([low, high])).map((i) => (
            <circle key={i} className="ink-fill-ink" cx={x(i)} cy={9} r={2.4} />
          ))}
        </>
      )}
    </svg>
  );
}
