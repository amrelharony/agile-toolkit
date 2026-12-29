import { draftBox, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** Five coins to a layer, a minute each: twelve layers, and the jar has had its hour. */
const ACROSS = 5;
const HOUR = 60;
/** Full jars set aside before the rest is left to the words. */
const SHELF = 4;

/** Each layer is a little out of line with the one under it, as a pile of coins is. */
const LEAN = [0, 3, -2, 2, -3, 1, -1, 3, -2, 0, 2, -2];
/** A layer fills from the middle outwards. */
const ORDER = [2, 1, 3, 0, 4];

const COINS = Array.from({ length: HOUR }, (_, i) => {
  const layer = Math.floor(i / ACROSS);
  const x = 60 + (ORDER[i % ACROSS] - 2) * 16 + LEAN[layer];
  const y = 134.6 - layer * 7.6;
  return draftBox(x - 7.6, y - 3.4, 15.2, 6.8, { seed: i + 1, r: 3 });
});

const JAR =
  "M27 34Q14 37 13.6 50L14.4 130Q15 142 28 142.4L93 142.6Q105.6 142 106 130L106.6 50Q106 37 93 34Z";
const NECK = "M28 34L27.4 25L92.6 24.4L92 34Z";
const LID = "M23 26Q22 14 30 13.4L90 13Q98 13.6 97 26Z";
const COIN = { x: 60, y: 6 };
/** A full jar seen from further off: fewer, bigger coins. */
const SHELF_COINS = nib(
  [126, 108, 90, 72, 54]
    .map((y, i) => [0, 1, 2].map((c) => draftBox(22 + c * 26 + (i % 2) * 3, y, 22, 11, { r: 5 })))
    .flat()
    .join(""),
  3,
  4
);
const LINES = {
  jar: nib(JAR, 3.4, 3),
  jarFar: nib(JAR, 6, 3),
  lidFar: nib(LID, 5.4, 7),
  neck: nib(NECK, 2.8, 5),
  lid: nib(LID, 3, 7),
  coin: nib(ring(COIN.x, COIN.y, 8.4, 8.4, -2, 0.2), 2.4, 9),
};

/** Whole hours the meeting has run, and the coins in the jar that's filling. */
export function jarOf(seconds: number): { full: number; coins: number } {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  return { full: Math.floor(minutes / HOUR), coins: minutes % HOUR };
}

/**
 * The meeting's time as money in a jar: a coin a minute, a layer every five. One hangs
 * over it while the ticker runs, and paused the lid is on. Every full hour is a full
 * jar set aside.
 */
export function CoinJar({
  seconds,
  running,
  className,
}: {
  seconds: number;
  running: boolean;
  className?: string;
}) {
  const { full, coins } = jarOf(seconds);
  const pile = COINS.slice(0, coins).join("");
  return (
    <span
      className="pointer-events-none flex items-end justify-center gap-2"
      aria-hidden="true"
      data-coin-jar={`${full}:${coins}`}
    >
      {Array.from({ length: Math.min(full, SHELF) }, (_, i) => (
        <svg key={i} viewBox="8 8 108 142" className="h-14 w-11 shrink-0" focusable="false">
          <path className="ink-fill-paper" d={JAR} />
          <path className="ink-paint ink-fill-warning" d={JAR} />
          <path className="ink-paint ink-fill-wood" d={LID} />
          <path className="ink-fill-ink" d={SHELF_COINS} />
          <path className="ink-fill-ink" d={LINES.jarFar} />
          <path className="ink-fill-ink" d={LINES.lidFar} />
        </svg>
      ))}
      <svg
        viewBox="0 -6 122 158"
        className={cn("shrink-0 overflow-visible", className)}
        focusable="false"
      >
        <path className="ink-shade" d={JAR} transform="translate(5 5)" />
        <path className="ink-fill-paper" d={JAR} />
        <path className="ink-fill-paper" d={NECK} />
        {coins > 0 && (
          <>
            <path className="ink-paint ink-fill-warning" d={pile} />
            <path className="ink-rule ink-tone-ink" strokeWidth={1.5} d={pile} />
          </>
        )}
        <path
          className="ink-rule ink-tone-sub"
          strokeWidth={2}
          d="M23 54Q22 64 22.6 78M23.4 86L23.6 92"
        />
        <path className="ink-fill-ink" d={LINES.jar} />
        {running ? (
          <>
            <path className="ink-fill-ink" d={LINES.neck} />
            <path className="ink-fill-paper" d={disc(COIN.x, COIN.y, 8.4)} />
            <path className="ink-paint ink-fill-warning" d={disc(COIN.x, COIN.y, 8.4)} />
            <path className="ink-fill-ink" d={LINES.coin} />
            <path
              className="ink-rule ink-tone-sub"
              strokeWidth={2}
              d="M44 0L44 10M76 -1L76 9M40 6L40 12M80 5L80 11"
            />
          </>
        ) : (
          <>
            <path className="ink-fill-paper" d={LID} />
            <path className="ink-paint ink-fill-wood" d={LID} />
            <path className="ink-fill-ink" d={LINES.lid} />
          </>
        )}
      </svg>
    </span>
  );
}
