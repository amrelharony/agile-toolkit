import { memo } from "react";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { VulnStatus } from "@/lib/stores/workspace-types";

/** Where the fuse starts, and where its end stands: at the bomb, or (once late) at the age. */
export const FUSE = { from: 6, bomb: 109, end: 126 } as const;
const Y = 16;

/**
 * The places on a fuse: while there is time the whole length is the days to the
 * deadline; once late it is the age, with the deadline standing inside it.
 */
export function fuseMarks(age: number, sla: number) {
  const late = age > sla;
  const days = Math.max(1, late ? age : sla);
  const at = (day: number) =>
    FUSE.from + (Math.max(0, day) / days) * ((late ? FUSE.end : FUSE.bomb) - FUSE.from);
  return { late, now: at(age), deadline: at(sla) };
}

const BOMB = disc(117.6, Y, 7.6);
const BOMB_LINE = nib(ring(117.6, Y, 7.6, 7.6, -2.2, 0.3), 2.2, 3);
const CAP = "M109 12.6V19.4";
const GLEAM = "M113.4 14.4Q114.4 11.8 117 11.4";
/** Round a middle of their own, at 0 0. */
const SPARK =
  "M0 -8L1.9 -2.9L6.7 -4.7L3.4 -0.4L7.4 2.6L2.4 2.8L1.6 8L-1.3 3.4L-5.8 6L-3.4 1.3L-7.6 -1.2L-2.7 -2.3L-4.2 -6.6L-1 -3.6Z";
const SPARK_LINE = nib(SPARK, 1.5, 5);
const KNOT = ring(0, 0, 3.6, 3.6, -2.2, 0.3);

/** Twisted cord: ink, the colour in it, and the twist. */
function Rope({ from, to, color }: { from: number; to: number; color: string }) {
  if (to - from < 1) return null;
  let twist = "";
  for (let x = from + 4; x < to - 2; x += 6) twist += `M${x.toFixed(1)} ${Y + 1.7}l2.2 -3.4`;
  return (
    <>
      <path className="ink-rule ink-tone-ink" d={`M${from} ${Y}H${to}`} strokeWidth={6} />
      <path d={`M${from} ${Y}H${to}`} stroke={color} strokeWidth={3.2} strokeLinecap="round" />
      <path className="ink-rule ink-tone-ink" d={twist} strokeWidth={1} />
    </>
  );
}

/**
 * The time to fix something as a fuse: burnt as far as its age, with the spark
 * there, and the deadline at the bomb. Amber in the last fifth. Once past the
 * deadline it has gone off, and the red line after it is how late it is. Fixed,
 * the fuse is out and a green knot marks the day; an accepted risk isn't lit.
 * Exact, and decorative: the days stand beside it in figures. Memoised: every key
 * pressed in the form above draws the whole list again.
 */
export const Fuse = memo(function Fuse({
  age,
  sla,
  status,
}: {
  age: number;
  sla: number;
  status: VulnStatus;
}) {
  // An entry from an old backup may have no deadline.
  if (!Number.isFinite(sla)) return null;
  const { late, now, deadline } = fuseMarks(age, sla);
  const lit = status === "open" || status === "in_progress";
  const accepted = status === "accepted";
  const left = sla > 0 ? 1 - age / sla : 0;
  return (
    <svg
      viewBox="0 0 132 28"
      className="pointer-events-none h-7 w-[8.25rem] shrink-0"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-fuse={accepted ? "unlit" : !lit ? "out" : late ? "gone" : "lit"}
    >
      {/* What has burnt; an accepted one is counted but never lit. */}
      {(late ? deadline : now) - FUSE.from >= 1 && !accepted && (
        <path
          className="ink-rule ink-tone-sub"
          d={`M${FUSE.from} ${Y}H${late ? deadline : now}`}
          strokeWidth={2}
          strokeDasharray="0.5 4.4"
        />
      )}
      {late ? (
        <>
          {accepted && <Rope from={FUSE.from} to={now} color="var(--card)" />}
          {!accepted && (
            <path
              d={`M${deadline} ${Y}H${now}`}
              stroke="var(--danger)"
              strokeWidth={4}
              strokeLinecap="round"
            />
          )}
        </>
      ) : (
        <Rope
          from={accepted ? FUSE.from : now}
          to={FUSE.bomb}
          color={!lit ? "var(--card)" : left <= 0.2 ? "var(--chart-4)" : "var(--accent)"}
        />
      )}
      {late ? (
        accepted ? (
          <path className="ink-rule ink-tone-ink" d={`M${deadline} 7.6V24.4`} strokeWidth={2.4} />
        ) : (
          <g transform={`translate(${deadline} ${Y}) scale(1.25)`}>
            <path d={SPARK} fill="var(--danger)" />
            <path className="ink-fill-ink" d={SPARK_LINE} />
          </g>
        )
      ) : (
        <>
          <path
            className={lit ? "ink-paint ink-fill-accent2" : "ink-paint ink-fill-paper"}
            d={BOMB}
          />
          <path className="ink-fill-ink" d={BOMB_LINE} />
          <path className="ink-rule ink-tone-ink" d={CAP} strokeWidth={3.4} />
          <path className="ink-rule ink-tone-ink" d={GLEAM} strokeWidth={1.5} />
        </>
      )}
      {lit && !late && (
        <g transform={`translate(${now} ${Y})`}>
          <path className="ink-paint ink-fill-warning" d={SPARK} />
          <path className="ink-fill-ink" d={SPARK_LINE} />
        </g>
      )}
      {!lit && (
        <g transform={`translate(${now} ${Y})`}>
          <path d={KNOT} fill={accepted ? "var(--card)" : "var(--success)"} />
          <path className="ink-rule ink-tone-ink" d={KNOT} strokeWidth={1.8} />
        </g>
      )}
    </svg>
  );
});
