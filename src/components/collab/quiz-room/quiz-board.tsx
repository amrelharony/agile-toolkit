/**
 * A live quiz's leaderboard: rank, name and points, best first, with the
 * points the last question gave. It shows only what the room's state
 * carries (the host's board mode decides when that is), and only ever on
 * screens: nothing of it is saved.
 *
 * Players level on points and right answers share a rank (1, 1, 3), so
 * the rank is written out rather than left to the list's numbering, and
 * drawn: a medal for the first three, a circled number after them. The end's
 * top three stand on a podium. The viewer's own row says "you". Pure view:
 * no hooks, no AI, no realtime.
 */

import { Trophy } from "lucide-react";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { InkCircle } from "@/components/ink/ink-circle";
import { Medal } from "@/components/ink/medal";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_LEADERBOARD } from "@/lib/mascot/pictures/leaderboard";
import { cn } from "@/lib/utils";
import type { QuizBoardRow } from "@/lib/realtime/quiz-room/protocol";
import { pointsText } from "./points-text";
import { PODIUM_MAX, QuizPodium } from "./quiz-podium";

export { pointsText };

export interface QuizBoardProps {
  rows: readonly QuizBoardRow[];
  /**
   * How many places to show (10 by default; the final podium shows 3).
   * Players level on points share a place, so more rows can show.
   */
  top?: number;
  /** The viewer's member id: their row says "you". */
  selfId?: string;
  /** The heading over the list. */
  title?: string;
  headingLevel?: 2 | 3;
  /** "lg" on a shared screen. */
  size?: "md" | "lg";
  /** Show what the last question gave each player ("+850"). Default true. */
  showGain?: boolean;
  /** Amr with a podium in place of the trophy: a player's own screen. */
  amr?: boolean;
  className?: string;
}

/** A place as a mark. Decorative: the row writes the place for a screen reader. */
export function QuizPlace({ rank, size = "md" }: { rank: number; size?: "md" | "lg" | "xl" }) {
  if (rank === 1 || rank === 2 || rank === 3) {
    return <Medal place={rank} className={MEDALS[size]} />;
  }
  return (
    <InkCircle decorative seed={rank} tone="sub" className={cn("font-data", RINGS[size])}>
      {rank}
    </InkCircle>
  );
}
const MEDALS = { md: "h-8 w-7", lg: "h-11 w-[2.4rem]", xl: "h-[4.5rem] w-[3.92rem]" } as const;
const RINGS = {
  md: "h-7 w-7 text-xs",
  lg: "mx-[0.0625rem] h-9 w-9 text-base",
  xl: "h-14 w-14 text-xl",
} as const;

export function QuizBoard({
  rows,
  top = 10,
  selfId,
  title = "Leaderboard",
  headingLevel = 2,
  size = "md",
  showGain = true,
  amr = false,
  className,
}: QuizBoardProps) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  // By place, not by row: nobody level with someone on the board is left off it.
  const shown = rows.filter((r, i) => i === 0 || r.rank <= top);
  const lg = size === "lg";
  const podium = top === 3 && shown.length > 0 && shown.length <= PODIUM_MAX;
  const heading = (
    <Heading
      className={cn(
        "flex items-center gap-1.5 font-semibold text-text",
        lg ? "text-2xl" : "text-base"
      )}
    >
      {!amr && <HeadingIcon icon={Trophy} seed={title} className={lg ? "h-6 w-6" : "h-4 w-4"} />}
      {title}
    </Heading>
  );
  return (
    <section className={cn("min-w-0 space-y-2", className)}>
      {amr ? <AmrBeside picture={AMR_LEADERBOARD}>{heading}</AmrBeside> : heading}
      {shown.length === 0 ? (
        <p className={cn("text-sub", lg ? "text-lg" : "text-sm")}>
          Nobody has answered yet, so there&apos;s no one on the board.
        </p>
      ) : podium ? (
        <QuizPodium rows={shown} selfId={selfId} size={size} />
      ) : (
        <ol className="space-y-1.5">
          {shown.map((r) => {
            const you = r.id === selfId;
            return (
              <li
                key={r.id}
                className={cn(
                  "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border bg-card px-3",
                  you ? "border-accent" : "border-border",
                  lg ? "min-h-14 py-1.5 text-xl" : "min-h-11 py-1 text-sm"
                )}
              >
                <span className="sr-only">{r.rank}.</span>
                <QuizPlace rank={r.rank} size={size} />
                <span className="min-w-0 flex-1 basis-24 break-words text-text">
                  {r.name}
                  {you && <span className="text-sub"> (you)</span>}
                </span>
                <span className="flex min-w-0 flex-col items-end gap-x-3 font-data leading-tight sm:flex-row">
                  <span className="text-text">{pointsText(r.points)}</span>
                  {showGain && r.gain > 0 && (
                    <span className="text-sub">+{r.gain.toLocaleString("en-GB")}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > shown.length && (
        <p className="text-xs text-sub">
          {rows.length - shown.length} more{" "}
          {rows.length - shown.length === 1 ? "player" : "players"} below.
        </p>
      )}
    </section>
  );
}
