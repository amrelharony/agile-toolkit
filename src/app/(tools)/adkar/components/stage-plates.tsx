"use client";

/**
 * The five elements as a row of arrow plates, each pushing into the next, as on
 * the tool's own cover: the ones done are painted and ticked, a pin stands over
 * the one the change is at, the ones to come are only an outline, and a road
 * barrier stands over the element a group is held at. The list around it says
 * all of this in words, so the drawn part is decorative.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { useBoxWidth } from "@/hooks/use-box-width";
import { ADKAR_ELEMENTS } from "@/lib/adkar/model";
import { nib } from "@/lib/ink/draft";
import { TICK } from "@/lib/ink/drawings/marks";
import { ELEMENT_ART, PIN } from "@/lib/ink/drawings/options/adkar";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
import { r1 } from "@/lib/ink/rng";
import { outlined } from "@/lib/ink/unpainted";
import type { AdkarElement } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

export type PlateState = "done" | "now" | "next";

const COUNT = ADKAR_ELEMENTS.length;
/** The plates' height, how far their points reach, and the gap between two, in px. */
export const PLATE = { height: 48, tip: 13, gap: 5 } as const;
/** Room the last point needs past its own fifth of the row (the list's right padding). */
const REACH = PLATE.tip - PLATE.gap;

/** Plate `k` in a row `wide` px across: flat at the left for the first, notched for the rest. */
export function platePath(k: number, wide: number): string {
  const cell = (wide - REACH) / COUNT;
  const { height: h, tip, gap } = PLATE;
  const x = k * cell + 1;
  const e = (k + 1) * cell - gap - 1;
  // A hand never rules two alike.
  const lean = k % 2 ? 0.8 : -0.7;
  const p = (a: number, b: number) => `${r1(a)} ${r1(b)}`;
  const notch = k === 0 ? "" : `L${p(x + tip, h / 2 + lean)}`;
  return (
    `M${p(x, 2)}Q${p((x + e) / 2, 2 + lean)} ${p(e, 2.4)}L${p(e + tip, h / 2)}` +
    `L${p(e - 0.4, h - 2)}Q${p((x + e) / 2, h - 2 - lean)} ${p(x + 0.4, h - 2.2)}${notch}Z`
  );
}

const AHEAD = Object.fromEntries(
  ADKAR_ELEMENTS.map((el) => [el, outlined(ELEMENT_ART[el])])
) as typeof ELEMENT_ART;

const PAINT: Record<PlateState, number> = { done: 0.32, now: 0.7, next: 0 };

/** The plates themselves, under the row of steps: its first child, as wide as it is. */
export function StagePlates({ states }: { states: readonly PlateState[] }) {
  const [ref, room] = useBoxWidth<SVGSVGElement>();
  // Until it's measured it is drawn for a middling row and stretched to this one.
  const wide = room || 640;
  const plates = useMemo(
    () =>
      ADKAR_ELEMENTS.map((_, k) => {
        const d = platePath(k, wide);
        return { d, thin: nib(d, 1.7, k + 2), thick: nib(d, 3, k + 2) };
      }),
    [wide]
  );
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${wide} ${PLATE.height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 top-7 h-12 w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-plates={states.join(" ")}
    >
      {plates.map((p, k) => {
        const state = states[k];
        return (
          <g key={k} transform={state === "now" ? "translate(-0.5 -2.5)" : undefined}>
            {state === "now" && (
              <path className="ink-shade" d={p.d} transform="translate(2.5 3.5)" />
            )}
            <path className="ink-paint ink-fill-paper" d={p.d} />
            {PAINT[state] > 0 && (
              <path
                className="ink-paint"
                d={p.d}
                style={{
                  fill: "var(--tool-pigment, var(--pigment-accent))",
                  opacity: PAINT[state],
                }}
              />
            )}
            <path
              className={state === "next" ? "ink-fill-sub" : "ink-fill-ink"}
              d={state === "now" ? p.thick : p.thin}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** What stands over a plate, and the element's own picture on it. */
export function PlateMarks({
  element,
  state,
  barrier,
}: {
  element: AdkarElement;
  state: PlateState;
  /** A group is held at this element. */
  barrier: boolean;
}) {
  return (
    <span className="relative flex w-full flex-col items-center" aria-hidden="true">
      <span className="flex h-7 items-end justify-center gap-0.5 pb-0.5">
        {state === "done" && <InkArt drawing={TICK} still prints className="h-5 w-5" />}
        {state === "now" && <InkArt drawing={PIN} still prints className="h-6 w-6" />}
        {barrier && <InkArt drawing={BARRIER} still prints className="h-6 w-6" />}
      </span>
      {/* The notch takes some of the plate's left, so its middle is a little to the right. */}
      <span className={cn("flex h-12 items-center pl-1", element !== "awareness" && "pl-3")}>
        <InkArt
          drawing={state === "next" ? AHEAD[element] : ELEMENT_ART[element]}
          still
          rich
          prints
          className={cn("h-9 w-9", state === "now" && "-translate-y-0.5")}
        />
      </span>
    </span>
  );
}
