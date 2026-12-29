import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { Initials, PersonBadge, initialsOf } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import type { SkillColumn, SkillCoverage } from "@/lib/skills/coverage";
import { nib } from "@/lib/ink/draft";
import { FROM_OUTSIDE } from "@/lib/ink/drawings/options/skills-matrix";
import { star } from "@/lib/ink/drawings/people";
import { ring } from "@/lib/ink/pen";
import type { SkillProficiency } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * What the matrix draws beside its words: the circle a level fills by quarters,
 * the people over the columns, and who teaches whom. All decorative: the level's
 * name, the person's and the pair's sentence are always written next to them.
 */

const R = 16;
const RIM = nib(ring(20, 20, R, R, -2.2, 0.3), 2.4, 3);
const CROSS = `M20 ${20 - R}L20 ${20 + R}M${20 - R} 20L${20 + R} 20`;
const CIRCLE = `M20 ${20 - R}A${R} ${R} 0 1 1 20 ${20 + R}A${R} ${R} 0 1 1 20 ${20 - R}Z`;
/** The filled part, clockwise from the top: a quarter a level. */
const FILLED: Record<SkillProficiency, string | null> = {
  0: null,
  1: `M20 20L20 ${20 - R}A${R} ${R} 0 0 1 ${20 + R} 20Z`,
  2: `M20 20L20 ${20 - R}A${R} ${R} 0 0 1 20 ${20 + R}Z`,
  3: `M20 20L20 ${20 - R}A${R} ${R} 0 1 1 ${20 - R} 20Z`,
  4: CIRCLE,
};
const STAR = star(20, 20.8, 9.4, 4);

/**
 * A level as a circle cut in four and filled by the quarter: None empty, Expert
 * full with a star. Not rated is a dashed ring with nothing in it to count.
 */
export function LevelMark({
  level,
  className,
}: {
  level: SkillProficiency | null;
  /** Its size. Default `h-9 w-9`. */
  className?: string;
}) {
  const filled = level === null ? null : FILLED[level];
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("pointer-events-none h-9 w-9 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-level={level ?? "none"}
    >
      {level === null ? (
        <path
          className="ink-rule ink-tone-sub"
          d={CIRCLE}
          strokeWidth={2}
          strokeDasharray="4.4 4"
        />
      ) : (
        <>
          <path className="fill-card" d={CIRCLE} />
          {level < 4 && <path className="ink-rule ink-tone-sub" d={CROSS} strokeWidth={1.2} />}
          {filled && <path className="fill-accent" d={filled} />}
          <path className="ink-fill-ink" d={RIM} />
          {level === 4 && <path className="fill-card" d={STAR} />}
        </>
      )}
    </svg>
  );
}

/** A person of the matrix; dashed for somebody who isn't on the team, or who has left. */
export function PersonMark({
  person,
  className,
}: {
  person: Pick<SkillColumn, "name" | "onRoster"> | undefined;
  className?: string;
}) {
  if (person?.onRoster) return <PersonBadge name={person.name} className={className} />;
  return (
    <span
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-sub bg-card text-xs font-semibold text-sub",
        className
      )}
      aria-hidden="true"
    >
      <Initials>{person ? initialsOf(person.name) : "?"}</Initials>
    </span>
  );
}

/** More places than this don't fit a line of the skill's column. */
const MOST_HEADS = 8;

/** The people a target asks for, one by one: who is there, and who is still missing. */
export function TargetHeads({ c }: { c: Pick<SkillCoverage, "atTarget" | "target"> }) {
  if (!c.target) return null;
  if (c.target > MOST_HEADS) {
    return <Meter small value={Math.min(c.atTarget, c.target)} max={c.target} className="w-24" />;
  }
  return <Tally shape="head" count={c.atTarget} of={c.target} itemClassName="h-5 w-5" />;
}

/**
 * Who teaches whom: the mentor, an arrow with the level it leads to, and the
 * learner. Help from outside comes in by the door.
 */
export function PairPicture({
  mentor,
  learner,
  outside,
  level,
  done = false,
}: {
  mentor?: SkillColumn;
  learner?: SkillColumn;
  /** No mentor on the team. */
  outside: boolean;
  level: SkillProficiency;
  done?: boolean;
}) {
  return (
    <span className="flex w-32 shrink-0 items-center" aria-hidden="true" data-pair={level}>
      {outside ? (
        <InkArt drawing={FROM_OUTSIDE} still prints className="h-9 w-9 shrink-0" />
      ) : (
        <PersonMark person={mentor} />
      )}
      <span className="relative flex h-9 min-w-0 flex-1 items-center justify-center">
        <svg viewBox="0 0 56 36" className="absolute inset-0 h-full w-full" focusable="false">
          <InkArrow from={[3, 18]} to={[54, 18]} seed={level + 3} width={2} head={7} />
        </svg>
        <LevelMark level={level} className="relative -ml-1 h-6 w-6" />
      </span>
      <span className="relative inline-flex">
        <PersonMark person={learner} />
        {done && <ChosenTick className="absolute -bottom-1 -right-1.5 h-5 w-5" />}
      </span>
    </span>
  );
}
