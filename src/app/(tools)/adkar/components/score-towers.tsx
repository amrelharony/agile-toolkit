/**
 * A group's scores as ADKAR draws them: a stack of blocks for each element, as
 * many as its score, against a line ruled at the barrier's limit. The first
 * stack that doesn't rise above the line is the barrier, and a road barrier
 * stands on it. What comes after it isn't painted: it waits for the barrier to
 * go. Decorative: the pickers under it hold the scores, the line of words over
 * it names the barrier.
 */

import { InkArt } from "@/components/ink/ink-art";
import {
  ADKAR_ELEMENTS,
  BARRIER_MAX,
  ELEMENT_LABEL,
  barrierPoint,
  isScored,
  scoreOf,
} from "@/lib/adkar/model";
import { draftBox, nib } from "@/lib/ink/draft";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
import type { AdkarGroup } from "@/lib/stores/workspace-types";

const TOP_SCORE = 5;
/** One block, and the height it adds, in px. */
const BLOCK = { width: 44, height: 9, pitch: 11 } as const;
/** Room for the highest stack, or for the barrier on one as high as the limit. */
const PLOT = 72;

/** From the ground to the top of a stack of `n`. */
export const stackHeight = (n: number): number => n * BLOCK.pitch;
/** The limit's line runs between the last block that is a barrier and the first that isn't. */
export const LIMIT_AT = stackHeight(BARRIER_MAX) - 1;

const BLOCKS = Array.from({ length: TOP_SCORE }, (_, k) => {
  const y = PLOT - stackHeight(k) - BLOCK.height;
  // Set down by hand: each a hair to one side.
  const d = draftBox(3 + (k % 2 ? 0.9 : -0.6), y, BLOCK.width - 6, BLOCK.height, {
    seed: k + 3,
    r: 2.4,
  });
  return { d, line: nib(d, 1.7, k + 2) };
});

export type StackState = "clear" | "barrier" | "waiting" | "asked" | "open";

/** What each element's stack is, in order: over the limit, the barrier, after it, or not scored. */
export function stackStates(scores: AdkarGroup["scores"] | undefined): StackState[] {
  const b = barrierPoint(scores);
  let past = false;
  return ADKAR_ELEMENTS.map((el) => {
    if (b.element === el) {
      past = true;
      return "barrier";
    }
    if (past) return "waiting";
    if (scoreOf(scores?.[el]) !== null)
      return b.unscoredBefore && before(b.unscoredBefore, el) ? "waiting" : "clear";
    return b.unscoredBefore === el ? "asked" : "open";
  });
}

const before = (a: (typeof ADKAR_ELEMENTS)[number], b: (typeof ADKAR_ELEMENTS)[number]) =>
  ADKAR_ELEMENTS.indexOf(a) < ADKAR_ELEMENTS.indexOf(b);

export function ScoreTowers({ group }: { group: AdkarGroup }) {
  const states = stackStates(group.scores);
  const begun = isScored(group);
  return (
    <div
      className="relative print:break-inside-avoid"
      aria-hidden="true"
      data-towers={states.join(" ")}
    >
      <span
        className="absolute inset-x-0 border-t-2 border-dashed border-sub/60"
        style={{ top: PLOT - LIMIT_AT }}
      />
      <div className="relative grid grid-cols-5 gap-x-3">
        {ADKAR_ELEMENTS.map((el, k) => {
          const score = scoreOf(group.scores[el]) ?? 0;
          const state = states[k];
          const quiet = state === "waiting";
          return (
            <span key={el} className="flex min-w-0 flex-col items-center gap-1">
              <span
                className="relative block w-full border-b-2 border-text"
                style={{ height: PLOT + 2 }}
              >
                <svg
                  viewBox={`0 0 ${BLOCK.width} ${PLOT}`}
                  className="absolute left-1/2 top-0 -translate-x-1/2 overflow-visible"
                  width={BLOCK.width}
                  height={PLOT}
                  focusable="false"
                >
                  {BLOCKS.slice(0, score).map((b) => (
                    <g key={b.d}>
                      <path className="ink-paint ink-fill-paper" d={b.d} />
                      {!quiet && (
                        <path
                          className="ink-paint"
                          d={b.d}
                          style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
                        />
                      )}
                      <path className={quiet ? "ink-fill-sub" : "ink-fill-ink"} d={b.line} />
                    </g>
                  ))}
                  {score === 0 && (
                    <path
                      className="ink-rule ink-tone-sub"
                      d={BLOCKS[0].d}
                      strokeWidth={1.3}
                      strokeDasharray="2.6 3"
                    />
                  )}
                  {state === "asked" && begun && (
                    <text
                      className="ink-word"
                      x={BLOCK.width / 2}
                      y={PLOT - 16}
                      textAnchor="middle"
                      fontSize={16}
                    >
                      ?
                    </text>
                  )}
                </svg>
                {state === "barrier" && (
                  // Its feet stand 4 of its 48 units over the drawing's edge.
                  <span
                    className="absolute left-1/2 h-9 w-9 -translate-x-1/2"
                    style={{ bottom: stackHeight(score) - 3 }}
                  >
                    <InkArt drawing={BARRIER} still rich prints className="h-full w-full" />
                  </span>
                )}
              </span>
              <span className="max-w-full truncate text-center text-xs text-sub">
                <span className="@md:hidden">{ELEMENT_LABEL[el][0]}</span>
                <span className="hidden @md:inline">{ELEMENT_LABEL[el]}</span>
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
