import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

const BALL = disc(20, 20, 17);
const FACE = disc(20, 20, 9.6);
const RIMS = [0, 1, 2].map((i) => nib(ring(20, 20, 17, 17, -2.2 + i * 1.3, 0.3), 2.4, i + 2));
const FACE_LINE = nib(ring(20, 20, 9.6, 9.6, -1.2, 0.25), 1.7, 4);
const TICK = nib("M14.6 20.8Q17 22.4 18.6 24.8Q21 18.4 25.8 14.8", 3.2, 5);

/** A word's place on the caller's sheet: an empty ring, with its ball in it once it is called. */
export function BingoBall({
  called,
  seed = 0,
  className,
}: {
  called: boolean;
  seed?: number;
  className?: string;
}) {
  const rim = RIMS[seed % RIMS.length];
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("pointer-events-none h-7 w-7 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-ball={called ? "called" : "waiting"}
    >
      <path className="ink-paint ink-fill-paper" d={BALL} />
      {called ? (
        <>
          <path
            className="ink-paint"
            d={BALL}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-paint ink-fill-paper" d={FACE} />
          <path className="ink-fill-ink" d={rim} />
          <path className="ink-fill-ink" d={FACE_LINE} />
          <path className="ink-fill-ink" d={TICK} />
        </>
      ) : (
        <path className="ink-fill-sub" d={rim} style={{ opacity: 0.7 }} />
      )}
    </svg>
  );
}

/** How many balls lie in the tray. */
const IN_TRAY = 3;
const TRAY = "M3 4Q3.6 21 18 21.4L982 21.4Q996.4 21 997 4";
const TRAY_WOOD = "M4 8Q5 21 18 21L982 21Q995 21 996 8Q990 15 976 15.4L24 15.4Q10 15 4 8Z";

/**
 * The last few words called, newest first, in the tray they rolled into. In a narrow tray
 * the older ones wrap out of sight rather than show half a word.
 */
export function BallTray({ words }: { words: readonly string[] }) {
  return (
    <div className="relative h-11 max-w-xl px-3" aria-hidden="true">
      <svg
        viewBox="0 0 1000 24"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-6 w-full"
        focusable="false"
      >
        <path className="ink-paint ink-fill-wood" d={TRAY_WOOD} />
        <path
          className="ink-rule ink-tone-ink"
          d={TRAY}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="relative flex h-9 flex-wrap gap-x-4 overflow-hidden">
        {words
          .slice(-IN_TRAY)
          .reverse()
          .map((w, i) => (
            <span
              key={w}
              className="flex h-9 min-w-0 max-w-full items-center gap-1.5 text-xs text-text"
            >
              <BingoBall called seed={i} />
              <span className="min-w-0 truncate">{w}</span>
            </span>
          ))}
      </div>
    </div>
  );
}
