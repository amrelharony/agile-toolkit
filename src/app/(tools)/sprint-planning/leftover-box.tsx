import { draftBox, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** Slips standing in the box, back to front, so three of them already fill it. */
const SLIPS = [
  { x: 23, y: 8, turn: 2 },
  { x: 12, y: 11, turn: -9 },
  { x: 34, y: 10, turn: 9 },
  { x: 17.5, y: 5, turn: -4 },
  { x: 29, y: 5.4, turn: 6 },
];
const SLIP = draftBox(0, 0, 11, 24, { seed: 4, r: 1.2 });
const SLIP_LINE = nib(`${SLIP}M3 6L8.4 5.8M3 10L7.2 9.8`, 1.6, 3);
const FLAPS = "M10 25L3.4 30.6L8.4 33.4M46.6 24.8L53 30L48.4 33";
const FRONT = "M8.6 25.4L48 25L47.4 45.6L9.4 46Z";
const FRONT_LINE = nib(FRONT, 2.2, 5);
const FLAP_LINE = nib(FLAPS, 2, 6);
const LABEL = draftBox(19, 32, 18, 8, { seed: 8, r: 1 });
const LABEL_LINE = nib(LABEL, 1.6, 2);

/**
 * What a closed sprint left over: a moving box with a slip standing in it for each story,
 * five at the most. Decorative: the heading beside it has the sprint and the count.
 */
export function LeftoverBox({ count, className }: { count: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 56 48"
      className={cn("h-12 w-14 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-slips={Math.min(SLIPS.length, count)}
    >
      {SLIPS.slice(0, Math.max(0, count)).map((s, i) => (
        <g key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.turn} 5.5 24)`}>
          <path className="ink-paint ink-fill-paper" d={SLIP} />
          <path className="ink-fill-ink" d={SLIP_LINE} />
        </g>
      ))}
      <path className="ink-paint ink-fill-paper" d={FRONT} />
      <path className="ink-paint ink-fill-wood" d={FRONT} />
      <path className="ink-fill-ink" d={FRONT_LINE} />
      <path className="ink-fill-ink" d={FLAP_LINE} />
      <path className="ink-paint ink-fill-paper" d={LABEL} />
      <path className="ink-fill-ink" d={LABEL_LINE} />
    </svg>
  );
}
