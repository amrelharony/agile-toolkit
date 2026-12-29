/**
 * The small pictures round people's entries: which parts someone has filled
 * in, who shares a word, an answer said out loud, and the fact cards of the
 * game. All of them are decoration beside words that say the same.
 */

import type { ReactNode } from "react";
import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { CardBack } from "@/components/ink/play-card";
import { draftBox, nib } from "@/lib/ink/draft";
import {
  PART_FACT,
  PART_MANUAL,
  PART_MAP,
  PART_WINDOW,
} from "@/lib/ink/drawings/options/know-each-other";
import type { InkDrawing } from "@/lib/ink/types";
import { factProgress, manualProgress, mapProgress } from "@/lib/know-each-other/model";
import type { KnowPromptLine } from "@/lib/know-each-other/prompts";
import { KNOW_MAX, type KnowProfile } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const EMPTY_PART = draftBox(6, 6, 36, 36, { seed: 4, r: 9 });

/** Which of the four parts a person has something in: what `profileLine` names, in its order. */
export function partsFilled(
  p: KnowProfile,
  prompts: readonly KnowPromptLine[]
): { drawing: InkDrawing; filled: boolean }[] {
  return [
    { drawing: PART_MANUAL, filled: manualProgress(p, prompts).answered > 0 },
    { drawing: PART_MAP, filled: mapProgress(p).branches > 0 },
    { drawing: PART_FACT, filled: factProgress(p).count > 0 },
    { drawing: PART_WINDOW, filled: (p.windows ?? []).length > 0 },
  ];
}

/** Four places, one a part: its drawing once something is in it, a dashed place until then. */
export function PartMarks({
  person,
  prompts,
  className,
}: {
  person: KnowProfile;
  prompts: readonly KnowPromptLine[];
  className?: string;
}) {
  const parts = partsFilled(person, prompts);
  return (
    <span
      // Drawings don't print, and the empty places alone would say the wrong thing.
      className={cn("pointer-events-none flex shrink-0 gap-1 print:hidden", className)}
      aria-hidden="true"
      data-parts={parts.map((x) => (x.filled ? 1 : 0)).join("")}
    >
      {parts.map(({ drawing, filled }) =>
        filled ? (
          <InkArt key={drawing.name} drawing={drawing} still className="h-8 w-8" />
        ) : (
          <svg key={drawing.name} viewBox="0 0 48 48" className="h-8 w-8" focusable="false">
            <path
              className="ink-rule ink-tone-sub"
              d={EMPTY_PART}
              strokeWidth={2.2}
              strokeDasharray="6 6"
            />
          </svg>
        )
      )}
    </span>
  );
}

/** How many people hang on one string before the words carry the rest. */
export const ON_A_STRING = 5;

/** The people who share something, on one string. `places` lines up the words of a list's rows. */
export function SharedBy({
  names,
  places,
  small,
}: {
  names: readonly string[];
  places?: number;
  small?: boolean;
}) {
  // In a chip, fewer: on a phone the words need the room.
  const shown = names.slice(0, small ? 3 : ON_A_STRING);
  const [size, gap] = small ? [1.75, 0.25] : [2, 0.625];
  const wide = Math.min(places ?? shown.length, ON_A_STRING);
  return (
    <span
      className="pointer-events-none inline-flex shrink-0"
      style={{ minWidth: `${wide * size + (wide - 1) * gap}rem` }}
      aria-hidden="true"
    >
      <span className="relative isolate inline-flex" style={{ gap: `${gap}rem` }}>
        <span className="absolute inset-x-2 top-1/2 -z-10 border-t-2 border-text" />
        {shown.map((name, i) => (
          <PersonBadge key={i} name={name} className={small ? "h-7 w-7" : "h-8 w-8"} />
        ))}
      </span>
    </span>
  );
}

const TAIL = "M15 2.4Q8 5.6 1.6 11.6Q8.6 12.4 15 15.4";
const TAIL_LINE = nib(TAIL, 2, 3);

/** Words said by somebody whose badge is to the left of them. */
export function Said({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <Balloon tail="none" className="mb-0">
        {children}
      </Balloon>
      <svg
        viewBox="0 0 16 18"
        className="pointer-events-none absolute -left-3 top-3 h-[18px] w-4"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={`${TAIL}Z`} />
        <path className="ink-fill-ink" d={TAIL_LINE} />
      </svg>
    </div>
  );
}

const CARD = "relative block h-[4.4rem] w-[3.1rem] shrink-0 rounded-[0.4rem]";
const WRITTEN = nib("M13 26Q30 24.6 50 25.4M13.4 40Q28 39 51 39.6M13 54Q24 53.4 39 53.8", 2.6, 3);

/** The facts someone gave, face down until they are shown: never a word of them. */
export function FactCards({ count, shown }: { count: number; shown: boolean }) {
  const places = Math.max(KNOW_MAX.facts, count);
  return (
    <span
      className="pointer-events-none flex shrink-0 gap-1.5"
      aria-hidden="true"
      data-facts={`${count}/${places}`}
    >
      {Array.from({ length: places }, (_, i) =>
        i >= count ? (
          <span key={i} className={cn(CARD, "border-[1.5px] border-dashed border-sub")} />
        ) : (
          <span key={i} className={cn(CARD, "overflow-hidden border-[1.75px] border-text bg-card")}>
            {shown ? (
              <svg viewBox="0 0 64 90" className="absolute inset-0 h-full w-full" focusable="false">
                <path className="ink-fill-ink" d={WRITTEN} />
              </svg>
            ) : (
              <CardBack />
            )}
          </span>
        )
      )}
    </span>
  );
}

/** How many of the facts still to come are drawn in the pile. */
const PILE = 4;

/** A question of the game: the fact on a card turned up, beside the pile it came from. */
export function FactCard({ left, children }: { left: number; children: ReactNode }) {
  const pile = Math.min(PILE, Math.max(0, left));
  return (
    <div className="flex min-w-0 items-start gap-3 sm:gap-4">
      <div className="ink-box min-w-0 flex-1 px-4 py-3.5">{children}</div>
      <span
        className="pointer-events-none relative mr-2.5 mt-0.5 h-[3.9rem] w-11 shrink-0 sm:h-20 sm:w-14"
        aria-hidden="true"
        data-pile={pile}
      >
        {pile === 0 ? (
          <span className="absolute inset-0 rounded-[0.4rem] border-[1.5px] border-dashed border-sub" />
        ) : (
          Array.from({ length: pile }, (_, i) => (
            <span
              key={i}
              className="absolute inset-0 overflow-hidden rounded-[0.4rem] border-[1.75px] border-text bg-card"
              style={{ transform: `translate(${(pile - 1 - i) * 3}px, ${(pile - 1 - i) * 3}px)` }}
            >
              <CardBack />
            </span>
          ))
        )}
      </span>
    </div>
  );
}
