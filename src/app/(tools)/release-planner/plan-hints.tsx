"use client";

import Link from "@/components/motion/transition-link";
import { useId } from "react";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { Button } from "@/components/ui/button";
import { changeText } from "@/lib/analytics/changepoint";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import { formatDay } from "@/lib/sprints/release-forecast";
import type { Sprint } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { inputCls } from "./inputs";
import {
  DEFAULT_SPRINT_WINDOW,
  SPRINT_WINDOWS,
  canReplaySince,
  type PaceChange,
  type PlanStart,
  type SprintWindow,
} from "./velocity-source";

/** Under Start: where the date comes from, and that a start set earlier has passed. */
export function StartHint({ start, active }: { start: PlanStart; active: Sprint | undefined }) {
  const after = start.from === "sprint" ? active : undefined;
  if (start.expired) {
    return (
      <span className="text-warning">
        The start you set, {formatDay(start.expired)}, has passed, so this is{" "}
        {after ? `after ${after.name}` : "today"}.
      </span>
    );
  }
  if (after) return `After ${after.name}, which ends ${formatDay(after.endDate.slice(0, 10))}.`;
  return start.from === "today" ? "Today." : "Clear it to start after the active sprint, or today.";
}

/** Under Sprint length: whose length it is when none is typed, and what clearing it goes back to. */
export function LengthHint({
  typed,
  cycle,
  cadence,
}: {
  typed: boolean;
  /** The days from one sprint's start to the next, as the team ran them. */
  cycle: number | null;
  /** The cadence's sprint length. */
  cadence: number;
}) {
  if (typed) {
    return cycle === null
      ? `The cadence says ${plural(cadence, "day")}. Clear it to follow the cadence.`
      : `Your sprints start ${plural(cycle, "day")} apart. Clear it to follow them.`;
  }
  if (cycle !== null && cycle !== cadence) {
    return `${plural(cycle, "day")}, as your sprints have run. The cadence says ${cadence}.`;
  }
  return (
    <>
      {plural(cadence, "day")}, from the team&apos;s cadence (
      <Link href="/team" className="text-accent underline-offset-2 hover:underline">
        Team charter
      </Link>
      ).
    </>
  );
}

/**
 * The finished sprints a forecast replays: how many, only the choices that
 * differ, and what to do when the pace changed among them.
 */
export function SprintWindowField({
  window,
  onFile,
  change,
  changedAt,
  onWindow,
}: {
  window: SprintWindow;
  /** Finished sprints on file. */
  onFile: number;
  change: PaceChange | null;
  /** The name of the first sprint at the new pace. */
  changedAt: string;
  onWindow: (v: SprintWindow) => void;
}) {
  const id = useId();
  const shorter = SPRINT_WINDOWS.filter((w) => w < onFile);
  if (shorter.length === 0) return null;
  // Under the usual window, "All 8" is that window: it stays 10 once there are 30.
  const all = onFile > DEFAULT_SPRINT_WINDOW ? "all" : DEFAULT_SPRINT_WINDOW;
  const since = canReplaySince(change);
  const picked = window === "change" ? (since ? "change" : DEFAULT_SPRINT_WINDOW) : window;
  const pace = change && `${changeText(change)} points a sprint at ${changedAt}`;
  const short = change ? MIN_SAMPLE.forecast - change.since : 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 py-1">
        <label htmlFor={id} className="text-sm text-text">
          Sprints to replay
        </label>
        <select
          id={id}
          value={picked === "change" ? picked : String(shorter.find((w) => w === picked) ?? "all")}
          onChange={(e) =>
            onWindow(
              e.target.value === "change"
                ? "change"
                : (shorter.find((w) => String(w) === e.target.value) ?? all)
            )
          }
          className={cn(inputCls, "h-11 rounded-md border px-2 text-sm pointer-fine:md:h-9")}
        >
          {since && <option value="change">The {change?.since} since the pace changed</option>}
          {shorter.map((w) => (
            <option key={w} value={w}>
              The last {w}
            </option>
          ))}
          <option value="all">All {onFile}</option>
        </select>
      </div>
      {pace && picked === "change" && <p>Only the sprints since the pace {pace}.</p>}
      {pace && picked !== "change" && (
        <CalloutAlert tone="warning">
          <div className="space-y-2 text-sub">
            <p>
              The pace {pace}, and this replays the sprints before it too.{" "}
              {!since &&
                `Close ${plural(short, "more sprint", "more sprints")} to forecast from the new pace alone.`}
            </p>
            {since && (
              <Button type="button" variant="outline" size="sm" onClick={() => onWindow("change")}>
                Replay only the {change?.since} since
              </Button>
            )}
          </div>
        </CalloutAlert>
      )}
    </>
  );
}
