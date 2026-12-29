import { CardArt, cardLevel } from "@/components/ink/play-card";
import { nib } from "@/lib/ink/draft";
import { ring, turn } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

/**
 * A card of the scale as Planning Poker deals it: the wash stands higher, or the
 * shirt is bigger, the larger the size. The value is the card's own text. In a
 * narrow box (a container's 18 rem) the card is smaller.
 */
export function ScaleCard({ value, turned }: { value: string; turned: boolean }) {
  const numbered = cardLevel(value) !== null;
  return (
    <div
      className={cn(
        "relative flex h-[90px] w-16 shrink-0 items-center justify-center rounded-[9px] border-2 border-text/70 bg-card @[18rem]:h-[124px] @[18rem]:w-[88px]",
        numbered && "play-index",
        turned ? "rotate-1" : "-rotate-1"
      )}
      data-index={value}
    >
      <CardArt value={value} />
      <span
        className={cn(
          "relative font-data font-bold leading-none text-text",
          numbered ? "text-2xl @[18rem]:text-4xl" : "text-base @[18rem]:text-xl"
        )}
      >
        {value}
      </span>
    </div>
  );
}

/** The card a sum comes out at, or the place where none goes. Its value is in the words beside it. */
export function AnswerCard({ value }: { value: string | null }) {
  if (value === null) {
    return (
      <span
        className="h-[68px] w-12 shrink-0 rounded-[9px] border-2 border-dashed border-sub"
        data-answer=""
      />
    );
  }
  return (
    <span
      className="relative flex h-[68px] w-12 shrink-0 items-center justify-center rounded-[9px] border-2 border-accent bg-card"
      data-answer={value}
    >
      <CardArt value={value} selected />
      <span className="relative font-data text-lg font-bold leading-none text-accent">{value}</span>
    </span>
  );
}

const HEAD =
  "M5.4 3.2Q5.2 1.8 6.8 1.8L15 1.6Q16.6 1.6 16.6 3Q16.6 4.6 15 4.8L6.8 5Q5.4 4.8 5.4 3.2Z";
const BODY = "M7.4 5L14.6 4.8L15.4 11.4L6.8 11.6Z";
const COLLAR =
  "M3.2 14.2Q3.4 11.4 7 11.4L15.2 11.2Q18.8 11.2 18.8 14Q18.8 15 17.4 15L4.6 15.2Q3.2 15.2 3.2 14.2Z";
const NEEDLE = "M11 15L11.2 24.6";

const pin = (deg: number) => {
  const at = (d: string) => turn(d, deg, 11, 13);
  return {
    paint: at(`${HEAD}${BODY}${COLLAR}`),
    line: [HEAD, BODY, COLLAR, NEEDLE].map((d, i) => nib(at(d), 1.9, i + 2)).join(""),
  };
};
const PINS = { in: pin(16), loose: pin(78), out: pin(16) };

/**
 * The pin of a reference story: stuck in its card, come loose when the story no
 * longer is that size (the words beside it say so), or still unpainted, for one
 * that could be pinned.
 */
export function StoryPin({ state }: { state: keyof typeof PINS }) {
  const { paint, line } = PINS[state];
  return (
    <svg
      viewBox="0 0 22 26"
      className="pointer-events-none mt-0.5 h-[26px] w-[22px] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-pin={state}
    >
      {state !== "out" && (
        <path
          className={cn("ink-paint", state === "in" ? "ink-fill-accent" : "ink-fill-warning")}
          d={paint}
        />
      )}
      <path className={state === "out" ? "ink-fill-sub" : "ink-fill-ink"} d={line} />
    </svg>
  );
}

const RING = nib(ring(20, 20, 17.4, 17.2, -2.2, 0.35), 2.6, 4);

/**
 * How long the stories of one size took, on a tube of days that is the same length
 * for every size: a bar from the shortest to the longest, and a small card with the
 * points at the typical one. Under each other the cards step to the right as long as
 * bigger means longer; one that doesn't is ringed. Decorative: the table says it all.
 */
export function DaysTube({
  points,
  shortest,
  typical,
  longest,
  scale,
  stuck,
  className,
}: {
  points: number;
  shortest: number;
  typical: number;
  longest: number;
  /** The days a full tube holds. */
  scale: number;
  /** Not slower than the size before it. */
  stuck: boolean;
  className?: string;
}) {
  const at = (days: number) => `${r1((days / scale) * 100)}%`;
  return (
    <span
      className={cn("relative mx-3.5 h-8 min-w-0", className)}
      aria-hidden="true"
      data-days={points}
    >
      {/* The tube's own rim stands outside the days it holds. */}
      <span className="meter absolute -inset-x-[3px] top-1/2 h-2.5 w-auto -translate-y-1/2" />
      <span
        className="absolute top-1/2 h-1.5 min-w-1 -translate-y-1/2 rounded-sm bg-accent"
        style={{ left: at(shortest), width: at(longest - shortest) }}
      />
      <span
        className="absolute top-1/2 flex h-7 min-w-[1.375rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[4px] border-[1.5px] border-text bg-card px-0.5 font-data text-xs font-bold leading-none text-text"
        style={{ left: at(typical) }}
      >
        {points}
        {stuck && (
          <svg
            viewBox="0 0 40 40"
            className="pointer-events-none absolute -inset-x-2.5 -inset-y-1.5 h-10 w-[calc(100%+1.25rem)]"
            preserveAspectRatio="none"
            focusable="false"
            data-stuck=""
          >
            <path className="ink-fill-danger" d={RING} />
          </svg>
        )}
      </span>
    </span>
  );
}
