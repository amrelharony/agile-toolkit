"use client";

/**
 * The plan at a glance: one ruled line with a block per module (on a phone a
 * bar in each module's own row), and under it each module in words, with its
 * start and end when the plan has a start time, the breaks, and the total
 * against the time you have. Then What to check: our own rules of thumb
 * (lib/training/model `trainingGaps`), always shown, no AI.
 */

import { InkArt } from "@/components/ink/ink-art";
import { TickBox } from "@/components/ink/tick-box";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import { BREAK_CUP } from "@/lib/ink/drawings/options/training-planner";
import type { TrainingPlan } from "@/lib/stores/workspace-types";
import {
  durationWords,
  moduleMinutes,
  partsText,
  planTotals,
  schedule,
  trainingGaps,
} from "@/lib/training/model";
import { timedParts } from "./plan-line";
import { PartsBlock, PartsKey, PlanStrip } from "./plan-strip";

export function Timeline({ plan }: { plan: TrainingPlan }) {
  const totals = planTotals(plan);
  const times = new Map(schedule(plan).map((t) => [t.moduleId, t]));
  if (plan.modules.length === 0) {
    return <p className="text-sm text-sub">Add a module to see the timeline.</p>;
  }
  const longest = Math.max(...plan.modules.map(moduleMinutes));
  return (
    <div className="space-y-4 @container">
      {longest > 0 && (
        <div className="break-inside-avoid space-y-4">
          <PartsKey />
          <PlanStrip plan={plan} className="hidden @lg:block" />
        </div>
      )}
      <ol className="space-y-3" aria-label="Timeline">
        {plan.modules.map((m, i) => {
          const at = times.get(m.id);
          const total = moduleMinutes(m);
          return (
            <li key={m.id} className="min-w-0 space-y-1">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-text">
                <span className="min-w-0 break-words font-medium">
                  {i + 1}. {m.title}
                </span>
                <span className="text-xs text-sub">
                  {at ? `${at.start}–${at.end}, ` : ""}
                  {total} min
                </span>
              </p>
              {total > 0 && (
                // As long as its minutes, against the longest module.
                <div className="@lg:hidden" style={{ width: `${(total / longest) * 100}%` }}>
                  <PartsBlock parts={timedParts(m)} className="h-10" />
                </div>
              )}
              <p className="text-xs text-sub">{partsText(m)}</p>
              {(m.breakAfter ?? 0) > 0 && i < plan.modules.length - 1 && (
                <p className="flex items-center gap-2 pt-2 text-xs text-sub">
                  <InkArt drawing={BREAK_CUP} still rich prints className="h-8 w-8 shrink-0" />
                  <span>Then a break, {m.breakAfter} min.</span>
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-text">
        Planned: {durationWords(totals.total)}
        {totals.breaks > 0 ? ` with ${durationWords(totals.breaks)} of breaks` : ""}
        {plan.minutes !== undefined ? `, of the ${durationWords(plan.minutes)} you have.` : "."}
      </p>
    </div>
  );
}

export function WhatToCheck({ plan }: { plan: TrainingPlan }) {
  const gaps = trainingGaps(plan);
  if (gaps.length === 0) {
    return (
      <AmrBeside picture={AMR_CLEAR_ROAD}>
        <p className="text-sm text-text">Nothing to check right now.</p>
      </AmrBeside>
    );
  }
  return (
    <ul className="space-y-1.5" aria-label="What to check">
      {gaps.map((g, i) => (
        <li key={`${g.kind}-${g.moduleId ?? ""}-${i}`} className="flex items-start gap-2 text-sm">
          <TickBox state="late" className="-mt-0.5" />
          <span className="min-w-0 break-words text-text">{g.text}</span>
        </li>
      ))}
    </ul>
  );
}
