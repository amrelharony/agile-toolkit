/**
 * A topic's votes as the dots people stuck under it, in fives; past fifteen a
 * number says how many more. With none yet, the place for the first one waits.
 * Decorative: the votes are in the box beside them.
 */

const FIVE = 5;
/** The most dots under a topic. */
export const DOTS_MAX = 15;

export function VoteDots({ votes }: { votes: number }) {
  const shown = Math.min(Math.max(0, votes), DOTS_MAX);
  const groups = Array.from({ length: Math.ceil(shown / FIVE) }, (_, g) =>
    Math.min(FIVE, shown - g * FIVE)
  );
  return (
    <div
      aria-hidden="true"
      data-dots={votes}
      className="mb-1 mt-1.5 flex h-4 items-center gap-2.5 pl-0.5 text-xs"
    >
      {groups.length === 0 && (
        <span className="h-3 w-3 rounded-full border-[1.5px] border-dashed border-sub" />
      )}
      {groups.map((n, g) => (
        <span key={g} className="flex gap-[5px]">
          {Array.from({ length: n }, (_, i) => (
            <span
              key={i}
              data-dot=""
              className="ink-dot h-3 w-3 rounded-full bg-[var(--tool-pigment,var(--pigment-accent))]"
            />
          ))}
        </span>
      ))}
      {votes > shown && (
        <span className="-ml-1 font-data font-semibold text-text">+{votes - shown}</span>
      )}
    </div>
  );
}
