"use client";

/**
 * Kotter's eight steps as a staircase: a step is painted and ticked once it's
 * done, hatched halfway up while it is partly there, and only an outline until
 * then. A pin stands on the first gap and a flag on the top. Decorative: the
 * line over it says how many are done and the first gap, the list under it
 * holds every step.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { useBoxWidth } from "@/hooks/use-box-width";
import { KOTTER_STEPS, kotterGap, kotterStatusOf } from "@/lib/adkar/kotter";
import { draftBox, draftHatch, nib } from "@/lib/ink/draft";
import { TICK } from "@/lib/ink/drawings/marks";
import { PIN } from "@/lib/ink/drawings/options/adkar";
import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const FIRST = 40;
const RISE = 11;
/** Room over the top step for its flag, or the pin on it. */
const OVER = 30;
const HEIGHT = OVER + FIRST + RISE * (KOTTER_STEPS.length - 1) + 2;

/** Step `k`'s box on stairs `wide` px across. */
export function stepBox(k: number, wide: number) {
  const w = (wide - 4) / KOTTER_STEPS.length;
  const h = FIRST + RISE * k;
  return { x: 2 + k * w, y: HEIGHT - 2 - h, w, h };
}

export function KotterStairs({ kotter }: { kotter: AdkarInitiative["kotter"] }) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const wide = room || 560;
  const steps = useMemo(
    () =>
      KOTTER_STEPS.map((_, k) => {
        const { x, y, w, h } = stepBox(k, wide);
        const d = draftBox(x, y, w, h, { seed: k + 3, r: 2.5, bow: 0.6 });
        const half = draftBox(x + 1, y + h / 2, w - 2, h / 2 - 1, { seed: k + 9, r: 2, bow: 0.6 });
        return {
          d,
          line: nib(d, 1.9, k + 2),
          half,
          hatch: draftHatch(x + 2, y + h / 2, w - 4, h / 2 - 2, { gap: 8, seed: k + 1 }),
        };
      }),
    [wide]
  );
  const gap = kotterGap(kotter);
  const states = KOTTER_STEPS.map((s) => kotterStatusOf(kotter, s));
  return (
    <div
      ref={ref}
      className="relative mx-auto w-full max-w-xl"
      style={{ height: HEIGHT }}
      aria-hidden="true"
      data-stairs={states.join(" ")}
    >
      <svg
        viewBox={`0 0 ${wide} ${HEIGHT}`}
        // On paper the box is another width than the measured one: the stairs keep under their steps.
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        {steps.map((s, k) => {
          const state = states[k];
          return (
            <g key={s.d}>
              <path className="ink-paint ink-fill-paper" d={s.d} />
              {state !== "not-yet" && (
                <path
                  className="ink-tint"
                  d={state === "done" ? s.d : s.half}
                  style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.6 }}
                />
              )}
              {state === "partly" && (
                <path className="ink-rule ink-tone-sub" d={s.hatch} strokeWidth={1.4} />
              )}
              {state === "not-yet" ? (
                <path
                  className="ink-rule ink-tone-sub"
                  d={s.d}
                  strokeWidth={1.6}
                  strokeDasharray="4 4"
                />
              ) : (
                <path className="ink-fill-ink" d={s.line} />
              )}
            </g>
          );
        })}
      </svg>
      {KOTTER_STEPS.map((step, k) => {
        const { x, y, w } = stepBox(k, wide);
        const state = states[k];
        const last = k === KOTTER_STEPS.length - 1;
        return (
          <span
            key={step}
            className="absolute flex flex-col items-center"
            style={{ left: `${((x + w / 2) / wide) * 100}%`, top: y + 6, translate: "-50% 0" }}
          >
            <span
              className={cn(
                "font-data text-xs font-semibold leading-none",
                state === "not-yet" ? "text-sub" : "text-text"
              )}
            >
              {k + 1}
            </span>
            {state === "done" && (
              <InkArt drawing={TICK} still prints className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            {step === gap && (
              <InkArt
                drawing={PIN}
                still
                prints
                className={cn("absolute bottom-full mb-[7px] h-6 w-6", last && "right-1")}
              />
            )}
            {last && (
              <PoleFlag
                color="var(--success)"
                className={cn("absolute bottom-full mb-[5px]", step === gap && "left-1")}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
