import { TallyStrokes, STROKES_MAX } from "@/components/ink/tally-strokes";
import { draftCurve, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";

const TAG = "M25.4 2.6L109 1.8L110.2 33.2L25 34L12.8 24.8L12.2 11.6Z";
const TAG_LINE = nib(TAG, 2, 4);
const HOLE = nib(ring(21, 18, 3, 3, -2, 0.3), 1.6, 3);
const STRING = nib(
  draftCurve([
    [20.4, 17.6],
    [12, 9],
    [4, 11],
    [2.4, 20],
    [8, 25],
  ]),
  1.6,
  6
);

/** What paying it down is worth, on the ticket that hangs from the debt. */
export function ScoreTag({ score }: { score: number }) {
  return (
    <span className="relative inline-flex h-9 w-28 shrink-0 items-center justify-center gap-1.5 pl-5 text-text">
      <svg
        viewBox="0 0 112 36"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={TAG} />
        <path className="ink-tint ink-fill-warning" d={TAG} />
        <path className="ink-fill-ink" d={TAG_LINE} />
        <path className="ink-paint ink-fill-paper" d={disc(21, 18, 3)} />
        <path className="ink-fill-ink" d={HOLE} />
        <path className="ink-fill-sub" d={STRING} />
      </svg>
      <span className="relative font-sans text-xs text-sub">Score</span>
      <span className="relative font-data text-base font-semibold">
        {Math.round(score * 10) / 10}
      </span>
    </span>
  );
}

/** A stroke for every sprint it has been left; past the strokes, dots say there were more. */
export function SprintStrokes({ sprints }: { sprints: number | null }) {
  if (!sprints || sprints < 1) return null;
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      <TallyStrokes count={Math.min(STROKES_MAX, sprints)} />
      {sprints > STROKES_MAX && <span className="text-text">…</span>}
    </span>
  );
}
