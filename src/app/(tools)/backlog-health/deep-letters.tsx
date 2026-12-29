import { draftLine, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { DeepCheck } from "@/lib/backlog/health";
import { cn } from "@/lib/utils";

/** From these shares up, in %, a check is fair, then good: where its colour changes. */
export const FAIR = 50;
export const GOOD = 80;

export type CheckTone = "success" | "warning" | "danger";

export const checkTone = (pct: number): CheckTone =>
  pct >= GOOD ? "success" : pct >= FAIR ? "warning" : "danger";

/** Every letter's head and foot, in the drawing's units. */
const HEAD = 4;
const FOOT = 52;

/** Hollow block letters: the outline, and the hole in it. */
const LETTERS = [
  {
    x: 0,
    outer: "M5 4.6L20.8 4Q41.6 5.4 41.8 28Q41.4 50.8 20.4 51.8L4.6 52Z",
    hole: "M17 15.8L20.2 15.6Q29 17 29.2 28Q29 39.2 20 40.4L16.8 40.6Z",
  },
  {
    x: 47,
    outer:
      "M5 4.4L36.8 4L36.6 15.4L17.2 15.6L17 22.6L32.6 22.4L32.4 33.2L17 33.4L17.2 40.6L37.6 40.4L37.4 51.6L4.6 52Z",
  },
  {
    x: 90,
    outer:
      "M4.6 4L37 4.4L36.6 15.8L16.8 15.4L17 22.8L32.2 22.6L32.4 33L16.8 33.2L17 40.4L37.2 40.6L37.4 52L5 51.6Z",
  },
  {
    x: 133,
    outer: "M5 4.4L22.8 4Q40.4 5 40.4 20.6Q40 36.4 22.6 37L17.2 37.2L17 51.8L4.8 52Z",
    hole: "M17.2 15.4L21.6 15.2Q28 15.8 28 20.6Q27.8 25.8 21.4 26.2L17 26.4Z",
  },
].map((l, i) => ({
  ...l,
  shape: `${l.outer}${l.hole ?? ""}`,
  rim: nib(l.outer, 2.6, i + 2) + (l.hole ? nib(l.hole, 2.4, i + 7) : ""),
}));

/** How high the paint stands in a letter for a share from 0 to 1. */
export const paintLevel = (share: number) => FOOT - (FOOT - HEAD) * Math.max(0, Math.min(1, share));

/** Ruled from the foot up to the paint's edge. */
function ruled(level: number): string {
  let d = "";
  for (let y = FOOT - 4.5; y > level + 2; y -= 4.5) d += `M0 ${r1(y)}h46`;
  return d;
}

/**
 * DEEP in block letters, a letter to a check, each filled from its foot to the
 * check's share. One that can't be told is a dashed outline.
 */
export function DeepLetters({
  checks,
  className,
}: {
  checks: readonly DeepCheck[];
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 178 57"
      className={cn("shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      {LETTERS.map(({ x, shape, rim }, i) => {
        const score = checks[i]?.score ?? null;
        const pct = score === null ? null : Math.round(score * 100);
        const level = paintLevel(score ?? 0);
        return (
          <g key={x} transform={`translate(${x} 0)`} data-letter={checks[i]?.id}>
            {pct === null ? (
              <path
                className="ink-rule ink-tone-sub"
                d={shape}
                strokeWidth={1.8}
                strokeDasharray="4 4"
              />
            ) : (
              <>
                <path
                  className="ink-shade"
                  d={shape}
                  fillRule="evenodd"
                  transform="translate(2.5 2.5)"
                />
                <path className="ink-paint ink-fill-paper" d={shape} fillRule="evenodd" />
                {pct > 0 && (
                  <>
                    <clipPath id={`deep-${i}`}>
                      <path d={shape} clipRule="evenodd" />
                    </clipPath>
                    <g clipPath={`url(#deep-${i})`}>
                      <rect
                        className={cn("ink-paint", PAINT[checkTone(pct)])}
                        x={0}
                        y={level}
                        width={46}
                        height={FOOT - level}
                        data-level={r1(level)}
                      />
                      {/* High contrast has no paint, so there the painted part is ruled. */}
                      <path
                        className="ink-rule ink-tone-ink hidden [.hc_&]:inline"
                        d={ruled(level)}
                        strokeWidth={1}
                      />
                      {pct < 100 && (
                        <path
                          className="ink-rule ink-tone-ink"
                          d={draftLine(0, level, 46, level, { seed: i + 3 })}
                          strokeWidth={1.6}
                        />
                      )}
                    </g>
                  </>
                )}
                <path className="ink-fill-ink" d={rim} />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

const PAINT: Record<CheckTone, string> = {
  success: "ink-fill-success",
  warning: "ink-fill-warning",
  danger: "ink-fill-danger",
};
