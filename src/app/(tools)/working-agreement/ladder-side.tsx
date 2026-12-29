import { InkArt } from "@/components/ink/ink-art";
import {
  LADDER_BALLOON,
  LADDER_BELL,
  LADDER_LETTER,
} from "@/lib/ink/drawings/options/working-agreement";
import { cn } from "@/lib/utils";

/**
 * The rung a level stands on, beside its box: the rails run on into the next one, a bell
 * hangs at the top and a letter lies at the bottom, where nothing is in a hurry.
 */
export function LadderSide({ at, of }: { at: number; of: number }) {
  const last = at === of - 1;
  const art = at === 0 ? LADDER_BELL : last ? LADDER_LETTER : LADDER_BALLOON;
  const rail = cn(
    "absolute w-[3px] bg-text",
    at === 0 ? "-top-1 rounded-t-full" : "-top-3.5",
    last ? "-bottom-1 rounded-b-full" : "-bottom-px"
  );
  const rung = "absolute inset-x-0.5 h-[3px] bg-text";
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 -left-11 !my-0 w-9 sm:-left-14 sm:w-11"
      data-rung={at + 1}
    >
      <span className={cn(rail, "left-0.5")} />
      <span className={cn(rail, "right-0.5")} />
      <span className={cn(rung, "top-[2.875rem]")} />
      <span className={cn(rung, "top-[56%]")} />
      <span className={cn(rung, "top-[82%]")} />
      <InkArt
        drawing={art}
        still
        rich
        className="absolute inset-x-0 top-[1.375rem] mx-auto h-6 w-6 sm:top-[1.125rem] sm:h-7 sm:w-7"
      />
    </span>
  );
}
