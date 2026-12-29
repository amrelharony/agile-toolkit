import { InkArrow } from "@/components/ink/diagram";
import { MapDot } from "@/components/ink/map-dot";
import { MoodFace, type MoodLevel } from "@/components/ink/mood-face";
import { initialsOf } from "@/components/ink/person-badge";
import { cn } from "@/lib/utils";
import { SENTIMENT_LABEL, SENTIMENT_RANK, type Sentiment, type Stakeholder } from "./model";

/**
 * A dot's look for a sentiment, as theme tokens (never a hex). The strong ones
 * are painted full, the mild ones a thin coat with dark letters, so supporter
 * and champion differ in more than a shade of green.
 */
const SENTIMENT_DOT: Record<Sentiment, string> = {
  champion: "bg-success",
  supporter: "bg-[color-mix(in_srgb,var(--pigment-success)_40%,var(--card))] text-text",
  neutral: "bg-sub",
  skeptic: "bg-[color-mix(in_srgb,var(--pigment-warning)_40%,var(--card))] text-text",
  blocker: "bg-danger",
};
/** Nobody has said: a dashed ring, without the inked one. */
const UNRATED_DOT = "border-2 border-dashed border-sub bg-card text-text before:hidden";

export const sentimentDot = (sentiment: Sentiment | null) =>
  sentiment ? SENTIMENT_DOT[sentiment] : UNRATED_DOT;

/** Somebody's dot as the map has it, before their name in a list. Decorative. */
export function StakeholderDot({
  stakeholder: s,
  className,
}: {
  stakeholder: Pick<Stakeholder, "name" | "currentSentiment">;
  className?: string;
}) {
  return (
    <MapDot className={cn(sentimentDot(s.currentSentiment), className)}>
      {initialsOf(s.name)}
    </MapDot>
  );
}

const faceOf = (sentiment: Sentiment) => (SENTIMENT_RANK[sentiment] + 1) as MoodLevel;

/**
 * A sentiment's face on the paint its dots have on the map, so one colour means
 * one thing on the whole page.
 */
function SentimentFace({ sentiment, className }: { sentiment: Sentiment; className?: string }) {
  return (
    <span
      className={cn(
        "ink-dot inline-block h-7 w-7 shrink-0 rounded-full text-bg",
        sentimentDot(sentiment),
        className
      )}
      data-mark=""
      aria-hidden="true"
    >
      {/* The dot has a rim of its own: the face's falls outside this circle. */}
      <span className="grid h-full w-full place-items-center overflow-hidden rounded-full">
        <MoodFace level={faceOf(sentiment)} lines className="h-[136%] w-[136%]" />
      </span>
    </span>
  );
}

/** A sentiment in the legend: the paint of its dots on the map, with its face. */
export function SentimentMark({ sentiment }: { sentiment: Sentiment | null }) {
  if (!sentiment) return <MapDot className={cn(UNRATED_DOT, "h-5 w-5")} />;
  return <SentimentFace sentiment={sentiment} className="h-6 w-6" />;
}

/** Blocker to champion, the way the steps are counted. */
const RAIL = (Object.keys(SENTIMENT_RANK) as Sentiment[]).sort(
  (a, b) => SENTIMENT_RANK[a] - SENTIMENT_RANK[b]
);

/** A face's place on the rail, and the arrow's lane over it, in pixels. */
const CELL = 40;
const LANE = 14;

/**
 * Where the arrow runs along the rail: from the middle of the face now to the
 * middle of the one needed. None on target, or while either is not set.
 */
export function gapArrow(
  now: Sentiment | null,
  need: Sentiment | null
): { from: number; to: number } | null {
  if (!now || !need || now === need) return null;
  const middle = (s: Sentiment) => (SENTIMENT_RANK[s] + 0.5) * CELL;
  return { from: middle(now), to: middle(need) };
}

/**
 * How somebody feels and how you need them to, on one rail of five faces from
 * blocker to champion: a full ring on the face now, a dashed one on the face
 * needed, and an arrow over them as long as the gap. Decorative: both are
 * written beside it.
 */
export function SentimentRail({
  now,
  need,
  small = false,
  className,
}: {
  now: Sentiment | null;
  need: Sentiment | null;
  /** For a table's row: three fifths of the size, without the scale's ends. */
  small?: boolean;
  className?: string;
}) {
  const arrow = gapArrow(now, need);
  return (
    <span
      className={cn(
        "pointer-events-none shrink-0",
        small ? "inline-block w-[7.5rem] print:w-20" : "block w-[12.5rem]",
        className
      )}
      aria-hidden="true"
      data-rail={`${now ?? "none"}>${need ?? "none"}`}
    >
      <svg
        viewBox={`0 0 ${CELL * RAIL.length} ${LANE}`}
        className="block h-auto w-full"
        focusable="false"
      >
        {arrow && (
          <InkArrow
            from={[arrow.from, LANE / 2]}
            to={[arrow.to, LANE / 2]}
            width={small ? 3.4 : 2.4}
            head={small ? 10 : 8}
            seed={7}
          />
        )}
      </svg>
      <span className="grid grid-cols-5">
        {RAIL.map((s) => (
          <span
            key={s}
            className={cn("relative grid place-items-center", small ? "h-7" : "h-10")}
            data-step={s}
          >
            <SentimentFace
              sentiment={s}
              className={cn(
                // Paper's table has less room: smaller, and still a face to a place.
                small ? "h-4 w-4 print:h-3 print:w-3" : "h-6 w-6",
                s !== now && s !== need && "opacity-40"
              )}
            />
            {s === now && (
              <span
                className={cn(
                  "absolute rounded-full border-2 border-text",
                  small ? "h-6 w-6 print:h-[1.125rem] print:w-[1.125rem]" : "h-9 w-9"
                )}
              />
            )}
            {s === need && (
              <span
                className={cn(
                  "absolute rounded-full border-2 border-dashed border-accent",
                  // Where they already are, the one ring stands round the other.
                  small ? "h-6 w-6 print:h-[1.125rem] print:w-[1.125rem]" : "h-9 w-9",
                  s === now &&
                    (small
                      ? "h-[1.875rem] w-[1.875rem] print:h-[1.375rem] print:w-[1.375rem]"
                      : "h-11 w-11")
                )}
              />
            )}
          </span>
        ))}
      </span>
      {!small && (
        <span className="mt-1 flex justify-between text-xs text-sub">
          <span>{SENTIMENT_LABEL.blocker}</span>
          <span>{SENTIMENT_LABEL.champion}</span>
        </span>
      )}
    </span>
  );
}
