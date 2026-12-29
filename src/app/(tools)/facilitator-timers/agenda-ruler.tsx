import { PoleFlag } from "@/components/ink/ruler";
import { InkArt } from "@/components/ink/ink-art";
import { PARKING_SIGN } from "@/lib/ink/drawings/options/facilitator-timers";
import { cn } from "@/lib/utils";

/** Each segment's paint, taken in turn: a block's neighbours never share one. */
const PAINTS = [
  "var(--chart-1)",
  "var(--chart-4)",
  "var(--chart-3)",
  "var(--chart-5)",
  "var(--chart-2)",
];

const paint = (i: number) => ({
  backgroundColor: `color-mix(in srgb, ${PAINTS[i % PAINTS.length]} 38%, var(--card))`,
});

/** The segment's own colour, for its row in the list. Decorative. */
export function BlockChip({ index }: { index: number }) {
  return (
    <span
      className="mr-1.5 inline-block h-3.5 w-3.5 rounded-[3px] border-2 border-text align-[-2px]"
      style={paint(index)}
      aria-hidden="true"
    />
  );
}

/** Ticks every five minutes, or every fifteen once the meeting is longer than two hours. */
const tickEvery = (range: number) => (range <= 120 ? 5 : 15);

export interface RulerSegment {
  id: string;
  label: string;
  minutes: number;
}

/**
 * The draft laid along one ruler: a numbered block a segment, as long as its minutes,
 * with the car park's sign over the time kept for parked points. The minutes still free
 * are an open end; a draft longer than planned runs on past the flag. Decorative: the
 * list under it says the same.
 */
export function AgendaRuler({
  segments,
  planned,
}: {
  segments: readonly RulerSegment[];
  /** The minutes the meeting has, or null while nobody has said. */
  planned: number | null;
}) {
  const total = segments.reduce((sum, s) => sum + s.minutes, 0);
  const range = Math.max(total, planned ?? 0);
  if (!(range > 0)) return null;
  const pct = (minutes: number) => `${(minutes / range) * 100}%`;
  const free = planned === null ? 0 : Math.max(0, planned - total);
  const over = planned === null ? 0 : Math.max(0, total - planned);
  const every = tickEvery(range);
  let from = 0;
  const blocks = segments.map((s, i) => {
    const start = from;
    from += s.minutes;
    return { ...s, start, i, parked: /^parking lot$/i.test(s.label.trim()) };
  });
  const parked = blocks.find((b) => b.parked);

  return (
    <div className="pointer-events-none" aria-hidden="true" data-agenda-ruler={`${total}/${range}`}>
      {(parked || over > 0) && (
        <div className="relative h-8">
          {parked && (
            <span
              className="absolute bottom-0 -translate-x-1/2"
              style={{
                left: `clamp(1rem, ${pct(parked.start + parked.minutes / 2)}, 100% - 1rem)`,
              }}
            >
              <InkArt drawing={PARKING_SIGN} still className="h-8 w-8" />
            </span>
          )}
          {over > 0 && (
            <PoleFlag
              color="var(--warning)"
              className="absolute bottom-0"
              style={{ left: `calc(${pct(planned!)} - 2.5px)` }}
            />
          )}
        </div>
      )}
      <div className="flex h-8">
        {blocks.map((b) => (
          <span
            key={b.id}
            className={cn(
              "flex min-w-0 items-center justify-center overflow-hidden border-y-2 border-r-2 border-text font-data text-xs font-semibold text-text first:rounded-l-[6px] first:border-l-2",
              free === 0 && "last:rounded-r-[6px]"
            )}
            style={{ width: pct(b.minutes), ...paint(b.i) }}
            data-block={b.minutes}
          >
            {/* A block too thin for its number keeps it for the list. */}
            {b.minutes / range >= (b.i > 8 ? 0.075 : 0.05) && b.i + 1}
          </span>
        ))}
        {free > 0 && (
          <span
            className="rounded-r-[6px] border-y-2 border-r-2 border-dashed border-sub"
            style={{ width: pct(free) }}
            data-free={free}
          />
        )}
      </div>
      <svg
        viewBox={`0 0 ${range} 8`}
        preserveAspectRatio="none"
        className="mt-0.5 block h-2 w-full"
        focusable="false"
      >
        {Array.from({ length: Math.floor(range / every) + 1 }, (_, i) => {
          const at = Math.min(i * every, range);
          const long = at % (every * 3) === 0;
          return (
            <path
              key={i}
              className="ink-rule ink-tone-sub"
              strokeWidth={1.4}
              vectorEffect="non-scaling-stroke"
              d={`M${at} 0V${long ? 8 : 4.5}`}
            />
          );
        })}
      </svg>
      {(free > 0 || over > 0) && (
        <div className="relative mt-0.5 h-3">
          <svg
            viewBox="0 0 100 10"
            preserveAspectRatio="none"
            className="absolute inset-y-0 h-full overflow-visible"
            style={
              free > 0
                ? { left: pct(total), width: pct(free) }
                : { left: pct(planned!), width: pct(over) }
            }
            focusable="false"
          >
            <path
              className={cn("ink-rule", over > 0 ? "ink-tone-warning" : "ink-tone-sub")}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              d="M1 0.6Q1.4 7 5 7.4L50 8L95 7.2Q98.6 7 99 0.6"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
