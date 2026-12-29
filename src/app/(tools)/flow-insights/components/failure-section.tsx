"use client";

/**
 * Failure demand: the share of finished work that was repeat work (a
 * defect, a reopened item, or marked), per sprint or week; its trend over
 * every period once there are enough; and the latest period's repeat work,
 * each saying why, with the places to take it.
 */

import Link from "@/components/motion/transition-link";
import { RotateCcw } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import {
  FAILURE_WHY_LABEL,
  FLOW_TREND_MIN,
  trendPeriods,
  type FlowInsights,
} from "@/lib/flow/distribution";

/** The tallest column, in rem: the period that finished the most. */
const TALL = 5;

/** What a period finished as a column, its repeat work painted from the ground up. */
export function RepeatColumn({
  finished,
  repeat,
  most,
}: {
  finished: number;
  repeat: number;
  most: number;
}) {
  return (
    <span
      // Wider than its item by the item's padding: one ground line under them all.
      className="order-2 -mx-1 mt-1 flex h-[5.25rem] items-end justify-center self-stretch border-b-2 border-text"
      aria-hidden="true"
    >
      <span
        className="flex min-h-1.5 w-8 flex-col justify-end rounded-t-[4px] border-[1.75px] border-b-0 border-text bg-info/20 print:[print-color-adjust:exact]"
        style={{ height: `${(finished / most) * TALL}rem` }}
        data-column={finished}
      >
        {repeat > 0 && (
          <span
            className="min-h-1 border-t-[1.75px] border-text bg-danger first:rounded-t-[2px]"
            style={{ height: `${(repeat / finished) * 100}%` }}
          />
        )}
      </span>
    </span>
  );
}

export function FailureSection({ x }: { x: FlowInsights }) {
  // This week, still under way, never counts towards the trend.
  const unit =
    x.board === "sprint"
      ? (["sprint", "sprints"] as const)
      : (["full week", "full weeks"] as const);
  const withWork = trendPeriods(x.all).length;
  const worked = x.periods.filter((p) => p.finished > 0);
  const most = Math.max(1, ...worked.map((p) => p.finished));
  const latest = [...x.periods].reverse().find((p) => p.finished > 0);
  const repeat = latest ? latest.items.filter((it) => it.failure) : [];

  return (
    <SectionCard title="Repeat work" icon={RotateCcw} contentClassName="space-y-4">
      <p className="text-xs text-sub">
        Failure demand: work caused by an earlier failure. A defect, an item reopened after Done, or
        one marked as repeat work counts.
      </p>
      {worked.length > 0 && (
        <ul className="flex flex-wrap gap-y-4" aria-label="Repeat work per period">
          {worked.map((p) => (
            // The percentage stands on its column, and is read after the period's name.
            <li
              key={p.id}
              className="flex w-[5.25rem] flex-col items-center px-1 text-center text-xs leading-snug text-sub [overflow-wrap:anywhere] sm:w-24"
            >
              <bdi className="order-3 mt-1.5 max-w-full text-text">{p.label}</bdi>{" "}
              <span className="order-1 font-data text-sm font-semibold text-text">
                {p.failurePct}%
              </span>{" "}
              <span className="order-4">
                ({p.failure} of {p.finished})
              </span>
              <RepeatColumn finished={p.finished} repeat={p.failure} most={most} />
            </li>
          ))}
        </ul>
      )}
      {x.trend ? (
        <p className="text-sm text-text">{x.trend.sentence}</p>
      ) : (
        <NotEnoughData
          have={withWork}
          need={FLOW_TREND_MIN}
          unit={unit}
          action="Keep finishing work for"
          what="a trend in repeat work"
        />
      )}
      {latest && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-text">Repeat work in {latest.label}</h3>
          {repeat.length === 0 ? (
            <p className="text-sm text-sub">None: everything finished was new value.</p>
          ) : (
            <ul className="space-y-1">
              {repeat.map((it) => (
                <li key={`${it.kind}-${it.id}`} className="text-sm text-text">
                  {it.title || "Untitled"}{" "}
                  <span className="text-xs text-sub">
                    ({it.failureWhy ? FAILURE_WHY_LABEL[it.failureWhy] : "repeat work"})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link
          href="/root-cause"
          className="inline-flex items-center text-accent underline-offset-2 hover:underline pointer-coarse:min-h-11"
        >
          Find the cause with Root Cause
        </Link>
        <Link
          href="/retro"
          className="inline-flex items-center text-accent underline-offset-2 hover:underline pointer-coarse:min-h-11"
        >
          Take it to the retro
        </Link>
      </p>
    </SectionCard>
  );
}
