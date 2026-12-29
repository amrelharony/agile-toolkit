import { useMemo } from "react";
import { draftBox, draftWeb, nib, webPoint, type Point } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import type { SprintScores } from "@/lib/sprints/compare";
import { cn } from "@/lib/utils";
import { DIMENSIONS, MAX_RATING } from "./view";

const MID = 32;
const RADIUS = 28;
const WEB = draftWeb(MID, MID, RADIUS, DIMENSIONS.length, [0.5], 5);

/** The slip a compared sprint is pinned up on, and its pin. */
const SLIP = draftBox(-3, -2, 70, 68, { seed: 7, r: 3 });
const SLIP_LINE = nib(SLIP, 2, 3);
const HEAD = ring(58, 1, 5.4, 5.4, -2.2, 0.3);
const HEAD_LINE = nib(HEAD, 2, 4);
const NEEDLE = nib("M54.4 5.4L48.6 11.8", 2.4, 5);

/**
 * The corners of a sprint's own shape: one on each spoke it has a score for, in the
 * radar's order and on its scale, 0 in the middle and 10 on the rim.
 */
export function shapeOf(scores: SprintScores): Point[] {
  return DIMENSIONS.flatMap((dim, i) => {
    const { value } = scores[dim];
    if (value === null || !Number.isFinite(value)) return [];
    const share = Math.max(0, Math.min(1, value / MAX_RATING));
    return [webPoint(MID, MID, RADIUS * share, i, DIMENSIONS.length)];
  });
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * One sprint's shape by itself. On the radar five of them lie on each other; here each
 * can be known by its outline as well as its colour. Decorative: the scores are written
 * beside it.
 */
export function SprintShape({
  scores,
  color,
  list = false,
  pinned = false,
  className,
}: {
  scores: SprintScores;
  /** The sprint's colour on the radar. */
  color: string;
  /** In the list of sprints: with room for the slip and the pin of a compared one. */
  list?: boolean;
  pinned?: boolean;
  /** Its size. Default `h-12 w-12`. */
  className?: string;
}) {
  const corners = useMemo(() => shapeOf(scores), [scores]);
  const outline =
    corners.length > 0 && `M${corners.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")}Z`;
  return (
    <svg
      viewBox={list ? "-5 -7 76 76" : "0 0 64 64"}
      className={cn("pointer-events-none h-12 w-12 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-shape={corners.length}
      data-pinned={pinned || undefined}
    >
      {pinned && (
        <>
          <path className="ink-shade" d={SLIP} transform="translate(2.4 2.4)" />
          <path className="ink-paint ink-fill-paper" d={SLIP} />
          <path className="ink-fill-ink" d={SLIP_LINE} />
        </>
      )}
      <path className="ink-rule ink-tone-sub" d={WEB.web} strokeWidth={0.9} opacity={0.6} />
      <path
        className="ink-rule ink-tone-sub"
        d={WEB.rim}
        strokeWidth={1.4}
        strokeDasharray={outline ? undefined : "3 3.4"}
      />
      {outline && (
        <path
          d={outline}
          fill={color}
          fillOpacity={0.3}
          stroke={color}
          strokeWidth={2.6}
          strokeLinejoin="round"
        />
      )}
      {corners.map(([x, y], i) => (
        <circle key={i} cx={r1(x)} cy={r1(y)} r={2.4} fill={color} />
      ))}
      {pinned && (
        <>
          <path className="ink-fill-ink" d={NEEDLE} />
          <path className="ink-paint ink-fill-paper" d={HEAD} />
          <path className="ink-paint ink-fill-danger" d={HEAD} />
          <path className="ink-fill-ink" d={HEAD_LINE} />
        </>
      )}
    </svg>
  );
}

/** A score as a tube with ten places, in the sprint's colour; dashed while it isn't scored. */
export function ScoreMeter({ value, color }: { value: number | null; color: string }) {
  if (value === null) {
    return (
      <div
        className="h-2.5 max-w-[12rem] rounded border-[1.25px] border-dashed border-border"
        aria-hidden="true"
        data-score="none"
      />
    );
  }
  return (
    <div className="relative max-w-[12rem]" aria-hidden="true" data-score={value}>
      <div className="meter meter-sm">
        <div
          className="meter-fill"
          style={{ width: `${(value / MAX_RATING) * 100}%`, backgroundColor: color }}
        />
      </div>
      {Array.from({ length: MAX_RATING - 1 }, (_, i) => (
        <span
          key={i}
          className="absolute bottom-0 h-1 w-px bg-border"
          style={{ left: `${((i + 1) / MAX_RATING) * 100}%` }}
        />
      ))}
    </div>
  );
}
