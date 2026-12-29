import { InkArt } from "@/components/ink/ink-art";
import { draftBox, draftHatch, draftLine, nib } from "@/lib/ink/draft";
import { TOMATO, TOMATO_GREEN } from "@/lib/ink/drawings/options/facilitator-timers";
import { cn } from "@/lib/utils";

const within = (share: number) => Math.max(0, Math.min(1, share));

/**
 * The rounds of a Pomodoro: a tomato each, ripe once its round is finished, the
 * one that's on ripening from the bottom as its time passes.
 */
export function RoundTomatoes({
  rounds,
  done,
  spent,
  className,
}: {
  rounds: number;
  /** Focus rounds finished. */
  done: number;
  /** The share of the round that's on that has passed: 0 in a break. */
  spent: number;
  className?: string;
}) {
  return (
    <span
      className={cn("flex flex-wrap items-center justify-center gap-1", className)}
      aria-hidden="true"
      data-tomatoes={`${Math.min(done, rounds)}/${rounds}`}
    >
      {Array.from({ length: rounds }, (_, i) => {
        const ripe = i < done ? 1 : i === done ? within(spent) : 0;
        return (
          <span key={i} className="relative h-9 w-9">
            {ripe < 1 && (
              <InkArt drawing={TOMATO_GREEN} still prints className="absolute inset-0" />
            )}
            {ripe > 0 && (
              <span
                className="absolute inset-0"
                style={ripe < 1 ? { clipPath: `inset(${(1 - ripe) * 100}% 0 0 0)` } : undefined}
              >
                <InkArt drawing={TOMATO} still prints className="h-full w-full" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

const CELL_W = 60;
const CELL_H = 54;

/** What gets sketched: one idea to a frame, each drawn in one go of the pen. */
const SKETCHES = [
  "M15 44Q16 32 30 32Q22 30 21 21Q21 12 30 12Q39 12 39 21Q38 30 30 32Q44 32 45 44",
  "M13 28L30 12L47 28L41 27L41 43L19 43L19 28",
  "M15 11L15 43L47 43M20 36L28 26L35 31L45 15",
  "M20 9L40 9L40 45L20 45L20 9M27 39.6L33 39.6",
  "M13 12L47 12L47 33L31 33L22 43L23 33L13 33L13 12",
  "M30 10L35 22L48 23L38 31L41 44L30 37L19 44L22 31L12 23L25 22L30 10",
  "M42 19Q33 9 22 15Q12 23 17 34Q25 45 38 39Q46 34 45 26L39 31M45 26L50 33",
  "M12 13L27 13L27 25L12 25L12 13M20 25Q20 37 34 36.6L34 30L49 30L49 43L34 43L34 36.6",
];

/** How a sheet folds for that many sketches: eight is four by two. */
export function sheetFolds(count: number): { cols: number; rows: number } {
  if (count <= 3) return { cols: Math.max(1, count), rows: 1 };
  if (count <= 8) return { cols: Math.ceil(count / 2), rows: 2 };
  return { cols: Math.ceil(count / 3), rows: 3 };
}

/**
 * The folded sheet of a Crazy 8s: a frame a sketch. The finished ones are painted,
 * and the one that's on gets drawn as its minute passes. A fold with no sketch of
 * its own (seven on a sheet of eight) is hatched out.
 */
export function SketchSheet({
  count,
  done,
  spent,
  className,
}: {
  count: number;
  /** Sketches finished. */
  done: number;
  /** The share of the sketch that's on that has passed. */
  spent: number;
  className?: string;
}) {
  const { cols, rows } = sheetFolds(count);
  const w = cols * CELL_W;
  const h = rows * CELL_H;
  const sheet = draftBox(0, 0, w, h, { seed: 8, r: 3, bow: 1.6 });
  return (
    <svg
      viewBox={`-4 -4 ${w + 12} ${h + 12}`}
      className={cn("pointer-events-none", className)}
      aria-hidden="true"
      focusable="false"
      data-sketches={`${Math.min(done, count)}/${count}`}
    >
      <path className="ink-shade" d={sheet} transform="translate(4 4)" />
      <path className="ink-fill-paper" d={sheet} />
      {Array.from({ length: cols * rows }, (_, i) => {
        const x = (i % cols) * CELL_W;
        const y = Math.floor(i / cols) * CELL_H;
        if (i >= count)
          return (
            <path
              key={i}
              className="ink-rule ink-tone-sub"
              strokeWidth={1.2}
              d={draftHatch(x + 6, y + 6, CELL_W - 12, CELL_H - 12, { gap: 9, seed: i })}
            />
          );
        const drawn = i < done ? 1 : i === done ? within(spent) : 0;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            {i < done && (
              <rect
                x={2}
                y={2}
                width={CELL_W - 4}
                height={CELL_H - 4}
                className="ink-paint"
                style={TOOL_PAINT}
              />
            )}
            {drawn > 0 && (
              <path
                className="ink-rule ink-tone-ink"
                d={SKETCHES[i % SKETCHES.length]}
                strokeWidth={2.8}
                pathLength={1}
                strokeDasharray={drawn < 1 ? `${drawn} 2` : undefined}
              />
            )}
          </g>
        );
      })}
      {Array.from({ length: cols - 1 }, (_, i) => (
        <path
          key={`c${i}`}
          className="ink-rule ink-tone-sub"
          strokeWidth={1.5}
          strokeDasharray="6 4"
          d={draftLine((i + 1) * CELL_W, 1, (i + 1) * CELL_W, h - 1, { seed: i + 2, bow: 1 })}
        />
      ))}
      {Array.from({ length: rows - 1 }, (_, i) => (
        <path
          key={`r${i}`}
          className="ink-rule ink-tone-sub"
          strokeWidth={1.5}
          strokeDasharray="6 4"
          d={draftLine(1, (i + 1) * CELL_H, w - 1, (i + 1) * CELL_H, { seed: i + 9, bow: 1.4 })}
        />
      ))}
      <path className="ink-fill-ink" d={nib(sheet, 2.8, 4)} />
      {done < count && (
        <path
          className="ink-rule ink-tone-accent"
          strokeWidth={3}
          d={draftBox(
            (done % cols) * CELL_W + 3,
            Math.floor(done / cols) * CELL_H + 3,
            CELL_W - 6,
            CELL_H - 6,
            { seed: done + 2, r: 3 }
          )}
        />
      )}
    </svg>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };
