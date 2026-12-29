import { forwardRef, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { TickBox } from "@/components/ink/tick-box";
import { OBJECTIVE } from "@/lib/ink/drawings/options/sprint-goal";
import type { Okr } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { okrMeasuredPercent, okrProgressLabel } from "./okr-links";
import { OkrMeter } from "./okr-meter";
import type { AcceptanceCriterion } from "./smart";

/** The flag's cloth, stretched to the goal's own words: it waves, and its end is cut in a notch. */
const CLOTH = "M0 6C16 -1 32 9 52 5S82 0 99 5L93.5 50L98.6 95C82 100 64 91 46 96S16 100 0 94Z";
/** The hill the pole stands on. */
const HILL = "M0 19C5 17 6 5 14 4.6C22 5 25 16 40 18.4";

/** One part's name on the sheet. */
function Part({ children }: { children: ReactNode }) {
  return <span className="font-display text-sm font-semibold text-accent">{children}</span>;
}

/**
 * The goal as it stands, as the flag the team walks to: the goal is written on the cloth, the
 * acceptance criteria are the numbered rungs of its pole, and the linked OKRs' measures lie at
 * its foot. The pole and the cloth hold the team's words, so they print and go into the picture.
 */
export const GoalSheet = forwardRef<
  HTMLDivElement,
  {
    sprintName?: string;
    objective: string;
    goal: string;
    /** The goal's five checks in their order, and the names of those it misses. */
    checks: readonly boolean[];
    missing: readonly string[];
    criteria: readonly AcceptanceCriterion[];
    okrs: readonly Okr[];
    notes: readonly string[];
  }
>(function GoalSheet({ sprintName, objective, goal, checks, missing, criteria, okrs, notes }, ref) {
  const unset = <span className="text-sub italic">Not yet defined</span>;
  const flying = goal.trim() !== "";
  return (
    <div
      ref={ref}
      className="space-y-4 break-words rounded-lg border border-border bg-card p-4 text-sm print:break-inside-avoid"
    >
      {sprintName && (
        <div>
          <Part>Sprint</Part>
          <p className="mt-0.5 text-text">{sprintName}</p>
        </div>
      )}

      <div className="flex items-start gap-3">
        <InkArt drawing={OBJECTIVE} still className="h-10 w-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <Part>Business Objective</Part>
          <p className="mt-0.5 text-text">{objective || unset}</p>
        </div>
      </div>

      <div className="relative">
        {/* The pole, from its knob down to the hill. */}
        <svg
          viewBox="0 0 4 100"
          preserveAspectRatio="none"
          className="absolute bottom-3 left-3 top-3 h-[calc(100%-1.5rem)] w-1 overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d="M2 0C2.6 34 1.4 70 2 100"
            strokeWidth={3}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <InkCircle
          decorative
          paint="warning"
          className="absolute left-[7px] top-0 h-3.5 w-3.5"
          seed={3}
        />

        <div className="relative ml-[13.5px] mt-3 py-4 pl-4 pr-[9%]">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 -z-0 h-full w-full overflow-visible"
            aria-hidden="true"
            focusable="false"
            data-cloth={flying ? "flying" : "unset"}
          >
            {flying && (
              <path
                className="ink-tint"
                d={CLOTH}
                style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
              />
            )}
            <path
              className={cn("ink-rule", flying ? "ink-tone-ink" : "ink-tone-sub")}
              d={CLOTH}
              strokeWidth={2}
              strokeDasharray={flying ? undefined : "5 5"}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="relative">
            <Part>Sprint Goal</Part>
            <p className="mt-0.5 text-base font-medium leading-snug text-text">{goal || unset}</p>
          </div>
        </div>

        {flying && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 pl-9">
            <span className="inline-flex gap-1" aria-hidden="true">
              {checks.map((met, i) => (
                <TickBox key={i} state={met ? "done" : "open"} className="h-4 w-4" />
              ))}
            </span>
            <p className="text-xs text-sub">
              Checks {checks.length - missing.length}/{checks.length}
              {missing.length > 0 && `, missing ${missing.join(", ")}`}
            </p>
          </div>
        )}

        <div className="mt-4">
          <div className="pl-9">
            <Part>Acceptance Criteria</Part>
          </div>
          {criteria.length > 0 ? (
            <ol className="mt-1.5 space-y-2.5 [list-style-type:'']">
              {criteria.map((c, i) => (
                <li key={c.id} className="relative min-h-7 pl-9 pt-0.5 text-text">
                  <InkCircle seed={i} className="absolute left-0 top-0 font-data">
                    {i + 1}
                  </InkCircle>
                  {c.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-0.5 pl-9 italic text-sub">No criteria added</p>
          )}
        </div>

        {/* The hill it stands on, and the ground on to the sheet's edge. */}
        <div className="mt-2 flex h-5" aria-hidden="true">
          <svg viewBox="0 0 40 20" className="h-5 w-10 shrink-0 overflow-visible" focusable="false">
            <path className="ink-paint ink-fill-paper" d={`${HILL}L40 20L0 20Z`} />
            <path className="ink-paint ink-fill-moss" d={`${HILL}L40 20L0 20Z`} />
            <path className="ink-rule ink-tone-ink" d={HILL} strokeWidth={2} />
          </svg>
          <svg
            viewBox="0 0 100 20"
            preserveAspectRatio="none"
            className="h-5 min-w-0 flex-1 overflow-visible"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-ink"
              d="M0 18.4C24 19.6 60 16.8 100 18.6"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      </div>

      <div>
        <Part>Key Results</Part>
        {okrs.length === 0 && notes.length === 0 && (
          <p className="mt-0.5 italic text-sub">No OKRs linked</p>
        )}
        {okrs.length > 0 && (
          <ul className="mt-1 space-y-2">
            {okrs.map((o) => (
              <li key={o.id} className="text-text">
                <bdi>{o.objective}</bdi>{" "}
                <span className="text-xs text-sub">({okrProgressLabel(o)})</span>
                <OkrMeter percent={okrMeasuredPercent(o)} className="mt-0.5" />
              </li>
            ))}
          </ul>
        )}
        {notes.length > 0 && (
          <ul className="ink-points mt-1.5 space-y-1">
            {notes.map((kr, i) => (
              <li key={i} className="text-sub">
                {kr}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
});
