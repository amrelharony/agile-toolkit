import { InkArt } from "@/components/ink/ink-art";
import { Ruler } from "@/components/ink/ruler";
import { MOTIVATOR_ART } from "@/lib/ink/drawings/options/management-kit";
import { MOTIVATORS } from "@/lib/management-kit/decks";
import { cn } from "@/lib/utils";

/** What the motivators' tab draws, all of it decorative: the words beside it say the same. */

/** A motivator's own picture, the same one wherever its card lies. */
export function MotivatorPicture({ id, className }: { id: string; className?: string }) {
  const drawing = MOTIVATOR_ART[id];
  if (!drawing) return null;
  return <InkArt drawing={drawing} still rich className={cn("h-14 w-14 shrink-0", className)} />;
}

/**
 * Where each card of one sort lies in the other, as heights on two lists whose
 * rows are all as tall: a row's middle, in per cent from the top.
 */
export function slopesOf(
  left: readonly string[],
  right: readonly string[]
): { id: string; from: number; to: number; up: number }[] {
  return left.flatMap((id, i) => {
    const j = right.indexOf(id);
    if (j < 0) return [];
    return [
      {
        id,
        from: ((i + 0.5) / left.length) * 100,
        to: ((j + 0.5) / right.length) * 100,
        up: i - j,
      },
    ];
  });
}

/** A line from each card's row on the left to its row on the right: the further it moved, the heavier. */
export function SlopeLines({
  left,
  right,
  className,
}: {
  left: readonly string[];
  right: readonly string[];
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn("pointer-events-none h-full w-full overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
    >
      {slopesOf(left, right).map(({ id, from, to, up }) => {
        const tone = up > 0 ? "accent" : up < 0 ? "wood" : "sub";
        return (
          <g key={id} data-slope={up}>
            <path
              className={`ink-rule ink-tone-${tone}`}
              d={`M3 ${from}C45 ${from} 55 ${to} 97 ${to}`}
              strokeWidth={1.4 + Math.min(4, Math.abs(up)) * 0.45}
              strokeDasharray={up === 0 ? "0.5 5" : undefined}
              vectorEffect="non-scaling-stroke"
            />
            {/* A stroke with no length is a round dot at any stretch. */}
            <path
              className={`ink-rule ink-tone-${tone}`}
              d={`M3 ${from}h0.01M97 ${to}h0.01`}
              strokeWidth={7}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      })}
    </svg>
  );
}

const PLACES = MOTIVATORS.length;

/** A card's average place on a line ruled from first to last. */
export function PlaceTrack({ at }: { at: number }) {
  return (
    <Ruler
      min={1}
      max={PLACES}
      ticks={PLACES - 1}
      marks={[{ kind: "now", at, color: "var(--tool-pigment, var(--accent))" }]}
    />
  );
}

/** How many said less, no change and more, as parts of one bar. */
export function ChangeSplit({
  counts,
  className,
}: {
  counts: readonly [less: number, same: number, more: number];
  className?: string;
}) {
  const all = counts[0] + counts[1] + counts[2];
  if (all <= 0) return null;
  const share = (n: number) => ({ width: `${(n / all) * 100}%` });
  return (
    <span className={cn("meter meter-sm", className)} aria-hidden="true">
      {counts[0] > 0 && <span className="meter-fill bg-warning" style={share(counts[0])} />}
      {counts[1] > 0 && <span className="meter-fill bg-border" style={share(counts[1])} />}
      {counts[2] > 0 && <span className="meter-fill bg-success" style={share(counts[2])} />}
    </span>
  );
}
