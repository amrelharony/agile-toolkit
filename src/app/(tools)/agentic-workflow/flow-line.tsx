import { InkArt } from "@/components/ink/ink-art";
import { STEP_ART } from "@/lib/ink/drawings/options/agentic-workflow";
import type { AgentNode } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * The line down the left of a workflow's steps. The page keeps a flat list, so
 * the line follows its order; where an agent stored links (`next`), it follows
 * those, and two steps they don't join get a dotted line with no arrow.
 */

/** `back` is a link that runs up the list; `spare` leads to a fallback and nothing else. */
type Thread = "flow" | "back" | "loose" | "spare";

export interface FlowPlace {
  /** A fallback stands beside the line: it runs only when the step before it fails. */
  side: boolean;
  /** A dashed line comes to it from the step before. */
  caught: boolean;
  /** What runs down past this row; null where the line has ended. */
  down: Thread | null;
  /** Where that line arrives, if it does so at this row: the next step, or this one. */
  tip: "next" | "here" | null;
}

type Step = Pick<AgentNode, "id" | "kind" | "next">;

export function flowOf(steps: readonly Step[]): FlowPlace[] {
  const linked = steps.some((s) => s.next?.length);
  const leads = (from: number, to: number) =>
    !linked || Boolean(steps[from].next?.includes(steps[to].id));
  // The step each row's line runs from: the last one before it that isn't a fallback.
  const from: number[] = [];
  steps.forEach((s, i) => from.push(s.kind === "fallback" ? (from[i - 1] ?? -1) : i));

  const places: FlowPlace[] = [];
  let to = -1;
  let spare = false;
  for (let i = steps.length - 1; i >= 0; i--) {
    const side = steps[i].kind === "fallback";
    const at = from[i];
    const caught = side && at >= 0 && leads(at, i);
    let down: Thread | null = null;
    if (at >= 0 && to >= 0) {
      down = leads(at, to) ? "flow" : leads(to, at) ? "back" : "loose";
    } else if (at >= 0 && spare) {
      down = "spare";
    }
    places[i] = {
      side,
      caught,
      down,
      tip: down === "flow" && to === i + 1 ? "next" : down === "back" && !side ? "here" : null,
    };
    if (side) spare ||= caught;
    else {
      to = i;
      spare = false;
    }
  }
  return places;
}

const LOOK: Record<Thread, { dashes?: string; tone: string }> = {
  flow: { tone: "ink-tone-ink" },
  back: { tone: "ink-tone-ink" },
  loose: { dashes: "0.1 6", tone: "ink-tone-sub" },
  spare: { dashes: "5 5", tone: "ink-tone-ink" },
};

/**
 * The step's own shape, and the line from it to the next row. Decorative. On
 * paper, where drawings are left out, a ring stands in the shape's place.
 */
export function FlowMark({
  kind,
  place,
  rich,
}: {
  kind: AgentNode["kind"];
  place: FlowPlace;
  rich: boolean;
}) {
  const { side, caught, down, tip } = place;
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden="true">
      {down && (
        <span
          className={cn(
            "absolute bottom-0 left-[0.8125rem] w-2.5 sm:left-[1.0625rem]",
            side ? "top-0" : "top-10 sm:top-12 print:top-8",
            tip && "mb-1"
          )}
          data-thread={down}
        >
          <svg viewBox="0 0 10 100" preserveAspectRatio="none" className="h-full w-full">
            <path
              className={`ink-rule ${LOOK[down].tone}`}
              d="M5 0C3.8 32 6.2 68 5 100"
              strokeWidth={2.2}
              strokeDasharray={LOOK[down].dashes}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {tip && (
            <svg
              viewBox="0 0 14 10"
              className={cn(
                "absolute left-1/2 h-2.5 w-3.5 -translate-x-1/2",
                tip === "next" ? "-bottom-px" : "-top-px rotate-180"
              )}
            >
              <path className="ink-rule ink-tone-ink" d="M1.6 1.4L7 9L12.6 1" strokeWidth={2.2} />
            </svg>
          )}
        </span>
      )}
      {caught && (
        <svg
          viewBox="0 0 28 30"
          className="absolute left-[1.125rem] top-0 w-[1.125rem] sm:left-[1.375rem] sm:w-7"
        >
          <path
            className="ink-rule ink-tone-ink"
            d="M0 1Q6 20 22 23.6"
            strokeWidth={2.2}
            strokeDasharray="4.4 4.6"
          />
          <path className="ink-rule ink-tone-ink" d="M17 17.4L24.4 24L15.8 28" strokeWidth={2.2} />
        </svg>
      )}
      <InkArt
        drawing={STEP_ART[kind]}
        still
        rich={rich}
        className={cn(
          "absolute top-0 h-9 w-9 sm:h-11 sm:w-11",
          side ? "left-[1.875rem] sm:left-11" : "left-0"
        )}
      />
      <span
        className={cn(
          "absolute top-4 hidden h-3 w-3 rounded-full border-2 border-text print:block",
          side ? "left-12" : "left-4"
        )}
      />
    </span>
  );
}
