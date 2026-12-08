"use client";

/**
 * Where the time goes: your latest reading beside the team's latest round,
 * as each stance's share in paired bars (You, then Team, each named, so
 * colour is never the only cue), inside ChartFigure with its summary
 * sentence and "View as table". Under it, Since last time (the change
 * from your reading before) and, when the stances that are easy to slip
 * into took more than a quarter of your latest points, the nudge with a
 * tool for each of them you gave points to. No radar: twelve labels don't
 * fit a phone. Example readings show only while there are no real ones:
 * never beside, or as the reading before, a real one.
 */

import { useId } from "react";
import Link from "@/components/motion/transition-link";
import { ChartFigure } from "@/components/shared/chart-card";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import { listAnd, type ChartTable } from "@/lib/charts/chart-text";
import { dayLabel } from "@/lib/coaching/model";
import {
  MISREAD_IDS,
  STANCES,
  changeSince,
  comparedReadings,
  latestReading,
  misreadShare,
  needsNudge,
  percentsOf,
  readingBefore,
  stanceInfo,
  topStances,
  type StanceInfo,
} from "@/lib/coaching/stances";
import { getToolById } from "@/lib/constants/tools";
import type { StanceId, StanceReading } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { unitAfter } from "@/lib/utils/unit-after";

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

const tops = (reading: StanceReading, percents: Record<StanceId, number>) =>
  listAnd(topStances(reading.points).map((id) => `${stanceInfo(id).name} (${percents[id]}%)`));

const people = (n: number) => `${n} ${unitAfter(n, "people")}`;

/** The chart's one sentence: what each side put first, and the share easy to slip into. */
export function compareSummary(self: StanceReading | null, team: StanceReading | null): string {
  if (self && team) {
    return `You put the most points on ${tops(self, percentsOf(self.points))}; the team puts the most dots on ${tops(team, percentsOf(team.points))}. The stances easy to slip into take ${misreadShare(self)}% of yours and ${misreadShare(team)}% of the team's.`;
  }
  if (self) {
    return `Your reading of ${dayLabel(self.date)} puts the most points on ${tops(self, percentsOf(self.points))}. The stances easy to slip into take ${misreadShare(self)}%.`;
  }
  if (team) {
    return `The team's round of ${dayLabel(team.date)}, from ${people(team.answers ?? 0)}, puts the most dots on ${tops(team, percentsOf(team.points))}. The stances easy to slip into take ${misreadShare(team)}%.`;
  }
  return "";
}

const points = (n: number) => `${n} ${unitAfter(n, "points")}`;

/**
 * "Since your reading of 26 Oct 2026: Coach up 2 points, Note taker down 2 points."
 * Both are self readings of the same 20 points, so the change is said in
 * those points, the ones the person spread: the biggest rise and the
 * biggest fall.
 */
export function sinceText(latest: StanceReading, previous: StanceReading): string {
  const moved = (id: StanceId) => (latest.points[id] ?? 0) - (previous.points[id] ?? 0);
  const ids = STANCES.map((s) => s.id);
  const up = ids.filter((id) => moved(id) > 0).sort((a, b) => moved(b) - moved(a))[0];
  const down = ids.filter((id) => moved(id) < 0).sort((a, b) => moved(a) - moved(b))[0];
  const head = `Since your reading of ${dayLabel(previous.date)}`;
  if (!up && !down) return `${head}, nothing has moved.`;
  const parts = [
    ...(up ? [`${stanceInfo(up).name} up ${points(moved(up))}`] : []),
    ...(down ? [`${stanceInfo(down).name} down ${points(-moved(down))}`] : []),
  ];
  return `${head}: ${parts.join(", ")}.`;
}

function Bar({ who, percent, tone }: { who: string; percent: number; tone: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="w-10 shrink-0 text-xs text-sub">{who}</span>
      <span className="h-2.5 min-w-0 flex-1 rounded bg-card-hover">
        <span className={cn("block h-2.5 rounded", tone)} style={{ width: `${percent}%` }} />
      </span>
      <span className="w-10 shrink-0 text-right font-data text-xs text-text">{percent}%</span>
    </span>
  );
}

export function StanceCompare({ readings: all }: { readings: readonly StanceReading[] }) {
  const titleId = useId();
  const readings = comparedReadings(all);
  const self = latestReading(readings, "self");
  const team = latestReading(readings, "team");
  if (!self && !team) return null;
  const previous = self ? readingBefore(readings, self) : null;
  const you = self ? percentsOf(self.points) : null;
  const them = team ? percentsOf(team.points) : null;
  const change = self && previous ? changeSince(self, previous) : null;

  const youLabel = self ? `You, ${dayLabel(self.date)}` : "";
  const teamLabel = team ? `Team, ${dayLabel(team.date)}, ${people(team.answers ?? 0)}` : "";
  const table: ChartTable = {
    caption: "Each stance's share of the points",
    columns: [
      "Stance",
      ...(self ? ["You (latest)"] : []),
      ...(team ? ["Team (latest)"] : []),
      ...(change ? ["Change since last time"] : []),
    ],
    rows: STANCES.map((s) => [
      s.misread ? `${s.name} (easy to slip into)` : s.name,
      ...(you ? [`${you[s.id]}%`] : []),
      ...(them ? [`${them[s.id]}%`] : []),
      // The change in the stance's share, beside the shares, so a % too.
      ...(change ? [`${signed(change[s.id])}%`] : []),
    ]),
  };

  const rows = (list: readonly StanceInfo[]) => (
    <ul className="space-y-2">
      {list.map((s) => (
        <li
          key={s.id}
          className="grid min-w-0 grid-cols-1 items-center gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]"
        >
          <span className="min-w-0 text-xs font-medium text-text">{s.name}</span>
          <span className="min-w-0 space-y-0.5">
            {you && <Bar who="You" percent={you[s.id]} tone="bg-accent" />}
            {them && <Bar who="Team" percent={them[s.id]} tone="bg-info" />}
          </span>
        </li>
      ))}
    </ul>
  );

  // The nudge names a tool for each stance easy to slip into that took points.
  const nudges =
    self && needsNudge(self)
      ? MISREAD_IDS.filter((id) => (self.points[id] ?? 0) > 0).flatMap((id) => {
          const info = stanceInfo(id);
          const tool = info.nudge ? getToolById(info.nudge) : undefined;
          return tool ? [{ id, name: info.name, tool }] : [];
        })
      : [];

  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h3 id={titleId} className="text-sm font-semibold text-text">
        Where the time goes
      </h3>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub" aria-label="Readings shown">
        {self && (
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-accent" aria-hidden="true" />
            {youLabel}
          </li>
        )}
        {team && (
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-info" aria-hidden="true" />
            {teamLabel}
          </li>
        )}
      </ul>
      <ChartFigure labelledBy={titleId} summary={compareSummary(self, team)} table={table}>
        <div className="space-y-3">
          {rows(STANCES.filter((s) => !s.misread))}
          <p className="text-xs font-semibold uppercase tracking-wider text-sub">
            Easy to slip into
          </p>
          {rows(STANCES.filter((s) => s.misread))}
        </div>
      </ChartFigure>
      {self && previous && <p className="text-sm text-text">{sinceText(self, previous)}</p>}
      {self && nudges.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-warning/40 bg-warning/10 p-3">
          <p className="text-sm text-text">
            The stances easy to slip into took {misreadShare(self)}% of your points. Which could the
            team take back?
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {nudges.map((n) => (
              <li key={n.id} className="text-sm">
                <span className="text-sub">{n.name}: </span>
                <Link
                  href={n.tool.path}
                  className={cn(
                    "font-medium text-accent underline underline-offset-2 hover:no-underline",
                    TOUCH_LINK
                  )}
                >
                  {n.tool.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
