"use client";

/**
 * The plan at a glance: per module a stacked bar of its four parts with the
 * same in words, its start and end when the plan has a start time, the
 * breaks, and the total against the time you have. Then What to check: our
 * own rules of thumb (lib/training/model `trainingGaps`), always shown, no AI.
 */

import { AlertTriangle } from "lucide-react";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import type { FourC, TrainingPlan } from "@/lib/stores/workspace-types";
import {
  durationWords,
  moduleMinutes,
  partsText,
  planTotals,
  schedule,
  trainingGaps,
} from "@/lib/training/model";
import { cn } from "@/lib/utils";

/** Each part's shade in the bar (own-colour tints, /20 at most). */
const PART_SHADE: Record<FourC, string> = {
  connections: "bg-info/20",
  concepts: "bg-accent/20",
  practice: "bg-success/20",
  conclusions: "bg-warning/20",
};

export function Timeline({ plan }: { plan: TrainingPlan }) {
  const totals = planTotals(plan);
  const times = new Map(schedule(plan).map((t) => [t.moduleId, t]));
  if (plan.modules.length === 0) {
    return <p className="text-sm text-sub">Add a module to see the timeline.</p>;
  }
  return (
    <div className="space-y-3">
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
                <div
                  aria-hidden="true"
                  className="flex h-3 w-full overflow-hidden rounded-full border border-border"
                >
                  {m.parts.map((p) =>
                    p.minutes > 0 ? (
                      <span
                        key={p.c}
                        className={cn("h-full basis-0", PART_SHADE[p.c])}
                        style={{ flexGrow: p.minutes }}
                      />
                    ) : null
                  )}
                </div>
              )}
              <p className="text-xs text-sub">{partsText(m)}</p>
              {(m.breakAfter ?? 0) > 0 && i < plan.modules.length - 1 && (
                <p className="text-xs text-sub">Then a break, {m.breakAfter} min.</p>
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
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span className="min-w-0 break-words text-text">{g.text}</span>
        </li>
      ))}
    </ul>
  );
}
