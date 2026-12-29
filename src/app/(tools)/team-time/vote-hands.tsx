import type { CSSProperties } from "react";
import { ThumbSign, type Thumb } from "@/components/ink/hand-sign";
import { cn } from "@/lib/utils";

/** Hands drawn one by one. A bigger poll shows its parts as lengths instead. */
export const HANDS_MAX = 10;

const KINDS: { kind: "yes" | "maybe" | "no"; thumb: Thumb; paint: string; bar: string }[] = [
  { kind: "yes", thumb: "up", paint: "var(--success)", bar: "bg-success/40" },
  { kind: "maybe", thumb: "side", paint: "var(--warning)", bar: "bg-warning/40" },
  { kind: "no", thumb: "down", paint: "var(--danger)", bar: "bg-danger/40" },
];

const paintOf = (paint: string) => ({ "--tool-pigment": paint }) as CSSProperties;

/**
 * The answers for one time as hands: a thumb up, sideways or down each, and a dashed ring
 * for whoever hasn't said. Its height never changes, so an answer moves nothing under it.
 * Decorative: the counts are written over it.
 */
export function VoteHands({
  tally,
  waiting,
}: {
  tally: Record<"yes" | "maybe" | "no", number>;
  /** People of the team without an answer for this time. */
  waiting: number;
}) {
  const said = tally.yes + tally.maybe + tally.no;
  const all = said + waiting;
  if (all === 0) return null;
  if (all <= HANDS_MAX) {
    return (
      <span aria-hidden="true" className="flex gap-0.5" data-hands="">
        {KINDS.flatMap(({ kind, thumb, paint }) =>
          Array.from({ length: tally[kind] }, (_, i) => (
            <span key={`${kind}-${i}`} style={paintOf(paint)}>
              <ThumbSign thumb={thumb} className="h-6 w-6" />
            </span>
          ))
        )}
        {Array.from({ length: waiting }, (_, i) => (
          <span key={i} className="flex h-6 w-6 items-center justify-center" data-waiting="">
            <span className="h-4 w-4 rounded-full border border-dashed border-sub" />
          </span>
        ))}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="flex h-6 items-center gap-1" data-hands="lengths">
      {KINDS.filter(({ kind }) => tally[kind] > 0).map(({ kind, thumb, paint, bar }) => (
        <span
          key={kind}
          className="flex items-center gap-0.5"
          // The hands take the same room each, and what is left is shared out by the answers.
          style={{
            ...paintOf(paint),
            width: `calc((100% - 5.5rem) * ${tally[kind] / all} + 1.6rem)`,
          }}
        >
          <ThumbSign thumb={thumb} className="h-6 w-6" />
          <span className={cn("h-3 min-w-0 flex-1 rounded-sm border-[1.5px] border-text", bar)} />
        </span>
      ))}
    </span>
  );
}
