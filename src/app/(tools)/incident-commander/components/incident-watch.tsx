import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

const HOUR = 3_600_000;
const MINUTE = 60_000;

export interface Dial {
  /** How far round the hand has gone in the hour that is running, 0 to 1. */
  share: number;
  /** Whole hours already gone round. */
  laps: number;
  /** The minutes of the dial an update was logged on, in the last hour. */
  beads: number[];
}

/**
 * Where the watch's hand and beads stand after `elapsedMs`. `updates` are times
 * since the start; one older than the last hour is off the dial, or it would
 * stand among minutes of another hour.
 */
export function dialOf(elapsedMs: number, updates: readonly number[]): Dial {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return { share: 0, laps: 0, beads: [] };
  const beads = new Set<number>();
  for (const at of updates) {
    if (at >= 0 && at <= elapsedMs && at > elapsedMs - HOUR) {
      beads.add(Math.floor((at % HOUR) / MINUTE));
    }
  }
  return {
    share: (elapsedMs % HOUR) / HOUR,
    laps: Math.floor(elapsedMs / HOUR),
    beads: Array.from(beads),
  };
}

const X = 55;
const Y = 63;
const RIM = 44;
const TRACK = 34;
const AROUND = 2 * Math.PI * TRACK;
/** A place on the dial: `share` of the way round, `r` from the middle. */
const on = (share: number, r: number): [number, number] => {
  const a = share * 2 * Math.PI;
  return [X + Math.sin(a) * r, Y - Math.cos(a) * r];
};

const CASE = nib(ring(X, Y, RIM, RIM, -2.1, 0.14), 3.6, 3);
const CROWN = "M45 5.4L65.4 4.6Q67 5 66.8 7L66.4 12.4L44.4 13L44 7.4Q44 5.6 45 5.4Z";
const CROWN_LINE = nib(CROWN, 2.2, 7);
const NECK = nib("M50.4 12.8L50 19.6M60.6 12.6L61 19.4", 2.4, 5);
const BUTTON = "M84.6 28.4L88.4 24.2L86.6 22.4L94 14.6L101.4 22L93.8 29.6L92 27.8L88 31.8Z";
const TICKS = Array.from({ length: 12 }, (_, i) => {
  const [a, b] = on(i / 12, i % 3 === 0 ? 24 : 26);
  const [c, d] = on(i / 12, 28.4);
  return `M${r1(a)} ${r1(b)}L${r1(c)} ${r1(d)}`;
}).join("");
const HAND = nib(`M${X} ${Y + 7}L${X} ${Y - 27}`, 3.6, 2);
const DONE_RING = nib(ring(94, 18, 12, 12, -2, 0.2), 2.2, 9);
const TICK = nib("M89 17.4Q91.6 19.6 93.2 22.8Q95.6 16.4 100.6 11.6", 3.2, 4);

/**
 * The time an incident has run, on a watch whose hand goes round each hour. The
 * hours before this one leave a pale lap behind; a bead marks each minute of the
 * last hour an update was logged in. Once users are well again it stops, turns
 * green and gets a tick. Decorative: the time is written beside it.
 */
export function IncidentWatch({
  elapsedMs,
  updates,
  over,
  className,
}: {
  elapsedMs: number;
  /** When each update was logged, in ms since the start. */
  updates: readonly number[];
  /** Users are well again, so the watch has stopped. */
  over: boolean;
  className?: string;
}) {
  const { share, laps, beads } = dialOf(elapsedMs, updates);
  const color = over ? "var(--success)" : "var(--danger)";
  return (
    <svg
      viewBox="0 0 110 112"
      className={cn("pointer-events-none h-28 w-28 shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-watch={over ? "stopped" : "running"}
    >
      <path className="ink-paint ink-fill-warning" d={CROWN} />
      <path className="ink-fill-ink" d={CROWN_LINE} />
      <path className="ink-fill-ink" d={NECK} />
      {!over && <path className="ink-fill-ink" d={BUTTON} />}
      <path className="ink-shade" d={disc(X, Y, RIM)} transform="translate(2.5 3)" />
      <path className="ink-fill-paper" d={disc(X, Y, RIM)} />
      <circle
        cx={X}
        cy={Y}
        r={TRACK}
        fill="none"
        stroke={laps > 0 ? color : "var(--surface-deep)"}
        strokeOpacity={laps > 0 ? 0.3 : 1}
        strokeWidth={8}
      />
      <circle
        cx={X}
        cy={Y}
        r={TRACK}
        fill="none"
        stroke={color}
        strokeWidth={8}
        strokeDasharray={AROUND}
        strokeDashoffset={AROUND * (1 - share)}
        transform={`rotate(-90 ${X} ${Y})`}
      />
      <path className="ink-rule ink-tone-sub" d={TICKS} strokeWidth={1.8} />
      {beads.map((minute) => {
        const [bx, by] = on(minute / 60, TRACK);
        return (
          <circle
            key={minute}
            cx={r1(bx)}
            cy={r1(by)}
            r={2.7}
            fill="var(--card)"
            stroke="var(--text)"
            strokeWidth={1.5}
          />
        );
      })}
      <path className="ink-fill-ink" d={HAND} transform={`rotate(${share * 360} ${X} ${Y})`} />
      <circle cx={X} cy={Y} r={3.4} fill="var(--card)" stroke="var(--text)" strokeWidth={1.8} />
      <path className="ink-fill-ink" d={CASE} />
      {over && (
        <>
          <path fill="var(--success)" d={disc(94, 18, 12)} />
          <path className="ink-fill-ink" d={DONE_RING} />
          <path className="ink-fill-paper" d={TICK} />
        </>
      )}
    </svg>
  );
}
