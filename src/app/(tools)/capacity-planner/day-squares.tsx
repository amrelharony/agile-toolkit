/**
 * A person's sprint as a square for each working day, five to a group: filled
 * as far up as they are on this team, and struck out for each day off. Which
 * days those are isn't known, so they are taken from the end and no date is
 * named. Decorative: the row's own fields say both numbers.
 */

/** One working day: how much of it there is (a last one can be a part), and how much they are in. */
export interface DayCell {
  size: number;
  here: number;
}

const EDGE = 1e-9;

export function dayCells(sprintDays: number, daysOff: number): DayCell[] {
  const days = Math.max(0, sprintDays);
  const inDays = Math.max(0, days - Math.max(0, daysOff));
  return Array.from({ length: Math.ceil(days - EDGE) }, (_, i) => {
    const size = Math.min(1, days - i);
    return { size, here: Math.max(0, Math.min(size, inDays - i)) };
  });
}

const GROUP = 5;
/** A square's side, the step to the next one, and the paper between its edge and its fill. */
const SIDE = 15;
const STEP = 18;
const GAP = 2.4;

export function DaySquares({
  sprintDays,
  daysOff,
  availability,
}: {
  sprintDays: number;
  daysOff: number;
  /** Per cent. */
  availability: number;
}) {
  const cells = dayCells(sprintDays, daysOff);
  const up = Math.max(0, Math.min(1, availability / 100));
  const groups = Array.from({ length: Math.ceil(cells.length / GROUP) }, (_, g) =>
    cells.slice(g * GROUP, (g + 1) * GROUP)
  );
  return (
    <span className="flex min-w-0 flex-wrap gap-x-2 gap-y-1" aria-hidden="true" data-days="">
      {groups.map((group, g) => (
        <svg
          key={g}
          width={group.length * STEP}
          height={SIDE + 1}
          viewBox={`0 0 ${group.length * STEP} ${SIDE + 1}`}
          className="pointer-events-none shrink-0"
          focusable="false"
        >
          {group.map((c, i) => (
            <Day key={i} x={i * STEP + 0.8} cell={c} up={up} />
          ))}
        </svg>
      ))}
    </span>
  );
}

function Day({ x, cell, up }: { x: number; cell: DayCell; up: number }) {
  const wide = SIDE * cell.size;
  const room = Math.max(0, wide - GAP * 2);
  const share = cell.size > 0 ? cell.here / cell.size : 0;
  const tall = (SIDE - GAP * 2) * up;
  const off = x + GAP + room * share;
  return (
    <g data-day={share}>
      <rect
        className={share > 0 ? "ink-rule ink-tone-ink" : "ink-rule ink-tone-sub"}
        x={x}
        y={0.5}
        width={wide}
        height={SIDE}
        rx={2.6}
        strokeWidth={1.4}
        strokeDasharray={share > 0 ? undefined : "2.4 2.2"}
      />
      {share > 0 && tall > 0 && (
        <rect
          x={x + GAP}
          y={0.5 + SIDE - GAP - tall}
          width={room * share}
          height={tall}
          rx={1}
          fill="var(--accent)"
        />
      )}
      {share < 1 && (
        <path
          className="ink-rule ink-tone-ink"
          d={`M${off + 0.6} ${0.5 + SIDE - GAP}L${x + GAP + room} ${0.5 + GAP}`}
          strokeWidth={1.6}
        />
      )}
    </g>
  );
}
