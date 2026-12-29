import { InkArt } from "@/components/ink/ink-art";
import { Initials, PersonBadge, initialsOf } from "@/components/ink/person-badge";
import { GROUP_OF_PEOPLE } from "@/lib/ink/drawings/options/raci";
import type { InkTone } from "@/lib/ink/types";
import type { RaciLetter } from "@/lib/stores/workspace-types";
import { RACI_LOAD } from "@/lib/raci/model";
import { cn } from "@/lib/utils";

/**
 * Each letter in a shape of its own, so a cell can be read without its colour: a
 * block of work, a shield for the one who answers for it, a balloon for the one
 * who is asked, an envelope for the one who is told. On a 32-unit square.
 */
const SHAPE: Record<RaciLetter, { d: string; fold?: string; paint: InkTone }> = {
  R: {
    d: "M4.6 5.2Q16 4.4 27.2 4.8Q27.9 16 27.2 27.2Q16 27.8 4.4 27.2Q3.8 16 4.6 5.2Z",
    paint: "accent",
  },
  A: {
    d: "M4 6.4Q11.4 6.8 16 3Q20.8 6.8 28 6.2Q29.8 22 16.1 29.6Q2.4 22.4 4 6.4Z",
    paint: "plum",
  },
  C: {
    d: "M16.2 3.8Q29.2 4 29 15Q28.8 25.2 16.8 25.4L10.2 30.2L10.8 24.8Q3 22.6 3.1 14.6Q3.4 4 16.2 3.8Z",
    paint: "moss",
  },
  I: {
    d: "M3 6.4Q16 5.8 29 6.2Q29.7 16 29 25.8Q16 26.4 2.8 25.8Q2.2 16 3 6.4Z",
    fold: "M3.4 7L9.8 12.6M28.6 6.8L22.2 12.6M3.4 25.2L9.4 19.8M28.6 25.2L22.6 19.8",
    paint: "wood",
  },
};

/** One letter on its shape: painted and inked where it is held, a pencil outline where it isn't. */
export function LetterMark({
  letter,
  on,
  className,
}: {
  letter: RaciLetter;
  on: boolean;
  /** Its size. Default `h-7 w-7`. */
  className?: string;
}) {
  const { d, fold, paint } = SHAPE[letter];
  return (
    <span
      className={cn(
        "relative isolate inline-flex h-7 w-7 shrink-0 items-center justify-center font-data text-xs",
        on ? "font-bold text-text" : "font-medium text-sub",
        className
      )}
    >
      <svg
        viewBox="0 0 32 32"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        {on && <path className="ink-paint ink-fill-paper" d={d} />}
        {on && <path className={`ink-tint ink-fill-${paint}`} d={d} style={{ opacity: 0.6 }} />}
        <path
          className={cn("ink-rule", on ? "ink-tone-ink" : "ink-tone-sub opacity-30")}
          d={d}
          strokeWidth={on ? 2.3 : 1.4}
        />
        {on && fold && <path className="ink-rule ink-tone-ink" d={fold} strokeWidth={1.6} />}
      </svg>
      {letter}
    </span>
  );
}

/** Whose column it is: a person's initials, three heads for a group, a dashed ring for one who left. */
export function RoleFace({
  name,
  kind,
  className,
}: {
  name: string;
  kind: "person" | "left" | "group";
  className?: string;
}) {
  if (kind === "group") {
    return (
      <InkArt
        drawing={GROUP_OF_PEOPLE}
        still
        prints
        className={cn("h-9 w-9 shrink-0", className)}
      />
    );
  }
  if (kind === "left") {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-warning bg-card text-xs font-semibold text-sub",
          className
        )}
      >
        <Initials>{initialsOf(name)}</Initials>
      </span>
    );
  }
  return <PersonBadge name={name} className={cn("h-9 w-9", className)} />;
}

/** The room a role's letters have in the table, in px, and the most one letter takes of it. */
const ROOM = 72;
const EACH = 15;
/** The space before the ones over the limit; it comes off the gap before the number. */
const APART = 5;

/** The most activities one role may be Accountable for, or null while there are too few to say. */
export const accountableLimit = (activities: number): number | null =>
  activities < RACI_LOAD.minActivitiesForShare
    ? null
    : Math.floor(activities * RACI_LOAD.maxAccountableShare);

/**
 * How many of a letter one role holds, as that many of its shapes in a row. They
 * all have one scale, `most`, so the rows of the table can be compared; where the
 * room is too small for shapes they are plain blocks. The ones over `limit` stand
 * a little apart, in the colour of the check that names them.
 */
export function LetterRow({
  letter,
  count,
  most,
  limit = null,
}: {
  letter: RaciLetter;
  count: number;
  /** The most any role holds of any letter. */
  most: number;
  limit?: number | null;
}) {
  const each = Math.min(EACH, ROOM / Math.max(most, 1));
  const width = each * most;
  const { d, paint } = SHAPE[letter];
  const shapes = each >= 9;
  const over = limit !== null && count > limit;
  const tooMany = (i: number) => limit !== null && i >= limit;
  const at = (i: number) => i * each + (tooMany(i) ? APART : 0);
  const paintOf = (i: number) => (tooMany(i) ? "warning" : paint);
  return (
    <svg
      width={Math.round(width * 10) / 10}
      height={20}
      viewBox={`0 -2 ${width} 20`}
      className="pointer-events-none shrink-0 overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-letters={`${letter} ${count}${over ? ` over ${limit}` : ""}`}
    >
      {Array.from({ length: count }, (_, i) =>
        shapes ? (
          <g key={i} transform={`translate(${at(i)} ${(18 - each) / 2}) scale(${(each - 2) / 32})`}>
            <path className={`ink-paint ink-fill-${paintOf(i)}`} d={d} style={{ opacity: 0.85 }} />
            {/* High contrast draws no paint: there the ones over the limit are filled in ink. */}
            {tooMany(i) && <path className="hidden ink-fill-warning [.hc_&]:inline" d={d} />}
            <path className="ink-rule ink-tone-ink" d={d} strokeWidth={3.4} />
          </g>
        ) : (
          <rect
            key={i}
            className={`ink-fill-${paintOf(i)}`}
            x={at(i)}
            y={3}
            width={each > 3 ? each - 1 : each}
            height={10}
          />
        )
      )}
    </svg>
  );
}
