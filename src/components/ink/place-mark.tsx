import { RankMark } from "@/components/ink/ink-circle";
import { Medal } from "@/components/ink/medal";
import { cn } from "@/lib/utils";

/**
 * A place in a finished ranking: a medal for the first three, a circled number
 * after them. For a result (a final vote, a leaderboard); a list that is still
 * being worked on takes a `RankMark` throughout. Decorative: write the place in
 * the row's own words.
 */
export function PlaceMark({ place, className }: { place: number; className?: string }) {
  return (
    <span
      className={cn("inline-flex h-9 w-8 shrink-0 items-center justify-center", className)}
      aria-hidden="true"
    >
      {place === 1 || place === 2 || place === 3 ? (
        <Medal place={place} />
      ) : (
        <RankMark rank={place} />
      )}
    </span>
  );
}
