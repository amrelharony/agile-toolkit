/**
 * A live quiz's leaderboard: rank, name and points, best first, with the
 * points the last question gave. It shows only what the room's state
 * carries (the host's board mode decides when that is), and only ever on
 * screens: nothing of it is saved.
 *
 * Players level on points and right answers share a rank (1, 1, 3), so
 * the rank is written out rather than left to the list's numbering. The
 * viewer's own row says "you". Pure view: no hooks, no AI, no realtime.
 */

import { Trophy } from "lucide-react";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_LEADERBOARD } from "@/lib/mascot/pictures/leaderboard";
import { cn } from "@/lib/utils";
import type { QuizBoardRow } from "@/lib/realtime/quiz-room/protocol";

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

/** "2,350 points", "1 point". */
export function pointsText(n: number): string {
  return `${n.toLocaleString("en-GB")} ${n === 1 ? "point" : "points"}`;
}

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
  const heading = (
    <Heading
      className={cn(
        "flex items-center gap-1.5 font-semibold text-text",
        lg ? "text-2xl" : "text-base"
      )}
    >
      {!amr && <Trophy className={lg ? "h-6 w-6" : "h-4 w-4"} aria-hidden="true" />}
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
      ) : (
        <ol className="space-y-1.5">
          {shown.map((r) => {
            const you = r.id === selfId;
            return (
              <li
                key={r.id}
                className={cn(
                  "flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-lg border bg-card px-3 py-2",
                  you ? "border-accent" : "border-border",
                  lg ? "text-xl" : "text-sm"
                )}
              >
                <span className="w-8 shrink-0 font-data font-semibold text-text">{r.rank}.</span>
                <span className="min-w-0 flex-1 basis-32 break-words text-text">
                  {r.name}
                  {you && <span className="text-sub"> (you)</span>}
                </span>
                <span className="shrink-0 font-data text-text">{pointsText(r.points)}</span>
                {showGain && r.gain > 0 && (
                  <span className="shrink-0 font-data text-sub">
                    +{r.gain.toLocaleString("en-GB")}
                  </span>
                )}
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
