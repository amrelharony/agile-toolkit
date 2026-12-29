import { draftBox, draftLine, nib } from "@/lib/ink/draft";
import { dot } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";
import { PadlockShape, type LockState } from "./padlock";

/**
 * The door the release is stuck behind: a chain across it with the four locks on
 * it, and under each a note for every hint it took. It opens once every lock has.
 * Decorative: the runner, the hint list and the result say all of it in words.
 */

const W = 400;
const H = 192;
const LOCK_X = [74, 158, 242, 326];
const SCALE = 1.22;

const FRAME = draftBox(6, 5, W - 12, H - 14, { seed: 3, r: 4 });
const FRAME_LINE = nib(FRAME, 3, 3);
const LEAVES = [
  draftBox(16, 15, 183, 168, { seed: 4, r: 2 }),
  draftBox(201, 15, 183, 168, { seed: 7, r: 2 }),
];
const LEAF_LINES = LEAVES.map((d, i) => nib(d, 2.2, i + 5));
const PLANKS = [62, 108, 153, 247, 292, 338]
  .map((x, i) => draftLine(x, 18, x, 180, { seed: i + 2, bow: 1.4 }))
  .join("");
/** Two pull bars, each on its two studs. */
const HANDLES =
  "M189 143L189.4 171M211 143L210.6 171M189 147L194 147M189.2 167L194 167M211 147L206 147M210.8 167L206 167";
const FLOOR = draftLine(2, H - 7, W - 2, H - 7, { seed: 9 });

/** Where the chain hangs at `x`: fixed at both posts, lowest in the middle. */
function chainY(x: number): number {
  const t = (x - 24) / (W - 48);
  return 34 + 64 * t * (1 - t);
}
const CHAIN = `M24 34Q${W / 2} 66 ${W - 24} 34`;

/** A hint is a note pushed under the door. */
const NOTE = "M0.6 1.4L23.4 0.4L24.4 13.4L1.4 14.6Z";
const NOTE_LINES = nib(`${NOTE}M5 5.4L19.6 4.6M5.4 9.6L15 9`, 1.6, 3);

/** The leaves swung back, seen from the front. */
const OPEN_LEAVES = [
  "M16 15L70 32L70 166L16 183Z",
  `M${W - 16} 15L${W - 70} 32L${W - 70} 166L${W - 16} 183Z`,
];
const OPEN_LINES = OPEN_LEAVES.map((d, i) => nib(d, 2.4, i + 3));
const PARCEL = "M152 88L248 86L250 166L150 167Z";
const PARCEL_LINE = nib(`${PARCEL}M194 87L193 166M206 87L207 166`, 2.4, 6);
const RIBBON = "M194 87L206 87L207 166L193 166Z";
const BOW = "M200 86Q176 84 174 70Q180 58 200 84Q220 58 226 70Q224 84 200 86Z";
const BOW_LINE = nib(BOW, 2.4, 8);
const RAYS = "M200 44L200 32M160 54L152 44M240 54L248 44M134 78L122 72M266 78L278 72";
/** The four locks on the floor beside the parcel, two a side. */
const FALLEN_X = [98, 126, 274, 302];

export function EscapeDoor({
  locks,
  hints,
  numbered = true,
  className,
}: {
  /** The four locks, in the order they open. */
  locks: readonly LockState[];
  /** Off when only the count of open locks is known, not which ones they are. */
  numbered?: boolean;
  /** Hints shown for each lock (0 to 2). */
  hints?: readonly number[];
  className?: string;
}) {
  const open = locks.length > 0 && locks.every((l) => l === "open");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={cn("pointer-events-none block h-auto w-full max-w-md", className)}
      aria-hidden="true"
      focusable="false"
      data-door={open ? "open" : "shut"}
    >
      <path className="ink-paint ink-fill-paper" d={FRAME} />
      {open ? (
        <>
          <path className="ink-tint ink-fill-warning" d={FRAME} />
          {OPEN_LEAVES.map((d, i) => (
            <g key={i}>
              <path className="ink-paint ink-fill-paper" d={d} />
              <path className="ink-paint ink-fill-wood" d={d} />
              <path className="ink-fill-ink" d={OPEN_LINES[i]} />
            </g>
          ))}
          <path className="ink-rule ink-tone-warning" d={RAYS} strokeWidth={3} />
          <path className="ink-paint ink-fill-paper" d={PARCEL} />
          <path
            className="ink-paint"
            d={PARCEL}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-paint ink-fill-paper" d={RIBBON} />
          <path className="ink-paint ink-fill-paper" d={BOW} />
          <path className="ink-fill-ink" d={PARCEL_LINE} />
          <path className="ink-fill-ink" d={BOW_LINE} />
          {FALLEN_X.map((x, i) => (
            <g key={x} transform={`translate(${x - 17} ${H - 52}) scale(0.78)`}>
              <PadlockShape state="open" number={numbered ? i + 1 : undefined} />
            </g>
          ))}
        </>
      ) : (
        <>
          {LEAVES.map((d, i) => (
            <g key={i}>
              <path className="ink-tint ink-fill-wood" d={d} style={{ opacity: 0.45 }} />
              <path className="ink-fill-ink" d={LEAF_LINES[i]} />
            </g>
          ))}
          <path className="ink-rule ink-tone-sub" d={PLANKS} strokeWidth={1.2} opacity={0.6} />
          <path className="ink-rule ink-tone-ink" d={HANDLES} strokeWidth={3.4} />
          <path className="ink-rule ink-tone-ink" d={CHAIN} strokeWidth={2} />
          <path
            className="ink-rule ink-tone-ink"
            d={CHAIN}
            strokeWidth={8.4}
            strokeDasharray="6 10"
          />
          <path
            className="ink-rule ink-tone-paper"
            d={CHAIN}
            strokeWidth={4}
            strokeDasharray="6 10"
          />
          <path
            className="ink-rule ink-tone-ink"
            d={`${dot(23, 34)}${dot(W - 24, 34)}`}
            strokeWidth={9}
          />
          {locks.map((state, i) => (
            <g key={i}>
              <g
                // An open lock hangs askew from its bow.
                transform={`translate(${r1(LOCK_X[i] - 24 * SCALE)} ${r1(chainY(LOCK_X[i]) - 7 * SCALE)}) scale(${SCALE})${state === "open" ? " rotate(9 24 7)" : ""}`}
              >
                <PadlockShape state={state} number={numbered ? i + 1 : undefined} />
              </g>
              {[0, 1].map((k) =>
                k < (hints?.[i] ?? 0) ? (
                  <g
                    key={k}
                    transform={`translate(${LOCK_X[i] - 26 + k * 24} ${H - 24 + k * 3}) rotate(${k ? 7 : -5} 12 7)`}
                  >
                    <path className="ink-paint ink-fill-paper" d={NOTE} />
                    <path className="ink-paint ink-fill-warning" d={NOTE} />
                    <path className="ink-fill-ink" d={NOTE_LINES} />
                  </g>
                ) : null
              )}
            </g>
          ))}
        </>
      )}
      <path className="ink-fill-ink" d={FRAME_LINE} />
      <path className="ink-rule ink-tone-sub" d={FLOOR} strokeWidth={2} />
    </svg>
  );
}
