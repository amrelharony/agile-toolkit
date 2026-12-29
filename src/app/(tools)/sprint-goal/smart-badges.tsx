"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { SMART_KEYS, SMART_LABELS, type SmartResult } from "./smart";

/** Each check's tooltip: [when it passes, how to make it pass]. */
export type SmartTips = Record<keyof SmartResult, readonly [string, string]>;

// The length check reads the wording only: it says nothing about whether
// the work is achievable, so its tips never claim that.
export const CRITERION_TIPS: SmartTips = {
  specific: [
    "Names concrete things, no vague words",
    "Avoid vague words like improve, better, good",
  ],
  measurable: [
    "Contains a number or a quantity",
    "Add a number, a percentage or a measurable metric",
  ],
  achievable: ["One sentence of 20–300 characters", "Aim for 20–300 characters for clarity"],
  relevant: ["Confirmed relevant by you", "Tick the box to confirm it serves the goal"],
  timeBound: ["Contains a time reference", "Add a deadline like “by end of sprint” or a date"],
};

export const GOAL_TIPS: SmartTips = {
  ...CRITERION_TIPS,
  measurable: [
    "Contains a number or a quantity",
    "Say how much: a number, a percentage, “in one tap”",
  ],
  achievable: [
    "Short enough to remember: one sentence of 20–300 characters",
    "Aim for one sentence of 20–300 characters",
  ],
  relevant: [
    "A business objective or an OKR is linked; whether the goal serves it is the team's call",
    "Write the business objective or link an OKR",
  ],
  timeBound: ["Bound by its sprint or a date", "Choose a sprint, or say by when"],
};

/** A pen's tick and cross: whether a check is met shows without its colour. */
const TICK = nib("M2 8.8Q4.6 10.4 6.4 13.4Q9.6 6 14.4 2.4", 2.6, 3);
const CROSS = nib("M3 3.4Q8 7.2 13 12.8M12.8 3Q7.6 7.8 3.2 13", 2.4, 5);

function SmartBadge({
  label,
  passes,
  tooltip,
}: {
  label: string;
  passes: boolean;
  tooltip: string;
}) {
  // The tip is in the accessible text too: a title tooltip on a badge that
  // can't be focused never reaches keyboard, touch or screen-reader users.
  return (
    <Badge
      title={tooltip}
      className={cn(
        "gap-1",
        passes
          ? "bg-accent-green/15 text-accent-green border-accent-green/30 hover:bg-accent-green/20"
          : "bg-danger/15 text-danger border-danger/30 hover:bg-danger/20"
      )}
    >
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 shrink-0"
        aria-hidden="true"
        focusable="false"
      >
        <path d={passes ? TICK : CROSS} fill="currentColor" />
      </svg>
      {label}
      <span className="sr-only">{passes ? ` (met: ${tooltip})` : ` (not met: ${tooltip})`}</span>
    </Badge>
  );
}

/**
 * The five check badges for one sentence. `relevantControl` sits next to
 * the Relevant badge (a criterion's "relevant" tick). `labels` names each
 * check (the goal's Relevant is "Objective linked").
 */
export function SmartBadges({
  result,
  tips,
  relevantControl,
  labels = SMART_LABELS,
}: {
  result: SmartResult;
  tips: SmartTips;
  relevantControl?: ReactNode;
  labels?: Record<keyof SmartResult, string>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs text-sub">Checks:</span>
      {SMART_KEYS.map((key) => {
        const badge = (
          <SmartBadge
            key={key}
            label={labels[key]}
            passes={result[key]}
            tooltip={tips[key][result[key] ? 0 : 1]}
          />
        );
        if (key !== "relevant" || !relevantControl) return badge;
        return (
          <span key={key} className="flex items-center gap-1.5">
            {badge}
            {relevantControl}
          </span>
        );
      })}
    </div>
  );
}
