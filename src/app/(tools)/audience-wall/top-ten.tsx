import { Meter } from "@/components/ink/meter";
import { PlaceMark } from "@/components/ink/place-mark";
import { WALL_LIMITS } from "@/lib/realtime/wall-room/protocol";

export interface TopIdea {
  id: string;
  text: string;
  /** Its average score, 0 to `maxScore`. */
  mean: number;
  /** The same in words: "4.2 on average from 5 people". */
  words: string;
}

/** What a post's scores come to, unrounded: 0 when nobody scored it. */
export const meanScore = (p: { score?: number; scorers?: number }): number =>
  p.scorers ? (p.score ?? 0) / p.scorers : 0;

/**
 * A 25/10 round's best ideas: medals for the first three, and how far up to 5 each one got.
 * Where its column is narrow the score goes under the idea, so the idea keeps the width.
 */
export function TopTen({ ideas, label }: { ideas: readonly TopIdea[]; label?: string }) {
  return (
    <ol className="@container divide-y divide-border/40" aria-label={label}>
      {ideas.map((p, i) => (
        <li key={p.id} className="flex min-w-0 items-center gap-2.5 py-1.5 text-sm">
          <PlaceMark place={i + 1} />
          <span className="sr-only">{i + 1}.</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1 @xl:flex-row @xl:items-center @xl:gap-4">
            <span className="min-w-0 break-words text-text @xl:flex-1">{p.text}</span>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 @xl:w-72 @xl:shrink-0">
              <Meter
                value={p.mean}
                max={WALL_LIMITS.maxScore}
                places={WALL_LIMITS.maxScore}
                small
                className="w-24 shrink-0"
              />
              <span className="text-xs text-sub">{p.words}</span>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
