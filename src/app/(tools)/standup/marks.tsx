import { initialsOf, PersonBadge } from "@/components/ink/person-badge";
import { draftBox, nib } from "@/lib/ink/draft";
import { dot } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import type { AgeTone } from "./model";

/** How far a barrier is painted for each age a blocker's words are coloured by. */
export const AGE_LEVEL: Record<AgeTone, number> = { fresh: 1, ageing: 2, stale: 4 };

/** "Priya (PM)" is a P: what stands in brackets is her role. */
const lettersOf = (name: string) => initialsOf(name.replace(/\s*\([^)]*\)?\s*$/, "") || name);

/** Somebody at the standup, by the name written beside it. Decorative. */
export function MemberBadge({
  name,
  away = false,
  className,
}: {
  name: string;
  /** Out of today's standup: their place is kept, with nobody in it. */
  away?: boolean;
  /** Its size and text size. Default `h-7 w-7`. */
  className?: string;
}) {
  if (!away)
    return (
      <PersonBadge name={name} initials={lettersOf(name)} className={cn("h-7 w-7", className)} />
    );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-sub bg-card text-xs font-medium text-sub",
        className
      )}
    >
      {lettersOf(name)}
    </span>
  );
}

const TUBE =
  "M3.4 10.4Q2.6 6.4 6.2 5.8L27 2.8Q30.8 2.6 31.4 6.2Q31.8 10 28.4 10.8L7.6 14.2Q4 14.4 3.4 10.4Z";
const TUBE_LINE = nib(`${TUBE}M10.6 5.4L12 13.4M23.4 3.6L24.8 11.2`, 2, 3);

/** The baton one shift hands the next. Decorative. */
export function Baton({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 34 17"
      className={cn("pointer-events-none h-[17px] w-[34px] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-baton=""
    >
      <path className="ink-paint ink-fill-paper" d={TUBE} />
      <path className="ink-paint ink-fill-warning" d={TUBE} />
      <path className="ink-fill-ink" d={TUBE_LINE} />
    </svg>
  );
}

const PARTS = {
  done: { line: nib("M3 10.8Q6 12.6 7.8 16Q11 8.4 17.2 4", 2.8, 2), tone: "ink-fill-success" },
  next: {
    line: nib("M2.6 10.4L16.4 10M11.4 4.8L17 10L11.6 15.4", 2.6, 3),
    tone: "ink-fill-accent",
  },
  handover: {
    line: nib(
      "M3 13.4Q2 9.6 5 8.8L14.4 5.6Q17.6 5 18 8Q18.2 11 15.4 11.8L6.4 14.8Q3.8 15.4 3 13.4ZM7 8.2L8.4 14M13 6.2L14.4 12",
      1.7,
      4
    ),
    tone: "ink-fill-ink",
  },
  note: {
    line: nib(
      `${draftBox(3.4, 3, 13, 14, { seed: 7, r: 1.4 })}M6.6 7.8L13.4 7.6M6.6 11.4L11.4 11.4`,
      1.7,
      5
    ),
    tone: "ink-fill-ink",
  },
} as const;

/** A pen mark before a part of an update: done, next, handed over, noted. Decorative. */
export function PartMark({ part }: { part: keyof typeof PARTS }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="pointer-events-none h-4 w-4 shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      <path className={PARTS[part].tone} d={PARTS[part].line} />
    </svg>
  );
}

const COVER = draftBox(1.6, 2, 20.8, 14, { seed: 4, r: 1.6 });
const SEALED = nib(`${COVER}M2.4 3.4Q8.4 8.6 12 10.4Q15.8 8.4 21.6 3.2`, 1.7, 6);
/** As many as a tile has room for; its number carries the rest. */
const LETTERS = 12;

/**
 * An envelope for each update: sealed and in, or only the dashed place where it is still
 * to come. Twelve at most, and eight on a phone. Decorative: the number is beside it.
 */
export function Letters({ count, posted }: { count: number; posted: boolean }) {
  const n = Math.min(LETTERS, Math.max(0, count));
  return (
    <span
      className="pointer-events-none flex max-w-full flex-wrap justify-center gap-[3px] max-sm:max-w-[5.25rem] max-sm:[&>:nth-child(n+9)]:hidden"
      aria-hidden="true"
      data-letters={n}
    >
      {Array.from({ length: n }, (_, i) => (
        <svg
          key={i}
          viewBox="0 0 24 18"
          className="h-3.5 w-[1.125rem] shrink-0 sm:h-[1.125rem] sm:w-6"
          focusable="false"
        >
          {posted ? (
            <>
              <path className="ink-paint ink-fill-paper" d={COVER} />
              <path className="ink-paint ink-fill-accent" d={COVER} style={{ opacity: 0.5 }} />
              <path className="ink-fill-ink" d={SEALED} />
            </>
          ) : (
            <rect
              className="ink-rule ink-tone-sub"
              x={2}
              y={2.4}
              width={20}
              height={13.2}
              rx={1.6}
              fill="none"
              strokeWidth={1.6}
              strokeDasharray="2.6 2.4"
            />
          )}
        </svg>
      ))}
    </span>
  );
}

const PIN_HEAD = `${dot(8, 5.4)}`;
const NEEDLE = nib("M7.8 8.4L6.4 17.4", 1.7, 2);

/** The pin in today. Decorative. */
export function DayPin({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 18"
      className={cn("pointer-events-none h-[18px] w-4", className)}
      aria-hidden="true"
      focusable="false"
      data-pin=""
    >
      <path className="ink-fill-ink" d={NEEDLE} />
      <path className="ink-rule ink-tone-ink" d={PIN_HEAD} strokeWidth={10.4} />
      <path className="ink-rule ink-tone-danger" d={PIN_HEAD} strokeWidth={6.8} />
    </svg>
  );
}

const RULES = [
  "M0 3.4C26 1.8 70 4.6 100 2.6",
  "M0 2.6C34 4.4 62 1.8 100 3.4",
  "M0 3C22 4.2 74 2 100 3.8",
] as const;

/** The line ruled under a lane's name, as wide as the lane. Decorative. */
export function LaneRule({ seed = 0 }: { seed?: number }) {
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5 w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-ink"
        d={RULES[seed % RULES.length]}
        strokeWidth={1.8}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
